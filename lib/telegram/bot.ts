import { eq, isNotNull } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { CREDIT_SYMBOLS, DEFAULT_SYMBOL, getCatalogAsset } from '@/lib/credit/catalog';
import { maxLtvBps, valueMicro } from '@/lib/credit/ltv';
import { formatUnits, formatUsd, formatUsdFloor } from '@/lib/credit/money';
import { sharedAnchorFor } from '@/lib/price/service';
import { loadAccount, loadPoolMetrics } from '@/lib/paper/service';
import { DECIMALS, view } from '@/lib/paper/engine';
import { isSolanaAddress, spyxBalance } from '@/lib/wallet/solana';
import { ask } from '@/lib/ai/ask';

const APP_URL = () => (process.env.KEDGE_URL ?? 'https://kedge-phi.vercel.app').replace(/\/$/, '');
const BOT_TOKEN = () => process.env.TELEGRAM_BOT_TOKEN ?? '';

export type InlineButton = { text: string; url: string };
export type BotReply = { text: string; buttons?: InlineButton[] };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const px = (nano: bigint) => `$${(Number(nano) / 1e9).toFixed(2)}`;
const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;

/** Send a message via Telegram Bot API. Silently no-ops if TELEGRAM_BOT_TOKEN is unset. */
export async function sendTelegramMessage(
  chatId: string | number,
  reply: BotReply,
  f: typeof fetch = fetch,
): Promise<{ ok: boolean; error?: string }> {
  const token = BOT_TOKEN();
  if (!token) return { ok: false, error: 'TELEGRAM_BOT_TOKEN not set' };
  const body: Record<string, unknown> = {
    chat_id: chatId,
    text: reply.text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (reply.buttons?.length) {
    body.reply_markup = { inline_keyboard: [reply.buttons] };
  }
  const res = await f(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) return { ok: false, error: `Telegram HTTP ${res.status}` };
  return { ok: true };
}

export function formatHelpReply(): BotReply {
  return {
    text: [
      '<b>Kedge Sentinel</b> — 24/7 watchtower &amp; pocket assistant.',
      '',
      '<b>Commands</b>',
      '<code>/price NVDAX</code> — Live perp-anchored price, pool drift &amp; LTV limit',
      '<code>/pool</code> — Live two-sided Earn Pool TVL, utilization &amp; APY',
      '<code>/wallet &lt;solana_address&gt;</code> — Read-only SPYX balance &amp; borrowing power',
      '<code>/status</code> — Your linked account loans, LTV &amp; sale lines',
      '<code>/ask &lt;question&gt;</code> — Ask Kedge (grounded, read-only)',
      '',
      '<i>Non-custodial: Kedge Sentinel never holds keys and never executes trades or loans in chat.</i>',
    ].join('\n'),
    buttons: [{ text: 'Open Kedge', url: APP_URL() }],
  };
}

/** Pure-ish command router for Telegram webhook updates. Read-only + account linking only. */
export async function handleTelegramCommand(input: {
  chatId: string;
  username?: string;
  text: string;
}): Promise<BotReply> {
  const raw = input.text.trim();
  const [cmdRaw, ...rest] = raw.split(/\s+/);
  const cmd = (cmdRaw ?? '').split('@')[0].toLowerCase();
  const arg = rest.join(' ').trim();

  if (cmd === '/help') return formatHelpReply();

  if (cmd === '/start') {
    if (arg) {
      const code = arg.toLowerCase();
      const [row] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.linkCode, code)).limit(1);
      if (!row) {
        return {
          text: 'That link code was not found or expired. Open <b>Settings</b> in Kedge to generate a fresh link.',
          buttons: [{ text: 'Open Settings', url: `${APP_URL()}/settings` }],
        };
      }
      await db().update(schema.telegramLinks).set({
        chatId: input.chatId,
        username: input.username ?? null,
      }).where(eq(schema.telegramLinks.accountId, row.accountId));
      return {
        text: [
          '<b>Connected to Kedge Sentinel.</b>',
          'You will receive automatic alerts if any loan approaches its sale line (Watch) or executes a sale.',
          '',
          'Try <code>/status</code>, <code>/price NVDAX</code>, or <code>/pool</code> anytime.',
        ].join('\n'),
        buttons: [{ text: 'Open Kedge', url: APP_URL() }],
      };
    }
    return formatHelpReply();
  }

  if (cmd === '/price') {
    const sym = (arg || DEFAULT_SYMBOL).toUpperCase();
    const asset = getCatalogAsset(sym);
    if (!asset) {
      return {
        text: `<b>${esc(sym)}</b> is not in the credit catalog.\nCredit-eligible symbols: <code>${CREDIT_SYMBOLS.join(', ')}</code>`,
        buttons: [{ text: 'Browse Markets', url: `${APP_URL()}/markets` }],
      };
    }
    const av = await sharedAnchorFor(sym);
    if (!av.anchor.ok) {
      return {
        text: `<b>${sym}</b> pricing is currently paused (<code>${av.anchor.code}</code>): ${esc(av.anchor.detail)}\nNew loans and sales wait; repaying still works.`,
        buttons: [{ text: 'Open Markets', url: `${APP_URL()}/markets` }],
      };
    }
    const limitNow = maxLtvBps(av.marketState, asset.risk);
    const spot = av.inputs.find(i => i.name === sym)?.priceNano;
    let driftLine = 'Perp-anchored';
    if (spot) {
      const sBig = BigInt(spot);
      const bp = Number(((sBig - av.anchor.priceNano) * 10_000n) / av.anchor.priceNano);
      driftLine = `${bp > 0 ? '+' : ''}${(bp / 100).toFixed(2)}% vs spot pool`;
    }
    return {
      text: [
        `<b>${sym}</b> (${esc(asset.name)}) · ${esc(asset.tierLabel)}`,
        `Anchored fair price: <b>${px(av.anchor.priceNano)}</b> (${driftLine})`,
        `NYSE: <b>${av.marketState}</b> · Limit now: <b>${limitNow > 0 ? `${pct(limitNow)} LTV` : 'Open hours only'}</b>`,
        `Borrow APR: <b>${pct(asset.risk.aprBps)}</b> · Sale line: <b>${pct(asset.risk.liqLtvBps)}</b>`,
      ].join('\n'),
      buttons: [
        { text: `Buy ${sym}`, url: `${APP_URL()}/markets` },
        { text: 'Borrow', url: `${APP_URL()}/borrow?symbol=${sym}` },
      ],
    };
  }

  if (cmd === '/pool') {
    const p = await loadPoolMetrics();
    return {
      text: [
        '<b>Kedge Earn Pool (Two-Sided USDC)</b>',
        `Pool TVL: <b>${formatUsd(p.totalLiquidityMicro)}</b>`,
        `Available to lend: <b>${formatUsdFloor(p.availableMicro)}</b>`,
        `Active loans funded: <b>${formatUsd(p.totalBorrowedMicro)}</b> (${pct(p.utilizationBps)} util)`,
        `Live saver APY: <b>${pct(p.liveSaverApyBps)}</b> (projected at 65% util: ${pct(p.targetSaverApyBps)})`,
        `Stock collateral backing: <b>${p.backingRatioBps > 0 ? pct(p.backingRatioBps) : '100% cash'}</b>`,
      ].join('\n'),
      buttons: [{ text: 'Open Earn Pool', url: `${APP_URL()}/earn` }],
    };
  }

  if (cmd === '/wallet') {
    if (!arg || !isSolanaAddress(arg)) {
      return { text: 'Pass a valid Solana address, e.g.:\n<code>/wallet YourSolanaAddressHere</code>' };
    }
    const [bal, av] = await Promise.all([spyxBalance(arg), sharedAnchorFor(DEFAULT_SYMBOL)]);
    if (!bal.ok) return { text: `Could not read Solana RPC: ${esc(bal.message)}` };
    const sh = Number(formatUnits(bal.units, DECIMALS));
    if (!av.anchor.ok) {
      return { text: `Address holds <b>${sh.toFixed(4)} SPYX</b>. Pricing is paused right now.` };
    }
    const val = valueMicro(bal.units, av.anchor.priceNano, DECIMALS);
    const limit = maxLtvBps(av.marketState);
    const power = (val * BigInt(limit)) / 10_000n;
    return {
      text: [
        `<b>Solana Wallet Check</b> (read-only)`,
        `Address: <code>${arg.slice(0, 6)}…${arg.slice(-6)}</code>`,
        `SPYX balance: <b>${sh.toFixed(4)} SPYX</b> (${formatUsd(val)})`,
        `Borrowing power now (NYSE ${av.marketState}, ${pct(limit)}): <b>${formatUsdFloor(power)}</b>`,
      ].join('\n'),
      buttons: [{ text: 'Open Wallet Check', url: `${APP_URL()}/wallet` }],
    };
  }

  if (cmd === '/status') {
    const [link] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.chatId, input.chatId)).limit(1);
    if (!link) {
      return {
        text: 'Your Telegram is not linked to a Kedge account yet. Open <b>Settings → Telegram Sentinel</b> in Kedge to connect.',
        buttons: [{ text: 'Connect in Settings', url: `${APP_URL()}/settings` }],
      };
    }
    const s = await loadAccount(link.accountId);
    if (!s) return { text: 'Linked account no longer exists. Reconnect from Settings.' };
    const openLoans = s.loans.filter(l => l.status === 'open');
    const now = new Date();
    const lines: string[] = [
      `<b>Kedge Account Status</b>`,
      `Cash: <b>${formatUsd(s.account.cashMicro)}</b> · Earn deposit: <b>${formatUsd(s.earnDepositedMicro)}</b>`,
    ];
    if (!openLoans.length) {
      lines.push('Open loans: <b>0</b>');
    } else {
      lines.push('', `<b>Open Loans (${openLoans.length})</b>`);
      for (const l of openLoans) {
        const sym = (l.symbol ?? DEFAULT_SYMBOL).toUpperCase();
        const av = await sharedAnchorFor(sym);
        const v = view(l, av.anchor.ok ? av.anchor.priceNano : 0n, av.marketState, now);
        lines.push(`• <b>${sym}</b>: owes ${formatUsd(v.debtMicro)} · LTV <b>${pct(v.ltvBps)}</b> (${v.health}) · sells below ${v.saleLineNano ? px(v.saleLineNano) : '—'}`);
      }
    }
    return {
      text: lines.join('\n'),
      buttons: [{ text: 'Manage on Kedge', url: APP_URL() }],
    };
  }

  if (cmd === '/ask') {
    if (!arg) return { text: 'Ask a question after /ask, e.g.:\n<code>/ask What is NVDAX weekend limit?</code>' };
    const [link] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.chatId, input.chatId)).limit(1);
    if (!link) {
      return {
        text: 'Link your Kedge account in <b>Settings</b> first so Ask Kedge can read your portfolio numbers.',
        buttons: [{ text: 'Connect in Settings', url: `${APP_URL()}/settings` }],
      };
    }
    try {
      const r = await ask({ question: arg, ctx: { accountId: link.accountId } });
      return {
        text: esc(r.answer),
        buttons: r.draft
          ? [{ text: `Review $${r.draft.amountUsd} on Borrow`, url: `${APP_URL()}/borrow?amount=${r.draft.amountUsd}` }]
          : [{ text: 'Open Kedge', url: APP_URL() }],
      };
    } catch {
      return { text: 'Ask Kedge is temporarily unavailable. Use /price, /pool, or /status for live numbers.' };
    }
  }

  return formatHelpReply();
}

