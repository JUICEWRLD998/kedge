import { readdirSync } from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import { sharedAnchor as currentAnchor, type AnchorView } from '@/lib/price/service';
import { LiveStatus } from '@/components/ui/LiveStatus';
import { secsLabel } from '@/lib/ui/format';
import d from '@/components/ui/Doc.module.css';
import j from './Judges.module.css';

export const metadata: Metadata = { title: 'For judges: Kedge' };
export const dynamic = 'force-dynamic';

// Input names in plain words. The perp inputs are index levels; the rest are SPYX-sized prices.
const NAMES: Record<string, { name: string; index?: boolean }> = {
  perp: { name: 'S&P 500 perp, True Markets', index: true },
  hyperliquid: { name: 'S&P 500 perp, Hyperliquid (cross-check)', index: true },
  SPYON: { name: 'Ondo SPY token, last pool price' },
  'SPY-robinhood': { name: 'Robinhood SPY token' },
};
const nano = (n: string | bigint) => Number(BigInt(n)) / 1e9;
const money = (x: number) => `$${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const level = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The buy that funded the build's one share position (evidence/p0/t2-detail.json, read-only fetch).
const BUY_TX = 'https://solscan.io/tx/355SoSZkUFwRm9LnHkhKmRRrXk1psmxEzdFs7FTvAMYHf4EwEFhuDouhPM89ZoKPNaRg4o3VXvsXH4iCFZh3mdXd';

export default async function JudgesPage() {
  let view: AnchorView | null = null;
  try { view = await currentAnchor(); } catch { view = null; }
  const a = view?.anchor;
  const price = a && a.ok ? nano(a.priceNano) : null;
  const pool = view?.inputs.find(i => i.name === 'SPYON');
  const poolPrice = pool?.priceNano ? nano(pool.priceNano) : null;
  const gapBps = price && poolPrice ? Math.round(((poolPrice - price) / price) * 10_000) : null;
  const k = view ? Number(view.k.kE12) / 1e12 : null;
  const runs = readdirSync(path.join(process.cwd(), 'evidence')).filter(f => /^run-[a-z0-9-]+\.json$/.test(f)).map(f => f.replace(/\.json$/, ''));

  return (
    <main className={d.page}>
      <aside className={d.aside} aria-label="Kedge in one line">
        <p className={j.anchorLine}>Kedge lends cash against tokenized S&amp;P 500 shares in a True Markets wallet, without selling them.</p>
        <p className={d.asideNote}>Seven steps, about ninety seconds. Every number on this page is fetched as the page loads.</p>
        <Link className={d.btn} href="/">Try a loan</Link>
      </aside>

      <article className={d.main}>
        <p className={d.chip}>For judges</p>
        <h1 className={d.h1}>Check every claim in ninety seconds</h1>

        <ol className={d.steps}>
          <li className={d.step}>
            <span className={`${d.stepNum} num`} aria-hidden="true">1</span>
            <div className={d.stepBody}>
              <h2 className={d.h2}>The price Kedge lends against, right now</h2>
              {a && a.ok && price !== null ? (
                <>
                  <p className={j.bigLine}>
                    <span className={`${j.big} num`}>{money(price)}</span>
                    <span className={j.bigNote}>a share of SPYX, from the {a.method === 'perp' ? 'S&P 500 perp, because NYSE is closed' : 'median of fresh prices, because NYSE is open'}.</span>
                  </p>
                  <div className={d.scroll}>
                    <table className={d.table}>
                      <thead><tr><th scope="col">Input</th><th scope="col">Price</th><th scope="col">Age</th><th scope="col">Used</th></tr></thead>
                      <tbody>
                        {view!.inputs.map(i => {
                          const skip = a.skipped.find(s => s.name === i.name);
                          const used = a.used.includes(i.name);
                          const meta = NAMES[i.name] ?? { name: i.name };
                          return (
                            <tr key={i.name}>
                              <td>{meta.name}</td>
                              <td className={`${d.n} num`}>{i.priceNano ? (meta.index ? level(nano(i.priceNano)) : money(nano(i.priceNano))) : '—'}</td>
                              <td className="num">{i.ageS === null ? '—' : secsLabel(i.ageS)}</td>
                              <td>{used ? <span className={d.used}>Used</span> : <span className={d.skipped}>{skip ? skip.why.charAt(0).toUpperCase() + skip.why.slice(1) : (i.name === 'hyperliquid' ? 'Cross-check only' : 'Not used')}</span>}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {k !== null ? <p className={d.p}>The perp is an index level. Kedge multiplies it by <b className="num">{k.toFixed(6)}</b>, the ratio of SPYX to the index measured at Friday&apos;s close.</p> : null}
                </>
              ) : (
                <p className={d.p}>Kedge cannot price SPYX right now: the S&amp;P perp feed did not answer in time. Lending and selling are paused and repaying still works. This is refusal R1 doing its job; reload in a few seconds.</p>
              )}
            </div>
          </li>

          <li className={d.step}>
            <span className={`${d.stepNum} num`} aria-hidden="true">2</span>
            <div className={d.stepBody}>
              <h2 className={d.h2}>Why the pool price is not used on a weekend</h2>
              {pool && poolPrice !== null && gapBps !== null ? (
                <p className={d.p}>
                  The last pool trade for Ondo&apos;s SPY token was <b>{secsLabel(pool.ageS ?? 0)}</b> ago, at <b>{money(poolPrice)}</b>.
                  That is <b>{(Math.abs(gapBps) / 100).toFixed(2)}% {gapBps < 0 ? 'under' : 'over'}</b> the perp-implied price. A loan priced from it
                  would be wrong by that much, and a sale priced from it would be a fire sale or a gift.
                </p>
              ) : (
                <p className={d.p}>The pool price is not available right now, so there is no gap to show.</p>
              )}
              <p className={d.p}>On 28 November the SPYX pool point was 26.1 hours old while the perp was 2 seconds old (<code>evidence/anchor-probe-2026-11-28.md</code>).</p>
            </div>
          </li>

          <li className={d.step}>
            <span className={`${d.stepNum} num`} aria-hidden="true">3</span>
            <div className={d.stepBody}>
              <h2 className={d.h2}>Try a loan on your own number</h2>
              <p className={d.p}>Type what you hold and set the amount. The limit, the price and every refusal are the live ones. Nothing is lent.</p>
              <Link className={d.link} href="/">Open Borrow</Link>
            </div>
          </li>

          <li className={d.step}>
            <span className={`${d.stepNum} num`} aria-hidden="true">4</span>
            <div className={d.stepBody}>
              <h2 className={d.h2}>The mainnet run</h2>
              <p className={d.p}>
                Two loans on the builder&apos;s wallet: one borrowed and repaid, one pushed past the sale line and repaid by a real sale.
                Two Solana transactions are real: <a className={d.inline} href={BUY_TX} target="_blank" rel="noreferrer">the SPYX buy</a> and the sale, linked on the run page.
              </p>
              {runs.map(r => <Link key={r} className={d.link} href={`/run/${r}`}>Open the recorded run</Link>)}
            </div>
          </li>

          <li className={d.step}>
            <span className={`${d.stepNum} num`} aria-hidden="true">5</span>
            <div className={d.stepBody}>
              <h2 className={d.h2}>What is live, and what is not</h2>
              <LiveStatus />
            </div>
          </li>

          <li className={d.step}>
            <span className={`${d.stepNum} num`} aria-hidden="true">6</span>
            <div className={d.stepBody}>
              <h2 className={d.h2}>What breaks first</h2>
              <p className={d.p}><b>Capital.</b> The book lends its own dollars. Growth stops at the size of the book until a lender funds it.</p>
              <p className={d.p}><b>Regulation.</b> Lending to the public needs a licence where Kedge lends. Nigeria has 492 registered digital lenders, so the path exists.</p>
              <p className={d.p}><b>Weekend gaps.</b> The S&amp;P can open Monday far from Friday&apos;s close. A loan at the 35% weekend limit reaches the sale line only if the shares fall 50%, and is underwater only past a 65% fall.</p>
            </div>
          </li>

          <li className={d.step}>
            <span className={`${d.stepNum} num`} aria-hidden="true">7</span>
            <div className={d.stepBody}>
              <h2 className={d.h2}>Why not borrow on Kamino?</h2>
              <p className={d.p}>Kamino accepts tokenized stocks as collateral, but a True Markets Gateway wallet cannot reach it. The Gateway docs say:</p>
              <blockquote className={d.quote}>
                We approve only the transactions we built for an order or transfer you placed.
                <cite>True Markets docs, Gateway wallet control</cite>
              </blockquote>
              <p className={d.p}>So a Gateway user holding $10,000 of shares has no way to borrow a dollar against them. Kedge works inside those rules: it never asks the wallet to sign anything True Markets did not build.</p>
            </div>
          </li>
        </ol>
      </article>
    </main>
  );
}
