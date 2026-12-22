CREATE TABLE IF NOT EXISTS "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"email_verified" boolean DEFAULT false,
	"roles" text[] DEFAULT '{}'::text[] NOT NULL,
	"title" text,
	"phone" text,
	"bank_name" text,
	"account_number" text,
	"account_holder" text,
	"password" text NOT NULL,
	"active" boolean DEFAULT true,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "users_username_key" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"username" text,
	"display_username" text,
	"title" text,
	"phone" text,
	"bank_name" text,
	"account_number" text,
	"account_holder" text,
	"active" boolean DEFAULT true NOT NULL,
	"is_system_developer" boolean DEFAULT false NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "permissions" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"module" text NOT NULL,
	"label" text NOT NULL,
	"description" text NOT NULL,
	"is_sensitive" boolean DEFAULT false NOT NULL,
	CONSTRAINT "permissions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_permissions" (
	"role_id" text NOT NULL,
	"permission_id" text NOT NULL,
	CONSTRAINT "role_permissions_role_id_permission_id_pk" PRIMARY KEY("role_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "roles" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"badge_color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_roles" (
	"user_id" text NOT NULL,
	"role_id" text NOT NULL,
	CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "company_info" (
	"id" text PRIMARY KEY DEFAULT 'main' NOT NULL,
	"name" text NOT NULL,
	"subtitle" text,
	"city" text,
	"period_year" integer DEFAULT 2026,
	"logo_url" text,
	"address" text,
	"phone" text,
	"email" text,
	"director_name" text,
	"director_title" text,
	"nib" text,
	"siup" text,
	"sbu" text,
	"iujk" text,
	"npwp" text,
	"pkp" text,
	"kbli" text,
	"default_password" text,
	"legal_documents" jsonb DEFAULT '[]'::jsonb,
	"updated_at" timestamp with time zone DEFAULT now(),
	"theme_palette" text DEFAULT 'NAVY',
	"custom_primary_color" text,
	"custom_sidebar_color" text,
	"vendor_number" text,
	"invoice_number_format" text,
	"letterhead_header_url" text,
	"letterhead_footer_url" text,
	"bank_name" text,
	"bank_account_number" text,
	"bank_account_holder" text,
	"stamp_url" text,
	"director_signature_url" text,
	"sj_signature_url" text,
	"sj_signer_name" text,
	"platform_fee_enabled" boolean DEFAULT true,
	"platform_fee_label" text DEFAULT 'PaDi UMKM',
	"platform_fee_rate" numeric(10, 6) DEFAULT 0.015,
	"client_location_label" text DEFAULT 'Plant',
	"default_client_category" text DEFAULT 'SBI',
	"legacy_cutoff_date" date,
	"feature_flags" jsonb DEFAULT '{}'::jsonb,
	"gdrive_backup_config" jsonb DEFAULT '{}'::jsonb
);
--> statement-breakpoint
ALTER TABLE "company_info" ADD COLUMN IF NOT EXISTS "platform_fee_enabled" boolean DEFAULT true;
--> statement-breakpoint
ALTER TABLE "company_info" ADD COLUMN IF NOT EXISTS "platform_fee_label" text DEFAULT 'PaDi UMKM';
--> statement-breakpoint
ALTER TABLE "company_info" ADD COLUMN IF NOT EXISTS "platform_fee_rate" numeric(10, 6) DEFAULT 0.015;
--> statement-breakpoint
ALTER TABLE "company_info" ADD COLUMN IF NOT EXISTS "client_location_label" text DEFAULT 'Plant';
--> statement-breakpoint
ALTER TABLE "company_info" ADD COLUMN IF NOT EXISTS "default_client_category" text DEFAULT 'SBI';
--> statement-breakpoint
ALTER TABLE "company_info" ADD COLUMN IF NOT EXISTS "legacy_cutoff_date" date;
--> statement-breakpoint
ALTER TABLE "company_info" ADD COLUMN IF NOT EXISTS "feature_flags" jsonb DEFAULT '{}'::jsonb;
--> statement-breakpoint
ALTER TABLE "company_info" ADD COLUMN IF NOT EXISTS "gdrive_backup_config" jsonb DEFAULT '{}'::jsonb;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "system_metadata" (
	"key" text PRIMARY KEY NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "debt_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"type" text DEFAULT 'HUTANG' NOT NULL,
	"owner_name" text NOT NULL,
	"opening_balance" numeric(22, 8) DEFAULT 0,
	"account_code" text,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "master_data" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"address" text,
	"phone" text,
	"account_number" text,
	"bank_name" text,
	"tracking_url" text,
	"active" boolean DEFAULT true,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pic_contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"plant" text,
	"company" text,
	"role" text,
	"phone" text,
	"email" text,
	"notes" text,
	"active" boolean DEFAULT true,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "purchase_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"po_number" text NOT NULL,
	"vso_number" text,
	"client_name" text NOT NULL,
	"plant" text NOT NULL,
	"po_date" date,
	"due_date" date,
	"order_category" text DEFAULT 'BARANG' NOT NULL,
	"is_padi" boolean DEFAULT true,
	"has_ppn" boolean DEFAULT true,
	"notes" text,
	"invoice_number" text,
	"invoice_date" date,
	"tax_invoice_number" text,
	"tax_invoice_date" date,
	"bast_number" text,
	"bast_date" date,
	"disbursement_status" text DEFAULT 'BELUM CAIR' NOT NULL,
	"payment_date" date,
	"disbursement_bank" text,
	"disbursement_ref" text,
	"po_file_url" text,
	"po_file_name" text,
	"invoice_file_url" text,
	"invoice_file_name" text,
	"tax_invoice_file_url" text,
	"tax_invoice_file_name" text,
	"bast_file_url" text,
	"bast_file_name" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	"dpp_amount" numeric(22, 8) DEFAULT 0,
	"ppn_amount" numeric(22, 8) DEFAULT 0,
	"pph_amount" numeric(22, 8) DEFAULT 0,
	"contract_value" numeric(22, 8) DEFAULT 0,
	"padi_fee_estimate" numeric(22, 8) DEFAULT 0,
	"padi_net_estimate" numeric(22, 8) DEFAULT 0,
	"bank_received" numeric(22, 8) DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "projects" (
	"code" text PRIMARY KEY NOT NULL,
	"internal_po_code" text,
	"parent_group_id" text,
	"po_item_index" integer DEFAULT 1,
	"po_item_total" integer DEFAULT 1,
	"po_status_type" text DEFAULT 'HAS_PO' NOT NULL,
	"current_phase" integer DEFAULT 1 NOT NULL,
	"work_status" text DEFAULT 'PO_BARU' NOT NULL,
	"month" text,
	"po_number" text,
	"name" text NOT NULL,
	"client_type" text DEFAULT 'SBI' NOT NULL,
	"client_name" text NOT NULL,
	"po_date" date,
	"due_date" date,
	"plant" text,
	"mm_number" text,
	"vso_number" text,
	"pic_id" text,
	"pic_name" text,
	"pic_phone" text,
	"qty" numeric(22, 8) DEFAULT 1,
	"unit" text DEFAULT 'EA',
	"po_unit_price" numeric(22, 8) DEFAULT 0,
	"po_total_before_tax" numeric(22, 8) DEFAULT 0,
	"dpp_amount" numeric(22, 8) DEFAULT 0,
	"ppn_amount" numeric(22, 8) DEFAULT 0,
	"contract_value" numeric(22, 8) DEFAULT 0,
	"is_padi" boolean DEFAULT false,
	"has_ppn" boolean DEFAULT true,
	"has_pph" boolean DEFAULT false,
	"pph_amount" numeric(22, 8) DEFAULT 0,
	"padi_fee_estimate" numeric(22, 8) DEFAULT 0,
	"padi_net_estimate" numeric(22, 8) DEFAULT 0,
	"bank_received" numeric(22, 8) DEFAULT 0,
	"buy_unit_price" numeric(22, 8) DEFAULT 0,
	"buy_total" numeric(22, 8) DEFAULT 0,
	"supplier_name" text,
	"purchase_date" date,
	"purchased_by_name" text,
	"arrived_at_office_date" date,
	"sent_to_plant_date" date,
	"shipping_courier" text,
	"tracking_number" text,
	"shipping_cost" numeric(22, 8) DEFAULT 0,
	"is_free_shipping" boolean DEFAULT false,
	"plant_receive_status" text DEFAULT 'BELUM',
	"plant_receive_date" date,
	"invoice_number" text,
	"faktur_pajak_number" text,
	"invoice_date" date,
	"disbursement_status" text DEFAULT 'BELUM CAIR',
	"paid_date" date,
	"disbursement_id" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	"has_dp" boolean DEFAULT false,
	"dp_paid_amount" numeric(22, 8) DEFAULT 0,
	"is_legacy_invoice" boolean DEFAULT false,
	"legacy_status" varchar(50),
	"tax_invoice_number" text,
	"invoice_file_url" text,
	"invoice_file_name" text,
	"faktur_file_url" text,
	"faktur_file_name" text,
	"bast_number" text,
	"bast_date" date,
	"bast_file_url" text,
	"bast_file_name" text,
	"sj_file_url" text,
	"sj_file_name" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "accounts" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"position" text NOT NULL,
	"category" text NOT NULL,
	"is_header" boolean DEFAULT false,
	"normal_balance" text DEFAULT 'DEBIT' NOT NULL,
	"opening_debit" numeric(22, 8) DEFAULT 0,
	"opening_credit" numeric(22, 8) DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "disbursements" (
	"id" text PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"total_received" numeric(22, 8) NOT NULL,
	"bank_account" text NOT NULL,
	"bank_account_name" text NOT NULL,
	"reference_number" text,
	"transfer_proof_url" text,
	"transfer_proof_name" text,
	"notes" text,
	"paid_projects" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_by_name" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "journal_transactions" (
	"id" text PRIMARY KEY NOT NULL,
	"voucher_no" text NOT NULL,
	"date" date NOT NULL,
	"description" text NOT NULL,
	"debit_account" text NOT NULL,
	"debit" numeric(22, 8) DEFAULT 0,
	"credit_account" text NOT NULL,
	"credit" numeric(22, 8) DEFAULT 0,
	"amount" numeric(22, 8) DEFAULT 0 NOT NULL,
	"project_code" text,
	"debt_code" text,
	"disbursement_id" text,
	"status" text DEFAULT 'approved' NOT NULL,
	"created_by" text NOT NULL,
	"created_by_name" text,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"approval_request_id" text,
	"receipt_url" text,
	"receipt_name" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "period_closings" (
	"id" text PRIMARY KEY NOT NULL,
	"period_type" text NOT NULL,
	"period_year" integer NOT NULL,
	"period_month" integer,
	"period_label" text NOT NULL,
	"closed_at" timestamp with time zone NOT NULL,
	"closed_by" text NOT NULL,
	"closed_by_name" text NOT NULL,
	"total_revenue" numeric(22, 8) DEFAULT 0,
	"total_hpp" numeric(22, 8) DEFAULT 0,
	"total_opex" numeric(22, 8) DEFAULT 0,
	"net_profit" numeric(22, 8) DEFAULT 0,
	"total_assets" numeric(22, 8) DEFAULT 0,
	"total_liabilities" numeric(22, 8) DEFAULT 0,
	"total_equity" numeric(22, 8) DEFAULT 0,
	"is_retained_earnings_transferred" boolean DEFAULT false,
	"journal_tx_id" text,
	"status" text DEFAULT 'CLOSED' NOT NULL,
	"notes" text,
	"account_snapshots" jsonb,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "petty_cash_expenses" (
	"id" text PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"description" text NOT NULL,
	"expense_account" text NOT NULL,
	"expense_account_name" text NOT NULL,
	"amount" numeric(22, 8) DEFAULT 0 NOT NULL,
	"receipt_url" text,
	"receipt_name" text,
	"notes" text,
	"created_by" text NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"journal_tx_id" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tax_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"month" integer NOT NULL,
	"month_name" text NOT NULL,
	"year" integer DEFAULT 2026 NOT NULL,
	"omset" numeric(22, 8) DEFAULT 0,
	"pajak_masukan" numeric(22, 8) DEFAULT 0,
	"ppn" numeric(22, 8) DEFAULT 0,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"ntpn" text,
	"paid_date" date
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "approvals" (
	"id" text PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"category" text NOT NULL,
	"amount" numeric(22, 8) DEFAULT 0 NOT NULL,
	"project_code" text,
	"po_number" text,
	"vendor_name" text,
	"qty" numeric(22, 8),
	"unit" text,
	"buy_unit_price" numeric(22, 8),
	"po_unit_price" numeric(22, 8),
	"po_total" numeric(22, 8),
	"item_breakdowns" jsonb,
	"shipping_type" text,
	"shipping_courier" text,
	"tracking_number" text,
	"marking_code" text,
	"origin_tracking_code" text,
	"target_bank_name" text,
	"target_account_number" text,
	"target_account_holder" text,
	"request_attachment_url" text,
	"request_attachment_name" text,
	"debit_account" text DEFAULT '1114',
	"credit_account" text DEFAULT '1111',
	"auto_post_to_hpp" boolean DEFAULT false,
	"transfer_proof_url" text,
	"transfer_proof_name" text,
	"journal_tx_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_by" text NOT NULL,
	"requested_by_name" text,
	"reviewed_by" text,
	"reviewed_by_name" text,
	"reviewed_at" date,
	"review_notes" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"is_dp" boolean DEFAULT false
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"timestamp" timestamp with time zone DEFAULT now(),
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"actor_username" text NOT NULL,
	"actor_name" text NOT NULL,
	"details" jsonb,
	"ip_address" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "documents" (
	"id" text PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"file_url" text NOT NULL,
	"file_name" text NOT NULL,
	"project_code" text,
	"po_number" text,
	"uploaded_by_name" text,
	"uploaded_at" timestamp with time zone DEFAULT now(),
	"notes" text,
	"uploaded_by" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "generated_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"doc_type" text NOT NULL,
	"doc_number" text NOT NULL,
	"title" text,
	"client_name" text,
	"date" date,
	"has_ppn" boolean DEFAULT false,
	"subtotal" numeric(22, 8) DEFAULT 0,
	"dpp_amount" numeric(22, 8) DEFAULT 0,
	"ppn_amount" numeric(22, 8) DEFAULT 0,
	"total_amount" numeric(22, 8) DEFAULT 0,
	"payload" jsonb,
	"created_by" text,
	"created_by_name" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'account_user_id_user_id_fk') THEN
		ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'session_user_id_user_id_fk') THEN
		ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'role_permissions_role_id_roles_id_fk') THEN
		ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'role_permissions_permission_id_permissions_id_fk') THEN
		ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_roles_user_id_user_id_fk') THEN
		ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_roles_role_id_roles_id_fk') THEN
		ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname IN ('projects_internal_po_code_fkey', 'projects_internal_po_code_purchase_orders_id_fk')) THEN
		ALTER TABLE "projects" ADD CONSTRAINT "projects_internal_po_code_fkey" FOREIGN KEY ("internal_po_code") REFERENCES "public"."purchase_orders"("id") ON DELETE set null ON UPDATE cascade;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname IN ('journal_transactions_debit_account_fkey', 'journal_transactions_debit_account_accounts_code_fk')) THEN
		ALTER TABLE "journal_transactions" ADD CONSTRAINT "journal_transactions_debit_account_fkey" FOREIGN KEY ("debit_account") REFERENCES "public"."accounts"("code") ON DELETE no action ON UPDATE cascade;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname IN ('journal_transactions_credit_account_fkey', 'journal_transactions_credit_account_accounts_code_fk')) THEN
		ALTER TABLE "journal_transactions" ADD CONSTRAINT "journal_transactions_credit_account_fkey" FOREIGN KEY ("credit_account") REFERENCES "public"."accounts"("code") ON DELETE no action ON UPDATE cascade;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname IN ('journal_transactions_debt_code_fkey', 'journal_transactions_debt_code_debt_codes_code_fk')) THEN
		ALTER TABLE "journal_transactions" ADD CONSTRAINT "journal_transactions_debt_code_fkey" FOREIGN KEY ("debt_code") REFERENCES "public"."debt_codes"("code") ON DELETE set null ON UPDATE cascade;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname IN ('journal_transactions_disbursement_id_fkey', 'journal_transactions_disbursement_id_disbursements_id_fk')) THEN
		ALTER TABLE "journal_transactions" ADD CONSTRAINT "journal_transactions_disbursement_id_fkey" FOREIGN KEY ("disbursement_id") REFERENCES "public"."disbursements"("id") ON DELETE set null ON UPDATE cascade;
	END IF;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_account_user_id" ON "account" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_session_user_id" ON "session" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_verification_identifier" ON "verification" USING btree ("identifier");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_projects_disb_status" ON "projects" USING btree ("disbursement_status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_projects_internal_po" ON "projects" USING btree ("internal_po_code");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_projects_po_num" ON "projects" USING btree ("po_number");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_projects_work_status" ON "projects" USING btree ("work_status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_disb" ON "purchase_orders" USING btree ("disbursement_status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_journal_tx_date" ON "journal_transactions" USING btree ("date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_journal_tx_project" ON "journal_transactions" USING btree ("project_code");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_journal_tx_voucher" ON "journal_transactions" USING btree ("voucher_no");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_approvals_date" ON "approvals" USING btree ("date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_approvals_project_code" ON "approvals" USING btree ("project_code");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_approvals_status" ON "approvals" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_audit_logs_timestamp" ON "audit_logs" USING btree ("timestamp");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_documents_project_code" ON "documents" USING btree ("project_code");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_gen_docs_date" ON "generated_documents" USING btree ("date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_gen_docs_type" ON "generated_documents" USING btree ("doc_type");
