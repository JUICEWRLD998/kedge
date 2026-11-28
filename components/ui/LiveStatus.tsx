import d from './Doc.module.css';

/** What is live, next and not live in this build. One list, shown on Rules and For judges. */
export function LiveStatus() {
  return (
    <ul className={d.status}>
      <li><span className={d.tag} data-k="live">Live</span>The anchor price, the limits, interest, health and every refusal, on mainnet data.</li>
      <li><span className={d.tag} data-k="live">Live</span>The sale at the sale line: a real True Markets order, signed and settled on Solana.</li>
      <li><span className={d.tag} data-k="next">Next</span>Moving the cash and the shares on-chain. Gateway transfers need $5 and this build was funded with $2, so pledge, borrow, repay and release are ledger entries.</li>
      <li><span className={d.tag} data-k="next">Next</span>Lending to anyone. Live loans are limited to the builder&apos;s own wallet during judging. Everyone else gets a preview with live prices.</li>
      <li><span className={d.tag} data-k="not">Not live</span>A licence to lend. A launch needs digital-lender registration where it lends (in Nigeria, the FCCPC).</li>
    </ul>
  );
}
