CREATE TABLE "borrowers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tm_user_id" text NOT NULL,
	"solana_address" text NOT NULL,
	"signer_public_key" text NOT NULL,
	"signer_kind" text DEFAULT 'device_key' NOT NULL,
	"live_allowed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "borrowers_tm_user_id_unique" UNIQUE("tm_user_id"),
	CONSTRAINT "signer_kind_ok" CHECK ("borrowers"."signer_kind" in ('device_key','passkey','server'))
);
--> statement-breakpoint
CREATE TABLE "events_seen" (
	"event_id" text PRIMARY KEY NOT NULL,
	"type" text,
	"tm_id" text,
	"payload" jsonb,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "k_snapshots" (
	"session_date" date PRIMARY KEY NOT NULL,
	"k_e12" bigint NOT NULL,
	"n" integer NOT NULL,
	"tracker_age_s" integer,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"loan_id" uuid,
	"kind" text NOT NULL,
	"ledger_only" boolean DEFAULT false NOT NULL,
	"tm_kind" text,
	"tm_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"asset_id" text,
	"qty" text,
	"amount_micro" bigint,
	"tx_hash" text,
	"explorer_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "ledger_tm_id_unique" UNIQUE("tm_id"),
	CONSTRAINT "ledger_kind_ok" CHECK ("ledger"."kind" in ('setup','buy','pledge','disburse','repay','release','liq_sell','proceeds_to_book','surplus_to_borrower')),
	CONSTRAINT "ledger_tm_kind_ok" CHECK ("ledger"."tm_kind" is null or "ledger"."tm_kind" in ('transfer','order')),
	CONSTRAINT "ledger_real_has_tm" CHECK ("ledger"."ledger_only" or "ledger"."tm_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "loans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"borrower_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"asset_id" text NOT NULL,
	"shares_units" bigint NOT NULL,
	"shares_decimals" integer NOT NULL,
	"principal_micro" bigint NOT NULL,
	"apr_bps" integer NOT NULL,
	"liq_threshold_bps" integer DEFAULT 7000 NOT NULL,
	"target_ltv_bps" integer DEFAULT 5000 NOT NULL,
	"max_ltv_bps_at_open" integer NOT NULL,
	"anchor_nano_at_open" bigint,
	"market_state_at_open" text,
	"opened_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"failure_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loan_mode_ok" CHECK ("loans"."mode" in ('live','drill')),
	CONSTRAINT "loan_status_ok" CHECK ("loans"."status" in ('draft','pledged','open','repaid','closed','liquidating','liquidated','closed_unfunded','failed')),
	CONSTRAINT "loan_shares_pos" CHECK ("loans"."shares_units" > 0),
	CONSTRAINT "loan_principal_pos" CHECK ("loans"."principal_micro" > 0),
	CONSTRAINT "loan_apr_range" CHECK ("loans"."apr_bps" between 0 and 10000),
	CONSTRAINT "loan_market_state_ok" CHECK ("loans"."market_state_at_open" is null or "loans"."market_state_at_open" in ('open','closed'))
);
--> statement-breakpoint
CREATE TABLE "preview_wallets" (
	"ip_hash" text NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "preview_wallets_ip_hash_day_pk" PRIMARY KEY("ip_hash","day")
);
--> statement-breakpoint
CREATE TABLE "price_ticks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"symbol" text NOT NULL,
	"price_nano" bigint NOT NULL,
	"source_ts" timestamp with time zone,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refusals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"loan_id" uuid,
	"inputs" jsonb,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ledger" ADD CONSTRAINT "ledger_loan_id_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_borrower_id_borrowers_id_fk" FOREIGN KEY ("borrower_id") REFERENCES "public"."borrowers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_one_disburse" ON "ledger" USING btree ("loan_id") WHERE "ledger"."kind" = 'disburse';--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_one_release" ON "ledger" USING btree ("loan_id") WHERE "ledger"."kind" = 'release';