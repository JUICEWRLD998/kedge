// Planted controls: each bad insert MUST fail. A schema whose constraints do not fire looks the same as one that works.
// Run: node --env-file=.env.local scripts/db-check.mjs   (cleans up after itself)
import { neon } from '@neondatabase/serverless';
const sql = neon(process.env.DATABASE_URL);

const b = (await sql`insert into borrowers (tm_user_id, solana_address, signer_public_key) values ('dbcheck-' || gen_random_uuid(), 'A', '02ab') returning id`)[0].id;
const loan = async (principal, shares = 1) =>
  sql`insert into loans (borrower_id, mode, asset_id, shares_units, shares_decimals, principal_micro, apr_bps, max_ltv_bps_at_open)
      values (${b}, 'drill', 'x', ${shares}, 8, ${principal}, 900, 3500) returning id`;

const expectFail = async (name, fn) => {
  try { await fn(); console.log('FAIL (accepted bad row):', name); process.exitCode = 1; }
  catch (e) { console.log('ok, rejected:', name, '-', String(e.message).split('\n')[0].slice(0, 80)); }
};

const good = (await loan(400000))[0].id;
console.log('ok, accepted: valid loan');
await expectFail('principal 0', () => loan(0));
await expectFail('shares 0', () => loan(100000, 0));
await expectFail('bad status', () => sql`update loans set status = 'bogus' where id = ${good}`);
await expectFail('apr 20000 bps', () => sql`update loans set apr_bps = 20000 where id = ${good}`);

await sql`insert into ledger (loan_id, kind, ledger_only) values (${good}, 'disburse', true)`;
console.log('ok, accepted: first disburse');
await expectFail('second disburse for one loan', () => sql`insert into ledger (loan_id, kind, ledger_only) values (${good}, 'disburse', true)`);
await expectFail('real entry without a TM id', () => sql`insert into ledger (loan_id, kind, ledger_only) values (${good}, 'buy', false)`);
await expectFail('unknown ledger kind', () => sql`insert into ledger (loan_id, kind, ledger_only) values (${good}, 'mint', true)`);
await sql`insert into ledger (loan_id, kind, ledger_only) values (${good}, 'repay', true), (${good}, 'repay', true)`;
console.log('ok, accepted: two repays (partial repayments are legal)');

await sql`delete from ledger where loan_id = ${good}`;
await sql`delete from loans where borrower_id = ${b}`;
await sql`delete from borrowers where id = ${b}`;
console.log(process.exitCode ? 'CHECK FAILED' : 'all constraints fire');
