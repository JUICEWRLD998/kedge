// Loan lifecycle against real Neon with a fake anchor and fake holdings. Skipped without DATABASE_URL.
// Run: node --env-file=.env.local node_modules/vitest/vitest.mjs run tests/integration
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { neon } from '@neondatabase/serverless';
import { eq } from 'drizzle-orm';
import { openLoan, repayLoan, setStatus, pledgedUnits, type Deps } from '@/lib/loans/service';
import { loanView } from '@/lib/loans/view';
import { db, schema } from '@/lib/db';

const has = !!process.env.DATABASE_URL;
const ANCHOR = 736_000_000_000n;
const SHARES = 189_732n; // the real position
const T0 = new Date('2026-11-28T15:00:00Z');
const deps = (state: 'open' | 'closed', held = SHARES, t = T0): Deps => ({
  anchor: async () => ({ anchor: { ok: true, priceNano: ANCHOR, method: 'perp', used: ['perp'], skipped: [] }, marketState: state, at: t.toISOString(), k: { kE12: '0', atS: 0, trackerAgeS: 0 }, inputs: [] }),
  heldUnits: async () => held,
  now: () => t,
});

describe.skipIf(!has)('loan lifecycle on Neon', () => {
  const sql = has ? neon(process.env.DATABASE_URL!) : (null as never);
  let b = '', stranger = '';
  let openId = '';

  beforeAll(async () => {
    b = (await sql`insert into borrowers (tm_user_id, solana_address, signer_public_key, live_allowed) values ('it-' || gen_random_uuid(), 'A', '02ab', true) returning id`)[0].id;
    stranger = (await sql`insert into borrowers (tm_user_id, solana_address, signer_public_key, live_allowed) values ('it-' || gen_random_uuid(), 'A', '02cd', false) returning id`)[0].id;
  });
  afterAll(async () => {
    await sql`delete from ledger where loan_id in (select id from loans where borrower_id in (${b}, ${stranger}))`;
    await sql`delete from refusals where created_at > now() - interval '10 minutes'`;
    await sql`delete from loans where borrower_id in (${b}, ${stranger})`;
    await sql`delete from borrowers where id in (${b}, ${stranger})`;
  });

  it('opens $0.40 live on a weekend with exactly a pledge and a disburse, both ledger-only', async () => {
    const r = await openLoan({ borrowerId: b, mode: 'live', principalMicro: 400_000n }, deps('closed'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    openId = r.loanId;
    const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, openId));
    expect(l.status).toBe('open');
    const rows = await sql`select kind, ledger_only from ledger where loan_id = ${openId} order by kind`;
    expect(rows.map(x => x.kind)).toEqual(['disburse', 'pledge']);
    expect(rows.every(x => x.ledger_only)).toBe(true);
  });

  it('the lien holds the whole position, so a second live loan is refused (control)', async () => {
    expect(await pledgedUnits(b)).toBe(SHARES);
    const r = await openLoan({ borrowerId: b, mode: 'live', principalMicro: 100_000n }, deps('closed'));
    expect(r).toMatchObject({ ok: false, code: 'BAD' });
  });

  it('after 1 h the interest is 5 micro (9% of $0.40, rounded up)', async () => {
    const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, openId));
    const v = loanView({ ...l, closedAt: null }, ANCHOR, 'closed', new Date(T0.getTime() + 3600_000));
    expect(v.interestMicro).toBe('5');
    expect(v.debtMicro).toBe('400005');
  });

  it('repay pays principal plus interest once; a second repay is refused and nothing doubles', async () => {
    const t1 = new Date(T0.getTime() + 3600_000);
    const p1 = await repayLoan(openId, deps('closed', SHARES, t1));
    expect(p1).toEqual({ ok: true, paidMicro: 400_005n });
    expect((await repayLoan(openId, deps('closed', SHARES, t1))).ok).toBe(false);
    const rows = await sql`select kind from ledger where loan_id = ${openId}`;
    expect(rows.filter(x => x.kind === 'repay')).toHaveLength(1);
    expect(rows.filter(x => x.kind === 'release')).toHaveLength(1);
    expect(await pledgedUnits(b)).toBe(0n);
    const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, openId));
    expect(l.status).toBe('closed');
  });

  it('refuses with the exact copy and logs every refusal', async () => {
    const over = await openLoan({ borrowerId: b, mode: 'live', principalMicro: 560_000n }, deps('closed'));
    expect(over).toMatchObject({ ok: false, code: 'R3' });
    expect(over.ok === false && over.message).toBe("NYSE is closed, so you can borrow up to 35% of your shares' value: $0.48. You asked for $0.56.");
    expect(await openLoan({ borrowerId: b, mode: 'live', principalMicro: 1_100_000n }, deps('closed', 10_000_000n))).toMatchObject({ code: 'R9' });
    expect(await openLoan({ borrowerId: stranger, mode: 'live', principalMicro: 200_000n }, deps('closed'))).toMatchObject({ code: 'R9' });
    expect(await openLoan({ borrowerId: b, mode: 'live', principalMicro: 50_000n }, deps('closed'))).toMatchObject({ code: 'R10' });
    const d = deps('closed');
    const stale = await openLoan({ borrowerId: b, mode: 'live', principalMicro: 200_000n }, { ...d, anchor: async () => ({ ...(await d.anchor()), anchor: { ok: false, code: 'R1', detail: 'perp age 300s' } }) });
    expect(stale).toMatchObject({ code: 'R1' });
    expect(stale.ok === false && stale.message).toContain('300s');
    const n = (await sql`select count(*)::int as n from refusals where code in ('R1','R3','R9','R10') and created_at > now() - interval '10 minutes'`)[0].n;
    expect(n).toBeGreaterThanOrEqual(5);
  });

  it('a drill works for a non-allowlisted borrower, and two racing status changes have exactly one winner', async () => {
    const r = await openLoan({ borrowerId: stranger, mode: 'drill', principalMicro: 200_000n, sharesUnits: SHARES }, deps('closed'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const race = await Promise.all([setStatus(r.loanId, 'open', 'liquidating'), setStatus(r.loanId, 'open', 'liquidating')]);
    expect(race.filter(Boolean)).toHaveLength(1);
    await expect(setStatus(r.loanId, 'liquidating', 'closed')).rejects.toThrow(/illegal/);
  });
});
