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
