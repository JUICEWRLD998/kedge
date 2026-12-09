import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/ai/tools', () => ({
  TOOL_SPECS: [],
  runTool: async (name: string, args: Record<string, unknown>) =>
    name === 'draftLoan' ? { allowed: true, askedFor: '$800.00', draft: { amountUsd: args.amountUsd }, ltv: '16%' }
      : name === 'boom' ? Promise.reject(new Error('db down'))
        : { mostYouCanBorrowNow: '$1,749.99', limitNow: '35%' },
}));
import { ask, plainFromTools, type Post } from '@/lib/ai/ask';

const call = (name: string, args: object = {}) => ({ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', function: { name, arguments: JSON.stringify(args) } }] } });
const say = (content: string) => ({ message: { role: 'assistant', content } });
const script = (...steps: ({ message: unknown } | { error: string })[]): Post & { seen: unknown[][] } => {
  let i = 0; const seen: unknown[][] = [];
  const p = (async (_m: string, msgs: unknown[]) => { seen.push([...msgs]); return steps[Math.min(i++, steps.length - 1)]; }) as Post & { seen: unknown[][] };
  p.seen = seen; return p;
};
const ctx = { accountId: 'a' };

describe('ask', () => {
  it("uses a tool, then answers with the tool's figures", async () => {
    const r = await ask({ question: 'How much can I borrow?', ctx, post: script(call('previewLoan', { amountUsd: 1 }), say('You can borrow up to $1,749.99 at a 35% limit.')) });
    expect(r.answer).toBe('You can borrow up to $1,749.99 at a 35% limit.');
    expect(r.tools.map(t => t.name)).toEqual(['previewLoan']);
    expect(r.usedFallbackText).toBe(false);
  });
  it('an invented figure is sent back once; the corrected answer is used', async () => {
    const post = script(call('previewLoan'), say('You can borrow $2,500.'), say('You can borrow up to $1,749.99.'));
    const r = await ask({ question: 'How much?', ctx, post });
    expect(r.answer).toBe('You can borrow up to $1,749.99.');
    expect(JSON.stringify(post.seen.at(-1))).toContain('$2,500');
  });
  it("if the model keeps inventing figures, the user sees only the tools' own figures", async () => {
    const r = await ask({ question: 'How much?', ctx, post: script(call('previewLoan'), say('Borrow $9,999.'), say('Really, $9,999.')) });
    expect(r.answer).not.toContain('9,999');
    expect(r.answer).toContain('$1,749.99');
    expect(r.usedFallbackText).toBe(true);
  });
  it('an answer with no figures needs no tool', async () => {
    const r = await ask({ question: 'What is R3?', ctx, post: script(say('It limits borrowing while NYSE is closed.')) });
    expect(r.answer).toContain('limits borrowing');
  });
  it('draftLoan surfaces a draft for the Borrow screen and nothing else', async () => {
    const r = await ask({ question: 'I want to borrow $800', ctx, post: script(call('draftLoan', { amountUsd: 800 }), say('That works at a 16% loan-to-value. Confirm it on the Borrow screen.')) });
    expect(r.draft).toEqual({ amountUsd: 800 });
  });
  it('a failing tool does not crash the answer', async () => {
    const r = await ask({ question: 'x', ctx, post: script(call('boom'), say('I could not look that up.')) });
    expect(r.answer).toBe('I could not look that up.');
  });
  it('the model being down gives a plain message, after trying the fallback model', async () => {
    const models: string[] = [];
    const post: Post = async m => { models.push(m); return { error: 'HTTP 500' }; };
    const r = await ask({ question: 'x', ctx, post });
    expect(models.length).toBe(2);
    expect(r.answer).toMatch(/unavailable/);
  });
  it('plainFromTools with no tool result still says something safe', () => expect(plainFromTools([])).toMatch(/could not answer/));
});
