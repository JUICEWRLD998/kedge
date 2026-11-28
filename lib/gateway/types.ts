import { z } from 'zod';

// Shapes copied from real responses recorded in evidence/p0 and from the Gateway OpenAPI v1.62.0.

export const Quote = z.object({ qty: z.string(), price: z.string(), notional: z.string(), fee: z.string() });
export type Quote = z.infer<typeof Quote>;

export const UnsignedPayload = z.object({ digest: z.string(), payload: z.string() });
export type UnsignedPayload = z.infer<typeof UnsignedPayload>;

export const OrderCreate = z.object({
  order_id: z.string(),
  status: z.string(),
  venue: z.string().optional(),
  route_reason: z.string().optional(),
  payloads: z.array(UnsignedPayload).default([]),
  quote: z
    .object({
      base_asset: z.string().optional(),
      quote_asset: z.string().optional(),
      qty: z.string(),
      qty_out: z.string().optional(),
      fee: z.string().optional(),
      fee_asset: z.string().optional(),
      issues: z.array(z.unknown()).default([]),
    })
    .optional(),
});
export type OrderCreate = z.infer<typeof OrderCreate>;

export const OrderStatus = z.object({ status: z.enum(['initialized', 'pending', 'cancel_pending', 'complete', 'canceled', 'active', 'failed']) });
export type OrderStatus = z.infer<typeof OrderStatus>;

export const Balance = z.object({
  asset_id: z.string().optional(),
  economic_asset_id: z.string().optional(),
  venue: z.string().optional(),
  symbol: z.string(),
  chain: z.string().optional(),
  address: z.string().optional(),
  decimals: z.number().optional(),
  total: z.string(),
  available: z.string(),
});
export type Balance = z.infer<typeof Balance>;
export const Balances = z.object({ data: z.array(Balance) });

export const User = z.object({
  user_id: z.string(),
  external_ref_id: z.string(),
  created_at: z.string(),
  wallets: z.array(z.object({ address: z.string(), chain_family: z.string() })),
});
export type User = z.infer<typeof User>;

export const Asset = z
  .object({
    id: z.string(),
    economic_asset_id: z.string().optional(),
    symbol: z.string(),
    chain: z.string().optional(),
    decimals: z.number().optional(),
    tradeable: z.boolean().optional(),
    venue: z.string().optional(),
  })
  .passthrough();
export type Asset = z.infer<typeof Asset>;
export const Assets = z.object({ data: z.array(Asset) });
