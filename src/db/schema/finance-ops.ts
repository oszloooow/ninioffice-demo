import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/** Fund requisition and approval workflow requests (`APR-*`). */
export const approvals = pgTable(
  "approvals",
  {
    id: text("id").primaryKey(),
    date: date("date").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    category: text("category").notNull(),
    amount: numeric("amount", { precision: 22, scale: 8 })
      .default("0")
      .notNull(),
    projectCode: text("project_code"),
    poNumber: text("po_number"),
    vendorName: text("vendor_name"),
    qty: numeric("qty", { precision: 22, scale: 8 }),
    unit: text("unit"),
    buyUnitPrice: numeric("buy_unit_price", { precision: 22, scale: 8 }),
    poUnitPrice: numeric("po_unit_price", { precision: 22, scale: 8 }),
    poTotal: numeric("po_total", { precision: 22, scale: 8 }),
    itemBreakdowns: jsonb("item_breakdowns").$type<Record<string, unknown>[]>(),
    shippingType: text("shipping_type"),
    shippingCourier: text("shipping_courier"),
    trackingNumber: text("tracking_number"),
    markingCode: text("marking_code"),
    originTrackingCode: text("origin_tracking_code"),
    targetBankName: text("target_bank_name"),
    targetAccountNumber: text("target_account_number"),
    targetAccountHolder: text("target_account_holder"),
    requestAttachmentUrl: text("request_attachment_url"),
    requestAttachmentName: text("request_attachment_name"),
    debitAccount: text("debit_account").default("1114"),
    creditAccount: text("credit_account").default("1111"),
    autoPostToHpp: boolean("auto_post_to_hpp").default(false),
    transferProofUrl: text("transfer_proof_url"),
    transferProofName: text("transfer_proof_name"),
    journalTxId: text("journal_tx_id"),
    status: text("status").default("pending").notNull(),
    requestedBy: text("requested_by").notNull(),
    requestedByName: text("requested_by_name"),
    reviewedBy: text("reviewed_by"),
    reviewedByName: text("reviewed_by_name"),
    reviewedAt: date("reviewed_at"),
    reviewNotes: text("review_notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    isDp: boolean("is_dp").default(false),
  },
  (table) => [
    index("idx_approvals_date").on(table.date),
    index("idx_approvals_project_code").on(table.projectCode),
    index("idx_approvals_status").on(table.status),
  ]
);

/** Batch bank settlement disbursements (`DISB-*`) received from clients/platforms. */
export const disbursements = pgTable("disbursements", {
  id: text("id").primaryKey(),
  date: date("date").notNull(),
  totalReceived: numeric("total_received", {
    precision: 22,
    scale: 8,
  }).notNull(),
  bankAccount: text("bank_account").notNull(),
  bankAccountName: text("bank_account_name").notNull(),
  referenceNumber: text("reference_number"),
  transferProofUrl: text("transfer_proof_url"),
  transferProofName: text("transfer_proof_name"),
  notes: text("notes"),
  paidProjects: jsonb("paid_projects")
    .$type<Record<string, unknown>[]>()
    .default(sql`'[]'::jsonb`)
    .notNull(),
  createdBy: text("created_by").notNull(),
  createdByName: text("created_by_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});
