import { randomUUID, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { createUser, solanaAddress } from '@/lib/gateway/users';
import { pilotKey } from '@/lib/signer/server';
import { claimSlot, releaseSlot, hashIp, walletFailure, DAILY_LIMIT } from './create';

export type PilotResult =
  | { ok: true; borrowerId: string; solanaAddress: string; existing: boolean }
  | { ok: false; status: 400 | 401 | 429 | 502 | 503; message: string };

export const CODE_TRIES_PER_DAY = 10;
export const MIN_CODE_LENGTH = 12;

const same = (x: string, y: string) => {
  const a = Buffer.from(x);
  const b = Buffer.from(y);
  return a.length === b.length && timingSafeEqual(a, b);
};

/** Does this invite code match one in KEDGE_PILOT_CODES (comma-separated)? Every code is compared, so timing does not reveal which. */
export function validCode(code: unknown, list = process.env.KEDGE_PILOT_CODES ?? ''): boolean {
  if (typeof code !== 'string' || code.length < MIN_CODE_LENGTH) return false;
  let ok = false;
  for (const c of list.split(',').map(x => x.trim()).filter(x => x.length >= MIN_CODE_LENGTH)) if (same(code, c)) ok = true;
  return ok;
}

/**
 * An invited tester's wallet. Its signing key is derived on the server, so Kedge can sign the sale if the loan reaches the sale line.
 * That is custody of the key, and the README and Rules say so. Live loans are on for it, under the live cap.
 */
export async function createPilotWallet(a: { code: unknown; ip: string; master: string; existingId?: string | null }): Promise<PilotResult> {
  const d = db();
  if (a.existingId) {
    const [b] = await d.select().from(schema.borrowers).where(eq(schema.borrowers.id, a.existingId)).limit(1);
    if (b && b.signerKind === 'server') return { ok: true, borrowerId: b.id, solanaAddress: b.solanaAddress, existing: true };
  }
  if (!/^[0-9a-f]{64}$/i.test(a.master)) return { ok: false, status: 503, message: 'The pilot is not configured.' };
  // Every code attempt counts, right or wrong, so a code cannot be guessed by trying many.
  if (!(await claimSlot(hashIp(`code:${a.ip}`, a.master), CODE_TRIES_PER_DAY))) return { ok: false, status: 429, message: 'Too many code attempts today. Try again tomorrow.' };
  if (!validCode(a.code)) return { ok: false, status: 401, message: 'That invite code is not valid.' };

  const ipHash = hashIp(a.ip, a.master);
  if (!(await claimSlot(ipHash))) return { ok: false, status: 429, message: `Wallet limit reached: ${DAILY_LIMIT} new wallets per day. Try again tomorrow.` };

  const id = randomUUID();
  const key = pilotKey(a.master, id);
  let user;
  try {
    user = await createUser({ externalRefId: `kedge-pilot-${id}`, signerPublicKey: key.pubHex });
  } catch (e) {
    await releaseSlot(ipHash);
    return { ok: false, status: 502, message: walletFailure(e) };
  }
  const addr = solanaAddress(user);
  if (!addr) { await releaseSlot(ipHash); return { ok: false, status: 502, message: 'True Markets returned no Solana wallet.' }; }
  await d.insert(schema.borrowers).values({ id, tmUserId: user.user_id, solanaAddress: addr, signerPublicKey: key.pubHex, signerKind: 'server', liveAllowed: true });
  return { ok: true, borrowerId: id, solanaAddress: addr, existing: false };
}
