import { defineConfig } from 'drizzle-kit';

// Run with: node --env-file=.env.local node_modules/drizzle-kit/bin.cjs <generate|push>
export default defineConfig({
  dialect: 'postgresql',
  schema: './lib/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
