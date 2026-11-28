// The real liquidation path on real Neon, with a fake Gateway and a fixed anchor. Skipped without DATABASE_URL.
// Run: node --env-file=.env.local node_modules/vitest/vitest.mjs run tests/integration
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { eq } from 'drizzle-orm';
import { openLoan } from '@/lib/loans/service';
import { drillLoan } from '@/lib/engine/drill';
import { tick } from '@/lib/engine/tick';
import type { LiqDeps, GatewayOps } from '@/lib/engine/liquidate';
import { formatUnits, parseUnits } from '@/lib/credit/money';
import { db, schema } from '@/lib/db';

const has = !!process.env.DATABASE_URL;
const ANCHOR = 736_000_000_000n;
const SHARES = 189_732n;
const T0 = new Date('2026-11-28T15:00:00Z');

function fakeGateway(o: { price?: string; executeThrows?: boolean; status?: () => string } = {}) {
  const g = {
    creates: 0, executes: 0,
    async quote() { return { price: o.price ?? '730.7' }; },
    async create(_u: string, _a: string, qty: string) {
      g.creates++;
      const payload = `{"order":${g.creates},"qty":"${qty}","n":"${randomUUID()}"}`;
      const proceeds = (parseUnits(qty, 8) * 730n) / 100n; // $730 a share, in micro-USDC
      return {
        order_id: `fake-${randomUUID()}`, status: 'initialized', payloads: [{ digest: createHash('sha256').update(payload, 'utf8').digest('hex'), payload }],
        quote: { qty, qty_out: formatUnits(proceeds, 6), issues: [] },
      };
    },
    async execute() { g.executes++; if (o.executeThrows) throw new Error('network down'); },
    async status() { return (o.status ?? (() => 'complete'))(); },
  };
  return g satisfies GatewayOps & { creates: number; executes: number };
}
const mk = (gw: ReturnType<typeof fakeGateway>, over: Partial<LiqDeps> = {}): LiqDeps => ({
  anchor: async () => ({ anchor: { ok: true, priceNano: ANCHOR, method: 'perp', used: ['perp'], skipped: [] }, marketState: 'closed', at: T0.toISOString(), k: { kE12: '0', atS: 0, trackerAgeS: 0 }, inputs: [] }),
  heldUnits: async () => SHARES, now: () => T0,
  gw, sign: () => 'stamp', venueMinMicro: 1_000_000n, polls: 2, pollMs: 0, sleep: async () => {}, ...over,
});

