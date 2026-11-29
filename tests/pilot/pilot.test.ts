import { describe, expect, it } from 'vitest';
import { pilotToken, pilotBorrowerId } from '@/lib/pilot/session';
import { validCode } from '@/lib/wallet/pilot';
import { pilotKey } from '@/lib/signer/server';

const MASTER = 'a'.repeat(64);
const ID = '11111111-2222-4333-8444-555555555555';

describe('pilot session cookie', () => {
  it('accepts the cookie the server made', () => {
    expect(pilotBorrowerId(pilotToken(MASTER, ID), MASTER)).toBe(ID);
  });
  it('rejects a cookie signed under another secret, or with another id', () => {
    expect(pilotBorrowerId(pilotToken('b'.repeat(64), ID), MASTER)).toBeNull();
    const other = '99999999-2222-4333-8444-555555555555';
    expect(pilotBorrowerId(`${other}.${pilotToken(MASTER, ID).split('.')[1]}`, MASTER)).toBeNull();
  });
  it('rejects the bare id, junk, empty and a missing secret', () => {
    expect(pilotBorrowerId(ID, MASTER)).toBeNull();
    expect(pilotBorrowerId('nope', MASTER)).toBeNull();
    expect(pilotBorrowerId(undefined, MASTER)).toBeNull();
    expect(pilotBorrowerId(pilotToken(MASTER, ID), '')).toBeNull();
  });
});

describe('invite codes', () => {
  const list = 'alpha-code-111, beta-code-2222';
  it('accepts a listed code and rejects others', () => {
    expect(validCode('alpha-code-111', list)).toBe(true);
    expect(validCode('beta-code-2222', list)).toBe(true);
    expect(validCode('alpha-code-112', list)).toBe(false);
    expect(validCode('', list)).toBe(false);
    expect(validCode(42, list)).toBe(false);
  });
  it('fails closed when no codes are set, and ignores codes under 12 characters', () => {
    expect(validCode('anything-long', '')).toBe(false);
    expect(validCode('short', 'short')).toBe(false);
    expect(validCode('abcdefgh', 'abcdefgh')).toBe(false); // 8 characters is too short to be a code
  });
});

describe('pilot wallet key', () => {
  it('is stable per wallet and different between wallets', () => {
    expect(pilotKey(MASTER, ID).pubHex).toBe(pilotKey(MASTER, ID).pubHex);
    expect(pilotKey(MASTER, ID).pubHex).not.toBe(pilotKey(MASTER, '99999999-2222-4333-8444-555555555555').pubHex);
    expect(pilotKey(MASTER, ID).pubHex).toMatch(/^0[23][0-9a-f]{64}$/);
  });
});
