import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { eq, isNotNull } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { CATALOG, CREDIT_SYMBOLS, DEFAULT_SYMBOL, getCatalogAsset } from '@/lib/credit/catalog';
import { maxLtvBps, valueMicro } from '@/lib/credit/ltv';
import { formatUnits, formatUsd, formatUsdFloor } from '@/lib/credit/money';
import { sharedAnchorFor, sharedCatalogAnchors } from '@/lib/price/service';
import { loadAccount, loadPoolMetrics } from '@/lib/paper/service';
import { DECIMALS, view } from '@/lib/paper/engine';
import { catalogBalances, isSolanaAddress } from '@/lib/wallet/solana';
import { ask } from '@/lib/ai/ask';

const APP_URL = () => (process.env.KEDGE_URL ?? 'https://kedge-phi.vercel.app').replace(/\/$/, '');
const BOT_TOKEN = () => process.env.TELEGRAM_BOT_TOKEN ?? '';

const tgKey = () => {
  const m = process.env.KEDGE_MASTER_SECRET;
  if (!m || m.length < 32) throw new Error('KEDGE_MASTER_SECRET is not set');
  return Buffer.from(hkdfSync('sha256', Buffer.from(m, 'hex'), 'kedge-v1', 'kedge/telegram-connect', 32));
};

/** Signed 1-tap connect token so a user can link from Telegram -> Web App in one tap without typing codes. Valid 15 min. */
export function signTelegramConnectToken(chatId: string, username?: string, nowMs = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + 900;
  const payload = Buffer.from(JSON.stringify({ c: chatId, u: username ?? '', e: exp })).toString('base64url');
  const sig = createHmac('sha256', tgKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyTelegramConnectToken(token: string, nowMs = Date.now()): { chatId: string; username?: string } | null {
  const i = token.lastIndexOf('.');
  if (i < 1) return null;
  const payload = token.slice(0, i);
  const sig = Buffer.from(token.slice(i + 1));
  const want = Buffer.from(createHmac('sha256', tgKey()).update(payload).digest('base64url'));
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof parsed?.c !== 'string' || !parsed.c || typeof parsed?.e !== 'number') return null;
    if (Math.floor(nowMs / 1000) > parsed.e) return null;
    return { chatId: parsed.c, username: typeof parsed.u === 'string' && parsed.u ? parsed.u : undefined };
  } catch {
    return null;
  }
}

const oneTapConnectUrl = (chatId: string, username?: string) => {
  try {
    return `${APP_URL()}/settings?tg_connect=${encodeURIComponent(signTelegramConnectToken(chatId, username))}`;
  } catch {
    return `${APP_URL()}/settings`;
  }
};

export type InlineButton = { text: string; url?: string; callback_data?: string };
export type BotReply = { text: string; rows?: InlineButton[][] };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const px = (nano: bigint) => `$${(Number(nano) / 1e9).toFixed(2)}`;
const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;

