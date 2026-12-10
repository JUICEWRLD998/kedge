import type { Metadata } from 'next';
import { CATALOG } from '@/lib/credit/catalog';
import { PARAMS } from '@/lib/credit/params';
import { refusals } from '@/lib/credit/refusals';
import { sharedAnchor, type AnchorView } from '@/lib/price/service';
import { Panel, PageHead } from '@/components/app/ui';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'How it works' };
export const dynamic = 'force-dynamic';

const pct = (bps: number) => `${bps / 100}%`;
const usd = (micro: bigint) => `$${(Number(micro) / 1e6).toFixed(2)}`;

const PLAIN_STEPS = [
  {
    step: '01',
    title: 'Buy real US stocks & gold — without weekend price traps',
    body: 'Kedge lets you own digital shares of real companies and ETFs (like the S&P 500, Nvidia, Apple, and Gold) through True Markets. Normally, when Wall Street closes on Friday evening, crypto stock pools stop updating and can quote unfair prices. Before every purchase, Kedge checks live 24/7 futures markets and automatically pauses your buy if the pool is more than 1.5% overpriced.',
  },
  {
    step: '02',
    title: 'Get cash without selling your investments',
    body: 'Say you hold $2,000 of stocks and an urgent bill arrives on Saturday. Instead of selling your shares (giving up future gains or triggering taxes), you temporarily lock only the shares you choose as security and receive USDC cash in seconds. Your shares stay yours, and when you pay the loan back, every single share unlocks.',
  },
  {
    step: '03',
    title: 'Built-in protection if the stock market drops',
    body: 'Because stock prices move, Kedge only lets you borrow a safe fraction of your shares (for example, up to 35% on weekends for S&P 500, or 25% for faster-moving tech stocks like Nvidia). If prices fall sharply and your loan reaches the sale line, Kedge never panic-dumps your whole portfolio: it sells only the smallest slice needed to restore safety, refuses fire-sale prices, and alerts you beforehand on Telegram (@kedgesentinel_bot).',
  },
  {
    step: '04',
    title: 'Funded by USDC savers, controlled by your own key',
    body: 'Every loan comes from the Kedge Earn Pool, where USDC savers earn 85% of borrower interest backed by overcollateralized stocks. And on Live Wallet, your signing key is created inside your own browser — Kedge never sees or holds your private key, and borrowed cash can never be used to gamble on more stocks.',
  },
];

const REFUSALS = [
  { when: 'The perp has not updated for 120 s', r: refusals.anchorStale(300) },
  { when: 'The two perp feeds disagree by more than 25 bp', r: refusals.feedsDisagree(41) },
  { when: 'Primary price sources disagree by more than 50 bp', r: refusals.sourcesDisagree(80) },
  { when: 'More than the closed-market LTV limit', r: refusals.overLimitClosed(1_750_000_000n, 2_000_000_000n) },
  { when: 'More than the open-market LTV limit', r: refusals.overLimitOpen(2_500_000_000n, 2_800_000_000n) },
  { when: 'The best sale price is more than 1.5% under the anchor', r: refusals.fireSale('1.4', 312n) },
  { when: 'Trying to buy stocks with borrowed USDC', r: refusals.noLeverage(500_000_000n) },
  { when: 'A loan under the minimum', r: refusals.belowMin() },
  { when: 'The two-sided Earn Pool lacks available USDC', r: refusals.poolShort(120_000_000n) },
  { when: 'A buy quote exceeds the live perp anchor by more than 1.5%', r: refusals.buyPriceGuard('NVDAX', 415n) },
];

const NAMES: Record<string, string> = {
  perp: 'S&P 500 perp · True Markets',
  hyperliquid: 'S&P 500 perp · Hyperliquid',
  SPYX: 'SPYX · True Markets',
  SPYON: 'Ondo SPY · scaled to SPYX',
  'SPY-robinhood': 'Robinhood SPY · scaled to SPYX',
};
const isIndex = (n: string) => n === 'perp' || n === 'hyperliquid';
const fmt = (nanoStr: string, index: boolean) => (Number(BigInt(nanoStr)) / 1e9).toLocaleString('en-US', index ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { style: 'currency', currency: 'USD' });
const age = (s: number) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);