const ALERT_COOLDOWN_MS = 30 * 60 * 1000;

/**
 * Called by /api/engine/tick every 5 minutes.
 * Sends proactive Telegram margin warnings to linked users whose loans entered `watch` or `liquidatable` state.
 */
export async function dispatchRiskAlerts(now: Date = new Date()): Promise<{ checked: number; sent: number }> {
  if (!BOT_TOKEN()) return { checked: 0, sent: 0 };
  const links = await db().select().from(schema.telegramLinks).where(isNotNull(schema.telegramLinks.chatId));
  let sent = 0;

  for (const link of links) {
    if (!link.chatId) continue;
    if (link.lastAlertAt && now.getTime() - link.lastAlertAt.getTime() < ALERT_COOLDOWN_MS) continue;
    const s = await loadAccount(link.accountId);
    if (!s) continue;
    const openLoans = s.loans.filter(l => l.status === 'open');
    const alerts: { loanId: string; text: string }[] = [];

    for (const l of openLoans) {
      const sym = (l.symbol ?? DEFAULT_SYMBOL).toUpperCase();
      const av = await sharedAnchorFor(sym).catch(() => null);
      if (!av?.anchor.ok) continue;
      const v = view(l, av.anchor.priceNano, av.marketState, now);
      if (v.health === 'watch' || v.health === 'liquidatable') {
        alerts.push({
          loanId: l.id,
          text: `• <b>${sym}</b> loan at <b>${pct(v.ltvBps)} LTV</b> (${v.health.toUpperCase()}) — owes ${formatUsd(v.debtMicro)}, sale line ${v.saleLineNano ? px(v.saleLineNano) : '—'} (now ${px(av.anchor.priceNano)}).`,
        });
      }
    }

    if (alerts.length) {
      const res = await sendTelegramMessage(link.chatId, {
        text: [
          '<b>Kedge Risk Alert</b>',
          ...alerts.map(a => a.text),
          '',
          'Add collateral or repay in Kedge to move away from the sale line.',
        ].join('\n'),
        buttons: [{ text: 'Manage Loan Now', url: `${APP_URL()}/loans/${alerts[0].loanId}` }],
      });
      if (res.ok) {
        sent++;
        await db().update(schema.telegramLinks).set({ lastAlertAt: now }).where(eq(schema.telegramLinks.accountId, link.accountId));
      }
    }
  }

  return { checked: links.length, sent };
}
