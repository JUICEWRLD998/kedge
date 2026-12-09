// Scans the built client bundle (.next/static) for secrets. Run after `next build`: node scripts/secret-scan.mjs
// A planted control proves the scanner can find something; without it an empty result means nothing.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PATTERNS = {
  'OpenRouter key': /sk-or-v1-[A-Za-z0-9]{20,}/,
  'Anthropic key': /sk-ant-[A-Za-z0-9_-]{20,}/,
  'Neon connection string': /postgres(ql)?:[/][/][^ "']+@[^ "']*neon[.]tech/,
  'Private key block': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  'Operator secret env name with a value': /OPERATOR_SECRET["']?\s*[:=]\s*["'][^"']{8,}/,
};
export function scan(text) { return Object.entries(PATTERNS).filter(([, re]) => re.test(text)).map(([k]) => k); }

const control = scan('x sk-or-v1-' + 'A1b2C3d4E5f6G7h8I9j0K1l2');
if (control.join() !== 'OpenRouter key') { console.error('FAIL: planted control not detected, scanner is broken'); process.exit(2); }

const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
let files = 0; const hits = [];
for (const f of walk('.next/static')) { if (!/[.](js|css|html|json|map)$/.test(f)) continue; files++; for (const k of scan(readFileSync(f, 'utf8'))) hits.push(f + ': ' + k); }
if (files < 5) { console.error('FAIL: only ' + files + ' files scanned; run next build first'); process.exit(2); }
console.log('scanned ' + files + ' files; planted control detected; hits: ' + hits.length);
if (hits.length) { console.error(hits.join('\n')); process.exit(1); }
