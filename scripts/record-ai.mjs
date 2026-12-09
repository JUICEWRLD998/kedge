// Records live answers + the tool results behind them to evidence/p5-recorded.json. Needs a dev server on :3223 and a paper account cookie jar.
// Usage: node scripts/record-ai.mjs <cookie-value>   (the kedge_paper cookie)
import { writeFileSync } from 'node:fs';
const cookie = process.argv[2];
const base = process.env.BASE ?? 'http://localhost:3223';
const prompts = [
  'Can I borrow $800 until Monday?',
  'What happens if the market drops 10%?',
  'Why is lending paused?',
  'How much can I borrow right now?',
  'What is the price of SPYX and where does it come from?',
  'What happens if the market drops 30% on Monday?',
  'What does refusal R3 mean?',
  'I want to borrow $500',
  'What is the interest on $1,000 for 7 days?',
  'Which price sources are you skipping and why?',
];
const out = { recorded_at: new Date().toISOString(), cases: [] };
for (const q of prompts) {
  const r = await fetch(base + '/api/ask', { method: 'POST', headers: { 'content-type': 'application/json', cookie: 'kedge_paper=' + cookie }, body: JSON.stringify({ question: q }) });
  const j = await r.json();
  out.cases.push({ question: q, ok: j.ok, answer: j.answer, tools: j.tools, facts: j.facts, draft: j.draft });
  console.log(q, '=>', (j.answer ?? j.message).slice(0, 140));
}
writeFileSync(new URL('../evidence/p5-recorded.json', import.meta.url), JSON.stringify(out, null, 1));
