export const SPYX_MINT = 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W';
export const DEFAULT_RPC = 'https://api.mainnet-beta.solana.com';

/** Looks like a Solana address (base58, 32 to 44 characters). It does not prove the address exists. */
export const isSolanaAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

export type Balance = { ok: true; units: bigint } | { ok: false; message: string };

/**
 * Read-only: the SPYX the address holds, in 1e-8 units, summed over its token accounts. Uses a public RPC.
 * No keys and no signing. A dead or slow RPC returns ok:false so the page can say so.
 */
export async function spyxBalance(owner: string, f: typeof fetch = fetch, rpc = process.env.SOLANA_RPC_URL || DEFAULT_RPC): Promise<Balance> {
  try {
    const r = await f(rpc, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { mint: SPYX_MINT }, { encoding: 'jsonParsed' }] }),
    });
    if (!r.ok) return { ok: false, message: 'The Solana network did not answer (HTTP ' + r.status + '). Try again.' };
    const j: any = await r.json();
    if (j.error) return { ok: false, message: 'That address was not accepted by the Solana network.' };
    const list: any[] = j?.result?.value ?? [];
    let units = 0n;
    for (const a of list) units += BigInt(a?.account?.data?.parsed?.info?.tokenAmount?.amount ?? '0');
    return { ok: true, units };
  } catch {
    return { ok: false, message: 'The Solana network did not answer. Try again in a moment.' };
  }
}
