import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/** Single-tenant company profile, legal documents, theme presets, and SaaS/GDrive configuration. */
export const companyInfo = pgTable("company_info", {
  id: text("id").default("main").primaryKey(),
  name: text("name").notNull(),
  subtitle: text("subtitle"),
  city: text("city"),
  periodYear: integer("period_year").default(2026),
  logoUrl: text("logo_url"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  directorName: text("director_name"),
  directorTitle: text("director_title"),
  nib: text("nib"),
  siup: text("siup"),
  sbu: text("sbu"),
  iujk: text("iujk"),
  npwp: text("npwp"),
  pkp: text("pkp"),
  kbli: text("kbli"),
  defaultPassword: text("default_password"),
  legalDocuments: jsonb("legal_documents")
    .$type<Record<string, unknown>[]>()
    .default(sql`'[]'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  themePalette: text("theme_palette").default("NAVY"),
  customPrimaryColor: text("custom_primary_color"),
  customSidebarColor: text("custom_sidebar_color"),
  vendorNumber: text("vendor_number"),
  invoiceNumberFormat: text("invoice_number_format"),
  letterheadHeaderUrl: text("letterhead_header_url"),
  letterheadFooterUrl: text("letterhead_footer_url"),
  bankName: text("bank_name"),
  bankAccountNumber: text("bank_account_number"),
  bankAccountHolder: text("bank_account_holder"),
  stampUrl: text("stamp_url"),
  directorSignatureUrl: text("director_signature_url"),
  sjSignatureUrl: text("sj_signature_url"),
  sjSignerName: text("sj_signer_name"),
  platformFeeEnabled: boolean("platform_fee_enabled").default(true),
  platformFeeLabel: text("platform_fee_label").default("PaDi UMKM"),
  platformFeeRate: numeric("platform_fee_rate", {
    precision: 10,
    scale: 6,
  }).default("0.015"),
  clientLocationLabel: text("client_location_label").default("Plant"),
  defaultClientCategory: text("default_client_category").default("SBI"),
  legacyCutoffDate: date("legacy_cutoff_date"),
  featureFlags: jsonb("feature_flags")
    .$type<Record<string, boolean>>()
    .default(sql`'{}'::jsonb`),
  gdriveBackupConfig: jsonb("gdrive_backup_config")
    .$type<Record<string, unknown>>()
    .default(sql`'{}'::jsonb`),
});

/** System metadata store tracking store/schema revision timestamps. */
export const systemMetadata = pgTable("system_metadata", {
  key: text("key").primaryKey(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});
