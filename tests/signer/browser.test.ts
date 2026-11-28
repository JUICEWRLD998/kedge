import { describe, it, expect } from 'vitest';
import { webcrypto } from 'node:crypto';
import { compressSpki, rawToDerLowS } from '@/lib/signer/der';
import { verifyStamp } from '@/lib/signer/stamp';

// Node's WebCrypto is the same ECDSA the browser uses, so this exercises the real conversion path.
const subtle = webcrypto.subtle;
const gen = async () => (await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
const stampFrom = (pubHex: string, derHex: string) =>
  Buffer.from(JSON.stringify({ publicKey: pubHex, signature: derHex, scheme: 'SIGNATURE_SCHEME_TK_API_P256' })).toString('base64url');

describe('browser signer conversion', () => {
  it('a WebCrypto signature, converted, verifies with the server verifier (50 random keys and payloads)', async () => {
    for (let i = 0; i < 50; i++) {
      const key = await gen();
      const pub = compressSpki(new Uint8Array(await subtle.exportKey('spki', key.publicKey)));
      const payload = `{"n":${i},"x":"${'ab'.repeat(i + 1)}"}`;
      const raw = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(payload)));
      expect(verifyStamp(stampFrom(pub, rawToDerLowS(raw)), payload)).toBe(true);
    }
  });
  it('the compressed key is 33 bytes with prefix 02 or 03', async () => {
    const key = await gen();
    expect(compressSpki(new Uint8Array(await subtle.exportKey('spki', key.publicKey)))).toMatch(/^0[23][0-9a-f]{64}$/);
  });
  it('a high-S signature is flipped to low-S', () => {
    const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
    const hexTo = (v: bigint) => v.toString(16).padStart(64, '0');
    const raw = Uint8Array.from(Buffer.from(hexTo(7n) + hexTo(N - 5n), 'hex'));
    expect(rawToDerLowS(raw)).toBe('3006020107020105'); // r = 7, s was N-5 and became 5
  });
  it('rejects a signature that is not 64 bytes and a key that is not P-256 SPKI', () => {
    expect(() => rawToDerLowS(new Uint8Array(63))).toThrow();
    expect(() => compressSpki(new Uint8Array(91))).toThrow();
  });
});
