import type { PaperState } from './types';

export type Notice = { id: string; at: string; tone: 'info' | 'warn' | 'bad'; title: string; body: string; href?: string };

const usd = (micro: number, dp = 2) => '$' + (micro / 1e6).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const shares = (units: string | null) => (Number(units ?? 0) / 1e8).toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' SPYX';
const DAY = 86_400_000;

/**
 * The notification list, derived from the account snapshot only: sales and releases from the event log (30 days),
 * loans that are past 60% loan-to-value or over their limit right now, and one weekly interest line.
 * Nothing is stored. Ids are stable, so "seen" can be remembered in the browser.
 */
export function buildNotices(s: PaperState, nowMs: number): Notice[] {
  const out: Notice[] = [];
  for (const e of s.events) {
    if (nowMs - Date.parse(e.createdAt) > 30 * DAY) continue;
    if (e.kind === 'sale') out.push({
      id: 'sale:' + e.id, at: e.createdAt, tone: 'bad', title: 'Kedge sold shares',
      body: `${shares(e.sharesUnits)} were sold at the sale line and ${usd(Number(e.amountMicro ?? 0))} went to the loan.`, href: e.loanId ? '/loans/' + e.loanId : undefined,
    });
    if (e.kind === 'release') out.push({
      id: 'release:' + e.id, at: e.createdAt, tone: 'info', title: 'Loan repaid', body: `${shares(e.sharesUnits)} are back in your account.`, href: e.loanId ? '/loans/' + e.loanId : undefined,
    });
  }
  const open = s.loans.filter(l => l.status === 'open');
  const now = new Date(nowMs).toISOString();
  for (const l of open) {
    if (l.health === 'liquidatable') out.push({ id: 'line:' + l.id, at: now, tone: 'bad', title: 'A loan is at its sale line', body: 'Repay part of it or add shares to move it back.', href: '/loans/' + l.id });
    else if (l.health === 'watch') out.push({ id: 'watch:' + l.id, at: now, tone: 'warn', title: 'A loan is over its borrowing limit', body: `Loan-to-value is ${(l.ltvBps / 100).toFixed(1)}%. The sale line is ${(l.liqThresholdBps / 100).toFixed(0)}%.`, href: '/loans/' + l.id });
    else if (l.ltvBps >= 6000) out.push({ id: 'ltv60:' + l.id, at: now, tone: 'warn', title: 'Loan-to-value passed 60%', body: `It is ${(l.ltvBps / 100).toFixed(1)}% now. The sale line is ${(l.liqThresholdBps / 100).toFixed(0)}%.`, href: '/loans/' + l.id });
  }
  if (open.length) {
    const debt = open.reduce((t, l) => t + Number(l.debtMicro), 0);
    const week = weekKey(nowMs);
    out.push({ id: 'interest:' + week, at: now, tone: 'info', title: 'Interest this week', body: `Your open loans owe ${usd(debt)} and accrue about ${usd((debt * s.limits.aprBps) / 10_000 * 7 / 365)} a week at ${(s.limits.aprBps / 100).toFixed(0)}% a year.`, href: '/activity' });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
}

/** Year and week number (UTC), so the weekly line is a new notification each week. */
export function weekKey(ms: number) {
  const d = new Date(ms);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return d.getUTCFullYear() + '-w' + Math.floor((ms - start) / (7 * DAY));
}
