import { createHash, randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { createUser, solanaAddress } from '@/lib/gateway/users';

export const DAILY_LIMIT = 5;
export type WalletResult =
  | { ok: true; borrowerId: string; tmUserId: string; solanaAddress: string; existing: boolean; liveAllowed: boolean }
  | { ok: false; status: 400 | 429 | 502; message: string };

export const isCompressedP256 = (s: unknown): s is string => typeof s === 'string' && /^0[23][0-9a-f]{64}$/.test(s);

export const hashIp = (ip: string, salt: string) => createHash('sha256').update(`${salt}:${ip}`).digest('hex');

/** True Markets caps how many users an organization may create. Say so plainly instead of passing its raw sentence through. */
export const walletFailure = (e: unknown): string => {
  const m = (e as Error)?.message ?? String(e);
  return /user limit/i.test(m)
    ? 'Kedge has used all the wallets True Markets allows it to create, so new wallets are paused. Preview works in full without one.'
    : `True Markets could not create the wallet: ${m}`;
};

/** Claim one of today's wallet slots for this caller in one atomic statement, so two parallel requests cannot both pass at the limit. */
export async function claimSlot(ipHash: string, limit = DAILY_LIMIT): Promise<boolean> {
  const r = await db().execute(sql`
    insert into preview_wallets (ip_hash, day, count) values (${ipHash}, current_date, 1)
    on conflict (ip_hash, day) do update set count = preview_wallets.count + 1
    where preview_wallets.count < ${limit}
    returning count`);
  return r.rows.length > 0;
}
export const releaseSlot = (ipHash: string) =>
  db().execute(sql`update preview_wallets set count = count - 1 where ip_hash = ${ipHash} and day = current_date`);

/**
 * One wallet per device key. The same key twice returns the same wallet and costs no quota.
 * A new wallet takes one of 5 daily slots for the caller's salted IP hash; the slot is claimed in one atomic statement,
 * so two parallel requests cannot both pass at the limit.
 */
export async function createWallet(a: { signerPublicKey: unknown; ip: string; salt: string }): Promise<WalletResult> {
  if (!isCompressedP256(a.signerPublicKey)) return { ok: false, status: 400, message: 'signerPublicKey must be a 33-byte compressed P-256 key in hex.' };
  const key = a.signerPublicKey;
  const d = db();

  const found = await d.select().from(schema.borrowers).where(eq(schema.borrowers.signerPublicKey, key)).limit(1);
  if (found[0]) {
    const b = found[0];
    return { ok: true, borrowerId: b.id, tmUserId: b.tmUserId, solanaAddress: b.solanaAddress, existing: true, liveAllowed: b.liveAllowed };
  }

  const ipHash = hashIp(a.ip, a.salt);
  if (!(await claimSlot(ipHash))) return { ok: false, status: 429, message: `Wallet limit reached: ${DAILY_LIMIT} new wallets per day. Try again tomorrow.` };

  let user;
  try {
    user = await createUser({ externalRefId: `kedge-${randomUUID()}`, signerPublicKey: key });
  } catch (e) {
    await releaseSlot(ipHash); // give the slot back
    return { ok: false, status: 502, message: walletFailure(e) };
  }
  const addr = solanaAddress(user);
  if (!addr) return { ok: false, status: 502, message: 'True Markets returned no Solana wallet.' };

  const [row] = await d.insert(schema.borrowers).values({ tmUserId: user.user_id, solanaAddress: addr, signerPublicKey: key }).returning();
  return { ok: true, borrowerId: row.id, tmUserId: row.tmUserId, solanaAddress: row.solanaAddress, existing: false, liveAllowed: row.liveAllowed };
}
