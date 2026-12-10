import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

/** Signed httpOnly cookie for a user's real non-custodial True Markets Gateway wallet (borrowers.id). */
export const LIVE_COOKIE = 'kedge_live';

const key = () => {
  const m = process.env.KEDGE_MASTER_SECRET;
  if (!m || m.length < 32) throw new Error('KEDGE_MASTER_SECRET is not set');
  return Buffer.from(hkdfSync('sha256', Buffer.from(m, 'hex'), 'kedge-v1', 'kedge/live-wallet-session', 32));
};

const mac = (id: string) => createHmac('sha256', key()).update(id).digest('base64url');

export const signLiveId = (id: string) => `${id}.${mac(id)}`;

export function verifyLiveCookie(value: string | undefined): string | null {
  if (!value) return null;
  const i = value.lastIndexOf('.');
  if (i < 1) return null;
  const id = value.slice(0, i);
  const given = Buffer.from(value.slice(i + 1));
  const want = Buffer.from(mac(id));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  return /^[0-9a-f-]{36}$/.test(id) ? id : null;
}

export function liveBorrowerIdFrom(req: Request): string | null {
  const c = (req.headers.get('cookie') ?? '').split(/;\s*/).find(x => x.startsWith(LIVE_COOKIE + '='));
  try { return verifyLiveCookie(c?.slice(LIVE_COOKIE.length + 1)); } catch { return null; }
}

export const setLiveCookieHeader = (req: Request, id: string) =>
  `${LIVE_COOKIE}=${signLiveId(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;

export const clearLiveCookieHeader = (req: Request) =>
  `${LIVE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;
