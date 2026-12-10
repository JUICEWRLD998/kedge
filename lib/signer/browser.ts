'use client';
import { compressSpki, rawToDerLowS } from './der';

const DB_NAME = 'kedge-signer-v1';
const STORE = 'keys';
const KEY_ID = 'device-p256';
const SCHEME = 'SIGNATURE_SCHEME_TK_API_P256';

type StoredKey = { keyPair: CryptoKeyPair; pubHex: string; createdAt: string };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

async function idbGet(): Promise<StoredKey | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(KEY_ID);
    req.onsuccess = () => resolve((req.result as StoredKey | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Could not read device key'));
  });
}

async function idbPut(val: StoredKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not store device key'));
  });
}

export async function clearBrowserKey(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not clear device key'));
  });
}

/**
 * Get or generate a non-extractable P-256 ECDSA keypair stored strictly in the user's browser IndexedDB.
 * The private key can never be exported or read by JavaScript or the Kedge server.
 */
export async function getOrCreateBrowserKey(): Promise<{ pubHex: string; isNew: boolean }> {
  const existing = await idbGet();
  if (existing?.keyPair?.privateKey && existing.pubHex) {
    return { pubHex: existing.pubHex, isNew: false };
  }
  const keyPair = (await window.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    false, // non-extractable private key!
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const spki = new Uint8Array(await window.crypto.subtle.exportKey('spki', keyPair.publicKey));
  const pubHex = compressSpki(spki);
  await idbPut({ keyPair, pubHex, createdAt: new Date().toISOString() });
  return { pubHex, isNew: true };
}

export async function hasBrowserKey(): Promise<string | null> {
  try {
    const existing = await idbGet();
    return existing?.pubHex ?? null;
  } catch {
    return null;
  }
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Verify each unsigned Gateway payload against its SHA-256 digest, then sign locally with the
 * non-extractable WebCrypto P-256 key and format as a Turnkey base64url API stamp.
 */
export async function signOrderPayloads(payloads: { digest: string; payload: string }[]): Promise<string[]> {
  const stored = await idbGet();
  if (!stored?.keyPair?.privateKey || !stored.pubHex) {
    throw new Error('No browser signing key found. Recreate or reconnect your live wallet.');
  }
  const stamps: string[] = [];
  for (const p of payloads) {
    const actualDigest = await sha256Hex(p.payload);
    if (actualDigest !== p.digest.toLowerCase()) {
      throw new Error('Security check failed: payload digest mismatch. Refused to sign.');
    }
    const raw = new Uint8Array(
      await window.crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        stored.keyPair.privateKey,
        new TextEncoder().encode(p.payload),
      ),
    );
    const derHex = rawToDerLowS(raw);
    const stampJson = JSON.stringify({ publicKey: stored.pubHex, signature: derHex, scheme: SCHEME });
    stamps.push(toBase64Url(stampJson));
  }
  return stamps;
}
