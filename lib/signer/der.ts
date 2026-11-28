// Pure byte helpers for the browser signer. WebCrypto ECDSA returns raw r||s (64 bytes); Turnkey wants DER with low-S.
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n; // P-256 group order

const toBig = (b: Uint8Array) => b.reduce((a, x) => (a << 8n) | BigInt(x), 0n);
const derInt = (b: Uint8Array): number[] => {
  let i = 0;
  while (i < b.length - 1 && b[i] === 0) i++; // strip leading zeros
  const v = Array.from(b.slice(i));
  if (v[0] & 0x80) v.unshift(0); // keep it positive
  return [0x02, v.length, ...v];
};
const hex = (b: ArrayLike<number>) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');

/** raw r||s (64 bytes) to DER hex, replacing s with N - s when s is in the upper half (low-S). */
export function rawToDerLowS(raw: Uint8Array): string {
  if (raw.length !== 64) throw new Error('expected 64-byte r||s');
  const r = raw.slice(0, 32);
  let s = raw.slice(32);
  if (toBig(s) > N / 2n) {
    const low = N - toBig(s);
    s = Uint8Array.from(low.toString(16).padStart(64, '0').match(/../g)!.map(h => parseInt(h, 16)));
  }
  const body = [...derInt(r), ...derInt(s)];
  return hex([0x30, body.length, ...body]);
}

/** SPKI (91 bytes for P-256) to the 33-byte compressed point as hex: prefix 02/03 by the parity of y, then x. */
export function compressSpki(spki: Uint8Array): string {
  if (spki.length !== 91 || spki[26] !== 0x04) throw new Error('not an uncompressed P-256 SPKI');
  const x = spki.slice(27, 59);
  return hex([spki[90] & 1 ? 0x03 : 0x02, ...x]);
}
