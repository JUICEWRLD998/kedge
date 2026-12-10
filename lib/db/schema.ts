import { sql } from 'drizzle-orm';
import {
  pgTable, uuid, text, boolean, integer, bigint, timestamp, date, jsonb, bigserial, primaryKey, uniqueIndex, check,
} from 'drizzle-orm/pg-core';

// Money is bigint in mode 'bigint', never a JS number. Invariants that protect money are constraints, not app code.
const big = (name: string) => bigint(name, { mode: 'bigint' });
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const borrowers = pgTable('borrowers', {
  id: uuid('id').primaryKey().defaultRandom(),
  tmUserId: text('tm_user_id').notNull().unique(),
  solanaAddress: text('solana_address').notNull(),
  signerPublicKey: text('signer_public_key').notNull(),
  signerKind: text('signer_kind').notNull().default('device_key'),
  liveAllowed: boolean('live_allowed').notNull().default(false),
  createdAt: ts('created_at').notNull().defaultNow(),
}, t => [check('signer_kind_ok', sql`${t.signerKind} in ('device_key','passkey','server')`)]);

export const loans = pgTable('loans', {
  id: uuid('id').primaryKey().defaultRandom(),
  borrowerId: uuid('borrower_id').notNull().references(() => borrowers.id),
  mode: text('mode').notNull(),
  status: text('status').notNull().default('draft'),
  assetId: text('asset_id').notNull(),
  sharesUnits: big('shares_units').notNull(),
  sharesDecimals: integer('shares_decimals').notNull(),
  principalMicro: big('principal_micro').notNull(),
  aprBps: integer('apr_bps').notNull(),
  liqThresholdBps: integer('liq_threshold_bps').notNull().default(7000),
  targetLtvBps: integer('target_ltv_bps').notNull().default(5000),
  maxLtvBpsAtOpen: integer('max_ltv_bps_at_open').notNull(),
  anchorNanoAtOpen: big('anchor_nano_at_open'),
  marketStateAtOpen: text('market_state_at_open'),
  openedAt: ts('opened_at'),
  closedAt: ts('closed_at'),
  failureReason: text('failure_reason'),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, t => [
  check('loan_mode_ok', sql`${t.mode} in ('live','drill')`),
  check('loan_status_ok', sql`${t.status} in ('draft','pledged','open','repaid','closed','liquidating','liquidated','closed_unfunded','failed')`),
  check('loan_shares_pos', sql`${t.sharesUnits} > 0`),
  check('loan_principal_pos', sql`${t.principalMicro} > 0`),
  check('loan_apr_range', sql`${t.aprBps} between 0 and 10000`),
  check('loan_market_state_ok', sql`${t.marketStateAtOpen} is null or ${t.marketStateAtOpen} in ('open','closed')`),
]);

// ledger_only = true: a bookkeeping entry with no transfer behind it (option 2, plan section 15.1). false: a real Gateway order or transfer.
export const ledger = pgTable('ledger', {
  id: uuid('id').primaryKey().defaultRandom(),
  loanId: uuid('loan_id').references(() => loans.id),
  kind: text('kind').notNull(),
  ledgerOnly: boolean('ledger_only').notNull().default(false),
  tmKind: text('tm_kind'),
  tmId: text('tm_id').unique(),
  status: text('status').notNull().default('pending'),
  assetId: text('asset_id'),
  qty: text('qty'),
  amountMicro: big('amount_micro'),
  txHash: text('tx_hash'),
  explorerUrl: text('explorer_url'),
  createdAt: ts('created_at').notNull().defaultNow(),
  completedAt: ts('completed_at'),
}, t => [
  check('ledger_kind_ok', sql`${t.kind} in ('setup','buy','pledge','disburse','repay','release','liq_sell','proceeds_to_book','surplus_to_borrower')`),
  check('ledger_tm_kind_ok', sql`${t.tmKind} is null or ${t.tmKind} in ('transfer','order')`),
  check('ledger_real_has_tm', sql`${t.ledgerOnly} or ${t.tmId} is not null`),
  uniqueIndex('ledger_one_disburse').on(t.loanId).where(sql`${t.kind} = 'disburse'`), // a loan is never disbursed twice
  uniqueIndex('ledger_one_release').on(t.loanId).where(sql`${t.kind} = 'release'`), // or released twice
]);

export const priceTicks = pgTable('price_ticks', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  source: text('source').notNull(),
  symbol: text('symbol').notNull(),
  priceNano: big('price_nano').notNull(),
  sourceTs: ts('source_ts'),
  fetchedAt: ts('fetched_at').notNull().defaultNow(),
});

