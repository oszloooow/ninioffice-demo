ALTER TABLE "projects" ADD COLUMN "purchase_origin" text DEFAULT 'LOKAL';--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "origin_tracking_code" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "marking_code" text;