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

// Every refusal, rendered by the production function with example inputs.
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
    { k: 'Borrow limit, NYSE closed', v: pct(PARAMS.maxLtvClosedBps), d: 'Nights, weekends, holidays: prices move with no stock market to check them.' },
    { k: 'Borrow limit, NYSE open', v: pct(PARAMS.maxLtvOpenBps) },
    { k: 'Sale line', v: pct(PARAMS.liqLtvBps), d: 'If debt reaches this share of the shares’ value, Kedge sells some of them.' },
    { k: 'After a sale', v: pct(PARAMS.targetLtvBps), d: 'Kedge sells only enough to bring the loan back here.' },
    { k: 'Interest', v: `${pct(PARAMS.aprBps)} a year`, d: 'Simple, by the second, rounded up to the next millionth of a dollar.' },
    { k: 'Sale price guard', v: pct(PARAMS.saleGuardBps), d: 'No sale more than this far under the anchor price.' },
    { k: 'Smallest loan', v: usd(PARAMS.minLoanMicro) },
  ];
  return (
    <div className="max-w-[880px]">
      <PageHead title="How it works" sub="The numbers below are printed from the code the loans run on, not copied by hand." />

      <Panel className="p-5 sm:p-6">
        <h2 className="text-base font-medium">Multi-asset risk tiers</h2>
        <p className="mt-1 text-sm text-muted-foreground">Printed directly from <code className="rounded bg-subtle px-1 py-0.5 text-xs">lib/credit/catalog.ts</code>. Higher weekend gap volatility carries tighter LTV limits.</p>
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
        <h2 className="text-base font-medium">Core engine defaults (SPYX)</h2>
        <dl className="mt-3 divide-y">
          {terms.map(t => (
            <div key={t.k} className="flex items-start justify-between gap-6 py-3.5">
              <dt><span className="text-base">{t.k}</span>{t.d && <span className="mt-0.5 block max-w-[52ch] text-sm text-muted-foreground">{t.d}</span>}</dt>
              <dd className="shrink-0 text-base font-medium tnum">{t.v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="text-base font-medium">How SPYX is priced</h2>
        <div className="mt-3 grid gap-3 text-base leading-relaxed text-muted-foreground">
          <p><span className="text-foreground">NYSE closed:</span> the S&amp;P 500 perpetual future, scaled by the SPYX ratio measured at the last close. Token pools are not used: their last trade can be a day old.</p>
          <p><span className="text-foreground">NYSE open:</span> SPYX&apos;s own fresh price. Other S&amp;P trackers are scaled to SPYX and used only as a cross-check.</p>
          <p>Lending and sales pause if the perp is older than {PARAMS.staleSeconds} s, if the two perp feeds are more than {PARAMS.perpCrossCheckBps} bp apart, or if fresh sources disagree by more than {PARAMS.sourceSpreadBps} bp. Repaying always works.</p>
        </div>
        <h3 className="mt-6 text-sm font-medium">Prices in use right now · NYSE {closed ? 'closed' : 'open'}</h3>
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
          <p className="mt-3 text-sm text-warn">Pricing is paused right now. Lending and sales wait; repaying still works.</p>
        )}
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="text-base font-medium">Your shares stay yours</h2>
        <p className="mt-3 border-l-2 border-primary/60 pl-4 text-base leading-relaxed text-muted-foreground">
          While a loan is open, pledged shares are held for it. Kedge moves them only one way: a sale at an anchored price when the loan reaches the sale line.
          The sale repays what you owe, interest first, and everything left is yours.
        </p>
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6">
        <h2 className="text-base font-medium">Every refusal, word for word</h2>
        <p className="mt-1 text-sm text-muted-foreground">Generated by the same functions the API calls. Numbers inside are examples.</p>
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
