import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema';

let _db: ReturnType<typeof make> | null = null;
const make = () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return drizzle(neon(url), { schema });
};

/** Lazy, so importing this file in a test or at build time does not need a database. */
export const db = () => (_db ??= make());
export { schema };
