import { call, gatewayUrl } from './http';
import { Quote } from './types';

/** A quote costs nothing and moves nothing. It needs TM-On-Behalf-Of (an org token alone gets 401). */
export const getQuote = (a: { userId: string; assetId: string; qty: string; qtyUnit: 'base' | 'quote'; side: 'buy' | 'sell' }) =>
  call(Quote, {
    method: 'POST',
    url: gatewayUrl('/quotes'),
    onBehalfOf: a.userId,
    body: { asset_id: a.assetId, qty: a.qty, qty_unit: a.qtyUnit, side: a.side },
  });
