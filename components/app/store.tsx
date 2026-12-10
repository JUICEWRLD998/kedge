'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AnchorJson, ApiResult, PaperState } from '@/lib/app/types';

type Status = 'loading' | 'none' | 'ready' | 'error';
type Store = {
  status: Status;
  data: PaperState | null;
  /** The live price when there is no account yet (onboarding still shows real numbers). */
  anchor: AnchorJson | null;
  readAt: number;
  refresh: () => Promise<void>;
  create: (startUsd: number, mode?: 'balanced' | 'cash' | 'spyx') => Promise<ApiResult>;
  borrow: (principal: string, shares?: string, symbol?: string) => Promise<ApiResult>;
  repay: (loanId: string, body: { amount?: string; all?: boolean }) => Promise<ApiResult>;
  addCollateral: (loanId: string, shares: string) => Promise<ApiResult>;
  trade: (body: { symbol: string; side: 'buy' | 'sell'; amount?: string; shares?: string; listingId?: string; bypassGuard?: boolean }) => Promise<ApiResult>;
  earn: (action: 'deposit' | 'withdraw', amount: string) => Promise<ApiResult>;
  ramp: (body: { direction: 'onramp' | 'offramp'; provider: 'coinbase' | 'paypal'; amount: string }) => Promise<ApiResult>;
};

const Ctx = createContext<Store | null>(null);
const POLL_MS = 10_000;

async function post(url: string, body: unknown): Promise<ApiResult> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok !== false) return { ok: true, ...j };
    return { ok: false, code: j.code, message: j.message ?? j.error ?? `Something went wrong (${r.status}).` };
  } catch {
    return { ok: false, message: 'You look offline. Nothing changed; try again.' };
  }
}

/** One poll for the whole app: every screen reads the same account snapshot, refreshed every 10 s while the tab is visible. */
export function PaperProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [data, setData] = useState<PaperState | null>(null);
  const [anchor, setAnchor] = useState<AnchorJson | null>(null);
  const [readAt, setReadAt] = useState(0);
  const inflight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(() => {
    inflight.current ??= (async () => {
      try {
        const r = await fetch('/api/paper/account', { cache: 'no-store' });
        if (r.status === 404) {
          setData(null); setStatus('none');
          const a = await fetch('/api/anchor', { cache: 'no-store' }).then(x => x.json()).catch(() => null);
          setAnchor(a); setReadAt(Date.now());
          return;
        }
        if (!r.ok) throw new Error(String(r.status));
        const j = (await r.json()) as PaperState;
        setData(j); setAnchor(j.anchor); setReadAt(Date.now()); setStatus('ready');
      } catch {
        setStatus(s => (s === 'ready' ? 'ready' : 'error'));
      } finally {
        inflight.current = null;
      }
    })();
    return inflight.current;
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
    const vis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [refresh]);

  const after = useCallback(async (p: Promise<ApiResult>) => { const r = await p; await refresh(); return r; }, [refresh]);

  const value = useMemo<Store>(() => ({
    status, data, anchor, readAt, refresh,
    create: (startUsd, mode) => after(post('/api/paper/account', mode ? { startUsd, mode } : { startUsd })),
    borrow: (principal, shares, symbol) => after(post('/api/paper/loans', { principal, ...(shares ? { shares } : {}), ...(symbol ? { symbol } : {}) })),
    repay: (id, body) => after(post(`/api/paper/loans/${id}/repay`, body)),
    addCollateral: (id, shares) => after(post(`/api/paper/loans/${id}/collateral`, { shares })),
    trade: body => after(post('/api/paper/trade', body)),
    earn: (action, amount) => after(post('/api/paper/earn', { action, amount })),
    ramp: body => post('/api/ramps', body),
  }), [status, data, anchor, readAt, refresh, after]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePaper() {
  const s = useContext(Ctx);
  if (!s) throw new Error('usePaper outside PaperProvider');
  return s;
}

/** A clock that ticks once a second, for live debt. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}