export const kSnapshots = pgTable('k_snapshots', {
  sessionDate: date('session_date').primaryKey(),
  kE12: big('k_e12').notNull(),
  n: integer('n').notNull(),
  trackerAgeS: integer('tracker_age_s'),
  computedAt: ts('computed_at').notNull().defaultNow(),
});

export const eventsSeen = pgTable('events_seen', {
  eventId: text('event_id').primaryKey(),
  type: text('type'),
  tmId: text('tm_id'),
  payload: jsonb('payload'),
  receivedAt: ts('received_at').notNull().defaultNow(),
});

export const refusalLog = pgTable('refusals', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull(),
  loanId: uuid('loan_id'),
  inputs: jsonb('inputs'),
  message: text('message').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});

// 5 wallet creations per IP per day; the IP is stored only as a salted hash.
export const previewWallets = pgTable('preview_wallets', {
  ipHash: text('ip_hash').notNull(),
  day: date('day').notNull(),
  count: integer('count').notNull().default(0),
}, t => [primaryKey({ columns: [t.ipHash, t.day] })]);

// ---- Paper accounts (v2 P2). Separate tables from the live loans: no wallet, no Gateway user, no money. Same lib/credit rules. ----
export const paperAccounts = pgTable('paper_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  sharesUnits: big('shares_units').notNull(), // free (unpledged) paper SPYX, base units
  cashMicro: big('cash_micro').notNull().default(sql`0`), // paper USDC
  startUsd: integer('start_usd').notNull(),
  ipHash: text('ip_hash'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, t => [
  check('paper_shares_nonneg', sql`${t.sharesUnits} >= 0`),
  check('paper_cash_nonneg', sql`${t.cashMicro} >= 0`),
]);

export const paperLoans = pgTable('paper_loans', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').notNull().references(() => paperAccounts.id),
  symbol: text('symbol').notNull().default('SPYX'),
  status: text('status').notNull().default('open'),
  sharesUnits: big('shares_units').notNull(), // pledged
  sharesDecimals: integer('shares_decimals').notNull(),
  principalMicro: big('principal_micro').notNull(), // outstanding principal
  accruedMicro: big('accrued_micro').notNull().default(sql`0`), // interest owed as of accrual_at
  accrualAt: ts('accrual_at').notNull(),
  aprBps: integer('apr_bps').notNull(),
  liqThresholdBps: integer('liq_threshold_bps').notNull().default(7000),
  targetLtvBps: integer('target_ltv_bps').notNull().default(5000),
  maxLtvBpsAtOpen: integer('max_ltv_bps_at_open').notNull(),
  anchorNanoAtOpen: big('anchor_nano_at_open').notNull(),
  marketStateAtOpen: text('market_state_at_open').notNull(),
  openedAt: ts('opened_at').notNull(),
  closedAt: ts('closed_at'),
  version: integer('version').notNull().default(0), // compare-and-set on every change
}, t => [
  check('paper_loan_status_ok', sql`${t.status} in ('open','liquidating','closed','liquidated')`),
  check('paper_loan_principal_nonneg', sql`${t.principalMicro} >= 0`),
  check('paper_loan_shares_nonneg', sql`${t.sharesUnits} >= 0`),
]);

export const paperHoldings = pgTable('paper_holdings', {
  accountId: uuid('account_id').notNull().references(() => paperAccounts.id),
  symbol: text('symbol').notNull(),
  sharesUnits: big('shares_units').notNull().default(sql`0`),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.accountId, t.symbol] }),
  check('paper_holdings_nonneg', sql`${t.sharesUnits} >= 0`),
]);

export const paperEarnPositions = pgTable('paper_earn_positions', {
  accountId: uuid('account_id').primaryKey().references(() => paperAccounts.id),
  depositedMicro: big('deposited_micro').notNull().default(sql`0`),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, t => [
  check('paper_earn_nonneg', sql`${t.depositedMicro} >= 0`),
]);

export const paperEvents = pgTable('paper_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').notNull().references(() => paperAccounts.id),
  loanId: uuid('loan_id'),
  kind: text('kind').notNull(),
  amountMicro: big('amount_micro'),
  sharesUnits: big('shares_units'),
  anchorNano: big('anchor_nano'),
  detail: jsonb('detail'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, t => [
  check('paper_event_kind_ok', sql`${t.kind} in ('account_open','borrow','repay','add_collateral','sale','release','refused','buy','sell','earn_deposit','earn_withdraw','offramp_preview')`),
]);

export const telegramLinks = pgTable('telegram_links', {
  accountId: uuid('account_id').primaryKey().references(() => paperAccounts.id),
  linkCode: text('link_code').notNull().unique(),
  chatId: text('chat_id'),
  username: text('username'),
  lastAlertAt: ts('last_alert_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
});
