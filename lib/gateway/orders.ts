import { z } from 'zod';
import { call, gatewayUrl } from './http';
import { OrderCreate, OrderStatus } from './types';

/** Venue is always explicit (a Gateway field note: the default is "smart"). A DeFi buy needs qty_unit quote, a DeFi sell needs base. */
export const createOrder = (a: { userId: string; assetId: string; side: 'buy' | 'sell'; qty: string }) =>
  call(OrderCreate, {
    method: 'POST',
    url: gatewayUrl('/orders'),
    onBehalfOf: a.userId,
    body: { asset_id: a.assetId, qty: a.qty, qty_unit: a.side === 'buy' ? 'quote' : 'base', side: a.side, type: 'market', venue: 'defi' },
  });

/** Never call twice for one order: on a network error read the status first. A 409 already_submitted also means read it. */
export const executeOrder = (a: { userId: string; orderId: string; signatures: string[] }) =>
  call(z.object({ status: z.string() }), {
    method: 'POST',
    url: gatewayUrl(`/orders/${a.orderId}/execute`),
    onBehalfOf: a.userId,
    body: { signatures: a.signatures, auth_type: 'api_key' },
    retries: 0,
  });

export const getOrderStatus = (a: { userId: string; orderId: string }) =>
  call(OrderStatus, { method: 'GET', url: gatewayUrl(`/orders/${a.orderId}/status`), onBehalfOf: a.userId });
