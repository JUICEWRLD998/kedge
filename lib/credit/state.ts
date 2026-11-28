export type LoanStatus =
  | 'draft' | 'pledged' | 'open' | 'repaid' | 'closed'
  | 'liquidating' | 'liquidated' | 'closed_unfunded' | 'failed';

// Option 2 (implementation.md section 15.1): pledge and disbursement are ledger entries,
// so there is no on-chain pledging or disbursing state.
const NEXT: Record<LoanStatus, LoanStatus[]> = {
  draft: ['pledged', 'failed'],
  pledged: ['open', 'closed_unfunded', 'failed'],
  open: ['repaid', 'liquidating', 'failed'],
  repaid: ['closed', 'failed'],
  liquidating: ['open', 'liquidated', 'failed'],
  liquidated: [],
  closed: [],
  closed_unfunded: [],
  failed: [],
};

export const canTransition = (from: LoanStatus, to: LoanStatus) => NEXT[from].includes(to);

export function transition(from: LoanStatus, to: LoanStatus): LoanStatus {
  if (!canTransition(from, to)) throw new Error(`illegal loan transition ${from} -> ${to}`);
  return to;
}

export const isFinal = (s: LoanStatus) => NEXT[s].length === 0;
export const ALL_STATUSES = Object.keys(NEXT) as LoanStatus[];
