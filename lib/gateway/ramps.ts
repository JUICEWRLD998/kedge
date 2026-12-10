import { z } from 'zod';
import { call, gatewayUrl } from './http';

export const RampResponse = z.object({
  id: z.string().optional(),
  redirect_url: z.string(),
  payment_method: z.string().optional(),
  direction: z.string().optional(),
  status: z.string().optional(),
}).passthrough();

export type RampResult = z.infer<typeof RampResponse>;

/**
 * True Markets fiat on-ramp / off-ramp (COINBASE, PAYPAL).
 * Verified in scripts/spike/ramp.mjs & GATEWAY-NOTES.md #12: returns 201 and redirect_url with no $5 minimum at creation.
 */
export const createRamp = (a: {
  userId: string;
  direction: 'onramp' | 'offramp';
  provider: 'coinbase' | 'paypal';
  amount: string;
}) =>
  call(RampResponse, {
    method: 'POST',
    url: gatewayUrl('/ramps'),
    onBehalfOf: a.userId,
    body: {
      payment_method: a.provider.toUpperCase(),
      direction: a.direction,
      amount: a.amount,
    },
  });
