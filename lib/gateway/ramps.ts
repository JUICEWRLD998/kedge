import { z } from 'zod';
import { call, gatewayUrl } from './http';

export const RampResponse = z.object({
  id: z.string().optional(),
  redirect_url: z.string(),
  provider: z.string().optional(),
  direction: z.string().optional(),
  status: z.string().optional(),
}).passthrough();

export type RampResult = z.infer<typeof RampResponse>;

/**
 * True Markets fiat on-ramp / off-ramp (Coinbase, PayPal, Apple Pay / Google Pay).
 * Verified in GATEWAY-NOTES.md #12: returns 201 and redirect_url with no $5 minimum at creation.
 */
export const createRamp = (a: {
  userId: string;
  direction: 'onramp' | 'offramp';
  provider: 'coinbase' | 'paypal';
  amount: string;
  asset?: string;
  chain?: string;
}) =>
  call(RampResponse, {
    method: 'POST',
    url: gatewayUrl('/ramps'),
    onBehalfOf: a.userId,
    body: {
      direction: a.direction,
      provider: a.provider,
      amount: a.amount,
      asset: a.asset ?? 'USDC',
      chain: a.chain ?? 'solana',
    },
  });
