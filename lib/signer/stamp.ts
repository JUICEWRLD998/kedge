import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';

const SCHEME = 'SIGNATURE_SCHEME_TK_API_P256';
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

/**
 * Stamp one unsigned payload: ECDSA P-256 over SHA-256 of the payload's exact UTF-8 bytes (never re-serialized),
 * DER hex, wrapped as {publicKey, signature, scheme} and base64url without padding. Low-S, as Turnkey expects.
 * Proven against production on 2026-11-28: a stamp built this way executed a real SPYX buy.
 */
export function stampPayload(privHex: string, pubHex: string, payload: string): string {
  const sig = p256.sign(sha256(Buffer.from(payload, 'utf8')), Buffer.from(privHex, 'hex'), { prehash: false, lowS: true, format: 'der' });
  return Buffer.from(JSON.stringify({ publicKey: pubHex, signature: hex(sig), scheme: SCHEME })).toString('base64url');
}

/** Decode a stamp and check its signature against the payload. Used in tests and as a last check before sending. */
export function verifyStamp(stamp: string, payload: string): boolean {
  const s = JSON.parse(Buffer.from(stamp, 'base64url').toString('utf8'));
  if (s.scheme !== SCHEME) return false;
  return p256.verify(Buffer.from(s.signature, 'hex'), sha256(Buffer.from(payload, 'utf8')), Buffer.from(s.publicKey, 'hex'), { prehash: false, format: 'der' });
}
