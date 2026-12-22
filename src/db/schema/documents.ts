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

/** Uploaded digital project/PO documents archive. */
export const documents = pgTable(
  "documents",
  {
    id: text("id").primaryKey(),
    category: text("category").notNull(),
    title: text("title").notNull(),
    fileUrl: text("file_url").notNull(),
    fileName: text("file_name").notNull(),
    projectCode: text("project_code"),
    poNumber: text("po_number"),
    uploadedByName: text("uploaded_by_name"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).defaultNow(),
    notes: text("notes"),
    uploadedBy: text("uploaded_by"),
  },
  (table) => [index("idx_documents_project_code").on(table.projectCode)]
);

/** Generated business documents (Quotations, Faktur/Kwitansi, BAST/Surat Jalan). */
export const generatedDocuments = pgTable(
  "generated_documents",
  {
    id: text("id").primaryKey(),
    docType: text("doc_type").notNull(),
    docNumber: text("doc_number").notNull(),
    title: text("title"),
    clientName: text("client_name"),
    date: date("date"),
    hasPpn: boolean("has_ppn").default(false),
    subtotal: numeric("subtotal", { precision: 22, scale: 8 }).default("0"),
    dppAmount: numeric("dpp_amount", { precision: 22, scale: 8 }).default("0"),
    ppnAmount: numeric("ppn_amount", { precision: 22, scale: 8 }).default("0"),
    totalAmount: numeric("total_amount", {
      precision: 22,
      scale: 8,
    }).default("0"),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    createdBy: text("created_by"),
    createdByName: text("created_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("idx_gen_docs_date").on(table.date),
    index("idx_gen_docs_type").on(table.docType),
  ]
);

/** Immutable audit trail recording state-changing actions across modules. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    timestamp: timestamp("timestamp", { withTimezone: true }).defaultNow(),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    actorUsername: text("actor_username").notNull(),
    actorName: text("actor_name").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>(),
    ipAddress: text("ip_address"),
  },
  (table) => [index("idx_audit_logs_timestamp").on(table.timestamp)]
);
