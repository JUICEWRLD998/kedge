// Apply one drizzle migration file statement by statement. Usage: node --env-file=.env.local scripts/apply-sql.mjs drizzle/0001_x.sql
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
const sql = neon(process.env.DATABASE_URL);
for (const stmt of readFileSync(process.argv[2], 'utf8').split('--> statement-breakpoint')) {
  const q = stmt.trim(); if (!q) continue;
  await sql.query(q); console.log('ok:', q.split('\n')[0].slice(0, 70));
}
