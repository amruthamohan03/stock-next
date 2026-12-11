ALTER TABLE "stock_serial_tracking_t" ADD COLUMN "updated_by" integer;--> statement-breakpoint
ALTER TABLE "stock_serial_tracking_t" ADD COLUMN "display" varchar(1) DEFAULT 'Y' NOT NULL;