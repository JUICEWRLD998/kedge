'use client';
import { useCallback, useEffect, useState } from 'react';
import { Copy, Check, ExternalLink, KeyRound, RefreshCw, ShieldCheck, ArrowUpRight, ArrowDownLeft, LogOut, Briefcase } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ds/button';
import { Skeleton } from '@/components/ds/skeleton';
import { cn } from '@/lib/utils';
import { CATALOG } from '@/lib/credit/catalog';
import { getOrCreateBrowserKey, hasBrowserKey, signOrderPayloads } from '@/lib/signer/browser';
import { micro, nano, usd, usdFloor } from '@/lib/app/fmt';
import { Panel, PageHead, Notice } from './ui';

type LiveHolding = {
  symbol: string;
  name: string;
  tierLabel: string;
  creditEligible: boolean;
  available: string;
  total: string;
  decimals: number;
  priceNano: string | null;
  valueMicro: string;
  maxLtvBps: number;
  borrowPowerMicro: string;
};

type LiveWalletData = {
  connected: true;
  wallet: {
    id: string;
    tmUserId: string;
    solanaAddress: string;
    signerPublicKey: string;
    signerKind: string;
    liveAllowed: boolean;
    createdAt: string;
  };
  usdcAvailable: string;
  holdings: LiveHolding[];
  balanceError: string | null;
};

type Receipt = {
  orderId: string;
  status: string;
  txHash: string | null;
  explorerUrl: string | null;
  executedVwap: string | null;
  fee: string | null;
  symbol: string;
  side: 'buy' | 'sell';
  qty: string;
};