/** Clean 10-block monospace gauge bar (e.g. "████░░░░░░ 40.0%"). */
export function gaugeBar(valueBps: number, maxBps = 10_000): string {
  const ratio = maxBps > 0 ? Math.max(0, Math.min(1, valueBps / maxBps)) : 0;
  const filled = Math.round(ratio * 10);
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`;
}

const padR = (s: string, n: number) => s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length);
const padL = (s: string, n: number) => s.length >= n ? s.slice(0, n) : ' '.repeat(n - s.length) + s;

async function tgApi(method: string, body: Record<string, unknown>, f: typeof fetch = fetch): Promise<{ ok: boolean; error?: string }> {
  const token = BOT_TOKEN();
  if (!token) return { ok: false, error: 'TELEGRAM_BOT_TOKEN not set' };
  const res = await f(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) return { ok: false, error: `Telegram HTTP ${res.status}` };
  return { ok: true };
}

/** Send a new formatted Telegram message with structured inline keyboard rows. */
export async function sendTelegramMessage(
  chatId: string | number,
  reply: BotReply,
  f: typeof fetch = fetch,
): Promise<{ ok: boolean; error?: string }> {
  return tgApi('sendMessage', {
    chat_id: chatId,
    text: reply.text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(reply.rows?.length ? { reply_markup: { inline_keyboard: reply.rows } } : {}),
  }, f);
}

/** Edit an existing message in place when the user taps an inline button (no chat clutter). */
export async function editTelegramMessage(
  chatId: string | number,
  messageId: number,
  reply: BotReply,
  f: typeof fetch = fetch,
): Promise<{ ok: boolean; error?: string }> {
  const res = await tgApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: reply.text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(reply.rows?.length ? { reply_markup: { inline_keyboard: reply.rows } } : {}),
  }, f);
  // If Telegram returns 400 ("message is not modified"), ignore cleanly
  return res;
}

export async function answerCallback(callbackQueryId: string, text?: string, f: typeof fetch = fetch) {
  return tgApi('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  }, f);
}

const MENU_ROWS = (): InlineButton[][] => [
  [
    { text: 'Markets & Prices', callback_data: 'markets' },
    { text: 'Earn Pool', callback_data: 'pool' },
  ],
  [
    { text: 'My Loans & LTV', callback_data: 'status' },
    { text: 'Commands', callback_data: 'help' },
  ],
  [
    { text: 'Open Kedge App ↗', url: APP_URL() },
    { text: 'Live Wallet ↗', url: `${APP_URL()}/live` },
  ],
];

export function formatHelpReply(): BotReply {
  return {
    text: [
      '<b>KEDGE SENTINEL</b>  ·  <code>Non-Custodial Watchtower</code>',
      '────────────────────────',
      '<blockquote>24/7 perp-anchored price monitor, margin risk watchtower, and pocket lookup for Kedge on True Markets.</blockquote>',
      '',
      '<b>Quick Commands</b>',
      '<code>/menu</code>  — Interactive dashboard',
      '<code>/price NVDAX</code>  — Live anchor, pool drift &amp; LTV',
      '<code>/pool</code>  — Two-sided Earn Pool TVL &amp; APY',
      '<code>/status</code>  — Your linked loans &amp; sale lines',
      '<code>/wallet &lt;addr&gt;</code>  — Read-only Solana SPYX check',
      '<code>/ask &lt;question&gt;</code>  — Grounded Kedge AI',
      '',
      '<i>Zero key custody: Sentinel never stores private keys or executes trades in chat.</i>',
    ].join('\n'),
    rows: MENU_ROWS(),
  };
}

/** Interactive Home Dashboard card with live NYSE status, SPYX/NVDAX/GLDX snapshot, and linked status. */
export async function buildMenuReply(chatId: string, username?: string): Promise<BotReply> {
  const [spyx, nvda, gld, pool, linkRow] = await Promise.all([
    sharedAnchorFor('SPYX').catch(() => null),
    sharedAnchorFor('NVDAX').catch(() => null),
    sharedAnchorFor('GLDX').catch(() => null),
    loadPoolMetrics().catch(() => null),
    db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.chatId, chatId)).limit(1).catch(() => []),
  ]);
  const linked = Boolean(linkRow[0]);
  const nyseOpen = spyx?.marketState === 'open';
  const dot = nyseOpen ? '🟢 NYSE OPEN' : '🟡 NYSE CLOSED · 24/7 PERPS';

  const rowLine = (sym: string, av: typeof spyx, ltv: string) =>
    `${padR(sym, 6)} ${padL(av?.anchor.ok ? px(av.anchor.priceNano) : 'Paused', 9)}   ${padL(ltv, 7)}`;

  const table = [
    'ASSET      ANCHOR    LIMIT',
    '──────────────────────────',
    rowLine('SPYX', spyx, nyseOpen ? '50% LTV' : '35% LTV'),
    rowLine('NVDAX', nvda, nyseOpen ? '40% LTV' : '25% LTV'),
    rowLine('GLDX', gld, nyseOpen ? '50% LTV' : '35% LTV'),
  ].join('\n');

  const poolLine = pool
    ? `Earn Pool: <b>${formatUsd(pool.totalLiquidityMicro)}</b> TVL · <b>${pct(pool.liveSaverApyBps)}</b> live APY`
    : 'Earn Pool: Live on Kedge';

  return {
    text: [
      `<b>KEDGE SENTINEL</b>`,
      `<code>${dot}</code>`,
      '',
      `<pre>${table}</pre>`,
      poolLine,
      `Alerts: ${linked ? '<b>● Connected</b> (5-min risk watch active)' : '<b>○ Not linked</b> — tap Link Account below'}`,
    ].join('\n'),
    rows: [
      [
        { text: 'Markets & Prices', callback_data: 'markets' },
        { text: 'Earn Pool', callback_data: 'pool' },
      ],
      [
        { text: 'My Loans & LTV', callback_data: 'status' },
        { text: '↻ Refresh', callback_data: 'menu' },
      ],
      ...(!linked ? [[{ text: 'Link Account (1-Tap) ↗', url: oneTapConnectUrl(chatId, username) }]] : []),
      [
        { text: 'Open Kedge App ↗', url: APP_URL() },
        { text: 'Live Wallet ↗', url: `${APP_URL()}/live` },
      ],
    ],
  };
}

/** Interactive multi-asset price board + 3-column stock picker grid. */
export async function buildMarketsReply(): Promise<BotReply> {
  const anchors = await sharedCatalogAnchors();
  const state = anchors.SPYX?.marketState ?? 'closed';
  const rows = [
    'ASSET    PRICE     DRIFT    LTV',
    '───────────────────────────────',
  ];
  for (const a of CATALOG.slice(0, 8)) {
    const av = anchors[a.symbol];
    const priceStr = av?.anchor.ok ? px(av.anchor.priceNano) : 'Paused';
    const spot = av?.inputs.find(i => i.name === a.symbol)?.priceNano;
    let driftStr = '  —  ';
    if (av?.anchor.ok && spot) {
      const bp = Number(((BigInt(spot) - av.anchor.priceNano) * 10_000n) / av.anchor.priceNano);
      driftStr = `${bp >= 0 ? '+' : ''}${(bp / 100).toFixed(1)}%`;
    }
    const ltv = maxLtvBps(state, a.risk);
    rows.push(`${padR(a.symbol, 7)} ${padL(priceStr, 8)} ${padL(driftStr, 7)} ${padL(ltv > 0 ? `${ltv / 100}%` : 'Open', 5)}`);
  }

  // 3-column inline selector for all 12 curated assets
  const grid: InlineButton[][] = [];
  for (let i = 0; i < CATALOG.length; i += 3) {
    grid.push(CATALOG.slice(i, i + 3).map(a => ({ text: a.symbol, callback_data: `asset:${a.symbol}` })));
  }
  grid.push([
    { text: '↻ Refresh', callback_data: 'markets' },
    { text: '← Menu', callback_data: 'menu' },
    { text: 'All 2,000+ ↗', url: `${APP_URL()}/markets` },
  ]);

  return {
    text: [
      `<b>LIVE MARKETS</b>  ·  <code>NYSE ${state.toUpperCase()}</code>`,
      `<pre>${rows.join('\n')}</pre>`,
      '<i>Tap any ticker below for full risk parameters, perp anchor &amp; direct actions.</i>',
    ].join('\n'),
    rows: grid,
  };
}

/** Single-asset tear sheet card. */
export async function buildAssetReply(symbolInput: string): Promise<BotReply> {
  const sym = (symbolInput || DEFAULT_SYMBOL).toUpperCase();
  const asset = getCatalogAsset(sym);
  if (!asset) {
    return {
      text: `<b>${esc(sym)}</b> is not in the credit catalog.\nCredit-eligible tickers:\n<code>${CREDIT_SYMBOLS.join(' · ')}</code>`,
      rows: [[{ text: '← All Markets', callback_data: 'markets' }, { text: 'Search 2,000+ ↗', url: `${APP_URL()}/markets` }]],
    };
  }
  const av = await sharedAnchorFor(sym);
  if (!av.anchor.ok) {
    return {
      text: [
        `<b>${sym}</b>  ·  ${esc(asset.name)}`,
        `<code>⚠️ PRICING PAUSED (${av.anchor.code})</code>`,
        '',
        esc(av.anchor.detail),
        '<i>New loans and sales wait until feeds agree. Repaying still works.</i>',
      ].join('\n'),
      rows: [[{ text: '↻ Retry', callback_data: `asset:${sym}` }, { text: '← Markets', callback_data: 'markets' }]],
    };
  }
  const limitNow = maxLtvBps(av.marketState, asset.risk);
  const spot = av.inputs.find(i => i.name === sym)?.priceNano;
  let driftLine = 'Perp-anchored';
  if (spot) {
    const bp = Number(((BigInt(spot) - av.anchor.priceNano) * 10_000n) / av.anchor.priceNano);
    const guard = Math.abs(bp) > 150 ? ' ⚠️ R13 Guard' : ' ✓ Clean';
    driftLine = `${bp >= 0 ? '+' : ''}${(bp / 100).toFixed(2)}%${guard}`;
  }
  const spec = [
    `Fair Anchor  ${padL(px(av.anchor.priceNano), 14)}`,
    `Pool Drift   ${padL(driftLine, 14)}`,
    `Limit Now    ${padL(limitNow > 0 ? `${pct(limitNow)} LTV` : 'Open only', 14)}`,
    `Borrow APR   ${padL(pct(asset.risk.aprBps), 14)}`,
    `Sale Line    ${padL(`${pct(asset.risk.liqLtvBps)} LTV`, 14)}`,
  ].join('\n');

  return {
    text: [
      `<b>${sym}</b> — ${esc(asset.name)}`,
      `<code>${esc(asset.tierLabel)} · NYSE ${av.marketState.toUpperCase()}</code>`,
      '',
      `<pre>${spec}</pre>`,
      asset.perp ? `Anchor: True Markets <code>${asset.perp.symbol}</code> perp × close ratio <code>k</code> (Hyperliquid cross-checked)` : 'Anchor: Spot point (no 24/7 perp — NYSE open-hours credit only)',
    ].join('\n'),
    rows: [
      [
        { text: `Buy ${sym} ↗`, url: `${APP_URL()}/markets` },
        { text: `Borrow vs ${sym} ↗`, url: `${APP_URL()}/borrow?symbol=${sym}` },
      ],
      [
        { text: '↻ Refresh', callback_data: `asset:${sym}` },
        { text: '← All Markets', callback_data: 'markets' },
      ],
    ],
  };
}

/** Earn Pool card with ASCII utilization gauge. */
export async function buildPoolReply(): Promise<BotReply> {
  const p = await loadPoolMetrics();
  const bar = gaugeBar(p.utilizationBps, 10_000);
  const box = [
    `Pool TVL       ${padL(formatUsd(p.totalLiquidityMicro), 14)}`,
    `Available      ${padL(formatUsdFloor(p.availableMicro), 14)}`,
    `Active Loans   ${padL(formatUsd(p.totalBorrowedMicro), 14)}`,
    `Live Saver APY ${padL(pct(p.liveSaverApyBps), 14)}`,
    `Target (65%)   ${padL(pct(p.targetSaverApyBps), 14)}`,
    `Stock Backing  ${padL(p.backingRatioBps > 0 ? pct(p.backingRatioBps) : '100% Cash', 14)}`,
  ].join('\n');

  return {
    text: [
      '<b>KEDGE EARN POOL</b>  ·  <code>85% Saver Split</code>',
      `<pre>${box}\n\nUtil  ${bar} ${pct(p.utilizationBps)}</pre>`,
      '<i>Overcollateralized US stocks back every dollar lent. Withdrawals protected by available pool liquidity.</i>',
    ].join('\n'),
    rows: [
      [{ text: 'Deposit / Withdraw ↗', url: `${APP_URL()}/earn` }],
      [
        { text: '↻ Refresh', callback_data: 'pool' },
        { text: '← Menu', callback_data: 'menu' },
      ],
    ],
  };
}

/** Linked account status card with per-loan LTV gauges. */
export async function buildStatusReply(chatId: string, username?: string): Promise<BotReply> {
  const [link] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.chatId, chatId)).limit(1);
  if (!link) {
    return {
      text: [
        '<b>ACCOUNT NOT LINKED YET</b>',
        '────────────────────────',
        'Tap <b>Link Account (1-Tap)</b> below to connect this Telegram chat to Kedge instantly — it will automatically pair your account and turn on 5-minute risk alerts.',
      ].join('\n'),
      rows: [
        [{ text: 'Link Account (1-Tap) ↗', url: oneTapConnectUrl(chatId, username) }],
        [{ text: '← Menu', callback_data: 'menu' }],
      ],
    };
  }
  const s = await loadAccount(link.accountId);
  if (!s) {
    return {
      text: 'Linked account was reset or removed. Generate a fresh link in <b>Settings</b>.',
      rows: [[{ text: 'Open Settings ↗', url: `${APP_URL()}/settings` }, { text: '← Menu', callback_data: 'menu' }]],
    };
  }
  const openLoans = s.loans.filter(l => l.status === 'open');
  const now = new Date();
  const header = [
    `Cash Balance   ${padL(formatUsd(s.account.cashMicro), 14)}`,
    `Earn Deposit   ${padL(formatUsd(s.earnDepositedMicro), 14)}`,
    `Open Loans     ${padL(String(openLoans.length), 14)}`,
  ].join('\n');

  const loanBlocks: string[] = [];
  const loanBtns: InlineButton[][] = [];
  for (const l of openLoans) {
    const sym = (l.symbol ?? DEFAULT_SYMBOL).toUpperCase();
    const av = await sharedAnchorFor(sym);
    const v = view(l, av.anchor.ok ? av.anchor.priceNano : 0n, av.marketState, now);
    const badge = v.health === 'healthy' ? '🟢' : v.health === 'watch' ? '🟡' : '🔴';
    const bar = gaugeBar(v.ltvBps, l.liqThresholdBps);
    loanBlocks.push(
      `${badge} <b>${sym}</b>  ·  Owes <b>${formatUsd(v.debtMicro)}</b>\n<code>${bar} ${pct(v.ltvBps)} / ${pct(l.liqThresholdBps)}</code>\nSale line: <b>${v.saleLineNano ? px(v.saleLineNano) : '—'}</b>`,
    );
    loanBtns.push([{ text: `Manage ${sym} Loan ↗`, url: `${APP_URL()}/loans/${l.id}` }]);
  }

  return {
    text: [
      '<b>YOUR KEDGE ACCOUNT</b>',
      `<pre>${header}</pre>`,
      ...(loanBlocks.length ? ['', ...loanBlocks] : ['', '<i>No open loans right now.</i>']),
    ].join('\n'),
    rows: [
      ...loanBtns.slice(0, 3),
      [
        { text: '↻ Refresh', callback_data: 'status' },
        { text: '← Menu', callback_data: 'menu' },
      ],
    ],
  };
}

/** Handle inline keyboard button taps (`callback_query`). */
export async function handleTelegramCallback(input: { chatId: string; username?: string; data: string }): Promise<BotReply> {
  const d = input.data.trim();
  if (d === 'menu') return buildMenuReply(input.chatId, input.username);
  if (d === 'markets') return buildMarketsReply();
  if (d === 'pool') return buildPoolReply();
  if (d === 'status') return buildStatusReply(input.chatId, input.username);
  if (d === 'help') return formatHelpReply();
  if (d.startsWith('asset:')) return buildAssetReply(d.slice(6));
  return buildMenuReply(input.chatId, input.username);
}

/** Command router for Telegram slash commands & text messages. */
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
  if (cmd === '/menu') return buildMenuReply(input.chatId, input.username);

  if (cmd === '/start') {
    if (arg) {
      const code = arg.toLowerCase();
      const [row] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.linkCode, code)).limit(1);
      if (!row) {
        return {
          text: '<b>Link code not found.</b>\nOpen <b>Settings → Telegram Sentinel</b> in Kedge to generate a fresh connection link.',
          rows: [[{ text: 'Open Settings ↗', url: `${APP_URL()}/settings` }, { text: '← Menu', callback_data: 'menu' }]],
        };
      }
      await db().update(schema.telegramLinks).set({
        chatId: input.chatId,
        username: input.username ?? null,
      }).where(eq(schema.telegramLinks.accountId, row.accountId));
      return {
        text: [
          '<b>● CONNECTED TO KEDGE SENTINEL</b>',
          '────────────────────────',
          'Your 5-minute risk watch is now active. If any open loan enters <b>Watch</b> or triggers a sale, you will be pinged here immediately.',
        ].join('\n'),
        rows: MENU_ROWS(),
      };
    }
    return buildMenuReply(input.chatId, input.username);
  }

  if (cmd === '/price') {
    if (!arg) return buildMarketsReply();
    return buildAssetReply(arg);
  }

  if (cmd === '/pool') return buildPoolReply();
  if (cmd === '/status') return buildStatusReply(input.chatId, input.username);

  if (cmd === '/wallet') {
    if (!arg || !isSolanaAddress(arg)) {
      return {
        text: '<b>Solana Wallet Check (12 Stocks)</b>\nSend a valid Solana address:\n<code>/wallet YourSolanaAddressHere</code>',
        rows: [[{ text: '← Menu', callback_data: 'menu' }]],
      };
    }
    const [bal, anchors] = await Promise.all([catalogBalances(arg), sharedCatalogAnchors()]);
    if (!bal.ok) return { text: `Could not reach Solana RPC: ${esc(bal.message)}`, rows: [[{ text: '← Menu', callback_data: 'menu' }]] };
    const state = anchors.SPYX?.marketState ?? 'closed';
    let totalVal = 0n;
    let totalMax = 0n;
    const rows: string[] = [];
    for (const a of CATALOG) {
      const u = bal.bySymbol[a.symbol] ?? 0n;
      if (u <= 0n) continue;
      const av = anchors[a.symbol];
      const sh = Number(formatUnits(u, a.decimals));
      const val = av?.anchor.ok ? valueMicro(u, av.anchor.priceNano, a.decimals) : 0n;
      const limit = maxLtvBps(state, a.risk);
      const max = (val * BigInt(limit)) / 10_000n;
      totalVal += val;
      totalMax += max;
      rows.push(`${padR(a.symbol, 6)} ${padL(sh.toFixed(3), 8)} ${padL(formatUsd(val), 10)}`);
    }
    if (!rows.length) {
      return {
        text: `<b>SOLANA WALLET CHECK</b>\n<code>${arg.slice(0, 6)}…${arg.slice(-6)}</code> holds none of Kedge's 12 supported tokenized stocks.`,
        rows: [[{ text: 'Open Wallet Check ↗', url: `${APP_URL()}/wallet` }, { text: '← Menu', callback_data: 'menu' }]],
      };
    }
    const box = [
      'ASSET    SHARES      VALUE',
      '──────────────────────────',
      ...rows,
      '──────────────────────────',
      `TOTAL VALUE  ${padL(formatUsd(totalVal), 13)}`,
      `BORROW POWER ${padL(formatUsdFloor(totalMax), 13)}`,
    ].join('\n');
    return {
      text: [
        `<b>SOLANA WALLET CHECK</b>  ·  <code>12-Stock Scan</code>`,
        `<pre>${box}</pre>`,
        `Address: <code>${arg.slice(0, 6)}…${arg.slice(-6)}</code> · NYSE ${state}`,
      ].join('\n'),
      rows: [
        [{ text: 'Open Wallet Check ↗', url: `${APP_URL()}/wallet` }, { text: '← Menu', callback_data: 'menu' }],
      ],
    };
  }

  if (cmd === '/ask') {
    if (!arg) {
      return {
        text: '<b>Ask Kedge (Grounded AI)</b>\nType your question after <code>/ask</code>:\n<code>/ask What is NVDAX weekend limit?</code>',
        rows: [[{ text: '← Menu', callback_data: 'menu' }]],
      };
    }
    const [link] = await db().select().from(schema.telegramLinks).where(eq(schema.telegramLinks.chatId, input.chatId)).limit(1);
    if (!link) {
      return {
        text: 'Link your Kedge account first so Ask Kedge can read your live portfolio numbers.',
        rows: [[{ text: 'Link Account (1-Tap) ↗', url: oneTapConnectUrl(input.chatId, input.username) }, { text: '← Menu', callback_data: 'menu' }]],
      };
    }
    try {
      const r = await ask({ question: arg, ctx: { accountId: link.accountId } });
      return {
        text: `<b>Ask Kedge</b>\n────────────────────────\n${esc(r.answer)}`,
        rows: [
          ...(r.draft ? [[{ text: `Review $${r.draft.amountUsd} on Borrow ↗`, url: `${APP_URL()}/borrow?amount=${r.draft.amountUsd}` }]] : []),
          [{ text: '← Menu', callback_data: 'menu' }, { text: 'Open Kedge ↗', url: APP_URL() }],
        ],
      };
    } catch {
      return {
        text: 'Ask Kedge is temporarily unavailable. Use the buttons below for live engine numbers.',
        rows: MENU_ROWS(),
      };
    }
  }

  return buildMenuReply(input.chatId);
}

