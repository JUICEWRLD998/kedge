import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stampPayload, verifyStamp } from '@/lib/signer/stamp';
import { deriveKey, bookKey, lienKey } from '@/lib/signer/server';
import { verifyPreparedOrder } from '@/lib/signer/verify';
import { OrderCreate } from '@/lib/gateway/types';

const MASTER = 'ab'.repeat(32);
// The real create response from the 2026-11-28 $1.40 SPYX buy. Its payload is exactly what Turnkey asked us to sign.
const real = OrderCreate.parse(JSON.parse(readFileSync('evidence/p0/t2-create.json', 'utf8')));

describe('stamp', () => {
  const k = deriveKey(MASTER, 'test');
  const payload = real.payloads[0].payload;
  it('a stamp over the real production payload verifies', () => {
    const s = stampPayload(k.privHex, k.pubHex, payload);
    expect(verifyStamp(s, payload)).toBe(true);
  });
  it('is base64url JSON with the documented scheme and a compressed key', () => {
    const j = JSON.parse(Buffer.from(stampPayload(k.privHex, k.pubHex, payload), 'base64url').toString());
    expect(j.scheme).toBe('SIGNATURE_SCHEME_TK_API_P256');
    expect(j.publicKey).toMatch(/^0[23][0-9a-f]{64}$/);
    expect(j.signature).toMatch(/^30[0-9a-f]+$/); // DER sequence
  });
  it('one changed byte breaks the stamp', () => expect(verifyStamp(stampPayload(k.privHex, k.pubHex, payload), payload + ' ')).toBe(false));
  it('a stamp from a different key does not verify under the first key', () => {
    const other = deriveKey(MASTER, 'other');
    const j = JSON.parse(Buffer.from(stampPayload(other.privHex, other.pubHex, payload), 'base64url').toString());
    j.publicKey = k.pubHex;
    expect(verifyStamp(Buffer.from(JSON.stringify(j)).toString('base64url'), payload)).toBe(false);
  });
});

describe('derived keys', () => {
  it('are deterministic for the same master and label', () => expect(deriveKey(MASTER, 'x')).toEqual(deriveKey(MASTER, 'x')));
  it('differ per label and per master', () => {
    expect(deriveKey(MASTER, 'x').pubHex).not.toBe(deriveKey(MASTER, 'y').pubHex);
    expect(deriveKey(MASTER, 'x').pubHex).not.toBe(deriveKey('cd'.repeat(32), 'x').pubHex);
  });
  it('book and each lien holder are independent wallets', () => {
    expect(bookKey(MASTER).pubHex).not.toBe(lienKey(MASTER, 'loan-1').pubHex);
    expect(lienKey(MASTER, 'loan-1').pubHex).not.toBe(lienKey(MASTER, 'loan-2').pubHex);
  });
  it('rejects a master secret that is not 32 bytes of hex', () => expect(() => deriveKey('abc', 'x')).toThrow(/32 bytes/));
});

describe('verifyPreparedOrder (sign only what we asked for)', () => {
  it('the real buy passes: right quantity, real digest', () => expect(verifyPreparedOrder({ side: 'buy', qty: '1.40' }, real)).toEqual({ ok: true }));
  it('the real payload digest matches its text', () =>
    expect(createHash('sha256').update(real.payloads[0].payload, 'utf8').digest('hex')).toBe(real.payloads[0].digest));
  it('refuses when the quantity was changed', () => expect(verifyPreparedOrder({ side: 'buy', qty: '1.00' }, real)).toMatchObject({ ok: false }));
  it('refuses when a payload was tampered with', () => {
    const bad = { ...real, payloads: [{ ...real.payloads[0], payload: real.payloads[0].payload.replace('1', '9') }] };
    expect(verifyPreparedOrder({ side: 'buy', qty: '1.40' }, bad)).toMatchObject({ ok: false, reason: expect.stringContaining('digest') });
  });
  it('refuses an order with quote issues, an empty id, or the wrong status', () => {
    expect(verifyPreparedOrder({ side: 'buy', qty: '1.40' }, { ...real, quote: { ...real.quote!, issues: ['Insufficient balance'] } })).toMatchObject({ ok: false });
    expect(verifyPreparedOrder({ side: 'buy', qty: '1.40' }, { ...real, order_id: '' })).toMatchObject({ ok: false });
    expect(verifyPreparedOrder({ side: 'buy', qty: '1.40' }, { ...real, status: 'complete' })).toMatchObject({ ok: false });
  });
  it('refuses a sale priced more than the guard under the anchor', () => {
    const sale = { ...real, quote: { ...real.quote!, qty: '0.0019', qty_out: '1.30' } }; // $684 a share against a $736 anchor
    expect(verifyPreparedOrder({ side: 'sell', qty: '0.0019' }, sale, 736_000_000_000n)).toMatchObject({ ok: false, reason: expect.stringContaining('under the anchor') });
  });
  it('allows a sale at the measured 70 bp spread', () => {
    const sale = { ...real, quote: { ...real.quote!, qty: '0.0019', qty_out: '1.3884' } }; // about $730.7 a share
    expect(verifyPreparedOrder({ side: 'sell', qty: '0.0019' }, sale, 736_000_000_000n)).toEqual({ ok: true });
  });
});
