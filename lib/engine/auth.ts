import { createHash, timingSafeEqual } from 'node:crypto';

const eq = (x: string, y: string) => {
  const a = Buffer.from(x);
  const b = Buffer.from(y);
  return a.length === b.length && timingSafeEqual(a, b);
};
const okSecret = (s: string | undefined): s is string => !!s && s.length >= 16;

/** The cookie holds a hash of the operator secret, never the secret itself. */
export const OPERATOR_COOKIE = 'kedge_op';
export const operatorToken = (secret: string) => createHash('sha256').update('kedge-operator:' + secret).digest('hex');

/** Is this cookie value the operator's? Fails closed when no secret is set. */
export function isOperatorToken(value: string | undefined, secret = process.env.OPERATOR_SECRET): boolean {
  if (!okSecret(secret) || !value) return false;
  return eq(value, operatorToken(secret));
}

/** The engine and drill routes move real money, so they need the operator secret in x-kedge-operator (or the operator cookie). Fails closed when no secret is set. */
export function isOperator(req: Request, secret = process.env.OPERATOR_SECRET): boolean {
  if (!okSecret(secret)) return false;
  const given = req.headers.get('x-kedge-operator') ?? '';
  if (given && eq(given, secret)) return true;
  const cookie = (req.headers.get('cookie') ?? '').split(/;\s*/).find(c => c.startsWith(OPERATOR_COOKIE + '='));
  return isOperatorToken(cookie?.slice(OPERATOR_COOKIE.length + 1), secret);
}
