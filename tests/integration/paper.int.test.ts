// Paper accounts against real Neon with a fake anchor and a fake quote. Skipped without DATABASE_URL.
// Run: node --env-file=.env.local node_modules/vitest/vitest.mjs run tests/integration/paper
import { describe, it, expect, afterAll } from 'vitest';
import { neon } from '@neondatabase/serverless';
import { createAccount, loadAccount, loadEvents, openLoan, repayLoan, addLoanCollateral, sweep, type Deps } from '@/lib/paper/service';
import { buildState } from '@/lib/paper/state';

const has = !!process.env.DATABASE_URL;
let clock = new Date('2026-12-05T15:00:00Z');
let anchor = 720_000_000_000n;
let state: 'open' | 'closed' = 'closed';
const view = () => ({ anchor: { ok: true as const, priceNano: anchor, method: 'perp' as const, used: ['perp'], skipped: [] }, marketState: state, at: clock.toISOString(), k: { kE12: '0', atS: 0, trackerAgeS: 0 }, inputs: [] });
const deps: Deps = {
  anchor: async () => view(), sharedAnchor: async () => view(), now: () => clock,
  newId: () => crypto.randomUUID(),
  quoteSell: async () => ({ priceNano: (anchor * 9_950n) / 10_000n, feeMicro: 0n, source: 'estimated', quotedAt: clock }),
};

describe.skipIf(!has)('paper accounts on Neon', () => {
  const sql = has ? neon(process.env.DATABASE_URL!) : (null as never);
  const ids: string[] = [];
  const ip = 'it-' + Math.random();
  afterAll(async () => {
    for (const id of ids) {
      await sql`delete from telegram_links where account_id = ${id}`;
      await sql`delete from paper_earn_positions where account_id = ${id}`;
      await sql`delete from paper_holdings where account_id = ${id}`;
      await sql`delete from paper_events where account_id = ${id}`;
      await sql`delete from paper_loans where account_id = ${id}`;
      await sql`delete from paper_accounts where id = ${id}`;
    }
    await sql`delete from preview_wallets where ip_hash like 'paper:%' and day in ('2026-12-05', '2026-12-08')`;
  });

  it('opens, borrows, survives a reload with more interest, repays all and gets every share back', async () => {
    const c = await createAccount({ startUsd: 5000, ip }, deps);
    if (!c.ok) throw new Error(c.message);
    ids.push(c.accountId);
    const start = (await loadAccount(c.accountId))!;
    expect(start.account.cashMicro).toBe(100_000_000n); // 2% starter cash for interest
    const o = await openLoan({ accountId: c.accountId, principalMicro: 800_000_000n }, deps);
    if (!o.ok) throw new Error(o.message);
    const s1 = await buildState(c.accountId, deps);
    expect(s1.loans[0].principalMicro).toBe('800000000');
    expect(s1.account.cashMicro).toBe('900000000');
    expect(s1.account.sharesUnits).toBe('0');
    clock = new Date(clock.getTime() + 86_400_000 * 2);
    const s2 = await buildState(c.accountId, deps);
    expect(BigInt(s2.loans[0].interestMicro)).toBeGreaterThan(0n);
    // the borrower can repay everything: starter cash covers the interest
    expect(await repayLoan({ accountId: c.accountId, loanId: o.loanId, amountMicro: 0n, all: true }, deps)).toMatchObject({ ok: true, closed: true });
    const end = (await loadAccount(c.accountId))!;
    expect(end.account.sharesUnits).toBe(start.account.sharesUnits);
    expect(end.loans[0].status).toBe('closed');
    const ev = (await loadEvents(c.accountId)).map(e => e.kind);
    expect(ev).toEqual(expect.arrayContaining(['account_open', 'borrow', 'repay', 'release']));
  });

  it('a refusal at the weekend limit is recorded and changes nothing', async () => {
    const c = await createAccount({ startUsd: 1000, ip }, deps);
    if (!c.ok) throw new Error(c.message);
    ids.push(c.accountId);
    const r = await openLoan({ accountId: c.accountId, principalMicro: 400_000_000n }, deps);
    expect(r).toMatchObject({ ok: false, code: 'R3' });
    expect((await loadAccount(c.accountId))!.account.cashMicro).toBe(20_000_000n);
  });

  it('a price drop forces a partial sale through the sweep; debt falls, shares fall, loan stays open', async () => {
    clock = new Date('2026-12-08T15:00:00Z'); anchor = 720_000_000_000n; state = 'open';
    const c = await createAccount({ startUsd: 5000, ip }, deps);
    if (!c.ok) throw new Error(c.message);
    ids.push(c.accountId);
    const o = await openLoan({ accountId: c.accountId, principalMicro: 2_400_000_000n }, deps);
    if (!o.ok) throw new Error(o.message);
    const before = (await loadAccount(c.accountId))!.loans[0];
    anchor = (720_000_000_000n * 65n) / 100n; // -35%
    const lines = await sweep(c.accountId, deps);
    expect(lines).toEqual([{ loanId: o.loanId, action: 'sold' }]);
    const after = (await loadAccount(c.accountId))!.loans[0];
    expect(after.status).toBe('open');
    expect(after.sharesUnits).toBeLessThan(before.sharesUnits);
    expect(after.principalMicro).toBeLessThan(before.principalMicro);
    const sale = (await loadEvents(c.accountId)).find(e => e.kind === 'sale')!;
    expect((sale.detail as { source: string }).source).toBe('estimated');
    expect((await sweep(c.accountId, deps))[0].action).toBe('ok'); // already back under the line
  });

  it('add collateral moves free shares into the loan', async () => {
    anchor = 720_000_000_000n; clock = new Date('2026-12-08T15:00:00Z');
    const c = await createAccount({ startUsd: 5000, ip }, deps);
    if (!c.ok) throw new Error(c.message);
    ids.push(c.accountId);
    const free = (await loadAccount(c.accountId))!.account.sharesUnits;
    const o = await openLoan({ accountId: c.accountId, principalMicro: 500_000_000n, sharesUnits: free / 2n }, deps);
    if (!o.ok) throw new Error(o.message);
    expect((await addLoanCollateral({ accountId: c.accountId, loanId: o.loanId, sharesUnits: free - free / 2n }, deps)).ok).toBe(true);
    const s = (await loadAccount(c.accountId))!;
    expect(s.account.sharesUnits).toBe(0n);
    expect(s.loans[0].sharesUnits).toBe(free);
  });

  it('the database itself refuses a negative balance (planted control)', async () => {
    const [a] = await sql`insert into paper_accounts (shares_units, start_usd) values (1, 1000) returning id`;
    ids.push(a.id);
    await expect(sql`update paper_accounts set cash_micro = -1 where id = ${a.id}`).rejects.toThrow();
  });
});
