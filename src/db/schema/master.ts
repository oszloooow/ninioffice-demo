import {
  boolean,
  numeric,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/** Master reference items (suppliers, clients, plants, units, banks, shipping couriers, expense categories). */
export const masterData = pgTable("master_data", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  name: text("name").notNull(),
  code: text("code"),
  address: text("address"),
  phone: text("phone"),
  accountNumber: text("account_number"),
  bankName: text("bank_name"),
  trackingUrl: text("tracking_url"),
  active: boolean("active").default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

/** Client plant/site Person-In-Charge contact directory. */
export const picContacts = pgTable("pic_contacts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  plant: text("plant"),
  company: text("company"),
  role: text("role"),
  phone: text("phone"),
  email: text("email"),
  notes: text("notes"),
  active: boolean("active").default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

/** Named debt and receivable tracking codes linked to general ledger accounts. */
export const debtCodes = pgTable("debt_codes", {
  code: text("code").primaryKey(),
  type: text("type").default("HUTANG").notNull(),
  ownerName: text("owner_name").notNull(),
  openingBalance: numeric("opening_balance", {
    precision: 22,
    scale: 8,
  }).default("0"),
  accountCode: text("account_code"),
  notes: text("notes"),
});
