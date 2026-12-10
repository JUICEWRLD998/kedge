import { CATALOG } from '@/lib/credit/catalog';

export const SPYX_MINT = 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W';
export const DEFAULT_RPC = 'https://api.mainnet-beta.solana.com';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

/** Looks like a Solana address (base58, 32 to 44 characters). It does not prove the address exists. */
export const isSolanaAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

export type Balance = { ok: true; units: bigint } | { ok: false; message: string };
export type MultiBalance = { ok: true; bySymbol: Record<string, bigint> } | { ok: false; message: string };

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

/**
 * Read-only multi-asset scan: fetches ALL SPL Token & Token-2022 accounts of `owner` in 2 parallel RPC calls
 * and sums balances across all 12 curated Kedge tokenized stock/ETF/gold mints.
 */
export async function catalogBalances(owner: string, f: typeof fetch = fetch, rpc = process.env.SOLANA_RPC_URL || DEFAULT_RPC): Promise<MultiBalance> {
  const mintToSym = new Map<string, string>();
  for (const a of CATALOG) if (a.solanaMint) mintToSym.set(a.solanaMint, a.symbol);

  const fetchProg = async (programId: string) => {
    const r = await f(rpc, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(9000),
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { programId }, { encoding: 'jsonParsed' }] }),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j: any = await r.json();
    if (j.error) throw new Error('RPC_ERROR');
    return (j?.result?.value ?? []) as any[];
  };

  try {
    const [spl, t22] = await Promise.all([fetchProg(TOKEN_PROGRAM), fetchProg(TOKEN_2022_PROGRAM)]);
    const bySymbol: Record<string, bigint> = {};
    for (const acc of [...spl, ...t22]) {
      const info = acc?.account?.data?.parsed?.info;
      const mint = String(info?.mint ?? '');
      const sym = mintToSym.get(mint);
      if (!sym) continue;
      const amt = BigInt(info?.tokenAmount?.amount ?? '0');
      if (amt > 0n) bySymbol[sym] = (bySymbol[sym] ?? 0n) + amt;
    }
    return { ok: true, bySymbol };
  } catch (e: any) {
    const msg = String(e?.message ?? '');
    if (msg === 'RPC_ERROR') return { ok: false, message: 'That address was not accepted by the Solana network.' };
    return { ok: false, message: 'The Solana network did not answer. Try again in a moment.' };
  }
}
