import { sql } from 'drizzle-orm';
import { db, schema } from '@/lib/db';

export const ASKS_PER_ACCOUNT_PER_DAY = 40;
export const ASKS_PER_IP_PER_DAY = 120;

/** Counts one question against the account and the network for today (UTC). Returns false once either is over its limit. The model costs money, so this runs before it. */
export async function allowAsk(accountId: string, ipHash: string, now = new Date()): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const bump = async (key: string) => {
    const [row] = await db().insert(schema.previewWallets).values({ ipHash: key, day, count: 1 })
      .onConflictDoUpdate({ target: [schema.previewWallets.ipHash, schema.previewWallets.day], set: { count: sql`${schema.previewWallets.count} + 1` } }).returning();
    return row.count;
  };
  const [a, i] = [await bump('ask:' + accountId), await bump('askip:' + ipHash)];
  return a <= ASKS_PER_ACCOUNT_PER_DAY && i <= ASKS_PER_IP_PER_DAY;
}
