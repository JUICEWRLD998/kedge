import { createHmac, timingSafeEqual } from 'node:crypto';
import { isOperator } from '@/lib/engine/auth';

/**
 * A pilot tester's session: a cookie holding their borrower id and an HMAC of it under the master secret.
 * Only the server can make one, so the id alone (which is public on loan pages) grants nothing.
 */
export const PILOT_COOKIE = 'kedge_pilot';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const pilotToken = (master: string, borrowerId: string) =>
  `${borrowerId}.${createHmac('sha256', Buffer.from(master, 'hex')).update(`kedge-pilot:${borrowerId}`).digest('hex')}`;

/** The borrower id a cookie value proves, or null. Fails closed when the secret is missing. */
export function pilotBorrowerId(value: string | undefined, master = process.env.KEDGE_MASTER_SECRET): string | null {
  if (!value || !master || !/^[0-9a-f]{64}$/i.test(master)) return null;
  const id = value.split('.')[0];
  if (!UUID.test(id)) return null;
  const want = Buffer.from(pilotToken(master, id));
  const got = Buffer.from(value);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

export function pilotFromRequest(req: Request): string | null {
  const c = (req.headers.get('cookie') ?? '').split(/;\s*/).find(x => x.startsWith(PILOT_COOKIE + '='));
  return pilotBorrowerId(c?.slice(PILOT_COOKIE.length + 1));
}

/** The operator may act for any wallet; a pilot tester only for their own. */
export const mayActFor = (req: Request, borrowerId: string) => isOperator(req) || pilotFromRequest(req) === borrowerId;

export function pilotSetCookie(borrowerId: string, secure: boolean, master = process.env.KEDGE_MASTER_SECRET ?? ''): string {
  return `${PILOT_COOKIE}=${pilotToken(master, borrowerId)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${secure ? '; Secure' : ''}`;
}
