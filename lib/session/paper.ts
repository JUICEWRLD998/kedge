import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

/** The paper account id lives in a signed httpOnly cookie. No email, no password: the cookie is the account. */
export const PAPER_COOKIE = 'kedge_paper';
const key = () => {
  const m = process.env.KEDGE_MASTER_SECRET;
  if (!m || m.length < 32) throw new Error('KEDGE_MASTER_SECRET is not set');
  return Buffer.from(hkdfSync('sha256', Buffer.from(m, 'hex'), 'kedge-v1', 'kedge/paper-session', 32));
};
const mac = (id: string) => createHmac('sha256', key()).update(id).digest('base64url');

export const signAccount = (id: string) => `${id}.${mac(id)}`;

export function verifyCookie(value: string | undefined): string | null {
  if (!value) return null;
  const i = value.lastIndexOf('.');
  if (i < 1) return null;
  const id = value.slice(0, i);
  const given = Buffer.from(value.slice(i + 1));
  const want = Buffer.from(mac(id));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  return /^[0-9a-f-]{36}$/.test(id) ? id : null;
}

export function accountIdFrom(req: Request): string | null {
  const c = (req.headers.get('cookie') ?? '').split(/;\s*/).find(x => x.startsWith(PAPER_COOKIE + '='));
  try { return verifyCookie(c?.slice(PAPER_COOKIE.length + 1)); } catch { return null; }
}

export const setCookieHeader = (req: Request, id: string) =>
  `${PAPER_COOKIE}=${signAccount(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${new URL(req.url).protocol === 'https:' ? '; Secure' : ''}`;