export function LiveWallet() {
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<LiveWalletData | null>(null);
  const [localPub, setLocalPub] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

  // Trade state
  const [symbol, setSymbol] = useState('SPYX');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [qty, setQty] = useState('5.00');
  const [tradeStep, setTradeStep] = useState<string | null>(null);
  const [tradeErr, setTradeErr] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  // Ramp state
  const [rampAmt, setRampAmt] = useState('25');
  const [rampBusy, setRampBusy] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    try {
      const [pub, res] = await Promise.all([
        hasBrowserKey(),
        fetch('/api/live/wallet', { cache: 'no-store' }),
      ]);
      setLocalPub(pub);
      if (res.ok) {
        setWallet(await res.json());
      } else {
        setWallet(null);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const createOrConnect = async () => {
    setCreating(true);
    try {
      const { pubHex } = await getOrCreateBrowserKey();
      setLocalPub(pubHex);
      const r = await fetch('/api/live/wallet', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ signerPublicKey: pubHex }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) {
        toast.error(j.message ?? 'Could not create Live Wallet.');
        return;
      }
      toast.success(j.reconnected ? 'Live Wallet reconnected' : 'Real Solana wallet created on True Markets Gateway');
      await load(true);
    } catch (e: any) {
      toast.error(String(e?.message ?? 'Browser signing key creation failed.'));
    } finally {
      setCreating(false);
    }
  };

  const disconnect = async () => {
    await fetch('/api/live/wallet', { method: 'DELETE' });
    setWallet(null);
    toast.info('Live wallet session disconnected. Your device key stays in this browser.');
  };

  const copyAddr = () => {
    if (!wallet) return;
    navigator.clipboard.writeText(wallet.wallet.solanaAddress);
    setCopied(true);
    toast.success('Solana address copied');
    setTimeout(() => setCopied(false), 1800);
  };

  const launchRamp = async (direction: 'onramp' | 'offramp', provider: 'coinbase' | 'paypal') => {
    const key = `${direction}-${provider}`;
    setRampBusy(key);
    try {
      const r = await fetch('/api/ramps', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ direction, provider, amount: Number(rampAmt || 25).toFixed(2) }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) { toast.error(j.message ?? 'Ramp failed'); return; }
      if (j.redirectUrl) {
        toast.success(`Live ${provider} ${direction} ready`, {
          description: j.note,
          action: { label: 'Open checkout', onClick: () => window.open(String(j.redirectUrl), '_blank', 'noopener') },
        });
        window.open(String(j.redirectUrl), '_blank', 'noopener');
      } else {
        toast.info(j.note ?? 'Ramp preview returned no URL.');
      }
    } finally {
      setRampBusy(null);
    }
  };

  const executeLiveTrade = async () => {
    setTradeErr(null);
    setReceipt(null);
    const val = Number(qty);
    if (!Number.isFinite(val) || val <= 0) { setTradeErr('Enter a positive amount.'); return; }
    try {
      setTradeStep('Preparing order & checking Anchored Price Guard…');
      const prepRes = await fetch('/api/live/order/prepare', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ symbol, side, qty: side === 'buy' ? val.toFixed(2) : val.toFixed(8) }),
      });
      const prep = await prepRes.json();
      if (!prepRes.ok || !prep.ok) {
        setTradeErr(prep.message ?? 'Order refused.');
        setTradeStep(null);
        return;
      }

      setTradeStep('Verifying SHA-256 digests & signing with your non-extractable browser key…');
      const signatures = await signOrderPayloads(prep.payloads);

      setTradeStep('Submitting signed transaction to Solana mainnet via True Markets Gateway…');
      const execRes = await fetch('/api/live/order/execute', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: prep.orderId, signatures }),
      });
      const exec = await execRes.json();
      setTradeStep(null);
      if (!execRes.ok || !exec.ok) {
        setTradeErr(exec.message ?? 'Execution failed.');
        return;
      }
      setReceipt({ ...exec, symbol, side, qty });
      toast.success(`Real ${side} settled on Solana`, { description: `${symbol} · status: ${exec.status}` });
      await load(true);
    } catch (e: any) {
      setTradeStep(null);
      setTradeErr(String(e?.message ?? 'Live trade failed.'));
    }
  };

  if (loading) {
    return (
      <div aria-busy className="grid gap-4">
        <Skeleton className="h-12 w-60" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (!wallet) {
    return (
      <div className="grid gap-5">
        <PageHead
          title="Live Wallet"
          sub="Create a real non-custodial Solana wallet on True Markets Gateway, buy real tokenized US stocks with Anchored Price Protection, and keep full control of your keys."
        />
        <Panel className="p-6 sm:p-8">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl border bg-primary/10 text-primary">
              <KeyRound className="size-5" />
            </div>
            <div className="max-w-[60ch]">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold">Real non-custodial Solana wallet</h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-good/15 px-2.5 py-0.5 text-2xs font-medium text-good">
                  <span className="size-1.5 rounded-full bg-good" />Mainnet live
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Kedge generates a hardware-isolated, <strong>non-extractable P-256 key</strong> inside your browser (WebCrypto + IndexedDB) and registers a real Solana wallet via True Markets Gateway. The private key never touches our servers, gas is sponsored by True Markets, and every trade is verified before your browser signs it.
              </p>
              <ul className="mt-4 grid gap-2 text-sm text-muted-foreground">
                <li className="flex items-center gap-2"><ShieldCheck className="size-4 text-good" />Non-custodial: only your browser key can authorize trades</li>
                <li className="flex items-center gap-2"><ShieldCheck className="size-4 text-good" />Buy real SPYX, NVDAX, AAPLX, GLDX, TSLAX &amp; more with Rule R13 price guard</li>
                <li className="flex items-center gap-2"><ShieldCheck className="size-4 text-good" />Fund with Solana USDC or live Coinbase / PayPal on-ramps</li>
              </ul>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={createOrConnect} disabled={creating} className="h-11 active:scale-[0.98]">
                  {creating ? 'Creating Solana wallet…' : localPub ? 'Reconnect Live Wallet' : 'Create Non-Custodial Wallet'}
                </Button>
                <span className="text-xs text-muted-foreground">No email or seed phrase required. Keep this browser profile to retain signing access.</span>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    );
  }

  const usdc = Number(wallet.usdcAvailable || '0');
  const totalHoldingsUsd = wallet.holdings.reduce((t, h) => t + micro(h.valueMicro), 0);
  const totalBorrowPower = wallet.holdings.reduce((t, h) => t + micro(h.borrowPowerMicro), 0);
  const keyMismatch = Boolean(localPub && localPub !== wallet.wallet.signerPublicKey);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHead
          title="Live Wallet"
          sub="Real Solana mainnet wallet via True Markets Gateway. You hold the non-extractable P-256 signing key."
        />
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => load(true)} disabled={refreshing}>
            <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />Refresh
          </Button>
          <Button variant="ghost" size="sm" onClick={disconnect}><LogOut className="size-3.5" />Disconnect</Button>
        </div>
      </div>

      {keyMismatch && <Notice tone="bad">The signing key in this browser does not match this wallet&apos;s registered public key. Orders cannot be signed from this profile.</Notice>}
      {wallet.balanceError && <Notice>{wallet.balanceError}</Notice>}

      {/* Top Wallet Summary */}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-good/15 px-2.5 py-0.5 text-xs font-medium text-good">
              <span className="size-1.5 rounded-full bg-good" />Live Solana Mainnet
            </span>
            <a href={`https://solscan.io/account/${wallet.wallet.solanaAddress}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              View on Solscan<ExternalLink className="size-3" />
            </a>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-2xs uppercase tracking-wider text-muted-foreground">Your Solana Deposit Address</p>
              <p className="mt-0.5 truncate font-mono text-xs sm:text-sm">{wallet.wallet.solanaAddress}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={copyAddr}>
              {copied ? <><Check className="size-3.5 text-good" />Copied</> : <><Copy className="size-3.5" />Copy</>}
            </Button>
          </div>
          <dl className="mt-5 grid grid-cols-3 gap-4 border-t pt-4">
            <div><dt className="text-xs text-muted-foreground">Real USDC</dt><dd className="mt-1 text-lg font-semibold tnum">{usd(usdc)}</dd><dd className="text-2xs text-muted-foreground">Gas sponsored</dd></div>
            <div><dt className="text-xs text-muted-foreground">Real Stocks</dt><dd className="mt-1 text-lg font-semibold tnum">{usdFloor(totalHoldingsUsd)}</dd><dd className="text-2xs text-muted-foreground">{wallet.holdings.length} asset{wallet.holdings.length === 1 ? '' : 's'}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Credit Capacity</dt><dd className="mt-1 text-lg font-semibold text-primary tnum">{usdFloor(totalBorrowPower)}</dd><dd className="text-2xs text-muted-foreground">Live LTV tiers</dd></div>
          </dl>
        </Panel>

        <Panel className="p-5 sm:p-6">
          <h2 className="text-base font-medium">Fund or cash out (Live Ramps)</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Send Solana USDC directly to your address, or open a live True Markets fiat ramp session tied to your own wallet.
          </p>
          <div className="mt-4 flex items-baseline gap-1.5 border-b pb-2">
            <span className="text-lg font-semibold text-muted-foreground">$</span>
            <input inputMode="decimal" value={rampAmt} onChange={e => setRampAmt(e.target.value.replace(/[^0-9.]/g, ''))}
              className="w-full bg-transparent text-xl font-semibold outline-none tnum" aria-label="Ramp dollar amount" />
            <span className="text-xs text-muted-foreground">USD</span>
          </div>
          <div className="mt-4 grid gap-2">
            <Button size="sm" onClick={() => launchRamp('onramp', 'coinbase')} disabled={!!rampBusy} className="justify-between">
              <span className="flex items-center gap-1.5"><ArrowDownLeft className="size-3.5" />Buy USDC via Coinbase</span>
              <ArrowUpRight className="size-3.5" />
            </Button>
            <Button size="sm" variant="secondary" onClick={() => launchRamp('onramp', 'paypal')} disabled={!!rampBusy} className="justify-between">
              <span className="flex items-center gap-1.5"><ArrowDownLeft className="size-3.5" />Buy USDC via PayPal</span>
              <ArrowUpRight className="size-3.5" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => launchRamp('offramp', 'paypal')} disabled={!!rampBusy} className="justify-between">
              <span className="flex items-center gap-1.5"><ArrowUpRight className="size-3.5" />Cash out USDC to PayPal</span>
              <ArrowUpRight className="size-3.5" />
            </Button>
          </div>
        </Panel>
      </div>

      {/* Real Mainnet Trading Ticket + Real Holdings */}
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1.2fr]">
        <Panel className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-medium">Trade Real Shares (Mainnet)</h2>
            <span className="inline-flex items-center gap-1 text-xs text-good"><ShieldCheck className="size-3.5" />R13 Guard active</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Orders execute on Solana via True Markets Gateway and are signed locally by your browser P-256 key. Minimum DeFi buy ~$1.50.</p>

          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg bg-subtle p-1">
            {(['buy', 'sell'] as const).map(s => (
              <button key={s} onClick={() => { setSide(s); setTradeErr(null); }}
                className={cn('h-8 rounded-md text-xs font-medium capitalize transition-colors', side === s ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground')}>
                {s}
              </button>
            ))}
          </div>

          <div className="mt-4">
            <label htmlFor="live-sym" className="text-xs text-muted-foreground">Asset</label>
            <select id="live-sym" value={symbol} onChange={e => setSymbol(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-primary">
              {CATALOG.map(a => (
                <option key={a.symbol} value={a.symbol}>{a.symbol} — {a.name} ({a.tierLabel})</option>
              ))}
            </select>
          </div>

          <div className="mt-4">
            <label htmlFor="live-qty" className="text-xs text-muted-foreground">{side === 'buy' ? 'Amount (USDC)' : `Shares (${symbol})`}</label>
            <div className="mt-1 flex items-baseline gap-1.5 border-b pb-2 focus-within:border-primary/60">
              {side === 'buy' && <span className="text-xl font-semibold text-muted-foreground">$</span>}
              <input id="live-qty" inputMode="decimal" value={qty} onChange={e => { setTradeErr(null); setQty(e.target.value.replace(/[^0-9.]/g, '')); }}
                placeholder="5.00" className="w-full bg-transparent text-2xl font-semibold outline-none tnum" />
            </div>
          </div>

          {tradeStep && <div className="mt-4"><Notice>{tradeStep}</Notice></div>}
          {tradeErr && <div className="mt-4"><Notice tone="bad">{tradeErr}</Notice></div>}
          {receipt && (
            <div className="mt-4 rounded-lg border border-good/40 bg-good/10 p-3 text-xs">
              <p className="font-medium text-good">Real Solana order {receipt.status}: {receipt.side.toUpperCase()} {receipt.symbol}</p>
              {receipt.executedVwap && <p className="mt-1 text-muted-foreground tnum">VWAP: ${Number(receipt.executedVwap).toFixed(4)}{receipt.fee ? ` · Fee: $${receipt.fee}` : ''}</p>}
              {receipt.explorerUrl && (
                <a href={receipt.explorerUrl} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 font-medium text-foreground underline">
                  Inspect transaction on Solscan<ExternalLink className="size-3" />
                </a>
              )}
            </div>
          )}

          <Button size="lg" className="mt-5 h-11 w-full active:scale-[0.98]" disabled={!!tradeStep || keyMismatch} onClick={executeLiveTrade}>
            {tradeStep ? 'Signing & Settling…' : `Sign & ${side === 'buy' ? 'Buy' : 'Sell'} Real ${symbol}`}
          </Button>
        </Panel>

        <Panel className="p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium">Real On-Chain Stock Holdings</h2>
            <span className="text-xs text-muted-foreground">Live Gateway balances</span>
          </div>
          {wallet.holdings.length ? (
            <div className="mt-3 divide-y">
              {wallet.holdings.map(h => (
                <div key={h.symbol} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{h.symbol}</span>
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-2xs text-muted-foreground">{h.tierLabel}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground tnum">{Number(h.available).toFixed(6)} available{h.priceNano ? ` · ${usd(nano(h.priceNano))}/sh` : ''}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium tnum">{usd(micro(h.valueMicro))}</p>
                    <p className="text-2xs text-primary tnum">{h.creditEligible ? `Borrow capacity: ${usdFloor(micro(h.borrowPowerMicro))} (${h.maxLtvBps / 100}%)` : 'Buy & hold only'}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-lg border border-dashed px-4 py-8 text-center">
              <Briefcase className="mx-auto size-5 text-muted-foreground" strokeWidth={1.75} />
              <p className="mt-2 text-sm font-medium">No real stocks held yet</p>
              <p className="mx-auto mt-1 max-w-[36ch] text-xs text-muted-foreground">
                Send Solana USDC (even $2) to your address above or fund via Coinbase/PayPal, then buy your first real share on the left.
              </p>
            </div>
          )}

          <div className="mt-5 rounded-lg border bg-raised/60 p-3.5 text-xs leading-relaxed text-muted-foreground">
            <strong className="text-foreground">Real-money lending status:</strong> Your real stocks stay 100% under your browser P-256 key. Real-money retail loan disbursement is allowlisted while lending licensing &amp; capital-pool onboarding complete; use the Paper Sandbox tabs to test full credit &amp; liquidation mechanics anytime.
          </div>
        </Panel>
      </div>
    </div>
  );
}
