import { cookies } from 'next/headers';
import { and, desc, eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { OPERATOR_COOKIE, isOperatorToken } from '@/lib/engine/auth';
import { PILOT_COOKIE, pilotBorrowerId } from '@/lib/pilot/session';
import { sharedAnchor as currentAnchor } from '@/lib/price/service';
import { anchorJson, type AnchorJson } from '@/lib/price/json';
import { getBalances, availableUnits } from '@/lib/gateway/balances';
import { pledgedUnits } from '@/lib/loans/service';
import { SOURCES } from '@/lib/price/sources';

export type OpenLoanJson = { id: string; sharesUnits: string; principalMicro: string; aprBps: number; openedAt: string };
export type HomeData = {
  mode: 'preview' | 'live';
  /** Live as an invited tester on their own wallet, not as the builder. */
  pilot: boolean;
  anchor: AnchorJson | null;
  /** Live only: the builder wallet's unpledged SPYX, in base units (8 decimals). */
  freeUnits: string | null;
  borrowerId: string | null;
  openLoan: OpenLoanJson | null;
  error: string | null;
};

export async function isOperatorSession(): Promise<boolean> {
  return isOperatorToken((await cookies()).get(OPERATOR_COOKIE)?.value);
}

/** The invited tester this browser is signed in as, or null. */
export async function pilotSession(): Promise<string | null> {
  return pilotBorrowerId((await cookies()).get(PILOT_COOKIE)?.value);
}

/** Everything the Borrow screen needs on first paint. A source that fails is reported in `error`, never guessed. */
export async function homeData(): Promise<HomeData> {
  const operator = await isOperatorSession();
  const pilotId = operator ? null : await pilotSession();
  const live = operator || pilotId !== null;
  const pilot = pilotId !== null;
  let anchor: AnchorJson | null = null;
  try { anchor = anchorJson(await currentAnchor()); } catch { anchor = null; }
  if (!live) return { mode: 'preview', pilot: false, anchor, freeUnits: null, borrowerId: null, openLoan: null, error: null };

  const borrowerId = pilotId ?? process.env.KEDGE_LIVE_BORROWER_ID ?? null;
  if (!borrowerId) return { mode: 'live', pilot, anchor, freeUnits: null, borrowerId: null, openLoan: null, error: 'KEDGE_LIVE_BORROWER_ID is not set.' };
  try {
    const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, borrowerId)).limit(1);
    if (!b) return { mode: 'live', pilot, anchor, freeUnits: null, borrowerId, openLoan: null, error: 'The live borrower is not in the database.' };
    const held = availableUnits(await getBalances(b.tmUserId), SOURCES.tracker.symbol, SOURCES.tracker.decimals);
    const free = held - (await pledgedUnits(b.id));
    const [l] = await db().select().from(schema.loans)
      .where(and(eq(schema.loans.borrowerId, b.id), eq(schema.loans.status, 'open'), eq(schema.loans.mode, 'live')))
      .orderBy(desc(schema.loans.openedAt)).limit(1);
    const openLoan = l && l.openedAt ? { id: l.id, sharesUnits: l.sharesUnits.toString(), principalMicro: l.principalMicro.toString(), aprBps: l.aprBps, openedAt: l.openedAt.toISOString() } : null;
    return { mode: 'live', pilot, anchor, freeUnits: (free > 0n ? free : 0n).toString(), borrowerId, openLoan, error: null };
  } catch (e) {
    return { mode: 'live', pilot, anchor, freeUnits: null, borrowerId, openLoan: null, error: `Could not read the wallet: ${(e as Error).message}` };
  }
}
