export type Settlement = {
  toBookMicro: bigint;
  surplusMicro: bigint; // only on a full close
  shortfallMicro: bigint; // only on a full close that did not cover the debt (bad debt, shown, never hidden)
  interestPaidMicro: bigint;
  principalPaidMicro: bigint;
  newPrincipalMicro: bigint;
};

/**
 * Where the proceeds of a liquidation sale go. Interest is paid before principal.
 * Full close: the book is paid up to the debt, the borrower gets any surplus, a gap is reported as a shortfall.
 * Partial: all proceeds up to the debt reduce it, and the loan stays open on the remaining principal.
 */
export function settleSale(a: { proceedsMicro: bigint; principalMicro: bigint; accruedInterestMicro: bigint; full: boolean }): Settlement {
  const debt = a.principalMicro + a.accruedInterestMicro;
  const toBook = a.proceedsMicro < debt ? a.proceedsMicro : debt;
  const interestPaid = toBook < a.accruedInterestMicro ? toBook : a.accruedInterestMicro;
  const principalPaid = toBook - interestPaid;
  return {
    toBookMicro: toBook,
    surplusMicro: a.full ? a.proceedsMicro - toBook : 0n,
    shortfallMicro: a.full ? debt - toBook : 0n,
    interestPaidMicro: interestPaid,
    principalPaidMicro: principalPaid,
    newPrincipalMicro: a.full ? 0n : a.principalMicro - principalPaid,
  };
}