describe.skipIf(!has)('liquidation on Neon', () => {
  const sql = has ? neon(process.env.DATABASE_URL!) : (null as never);
  let borrower = '';
  beforeAll(async () => {
    borrower = (await sql`insert into borrowers (tm_user_id, solana_address, signer_public_key, signer_kind, live_allowed) values ('eng-' || gen_random_uuid(), 'A', '02ab', 'server', true) returning id`)[0].id;
  });
  afterAll(async () => {
    await sql`delete from ledger where loan_id in (select id from loans where borrower_id = ${borrower})`;
    await sql`delete from refusals where created_at > now() - interval '10 minutes'`;
    await sql`delete from loans where borrower_id = ${borrower}`;
    await sql`delete from borrowers where id = ${borrower}`;
  });
  // one live loan at a time per borrower (the lien), so each test starts from a clean slate
  beforeEach(async () => {
    await sql`delete from ledger where loan_id in (select id from loans where borrower_id = ${borrower})`;
    await sql`delete from loans where borrower_id = ${borrower}`;
  });
  const open = async (principal = 400_000n) => {
    const r = await openLoan({ borrowerId: borrower, mode: 'live', principalMicro: principal }, mk(fakeGateway()));
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.loanId;
  };

  it('DRILL on a healthy loan runs the production path: a full close, debt to the book, surplus to the borrower', async () => {
    const id = await open();
    const gw = fakeGateway();
    const r = await drillLoan(id, mk(gw));
    expect(r.ok).toBe(true);
    if (!r.ok || !r.result.ok) throw new Error(JSON.stringify(r));
    expect(r.thresholdBps).toBe(r.ltvBps - 300);
    expect(r.result.kind).toBe('full');
    expect(r.result.toBookMicro).toBe(400_000n);
    expect(r.result.surplusMicro).toBeGreaterThan(900_000n);
    expect(gw.creates).toBe(1);
    expect(gw.executes).toBe(1);
    const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, id));
    expect(l.status).toBe('liquidated');
    const rows = await sql`select kind, ledger_only, status, tm_id from ledger where loan_id = ${id} order by kind`;
    expect(rows.map(x => x.kind)).toEqual(['disburse', 'liq_sell', 'pledge', 'proceeds_to_book', 'surplus_to_borrower']);
    const sale = rows.find(x => x.kind === 'liq_sell')!;
    expect(sale.ledger_only).toBe(false); // the real order
    expect(sale.tm_id).toMatch(/^fake-/);
    expect(sale.status).toBe('completed');
  });

  it('a sale priced more than 1.5% under the anchor is refused with R5, the loan reopens, nothing is sold', async () => {
    const id = await open();
    const gw = fakeGateway({ price: '700' });
    const r = await drillLoan(id, mk(gw));
    if (!r.ok) throw new Error(r.message);
    expect(r.result).toMatchObject({ ok: false, code: 'R5' });
    expect(gw.creates).toBe(0);
    const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, id));
    expect(l.status).toBe('open');
    expect((await sql`select count(*)::int as n from ledger where loan_id = ${id} and kind = 'liq_sell'`)[0].n).toBe(0);
    expect((await sql`select count(*)::int as n from refusals where code = 'R5' and loan_id = ${id}`)[0].n).toBe(1);
  });

  it('a healthy loan is never sold by the tick (control: the threshold decides)', async () => {
    const id = await open();
    const gw = fakeGateway();
    const t = await tick(mk(gw));
    const line = t.lines.find(x => x.loanId === id)!;
    expect(line.action).toBe('ok');
    expect(gw.creates).toBe(0);
  });

  it('a frozen anchor freezes liquidation: the tick sells nothing even for a liquidatable loan', async () => {
    const id = await open();
    await db().update(schema.loans).set({ liqThresholdBps: 100, targetLtvBps: 0 }).where(eq(schema.loans.id, id));
    const gw = fakeGateway();
    const frozen = mk(gw, { anchor: async () => ({ anchor: { ok: false, code: 'R1', detail: 'perp age 300s' }, marketState: 'closed', at: '', k: { kE12: '0', atS: 0, trackerAgeS: 0 }, inputs: [] }) });
    const t = await tick(frozen);
    expect(t.lines.find(x => x.loanId === id)!.action).toBe('frozen');
    expect(gw.creates).toBe(0);
    // the same loan with a live anchor IS liquidated: the freeze was the only thing stopping it
    const live = await tick(mk(gw));
    expect(live.lines.find(x => x.loanId === id)!.action).toBe('liquidated');
    expect(gw.creates).toBe(1);
  });

  it('crash after the order is recorded: the loan stays liquidating, the next tick resumes it and never creates a second order', async () => {
    const id = await open();
    const gw = fakeGateway({ executeThrows: true });
    const r = await drillLoan(id, mk(gw));
    if (!r.ok) throw new Error(r.message);
    expect(r.result).toMatchObject({ ok: false, code: 'PENDING' });
    expect((await db().select().from(schema.loans).where(eq(schema.loans.id, id)))[0].status).toBe('liquidating');
    const t = await tick(mk(gw)); // status() says complete
    const line = t.lines.find(x => x.loanId === id)!;
    expect(line.action).toBe('resumed');
    expect(line.result).toMatchObject({ ok: true, kind: 'full' });
    expect(gw.creates).toBe(1);
    expect((await db().select().from(schema.loans).where(eq(schema.loans.id, id)))[0].status).toBe('liquidated');
  });

  it('a failed sale order puts the loan back to open', async () => {
    const id = await open();
    const gw = fakeGateway({ status: () => 'failed' });
    const r = await drillLoan(id, mk(gw));
    if (!r.ok) throw new Error(r.message);
    expect(r.result).toMatchObject({ ok: false, code: 'ORDER_FAILED' });
    expect((await db().select().from(schema.loans).where(eq(schema.loans.id, id)))[0].status).toBe('open');
  });

  it('a partial sale (venue minimum small) reduces shares and principal and keeps the loan open', async () => {
    const id = await open();
    const gw = fakeGateway();
    const r = await drillLoan(id, mk(gw, { venueMinMicro: 1_000n }));
    if (!r.ok || !r.result.ok) throw new Error(JSON.stringify(r));
    expect(r.result.kind).toBe('partial');
    const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, id));
    expect(l.status).toBe('open');
    expect(l.sharesUnits + r.result.soldUnits).toBe(SHARES);
    expect(l.principalMicro).toBeLessThan(400_000n);
    expect(r.result.surplusMicro).toBe(0n);
  });
});