const ALERT_COOLDOWN_MS = 30 * 60 * 1000;

/** Called by /api/engine/tick every 5 minutes to push margin warnings to linked users. */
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
        const badge = v.health === 'liquidatable' ? '🔴' : '🟡';
        const bar = gaugeBar(v.ltvBps, l.liqThresholdBps);
        alerts.push({
          loanId: l.id,
          text: `${badge} <b>${sym}</b>  ·  <b>${pct(v.ltvBps)} LTV</b> (${v.health.toUpperCase()})\n<code>${bar}</code>\nOwes ${formatUsd(v.debtMicro)} · Sale line ${v.saleLineNano ? px(v.saleLineNano) : '—'} (now ${px(av.anchor.priceNano)})`,
        });
      }
    }

    if (alerts.length) {
      const res = await sendTelegramMessage(link.chatId, {
        text: [
          '<b>⚠️ KEDGE RISK ALERT</b>',
          '────────────────────────',
          ...alerts.map(a => a.text),
          '',
          '<i>Add collateral or repay on Kedge to move safely below the sale line.</i>',
        ].join('\n'),
        rows: [
          [{ text: 'Manage Loan Now ↗', url: `${APP_URL()}/loans/${alerts[0].loanId}` }],
          [{ text: 'View All Loans', callback_data: 'status' }],
        ],
      });
      if (res.ok) {
        sent++;
        await db().update(schema.telegramLinks).set({ lastAlertAt: now }).where(eq(schema.telegramLinks.accountId, link.accountId));
      }
    }
  }

  return { checked: links.length, sent };
}
