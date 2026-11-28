// Freezes real loans into evidence/<name>.json, sanitized: no user ids, no keys, no wallet addresses.
// /run/<name> renders this file with True Markets unreachable.
// Run: node --env-file=.env.local scripts/record-run.mjs run-2026-11-28 <loanId>:<label> <loanId>:<label> ...
import { readFileSync, writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const [name, ...specs] = process.argv.slice(2);
if (!name || !specs.length) { console.error('usage: record-run.mjs <name> <loanId>:<label> ...'); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);
const APR = 900n, YEAR = 31_536_000n;
const interest = (p, s) => (s <= 0n ? 0n : (p * APR * s + 10_000n * YEAR - 1n) / (10_000n * YEAR));

const loans = [];
for (const spec of specs) {
  const [id, ...rest] = spec.split(':');
  const label = rest.join(':');
  const [l] = await sql`select id, mode, status, shares_units::text, shares_decimals, principal_micro::text, apr_bps, liq_threshold_bps, target_ltv_bps,
                               max_ltv_bps_at_open, anchor_nano_at_open::text, market_state_at_open, opened_at, closed_at from loans where id = ${id}`;
  if (!l) throw new Error('no such loan ' + id);
  const rows = await sql`select kind, ledger_only, status, qty, amount_micro::text, tx_hash, explorer_url, created_at from ledger where loan_id = ${id} order by created_at`;
  const secs = l.opened_at && l.closed_at ? BigInt(Math.floor((new Date(l.closed_at) - new Date(l.opened_at)) / 1000)) : 0n;
  loans.push({
    label,
    id: l.id, mode: l.mode, status: l.status,
    sharesUnits: l.shares_units, sharesDecimals: l.shares_decimals, principalMicro: l.principal_micro, aprBps: l.apr_bps,
    liqThresholdBps: l.liq_threshold_bps, targetLtvBps: l.target_ltv_bps, maxLtvBpsAtOpen: l.max_ltv_bps_at_open,
    anchorNanoAtOpen: l.anchor_nano_at_open, marketStateAtOpen: l.market_state_at_open,
    openedAt: l.opened_at, closedAt: l.closed_at, secondsOpen: Number(secs),
    interestMicro: interest(BigInt(l.principal_micro), secs).toString(),
    ledger: rows.map(r => ({ kind: r.kind, ledgerOnly: r.ledger_only, status: r.status, qty: r.qty, amountMicro: r.amount_micro, txHash: r.tx_hash, explorerUrl: r.explorer_url, at: r.created_at })),
  });
}

let sale = null;
try { sale = JSON.parse(readFileSync('evidence/p7/drill-2026-11-28.json', 'utf8')).order; } catch { /* no drill recorded */ }

const out = {
  name, recordedAt: new Date().toISOString(),
  honesty: [
    'Real: the SPYX holding, the anchor, the sale order and its Solana transaction.',
    'Ledger only: pledge, borrow, repay, release and the allocation of sale proceeds. True Markets transfers need $5 and the builder funded $2.',
    "The wallet is the builder's own, signed by the server. Nothing here is a simulation of a sale.",
  ],
  sale, loans,
};
writeFileSync(`evidence/${name}.json`, JSON.stringify(out, null, 1));
console.log(`wrote evidence/${name}.json with ${loans.length} loans, ${loans.reduce((n, l) => n + l.ledger.length, 0)} ledger rows`);
