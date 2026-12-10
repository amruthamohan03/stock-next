ALTER TABLE "income_tax_statement_t" ADD COLUMN "status" varchar(20) DEFAULT 'DRAFT' NOT NULL;--> statement-breakpoint
ALTER TABLE "income_tax_statement_t" ADD COLUMN "submitted_at" timestamp;--> statement-breakpoint
ALTER TABLE "income_tax_statement_t" ADD COLUMN "submitted_by" integer;