import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const files = readdirSync('evidence').filter(f => /^run-.*\.json$/.test(f));

describe('frozen run evidence', () => {
  it('there is at least one recorded run (control: the scans below are not running on nothing)', () => expect(files.length).toBeGreaterThan(0));
  for (const f of files) {
    const text = readFileSync(`evidence/${f}`, 'utf8');
    const run = JSON.parse(text);
    it(`${f}: leaks no user id, key field or wallet address`, () => {
      expect(text).not.toMatch(/tm_user|tmUser|priv|signer|solana_address|solanaAddress|user_id/i);
      // a Solana address is a 43-44 character base58 token; a tx hash is 87-88 and must not match this
      expect(text).not.toMatch(/(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{43,44}(?![1-9A-HJ-NP-Za-km-z])/);
    });
    it(`${f}: every real order carries a Solscan link and a tx hash; every ledger-only row carries neither`, () => {
      for (const l of run.loans) for (const r of l.ledger) {
        if (r.ledgerOnly) { expect(r.txHash).toBeNull(); expect(r.explorerUrl).toBeNull(); }
        else { expect(r.txHash).toMatch(/^[1-9A-HJ-NP-Za-km-z]{80,90}$/); expect(r.explorerUrl).toBe(`https://solscan.io/tx/${r.txHash}`); }
      }
    });
    it(`${f}: the honesty lines are present`, () => {
      expect(run.honesty.join(' ')).toMatch(/Ledger only/);
      expect(run.honesty.join(' ')).toMatch(/\$5/);
    });
  }
  it('the address scan can fail: a planted 44-character address is caught (planted control)', () => {
    const planted = 'x ' + 'A'.repeat(44) + ' y';
    expect(planted).toMatch(/(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{43,44}(?![1-9A-HJ-NP-Za-km-z])/);
  });
  it('the run page imports no gateway, db or price code, so it renders with True Markets unreachable', () => {
    const page = readFileSync('app/run/[id]/page.tsx', 'utf8');
    expect(page).not.toMatch(/lib\/(gateway|db|price|engine|loans|signer)/);
  });
});
