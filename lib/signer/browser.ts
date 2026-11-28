'use client';
import { compressSpki, rawToDerLowS } from './der';

// The device key: a P-256 key made by the browser, non-extractable, kept in IndexedDB. The server never sees the private half.
const DB = 'kedge-signer';
const STORE = 'keys';
const ID = 'device';

const open = () =>
  new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
const idb = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await open();
  return new Promise<T>((res, rej) => {
    const r = f(d.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
};

export async function deviceKey(): Promise<{ key: CryptoKeyPair; publicKeyHex: string }> {
  let key = await idb<CryptoKeyPair | undefined>('readonly', s => s.get(ID));
  if (!key) {
    key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    await idb('readwrite', s => s.put(key, ID));
  }
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', key.publicKey));
  return { key, publicKeyHex: compressSpki(spki) };
}

/** Same stamp the server builds: sign the payload's exact UTF-8 bytes, DER low-S, wrapped and base64url (no padding). */
export async function stampInBrowser(payload: string): Promise<string> {
  const { key, publicKeyHex } = await deviceKey();
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(payload)));
  const stamp = JSON.stringify({ publicKey: publicKeyHex, signature: rawToDerLowS(raw), scheme: 'SIGNATURE_SCHEME_TK_API_P256' });
  return btoa(stamp).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
