import { hkdfSync } from 'node:crypto';
import { p256 } from '@noble/curves/nist.js';

export type DerivedKey = { privHex: string; pubHex: string };

/**
 * Server-side keys are derived, never stored: HKDF-SHA256(master secret, salt "kedge-v1", info = label).
 * The label names the wallet, so the book and each lien holder get independent keys. A scalar that is not valid for P-256
 * (probability about 2^-32) is re-derived with a counter.
 */
export function deriveKey(masterHex: string, label: string): DerivedKey {
  if (!/^[0-9a-f]{64}$/i.test(masterHex)) throw new Error('KEDGE_MASTER_SECRET must be 32 bytes of hex');
  for (let counter = 0; counter < 8; counter++) {
    const info = counter === 0 ? label : `${label}#${counter}`;
    const raw = Buffer.from(hkdfSync('sha256', Buffer.from(masterHex, 'hex'), 'kedge-v1', info, 32));
    if (p256.utils.isValidSecretKey(raw)) {
      return { privHex: raw.toString('hex'), pubHex: Buffer.from(p256.getPublicKey(raw, true)).toString('hex') };
    }
  }
  throw new Error('could not derive a valid key');
}

export const bookKey = (master: string) => deriveKey(master, 'kedge/book');
export const lienKey = (master: string, loanId: string) => deriveKey(master, `kedge/lien/${loanId}`);
/** The signing key of an invited tester's wallet. Kedge signs the sale for it, so it holds this key (custody; the Rules page says so). */
export const pilotKey = (master: string, borrowerId: string) => deriveKey(master, `kedge/pilot/${borrowerId}`);
