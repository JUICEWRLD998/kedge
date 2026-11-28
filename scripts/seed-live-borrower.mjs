// Registers the builder's funded spike wallet as the LIVE borrower (server-signed; see option 2 in implementation.md).
// Run: node --env-file=.env.local scripts/seed-live-borrower.mjs
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const u = JSON.parse(readFileSync('.keys/spike-users.json', 'utf8')).spike;
const w = u.wallets.find(x => x.chain_family === 'solana') ?? u.wallets[0];

const rows = await sql`
  insert into borrowers (tm_user_id, solana_address, signer_public_key, signer_kind, live_allowed)
  values (${u.user_id}, ${w.address}, ${u.pub}, 'server', true)
  on conflict (tm_user_id) do update set live_allowed = true
  returning id, solana_address`;
console.log('LIVE borrower:', rows[0].id, rows[0].solana_address);
