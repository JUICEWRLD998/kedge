import { timingSafeEqual } from 'node:crypto';

/** The engine and drill routes move real money, so they need the operator secret in x-kedge-operator. Fails closed when no secret is set. */
export function isOperator(req: Request, secret = process.env.OPERATOR_SECRET): boolean {
  if (!secret || secret.length < 16) return false;
  const given = req.headers.get('x-kedge-operator') ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
