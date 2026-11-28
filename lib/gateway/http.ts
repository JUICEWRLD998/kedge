import type { ZodType } from 'zod';
import { getAuth, invalidateToken, origin } from './auth';
import { GatewayError, isRetryable } from './errors';

/** Replaceable in tests so retries do not wait. */
export const deps = { sleep: (ms: number) => new Promise<void>(r => setTimeout(r, ms)) };

export const gatewayUrl = (path: string) => `${origin()}/v1/gateway${path}`;
export const accountUrl = (path: string) => `${origin()}/v1/account${path}`;

type Opts = { method: 'GET' | 'POST'; url: string; body?: unknown; onBehalfOf?: string; retries?: number };

/**
 * One call to True Markets. Parses the answer with zod, so a shape change fails loudly.
 * Retries 503 and 429 with backoff, and re-mints the token once on a 401.
 */
export async function call<T>(schema: ZodType<T>, o: Opts): Promise<T> {
  const maxRetries = o.retries ?? 4;
  let reauthed = false;
  for (let attempt = 0; ; attempt++) {
    const { token } = await getAuth();
    const res = await fetch(o.url, {
      method: o.method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        ...(o.onBehalfOf ? { 'TM-On-Behalf-Of': o.onBehalfOf } : {}),
      },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    });
    const text = await res.text();
    let json: any;
    try { json = text ? JSON.parse(text) : {}; } catch { json = { message: text }; }
    if (res.ok) {
      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        throw new GatewayError(res.status, 'bad_shape', undefined, `unexpected response from ${o.url}: ${parsed.error.issues[0]?.path.join('.')}`);
      }
      return parsed.data;
    }
    if (res.status === 401 && !reauthed) {
      reauthed = true;
      invalidateToken();
      continue;
    }
    if (isRetryable(res.status) && attempt < maxRetries) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || Math.min(1000 * 2 ** attempt, 16000);
      await deps.sleep(wait);
      continue;
    }
    throw new GatewayError(res.status, json.type ?? 'unknown', json.code, json.message ?? `HTTP ${res.status}`, json.request_id);
  }
}