export default async function How() {
  let view: AnchorView | null = null;
  try { view = await sharedAnchor(); } catch { view = null; }
  const a = view?.anchor;
  const closed = view?.marketState !== 'open';
  const terms = [
    { k: 'Borrow limit, NYSE closed (SPYX)', v: pct(PARAMS.maxLtvClosedBps), d: 'Nights, weekends, holidays: prices move while Wall Street is closed, so limits stay conservative.' },
    { k: 'Borrow limit, NYSE open (SPYX)', v: pct(PARAMS.maxLtvOpenBps) },
    { k: 'Sale line (SPYX)', v: pct(PARAMS.liqLtvBps), d: 'If your debt reaches this share of your pledged stocks’ value, Kedge trims only enough shares to restore safety.' },
    { k: 'Target level after a trim', v: pct(PARAMS.targetLtvBps), d: 'Kedge sells only the slice needed to bring the loan back here — never dumping your whole position.' },
    { k: 'Interest (SPYX baseline)', v: `${pct(PARAMS.aprBps)} a year`, d: 'Simple interest, calculated by the second. No hidden origination fees or early repayment penalties.' },
    { k: 'Buy & sale price guard', v: pct(PARAMS.saleGuardBps), d: 'Blocks overpriced weekend buys (R13) and fire-sale liquidations (R5) more than 1.5% off fair value.' },
    { k: 'Smallest loan', v: usd(PARAMS.minLoanMicro) },
  ];

  return (
    <div className="max-w-[880px]">
      <PageHead
        title="How Kedge works"
        sub="A plain-English guide to owning stocks, borrowing without selling, and the exact rules enforced in code."
      />

      {/* Plain-English Layman Guide */}
      <div className="grid gap-3.5 sm:grid-cols-2">
        {PLAIN_STEPS.map(s => (
          <Panel key={s.step} className="p-5 sm:p-6">
            <span className="inline-flex h-6 items-center rounded-md bg-primary/10 px-2 font-mono text-xs font-semibold text-primary">Step {s.step}</span>
            <h2 className="mt-3 text-base font-semibold leading-snug">{s.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
          </Panel>
        ))}
      </div>

      {/* Simple Real-World Example */}
      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold">A quick real-world example</h2>
        <p className="mt-2 border-l-2 border-primary/60 pl-4 text-sm leading-relaxed text-muted-foreground">
          Suppose you own <strong className="text-foreground">$2,000 of S&amp;P 500 (SPYX)</strong> and need <strong className="text-foreground">$600</strong> on a Saturday night.
          Kedge lets you pledge your shares and borrow $600 right away at <strong className="text-foreground">9% a year</strong> — which costs about <strong className="text-foreground">$0.15 per day</strong> (around $4.50 for a full month, compared to $100+ on short-term loan apps).
          When you pay back $604.50 next month, all $2,000 of your shares (plus any market gains) unlock back to you.
        </p>
      </Panel>

      {/* Under the hood: exact code-driven risk tiers */}
      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold">Under the hood: multi-asset risk tiers</h2>
        <p className="mt-1 text-sm text-muted-foreground">Every number below is read directly from the live credit engine. Assets that move faster over weekends carry tighter borrowing limits to protect both borrowers and savers.</p>
        <div className="mt-4 overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[540px] text-sm">
            <thead className="bg-subtle/50 text-left text-xs text-muted-foreground">
              <tr><th className="px-3.5 py-2.5 font-medium">Asset</th><th className="px-3.5 py-2.5 font-medium">Tier</th><th className="px-3.5 py-2.5 text-right font-medium">Open / Closed LTV</th><th className="px-3.5 py-2.5 text-right font-medium">Sale Line</th><th className="px-3.5 py-2.5 text-right font-medium">APR</th></tr>
            </thead>
            <tbody className="divide-y">
              {CATALOG.map(c => (
                <tr key={c.symbol}>
                  <td className="px-3.5 py-2.5 font-medium">{c.symbol} <span className="font-normal text-muted-foreground">· {c.ticker}</span></td>
                  <td className="px-3.5 py-2.5 text-xs text-muted-foreground">{c.tierLabel}</td>
                  <td className="px-3.5 py-2.5 text-right tnum">{pct(c.risk.maxLtvOpenBps)} / {c.risk.maxLtvClosedBps > 0 ? pct(c.risk.maxLtvClosedBps) : 'Open only'}</td>
                  <td className="px-3.5 py-2.5 text-right tnum">{pct(c.risk.liqLtvBps)}</td>
                  <td className="px-3.5 py-2.5 text-right tnum">{pct(c.risk.aprBps)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold">How prices stay honest 24/7</h2>
        <div className="mt-3 grid gap-3 text-sm leading-relaxed text-muted-foreground">
          <p><strong className="text-foreground">When Wall Street is closed:</strong> Kedge uses the live 24/7 perpetual futures price scaled by the stock&apos;s exact closing ratio — never a stale token pool that stopped trading Friday.</p>
          <p><strong className="text-foreground">When Wall Street is open:</strong> Kedge uses the stock token&apos;s own fresh price, cross-checked by a 3-source quorum against perpetuals and secondary venues so a single glitching feed cannot distort prices.</p>
          <p>New loans and sales pause automatically if feeds go stale (&gt;{PARAMS.staleSeconds}s) or disagree beyond safe thresholds. Repaying your loan always stays open.</p>
        </div>
        <h3 className="mt-6 text-sm font-medium">Live price feeds right now · NYSE {closed ? 'closed' : 'open'}</h3>
        {view && a && a.ok ? (
          <div className="mt-3 overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-subtle/50 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-2.5 font-medium">Source</th><th className="px-4 py-2.5 text-right font-medium">Price</th><th className="px-4 py-2.5 text-right font-medium">Age</th><th className="px-4 py-2.5 font-medium">Role</th></tr></thead>
              <tbody className="divide-y">
                {view.inputs.map(i => {
                  const used = a.used.includes(i.name);
                  const skip = a.skipped.find(s => s.name === i.name);
                  const role = used ? 'Sets the price' : i.name === 'hyperliquid' ? 'Cross-check' : skip ? skip.why[0].toUpperCase() + skip.why.slice(1) : i.note !== 'ok' ? i.note : 'Not used';
                  return (
                    <tr key={i.name}>
                      <td className="px-4 py-2.5">{NAMES[i.name] ?? i.name}</td>
                      <td className="px-4 py-2.5 text-right tnum">{i.priceNano ? fmt(i.priceNano, isIndex(i.name)) : '—'}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground tnum">{i.ageS === null ? '—' : age(i.ageS)}</td>
                      <td className="px-4 py-2.5"><span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs', used ? 'bg-good-soft text-good' : 'bg-subtle text-muted-foreground')}>{role}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-warn">Pricing is paused right now while feeds settle. Repaying always works.</p>
        )}
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold">Core defaults (SPYX)</h2>
        <dl className="mt-3 divide-y">
          {terms.map(t => (
            <div key={t.k} className="flex items-start justify-between gap-6 py-3.5">
              <dt><span className="text-sm font-medium">{t.k}</span>{t.d && <span className="mt-0.5 block max-w-[52ch] text-xs leading-relaxed text-muted-foreground">{t.d}</span>}</dt>
              <dd className="shrink-0 text-sm font-medium tnum">{t.v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold">Safety rules Kedge enforces automatically</h2>
        <p className="mt-1 text-sm text-muted-foreground">Generated directly by the same engine functions the API runs.</p>
        <ol className="mt-4 grid gap-3">
          {REFUSALS.map(x => (
            <li key={x.when} className="grid grid-cols-[auto_1fr] gap-3 rounded-lg border bg-background/50 p-3.5">
              <span className="h-6 rounded-md bg-subtle px-2 font-mono text-xs leading-6">{x.r.code}</span>
              <span><span className="block text-xs text-muted-foreground">{x.when}</span><span className="mt-1 block text-sm">{x.r.message}</span></span>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
