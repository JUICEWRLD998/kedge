import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { getBalances, availableUnits } from '@/lib/gateway/balances';
import { SOURCES } from '@/lib/price/sources';

export type WalletJson = {
  borrowerId: string;
  solanaAddress: string;
  liveAllowed: boolean;
  /** Who holds the signing key: the visitor's browser ('device') or Kedge's server ('server', the pilot). */
  custody: 'device' | 'server';
  /** Base units as decimal strings: SPYX has 8 decimals, USDC 6. */
  spyxUnits: string;
  usdcMicro: string;
  /** False when True Markets did not answer: the balances are then unknown, not zero. */
  balancesKnown: boolean;
};
export type WalletResult = { ok: true; wallet: WalletJson } | { ok: false; status: 404; message: string };

export async function walletView(borrowerId: string): Promise<WalletResult> {
  const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, borrowerId)).limit(1);
  if (!b) return { ok: false, status: 404, message: 'No wallet with that id.' };
  const base = { borrowerId: b.id, solanaAddress: b.solanaAddress, liveAllowed: b.liveAllowed, custody: b.signerKind === 'server' ? 'server' as const : 'device' as const };
  try {
    const bal = await getBalances(b.tmUserId);
    return { ok: true, wallet: { ...base, spyxUnits: availableUnits(bal, SOURCES.tracker.symbol, SOURCES.tracker.decimals).toString(), usdcMicro: availableUnits(bal, 'USDC', 6).toString(), balancesKnown: true } };
  } catch {
    return { ok: true, wallet: { ...base, spyxUnits: '0', usdcMicro: '0', balancesKnown: false } };
  }
}
