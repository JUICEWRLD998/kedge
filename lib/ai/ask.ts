import { runTool, TOOL_SPECS, type ToolCtx } from './tools';
import { sourceNumbers, ungrounded } from './ground';

export const MODEL = process.env.AI_MODEL ?? 'openai/gpt-4.1-mini';
export const FALLBACK_MODEL = process.env.AI_FALLBACK_MODEL ?? 'anthropic/claude-haiku-4.5';
const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const MAX_ROUNDS = 4;

export const SYSTEM = `You are Ask Kedge, the assistant inside Kedge, an app for tokenized US stocks, gold, and T-bills (SPYX, GLDX, NVDAX, AAPLX, MSFTX, AMZNX, GOOGLX, METAX, TSLAX, COINX, PLTRX, SGOVX), stock-backed USDC loans, and a two-sided Earn Pool.
Rules, in order:
1. Every dollar amount, percentage, price, share count and date you state must be copied from a tool result in this chat or from the user's own message. Call a tool whenever you need a number. Never calculate, estimate, round differently or remember a number.
2. If a tool does not give the number, say you do not have it. Do not guess.
3. Plain words, at most four short sentences. No markdown headings. No lists unless asked.
4. You explain and plan. You never open a loan. To borrow, call draftLoan and tell the user to confirm on the Borrow screen.
5. No financial advice: never say what the user should buy, sell, hold or borrow, and never predict prices. You may say what the rules do and what a stress test shows.
6. Say pricing is paused only when getAnchor returns pricing "paused", then give its reason and say that repaying still works. Otherwise never mention a pause.
7. For "what if the market drops" questions, call stressLoan. With no loanId it tests the biggest loan the user's free shares allow, so it works even when they have no loan yet; say which loan was tested.
This is paper money: nothing real is lent or moved.`;

export type Msg = { role: 'user' | 'assistant'; content: string };
export type Answer = {
  answer: string; draft: { amountUsd: number } | null; tools: { name: string; args: unknown }[];
  grounded: boolean; usedFallbackText: boolean; model: string; results: Record<string, unknown>[];
};

type Chat = { role: string; content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string };
export type Post = (model: string, messages: Chat[]) => Promise<{ message: Chat } | { error: string }>;

export const openRouter: Post = async (model, messages) => {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { error: 'no key' };
  try {
    const r = await fetch(ENDPOINT, {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: 400, tools: TOOL_SPECS.map(t => ({ type: 'function', function: t })) }),
    });
    const j = await r.json();
    const m = j.choices?.[0]?.message;
    return m ? { message: m } : { error: `HTTP ${r.status}` };
  } catch (e) { return { error: String(e) }; }
};

/** Last resort when the model keeps stating numbers no tool gave: show the tools' own figures, nothing else. */
export function plainFromTools(results: Record<string, unknown>[]): string {
  const last = results[results.length - 1];
  if (!last) return 'I could not answer that safely. Try asking about your borrowing limit, a loan, or a market fall.';
  const lines = Object.entries(last).filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean').map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${v}`);
  return `I could not phrase that safely, so here are the figures Kedge calculated. ${lines.slice(0, 8).join('. ')}.`;
}

export async function ask(a: { question: string; history?: Msg[]; ctx: ToolCtx; post?: Post }): Promise<Answer> {
  const post = a.post ?? openRouter;
  const messages: Chat[] = [{ role: 'system', content: SYSTEM }, ...(a.history ?? []).slice(-6).map(m => ({ role: m.role, content: m.content.slice(0, 600) })), { role: 'user', content: a.question.slice(0, 600) }];
  const used: { name: string; args: unknown }[] = [];
  const results: Record<string, unknown>[] = [];
  let draft: Answer['draft'] = null;
  let model = MODEL;
  let corrected = false;

  for (let round = 0; round < MAX_ROUNDS + 2; round++) {
    let r = await post(model, messages);
    if ('error' in r && model === MODEL) { model = FALLBACK_MODEL; r = await post(model, messages); }
    if ('error' in r) return { answer: 'The assistant is unavailable right now. Your loans and the Borrow screen still work.', draft, tools: used, grounded: true, usedFallbackText: true, model, results };
    const m = r.message;
    if (m.tool_calls?.length && round < MAX_ROUNDS) {
      messages.push({ role: 'assistant', content: m.content ?? null, tool_calls: m.tool_calls });
      for (const tc of m.tool_calls) {
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(tc.function.arguments || '{}'); } catch { /* an unreadable call runs with no arguments */ }
        const out = await runTool(tc.function.name, args, a.ctx).catch(() => ({ error: 'That lookup failed.' }));
        used.push({ name: tc.function.name, args }); results.push(out);
        const d = (out as { draft?: { amountUsd: number } }).draft;
        if (d) draft = d;
        messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(out) });
      }
      continue;
    }
    const text = (m.content ?? '').trim();
    const sources = sourceNumbers(a.question, ...(a.history ?? []).filter(h => h.role === 'user').map(h => h.content), ...results.map(x => JSON.stringify(x)));
    const bad = ungrounded(text, sources);
    if (!text || bad.length === 0) return { answer: text || plainFromTools(results), draft, tools: used, grounded: true, usedFallbackText: !text, model, results };
    if (!corrected) {
      corrected = true;
      messages.push({ role: 'assistant', content: text }, { role: 'user', content: `These figures are not in any tool result: ${bad.join(', ')}. Call a tool for them or remove them, then answer again.` });
      continue;
    }
    return { answer: plainFromTools(results), draft, tools: used, grounded: true, usedFallbackText: true, model, results };
  }
  return { answer: plainFromTools(results), draft, tools: used, grounded: true, usedFallbackText: true, model, results };
}
