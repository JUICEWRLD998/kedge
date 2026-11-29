'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deviceKey } from '@/lib/signer/browser';
import { usd2, sharesText } from '@/lib/ui/format';
import type { WalletJson } from '@/lib/wallet/view';
import k from '@/components/ui/kit.module.css';
import s from './WalletCard.module.css';

const STORE = 'kedge.borrowerId';
type State =
  | { t: 'checking' }
  | { t: 'none' }
  | { t: 'creating' }
  | { t: 'ready'; w: WalletJson; refreshing: boolean }
  | { t: 'error'; message: string };

const shorten = (a: string) => (a.length > 16 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a);

/**
 * A real True Markets Gateway wallet. A visitor's key is made in their browser. An invited tester's key is held by Kedge,
 * so Kedge can sell for them at the sale line; the card says which, in plain words.
 */
export function WalletCard({ pilotId = null }: { pilotId?: string | null }) {
  const router = useRouter();
  const [st, setSt] = useState<State>({ t: 'checking' });
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (id: string, quiet: boolean) => {
    if (quiet) setSt(p => (p.t === 'ready' ? { ...p, refreshing: true } : p));
    try {
      const r = await fetch(`/api/wallet?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (r.status === 404) { localStorage.removeItem(STORE); setSt({ t: 'none' }); return; }
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'The wallet could not be read.');
      setSt({ t: 'ready', w: j as WalletJson, refreshing: false });
    } catch (e) {
      setSt(p => (p.t === 'ready' ? { ...p, refreshing: false } : { t: 'error', message: (e as Error).message }));
    }
  }, []);

  useEffect(() => {
    const id = pilotId ?? localStorage.getItem(STORE);
    if (id) void load(id, false); else setSt({ t: 'none' });
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [load, pilotId]);

  async function create() {
    setSt({ t: 'creating' });
    try {
      const { publicKeyHex } = await deviceKey();
      const r = await fetch('/api/wallet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ signerPublicKey: publicKeyHex }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'The wallet could not be created.');
      localStorage.setItem(STORE, j.borrowerId);
      await load(j.borrowerId, false);
    } catch (e) {
      setSt({ t: 'error', message: (e as Error).message });
    }
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (joining || !code.trim()) return;
    setJoining(true);
    setCodeError(null);
    try {
      const r = await fetch('/api/wallet/pilot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code.trim() }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'The code was not accepted.');
      localStorage.setItem(STORE, j.borrowerId);
      router.refresh(); // the page now renders in live mode for this wallet
    } catch (err) {
      setCodeError((err as Error).message);
      setJoining(false);
    }
  }

  async function copy(addr: string) {
    try { await navigator.clipboard.writeText(addr); setCopied(true); } catch { return; }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }

  const inviteForm = (
    <form className={s.invite} onSubmit={join}>
      <label className={k.statLabel} htmlFor="invite">Invited to the live pilot?</label>
      <div className={s.inviteRow}>
        <div className={k.field}>
          <input id="invite" autoComplete="off" spellCheck={false} placeholder="Invite code" value={code} onChange={e => { setCode(e.target.value); setCodeError(null); }} />
        </div>
        <button type="submit" className={`${k.btn} ${k.secondary}`} disabled={joining || !code.trim()} data-busy={joining ? '' : undefined}>{joining ? 'Joining…' : 'Join'}</button>
      </div>
      <p className={s.muted}>A pilot wallet can take a small live loan. Kedge holds its signing key, so it can sell for you at the sale line.</p>
      {codeError ? <div className={`${k.alert} ${s.alert}`} role="alert"><span>{codeError}</span></div> : null}
    </form>
  );

  return (
    <section className={`${k.card} ${s.card}`} aria-labelledby="wallet-title">
      <div className={k.cardHead}>
        <h2 id="wallet-title" className={k.cardTitle}>Your wallet</h2>
        <span className={k.cardMeta}>True Markets Gateway · Solana</span>
      </div>

      {st.t === 'checking' ? <div className={k.cardBody}><p className={s.muted}>Looking for your wallet…</p></div> : null}

      {st.t === 'none' || st.t === 'creating' || st.t === 'error' ? (
        <div className={k.cardBody}>
          <p className={s.lead}>Create a real True Markets wallet in one click. Its signing key is made in this browser and never leaves it.</p>
          <div className={s.actions}>
            <button type="button" className={`${k.btn} ${k.primary}`} data-busy={st.t === 'creating' ? '' : undefined} disabled={st.t === 'creating'} onClick={create}>
              {st.t === 'creating' ? 'Creating your wallet…' : 'Create your wallet'}
            </button>
            <span className={s.muted}>Free. No sign-up.</span>
          </div>
          {st.t === 'error' ? <div className={`${k.alert} ${s.alert}`} role="alert"><span>{st.message}</span></div> : null}

          {inviteForm}
        </div>
      ) : null}

      {st.t === 'ready' ? (
        <>
          <div className={k.cardBody}>
            <div className={s.addrRow}>
              <div className={s.addrText}>
                <p className={k.statLabel}>Solana address</p>
                <p className={`${s.addr} mono`} title={st.w.solanaAddress}>{shorten(st.w.solanaAddress)}</p>
              </div>
              <button type="button" className={`${k.btn} ${k.secondary} ${k.sm}`} onClick={() => copy(st.w.solanaAddress)} aria-label="Copy the full address">
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <dl className={`${k.kv} ${s.balances}`}>
              <div className={k.kvRow}>
                <dt>SPYX</dt>
                <dd className="num">{st.w.balancesKnown ? sharesText(BigInt(st.w.spyxUnits)) : '—'}</dd>
              </div>
              <div className={k.kvRow}>
                <dt>USDC</dt>
                <dd className="num">{st.w.balancesKnown ? usd2(BigInt(st.w.usdcMicro)) : '—'}</dd>
              </div>
            </dl>
            {!st.w.balancesKnown ? <p className={s.muted}>True Markets did not answer, so the balances are unknown. Refresh in a moment.</p> : null}
            <p className={s.status} data-on={st.w.liveAllowed ? '' : undefined}>
              {st.w.liveAllowed
                ? 'Live loans are on for this wallet, up to $1.00 while the pilot runs. The loan is a ledger entry, so no cash is sent. Kedge sells your shares on True Markets only if the loan reaches the sale line.'
                : 'Live loans are limited to invited wallets while this is judged. Everything up to the signature runs for you.'}
            </p>
            <p className={s.steps}>
              <b>To fund it:</b> send SPYX on Solana to the address above, then press Refresh. It appears once True Markets has credited it.
            </p>
            {st.w.custody === 'device' ? inviteForm : null}
          </div>
          <div className={`${k.cardFoot} ${s.foot}`}>
            <span>
              {st.w.custody === 'server'
                ? 'Kedge holds this wallet’s signing key while the pilot runs. Send only an amount you can afford to lose.'
                : 'The key lives in this browser only. Clearing site data loses access, so treat this as a test wallet and send nothing you cannot lose.'}
            </span>
            <button type="button" className={`${k.btn} ${k.ghost} ${k.sm}`} disabled={st.refreshing} onClick={() => load(st.w.borrowerId, true)}>
              {st.refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
