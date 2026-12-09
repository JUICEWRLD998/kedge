CREATE TABLE "paper_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shares_units" bigint NOT NULL,
	"cash_micro" bigint DEFAULT 0 NOT NULL,
	"start_usd" integer NOT NULL,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paper_shares_nonneg" CHECK ("paper_accounts"."shares_units" >= 0),
	CONSTRAINT "paper_cash_nonneg" CHECK ("paper_accounts"."cash_micro" >= 0)
);
--> statement-breakpoint
CREATE TABLE "paper_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"loan_id" uuid,
	"kind" text NOT NULL,
	"amount_micro" bigint,
	"shares_units" bigint,
	"anchor_nano" bigint,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paper_event_kind_ok" CHECK ("paper_events"."kind" in ('account_open','borrow','repay','add_collateral','sale','release','refused'))
);
--> statement-breakpoint
CREATE TABLE "paper_loans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"shares_units" bigint NOT NULL,
	"shares_decimals" integer NOT NULL,
	"principal_micro" bigint NOT NULL,
	"accrued_micro" bigint DEFAULT 0 NOT NULL,
	"accrual_at" timestamp with time zone NOT NULL,
	"apr_bps" integer NOT NULL,
	"liq_threshold_bps" integer DEFAULT 7000 NOT NULL,
	"target_ltv_bps" integer DEFAULT 5000 NOT NULL,
	"max_ltv_bps_at_open" integer NOT NULL,
	"anchor_nano_at_open" bigint NOT NULL,
	"market_state_at_open" text NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "paper_loan_status_ok" CHECK ("paper_loans"."status" in ('open','liquidating','closed','liquidated')),
	CONSTRAINT "paper_loan_principal_nonneg" CHECK ("paper_loans"."principal_micro" >= 0),
	CONSTRAINT "paper_loan_shares_nonneg" CHECK ("paper_loans"."shares_units" >= 0)
);
--> statement-breakpoint
ALTER TABLE "paper_events" ADD CONSTRAINT "paper_events_account_id_paper_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."paper_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_loans" ADD CONSTRAINT "paper_loans_account_id_paper_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."paper_accounts"("id") ON DELETE no action ON UPDATE no action;