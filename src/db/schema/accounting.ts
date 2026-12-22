import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { debtCodes } from "./master";
import { disbursements } from "./finance-ops";

/** Chart of Accounts master table. */
export const accounts = pgTable("accounts", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  position: text("position").notNull(),
  category: text("category").notNull(),
  isHeader: boolean("is_header").default(false),
  normalBalance: text("normal_balance").default("DEBIT").notNull(),
  openingDebit: numeric("opening_debit", {
    precision: 22,
    scale: 8,
  }).default("0"),
  openingCredit: numeric("opening_credit", {
    precision: 22,
    scale: 8,
  }).default("0"),
});

/** Double-entry general ledger journal transactions. */
export const journalTransactions = pgTable(
  "journal_transactions",
  {
    id: text("id").primaryKey(),
    voucherNo: text("voucher_no").notNull(),
    date: date("date").notNull(),
    description: text("description").notNull(),
    debitAccount: text("debit_account")
      .notNull()
      .references(() => accounts.code, { onUpdate: "cascade" }),
    debit: numeric("debit", { precision: 22, scale: 8 }).default("0"),
    creditAccount: text("credit_account")
      .notNull()
      .references(() => accounts.code, { onUpdate: "cascade" }),
    credit: numeric("credit", { precision: 22, scale: 8 }).default("0"),
    amount: numeric("amount", { precision: 22, scale: 8 })
      .default("0")
      .notNull(),
    projectCode: text("project_code"),
    debtCode: text("debt_code").references(() => debtCodes.code, {
      onUpdate: "cascade",
      onDelete: "set null",
    }),
    disbursementId: text("disbursement_id").references(() => disbursements.id, {
      onUpdate: "cascade",
      onDelete: "set null",
    }),
    status: text("status").default("approved").notNull(),
    createdBy: text("created_by").notNull(),
    createdByName: text("created_by_name"),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvalRequestId: text("approval_request_id"),
    receiptUrl: text("receipt_url"),
    receiptName: text("receipt_name"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("idx_journal_tx_date").on(table.date),
    index("idx_journal_tx_project").on(table.projectCode),
    index("idx_journal_tx_voucher").on(table.voucherNo),
  ]
);

/** Petty cash expense log backed by automatic journal entries. */
export const pettyCashExpenses = pgTable("petty_cash_expenses", {
  id: text("id").primaryKey(),
  date: date("date").notNull(),
  description: text("description").notNull(),
  expenseAccount: text("expense_account").notNull(),
  expenseAccountName: text("expense_account_name").notNull(),
  amount: numeric("amount", { precision: 22, scale: 8 })
    .default("0")
    .notNull(),
  receiptUrl: text("receipt_url"),
  receiptName: text("receipt_name"),
  notes: text("notes"),
  createdBy: text("created_by").notNull(),
  createdByName: text("created_by_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  journalTxId: text("journal_tx_id"),
});

/** Accounting period closing records with account balance snapshots. */
export const periodClosings = pgTable("period_closings", {
  id: text("id").primaryKey(),
  periodType: text("period_type").notNull(),
  periodYear: integer("period_year").notNull(),
  periodMonth: integer("period_month"),
  periodLabel: text("period_label").notNull(),
  closedAt: timestamp("closed_at", { withTimezone: true }).notNull(),
  closedBy: text("closed_by").notNull(),
  closedByName: text("closed_by_name").notNull(),
  totalRevenue: numeric("total_revenue", {
    precision: 22,
    scale: 8,
  }).default("0"),
  totalHpp: numeric("total_hpp", { precision: 22, scale: 8 }).default("0"),
  totalOpex: numeric("total_opex", { precision: 22, scale: 8 }).default("0"),
  netProfit: numeric("net_profit", { precision: 22, scale: 8 }).default("0"),
  totalAssets: numeric("total_assets", {
    precision: 22,
    scale: 8,
  }).default("0"),
  totalLiabilities: numeric("total_liabilities", {
    precision: 22,
    scale: 8,
  }).default("0"),
  totalEquity: numeric("total_equity", {
    precision: 22,
    scale: 8,
  }).default("0"),
  isRetainedEarningsTransferred: boolean(
    "is_retained_earnings_transferred"
  ).default(false),
  journalTxId: text("journal_tx_id"),
  status: text("status").default("CLOSED").notNull(),
  notes: text("notes"),
  accountSnapshots: jsonb("account_snapshots").$type<
    Record<string, unknown>[]
  >(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

/** Monthly PPN tax tracking entries. */
export const taxEntries = pgTable("tax_entries", {
  id: text("id").primaryKey(),
  month: integer("month").notNull(),
  monthName: text("month_name").notNull(),
  year: integer("year").default(2026).notNull(),
  omset: numeric("omset", { precision: 22, scale: 8 }).default("0"),
  pajakMasukan: numeric("pajak_masukan", {
    precision: 22,
    scale: 8,
  }).default("0"),
  ppn: numeric("ppn", { precision: 22, scale: 8 }).default("0"),
  status: text("status").default("PENDING").notNull(),
  ntpn: text("ntpn"),
  paidDate: date("paid_date"),
});
