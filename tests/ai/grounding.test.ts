import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { figures, sourceNumbers, ungrounded } from '@/lib/ai/ground';

type Rec = { question: string; ok: boolean; answer: string; tools: string[]; facts: Record<string, unknown>[] };
const rec = JSON.parse(readFileSync('evidence/p5-recorded.json', 'utf8')) as { cases: Rec[] };

describe('every figure in a recorded live answer comes from its tool results', () => {
  it('there are 10 recorded prompts (control: the loop below is not running on nothing)', () => expect(rec.cases.length).toBe(10));
  for (const c of rec.cases) {
    it(c.question, () => {
      expect(c.ok).toBe(true);
      const src = sourceNumbers(c.question, ...c.facts.map(f => JSON.stringify(f)));
      expect(ungrounded(c.answer, src)).toEqual([]);
    });
  }
  it('the answers contain real figures (so passing is not vacuous)', () => {
    const n = rec.cases.reduce((t, c) => t + figures(c.answer).filter(f => f.money || f.percent).length, 0);
    expect(n).toBeGreaterThan(15);
  });
});

describe('the checker can fail (planted controls)', () => {
  const facts = [JSON.stringify({ mostYouCanBorrowNow: '$1,749.99', limitNow: '35% (NYSE closed)', spyxPrice: '$720.39', interestPerDay: '$0.1973' })];
  const src = sourceNumbers(...facts);
  it('accepts exact figures and honest rounding', () => {
    expect(ungrounded('You can borrow $1,749.99 at a 35% limit.', src)).toEqual([]);
    expect(ungrounded('About $1,750, and SPYX is $720.', src)).toEqual([]);
  });
  it('flags an invented dollar amount, price, percentage and a wrong rounding', () => {
    expect(ungrounded('You can borrow $2,000.', src)).toEqual(['$2,000']);
    expect(ungrounded('SPYX is $725.10.', src)).toEqual(['$725.10']);
    expect(ungrounded('The limit is 40%.', src)).toEqual(['40%']);
    expect(ungrounded('You can borrow about $1,800.', src)).toEqual(['$1,800']);
  });
  it('flags a large bare number but lets small counts through', () => {
    expect(ungrounded('That is 1,234 shares.', src)).toEqual(['1,234']);
    expect(ungrounded('You have 2 loans and 3 days.', src)).toEqual([]);
  });
  it('takes figures the user said themselves', () => {
    expect(ungrounded('For $800 the limit holds.', sourceNumbers('Can I borrow $800?', ...facts))).toEqual([]);
  });
});
