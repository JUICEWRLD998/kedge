import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '@/lib/db';
import { call, gatewayUrl } from '@/lib/gateway/http';
import { liveBorrowerIdFrom } from '@/lib/session/live';

export const dynamic = 'force-dynamic';

const GatewayOrderRow = z.object({
  id: z.string().optional(),
  order_id: z.string().optional(),
  side: z.string().optional(),
  status: z.string().optional(),
  symbol: z.string().optional(),
  asset_symbol: z.string().optional(),
  qty: z.string().optional(),
  executed_vwap: z.string().nullish(),
  fee: z.string().nullish(),
  tx_hash: z.string().nullish(),
  explorer_url: z.string().nullish(),
  created_at: z.string().optional(),
}).passthrough();

const GatewayOrders = z.object({ data: z.array(GatewayOrderRow).default([]) }).passthrough();

export type LiveActivityItem = {
  id: string;
  kind: 'wallet_created' | 'live_buy' | 'live_sell' | 'live_loan';
  title: string;
  sub: string;
  status: string;
  txHash: string | null;
  explorerUrl: string | null;
  createdAt: string;
};

/**
 * GET /api/live/activity
 * Returns real mainnet activity for the connected non-custodial Live Wallet:
 * 1) Real Gateway orders (GET /v1/gateway/orders) with Solscan links
 * 2) Recorded mainnet ledger entries for this borrower
 * 3) Wallet creation event
 */
export async function GET(req: Request) {
  const borrowerId = liveBorrowerIdFrom(req);
  if (!borrowerId) return Response.json({ connected: false, items: [] }, { status: 404 });

  const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, borrowerId)).limit(1);
  if (!b) return Response.json({ connected: false, items: [] }, { status: 404 });

  const items: LiveActivityItem[] = [];

  // 1. Live Gateway orders for this user's non-custodial wallet
  try {
    const res = await call(GatewayOrders, {
      method: 'GET',
      url: gatewayUrl('/orders'),
      onBehalfOf: b.tmUserId,
    });
    for (const o of res.data ?? []) {
      const side = (o.side ?? 'buy').toLowerCase() === 'sell' ? 'sell' : 'buy';
      const sym = (o.symbol ?? o.asset_symbol ?? 'Stock').toUpperCase();
      const tx = o.tx_hash ?? null;
      const url = o.explorer_url ?? (tx ? `https://solscan.io/tx/${tx}` : null);
      items.push({
        id: `gw-${o.id ?? o.order_id ?? Math.random().toString(36).slice(2)}`,
        kind: side === 'sell' ? 'live_sell' : 'live_buy',
        title: `${side === 'sell' ? 'Sold' : 'Bought'} ${sym} (Mainnet)`,
        sub: `${o.qty ? `Qty ${o.qty}` : 'Market order'}${o.executed_vwap ? ` · VWAP $${Number(o.executed_vwap).toFixed(2)}` : ''}${o.fee ? ` · Fee $${o.fee}` : ''}`,
        status: o.status ?? 'complete',
        txHash: tx,
        explorerUrl: url,
        createdAt: o.created_at ?? b.createdAt.toISOString(),
      });
    }
  } catch {
    // Some org plans or empty accounts may return 404/empty on /orders; still show ledger + wallet creation cleanly
  }

  // 2. Any mainnet loan ledger rows for this borrower
  const loans = await db().select({ id: schema.loans.id }).from(schema.loans).where(eq(schema.loans.borrowerId, b.id));
  if (loans.length) {
    const ledgerRows = await db().select().from(schema.ledger).orderBy(desc(schema.ledger.createdAt)).limit(50);
    const loanIds = new Set(loans.map(l => l.id));
    for (const l of ledgerRows) {
      if (!l.loanId || !loanIds.has(l.loanId)) continue;
      items.push({
        id: `led-${l.id}`,
        kind: 'live_loan',
        title: `Mainnet loan · ${l.kind.replace(/_/g, ' ')}`,
        sub: `${l.qty ? `Qty ${l.qty}` : l.amountMicro ? `$${(Number(l.amountMicro) / 1e6).toFixed(2)}` : 'Recorded'}${l.ledgerOnly ? ' (ledger)' : ' (on-chain)'}`,
        status: l.status,
        txHash: l.txHash ?? null,
        explorerUrl: l.explorerUrl ?? (l.txHash ? `https://solscan.io/tx/${l.txHash}` : null),
        createdAt: l.createdAt.toISOString(),
      });
    }
  }

  // 3. Always include wallet creation receipt
  items.push({
    id: `wallet-${b.id}`,
    kind: 'wallet_created',
    title: 'Non-custodial Solana wallet created',
    sub: `${b.solanaAddress.slice(0, 8)}…${b.solanaAddress.slice(-6)} · Browser P-256 key`,
    status: 'active',
    txHash: null,
    explorerUrl: `https://solscan.io/account/${b.solanaAddress}`,
    createdAt: b.createdAt.toISOString(),
  });

  items.sort((a, z) => Date.parse(z.createdAt) - Date.parse(a.createdAt));

  return Response.json({
    connected: true,
    solanaAddress: b.solanaAddress,
    items,
  });
}
