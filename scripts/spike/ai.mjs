// P0d: same tool-call prompt on 2-3 small OpenRouter models; logs latency, cost, and whether the tool's number is in the answer.
// Needs OPENROUTER_API_KEY in the environment (never committed).
import { writeFileSync } from 'node:fs';
const key = process.env.OPENROUTER_API_KEY;
if (!key) { console.log('BLOCKED: OPENROUTER_API_KEY not set'); process.exit(2); }
const MODELS = (process.env.AI_MODELS || 'anthropic/claude-haiku-4.5,google/gemini-2.5-flash,openai/gpt-5-mini').split(',');
const LIMIT = '1750.00';
const tools = [{ type: 'function', function: { name: 'previewLoan', description: 'Borrowing limit for a share holding', parameters: { type: 'object', properties: { shares_usd: { type: 'number' } }, required: ['shares_usd'] } } }];
const call = async (model, messages) => {
  const t0 = Date.now();
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ model, messages, tools, usage: { include: true } }) });
  const j = await r.json(); return { ms: Date.now() - t0, status: r.status, j };
};
const out = { ran_at: new Date().toISOString(), results: [] };
for (const model of MODELS) {
  const msgs = [{ role: 'system', content: 'Use tools for every number. Never invent figures.' }, { role: 'user', content: 'I hold $5000 of SPYX. How much can I borrow right now?' }];
  const a = await call(model, msgs);
  const tc = a.j.choices?.[0]?.message?.tool_calls?.[0];
  if (!tc) { out.results.push({ model, ok: false, why: 'no tool call', status: a.status, body: JSON.stringify(a.j).slice(0, 300) }); console.log(model, 'NO TOOL CALL', a.status); continue; }
  msgs.push(a.j.choices[0].message, { role: 'tool', tool_call_id: tc.id, content: JSON.stringify({ max_borrow_usd: LIMIT, ltv_bps: 3500, market: 'closed' }) });
  const b = await call(model, msgs);
  const text = b.j.choices?.[0]?.message?.content || '';
  const ok = text.replace(/,/g, '').includes('1750');
  const cost = (a.j.usage?.cost || 0) + (b.j.usage?.cost || 0);
  out.results.push({ model, ok, ms_total: a.ms + b.ms, cost_usd: cost, args: tc.function.arguments, answer: text.slice(0, 300) });
  console.log(model, ok ? 'PASS' : 'FAIL', a.ms + b.ms + 'ms', '$' + cost, '|', text.slice(0, 120).replace(/\n/g, ' '));
}
writeFileSync(new URL('../../evidence/p0-v2-d-ai.json', import.meta.url), JSON.stringify(out, null, 1));
