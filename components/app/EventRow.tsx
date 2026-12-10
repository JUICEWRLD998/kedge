import { ArrowDownLeft, ArrowUpRight, Ban, Gavel, Layers, CheckCircle2, Unlock, TrendingUp, PiggyBank, ExternalLink } from 'lucide-react';
import type { PaperEvent } from '@/lib/app/types';
import { micro, nano, shares, usd, dateTime } from '@/lib/app/fmt';
import { cn } from '@/lib/utils';

const symOf = (e: PaperEvent) => String(e.detail?.symbol ?? 'SPYX');
const sh = (units: string | null, sym: string) => `${shares(units ?? '0').toFixed(4)} ${sym}`;

export function describe(e: PaperEvent): { title: string; sub: string; amount?: string; tone?: 'in' | 'out' | 'bad'; icon: typeof CheckCircle2 } {
  const d = e.detail ?? {};
  const sym = symOf(e);
  switch (e.kind) {
    case 'account_open':
      return {
        title: 'Paper account opened',
        sub: d.mode === 'cash' ? `${usd(micro(e.amountMicro))} USDC ready to invest` : d.mode === 'balanced' ? `Balanced starter portfolio ($${d.startUsd})` : `${sh(e.sharesUnits, sym)} at ${usd(nano(e.anchorNano))}`,
        icon: CheckCircle2,
      };
    case 'buy':
      return {
        title: `Bought ${sym}`,
        sub: `${sh(e.sharesUnits, sym)} at ${usd(nano(d.executionPriceNano))} · ${d.source === 'gateway-quote' ? 'live True Markets quote' : 'anchored estimate'}`,
        amount: `−${usd(micro(e.amountMicro))}`, tone: 'out', icon: TrendingUp,
      };
    case 'sell':
      return {
        title: `Sold ${sym}`,
        sub: `${sh(e.sharesUnits, sym)} at ${usd(nano(d.executionPriceNano))} · ${d.source === 'gateway-quote' ? 'live True Markets quote' : 'anchored estimate'}`,
        amount: `+${usd(micro(e.amountMicro))}`, tone: 'in', icon: TrendingUp,
      };
    case 'earn_deposit':
      return { title: 'Deposited to Earn Pool', sub: 'Funding overcollateralized stock loans', amount: `−${usd(micro(e.amountMicro))}`, tone: 'out', icon: PiggyBank };
    case 'earn_withdraw':
      return { title: 'Withdrew from Earn Pool', sub: 'Returned to cash balance', amount: `+${usd(micro(e.amountMicro))}`, tone: 'in', icon: PiggyBank };
    case 'offramp_preview':
      return { title: `Gateway ${d.direction === 'onramp' ? 'On-Ramp' : 'Off-Ramp'} session`, sub: `${String(d.provider ?? 'provider')} · live Gateway redirect`, amount: usd(micro(e.amountMicro)), icon: ExternalLink };
    case 'borrow':
      return { title: `Borrowed against ${sym}`, sub: `${sh(e.sharesUnits, sym)} pledged`, amount: `+${usd(micro(e.amountMicro))}`, tone: 'in', icon: ArrowDownLeft };
    case 'repay':
      return { title: 'Repaid', sub: `Interest ${usd(micro(d.interestMicro), 6)} · principal ${usd(micro(d.principalMicro))}`, amount: `−${usd(micro(e.amountMicro), 6)}`, tone: 'out', icon: ArrowUpRight };
    case 'add_collateral':
      return { title: `Added ${sym} collateral`, sub: `${sh(e.sharesUnits, sym)} pledged`, icon: Layers };
    case 'sale':
      return {
        title: 'Sold at the sale line',
        sub: `${sh(e.sharesUnits, sym)} at ${usd(nano(d.executionPriceNano))} · ${d.source === 'gateway-quote' ? 'priced by a live True Markets quote' : 'estimated price'}`,
        amount: usd(micro(e.amountMicro)), tone: 'bad', icon: Gavel,
      };
    case 'release':
      return { title: `${sym} released`, sub: `${sh(e.sharesUnits, sym)} back to you`, icon: Unlock };
    case 'refused':
      return { title: 'Refused', sub: String(d.message ?? ''), icon: Ban, tone: 'bad' };
  }
}

export function EventRow({ e, dense = false }: { e: PaperEvent; dense?: boolean }) {
  const x = describe(e);
  return (
    <li className={cn('flex items-start gap-3', dense ? 'py-2.5' : 'py-3.5')}>
      <span className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border bg-raised',
        x.tone === 'in' && 'text-good', x.tone === 'bad' && 'text-bad', !x.tone && 'text-muted-foreground', x.tone === 'out' && 'text-foreground')}>
        <x.icon className="size-3.5" strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium">{x.title}</p>
        <p className={cn('mt-0.5 text-sm text-muted-foreground', e.kind === 'refused' ? 'line-clamp-3' : 'truncate')}>{x.sub}</p>
      </div>
      <div className="shrink-0 text-right">
        {x.amount && <p className={cn('text-base font-medium tnum', x.tone === 'in' && 'text-good')}>{x.amount}</p>}
        <p className="mt-0.5 text-xs text-muted-foreground tnum">{dateTime(e.createdAt)}</p>
      </div>
    </li>
  );
}
