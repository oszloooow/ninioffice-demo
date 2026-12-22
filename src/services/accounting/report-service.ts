import { and, asc, eq, gte, lte, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, type Database } from "@/db";
import {
  accounts,
  companyInfo,
  debtCodes,
  journalTransactions,
} from "@/db/schema";
import { ApiError } from "@/lib/rbac";

export interface ReportPeriodFilter {
  month?: string;
  year?: string;
  startDate?: string;
  endDate?: string;
  cumulativeUpToMonth?: boolean;
}

export interface ReportAccountInput {
  code: string;
  name: string;
  position: string;
  category: string;
  isHeader?: boolean | null;
  normalBalance?: string | null;
  openingDebit?: number | string | null;
  openingCredit?: number | string | null;
}

export interface ReportAccountSummary {
  code: string;
  name: string;
  position: string;
  category: string;
  isHeader: boolean;
  normalBalance: "DEBIT" | "CREDIT";
  openingDebit: number;
  openingCredit: number;
}

export interface AccountBalanceRow {
  account: ReportAccountSummary;
  balance: number;
}

export interface ReportJournalInput {
  id: string;
  voucherNo?: string | null;
  date: string | Date;
  description: string;
  debitAccount: string;
  debit: number | string | null;
  creditAccount: string;
  credit: number | string | null;
  amount?: number | string | null;
  projectCode?: string | null;
  debtCode?: string | null;
  status: string;
  createdAt?: string | Date | null;
}

export interface NormalizedReportJournal {
  id: string;
  voucherNo: string;
  date: string;
  description: string;
  debitAccount: string;
  debit: number;
  creditAccount: string;
  credit: number;
  amount: number;
  projectCode: string | null;
  debtCode: string | null;
  status: string;
  createdAt: string | null;
}

export interface ReportDebtCodeInput {
  code: string;
  type: string;
  ownerName: string;
  openingBalance?: number | string | null;
  accountCode?: string | null;
  notes?: string | null;
}

export interface IncomeStatementReport {
  revenueAccounts: AccountBalanceRow[];
  totalRevenue: number;
  projectExpenseAccounts: AccountBalanceRow[];
  totalProjectExpense: number;
  grossProfit: number;
  operationalExpenseAccounts: AccountBalanceRow[];
  totalOperationalExpense: number;
  profitBeforeTax: number;
  pph21Expense: number;
  netProfitAfterTax: number;
}

export interface BalanceSheetDiagnostic {
  diff: number;
  isBalanced: boolean;
  unbalancedTransactions: {
    id: string;
    voucherNo: string;
    date: string;
    description: string;
    debit: number;
    credit: number;
    diff: number;
    projectCode: string | null;
  }[];
  unmappedAccounts: string[];
  reconciliation: {
    totalAssets: number;
    totalLiabilities: number;
    totalEquityBeforeProfit: number;
    netProfit: number;
    totalLiabilitiesAndEquity: number;
  };
}

export interface BalanceSheetReport {
  currentAssets: AccountBalanceRow[];
  totalCurrentAssets: number;
  fixedAssets: AccountBalanceRow[];
  totalFixedAssets: number;
  totalAssets: number;
  liabilities: AccountBalanceRow[];
  totalLiabilities: number;
  equities: AccountBalanceRow[];
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  isBalanced: boolean;
  diagnostic: BalanceSheetDiagnostic;
}

export interface LedgerEntry {
  txId: string;
  voucherNo: string;
  date: string;
  description: string;
  projectCode: string;
  debtCode: string | null;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface AccountLedger {
  account: ReportAccountSummary;
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  entries: LedgerEntry[];
}

export interface DebtSummaryItem {
  code: string;
  type: "HUTANG" | "PIUTANG";
  ownerName: string;
  openingBalance: number;
  accountCode: string;
  notes: string | null;
}

export interface DebtSummaryRow {
  item: DebtSummaryItem;
  addition: number;
  payment: number;
  endingBalance: number;
  txCount: number;
}

export interface DebtAccountReconciliation {
  accountCode: string;
  hutangEndingBalance: number;
  piutangEndingBalance: number;
  netDebtBalance: number;
}

export interface DebtSummaryReport {
  rows: DebtSummaryRow[];
  totalHutang: number;
  totalPiutang: number;
  totalAccounts: number;
  accountReconciliation: DebtAccountReconciliation[];
}

export interface ReportCompanySummary {
  name: string;
  subtitle: string | null;
  city: string | null;
  periodYear: number;
  logoUrl: string | null;
  nib: string | null;
  npwp: string | null;
  directorName: string | null;
  directorTitle: string | null;
  directorSignatureUrl: string | null;
  stampUrl: string | null;
  legacyCutoffDate: string | null;
}

const SCALE_FACTOR = 100_000_000n;

/**
 * Parses a numeric value or decimal string into exact `10^-8` scaled `bigint` fixed-point units,
 * preventing IEEE-754 floating-point ULP drift on large IDR totals.
 */
function toScaled8(value: number | string | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;

  let rawStr: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value === 0) return 0n;
    const direct = String(value);
    if (!/[eE]/.test(direct)) {
      const dotIdx = direct.indexOf(".");
      const fracLen = dotIdx >= 0 ? direct.length - dotIdx - 1 : 0;
      rawStr = fracLen <= 8 ? direct : value.toFixed(8);
    } else {
      rawStr = value.toFixed(8);
    }
  } else {
    rawStr = value.trim();
    if (!rawStr) return 0n;
    if (/[eE]/.test(rawStr)) {
      const num = Number(rawStr);
      if (!Number.isFinite(num) || num === 0) return 0n;
      rawStr = num.toFixed(8);
    }
  }

  const neg = rawStr.startsWith("-");
  const unsigned =
    rawStr.startsWith("-") || rawStr.startsWith("+") ? rawStr.slice(1) : rawStr;
  if (!/^\d+(\.\d+)?$/.test(unsigned)) {
    const num = Number(rawStr);
    if (!Number.isFinite(num) || num === 0) return 0n;
    return toScaled8(num.toFixed(8));
  }

  const [intPartRaw, fracPartRaw = ""] = unsigned.split(".");
  const intPart = BigInt(intPartRaw || "0");
  const fracPadded = (fracPartRaw + "00000000").slice(0, 8);
  let fracPart = BigInt(fracPadded);

  if (fracPartRaw.length > 8 && fracPartRaw[8] >= "5") {
    fracPart += 1n;
  }

  const total = intPart * SCALE_FACTOR + fracPart;
  return neg ? -total : total;
}

function fromScaled8(scaled: bigint): number {
  if (scaled === 0n) return 0;
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const intPart = abs / SCALE_FACTOR;
  const fracPart = abs % SCALE_FACTOR;
  if (fracPart === 0n) {
    const num = Number(intPart);
    return neg ? -num : num;
  }
  const fracStr = fracPart.toString().padStart(8, "0").replace(/0+$/, "");
  return Number(`${neg ? "-" : ""}${intPart.toString()}.${fracStr}`);
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [yStr, mStr, dStr] = dateStr.split("-");
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    !Number.isNaN(probe.getTime()) &&
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

const optionalIsoDateSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === "" ? undefined : v))
  .refine((v) => v === undefined || isValidCalendarDate(v), {
    message: "Format tanggal filter wajib YYYY-MM-DD yang valid.",
  });

const optionalBooleanParamSchema = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (typeof v === "boolean") return v;
    return v === "true";
  });

export const reportPeriodFilterSchema = z.object({
  month: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v === "" ? undefined : v))
    .refine(
      (v) =>
        v === undefined ||
        v === "ALL" ||
        v === "CUSTOM" ||
        /^(0?[1-9]|1[0-2])$/.test(v) ||
        /^\d{4}-(0[1-9]|1[0-2])$/.test(v),
      {
        message:
          "Parameter bulan tidak valid. Gunakan ALL, CUSTOM, 01-12, atau YYYY-MM.",
      }
    ),
  year: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v === "" ? undefined : v))
    .refine((v) => v === undefined || v === "ALL" || /^\d{4}$/.test(v), {
      message: "Parameter tahun tidak valid. Gunakan ALL atau 4 digit YYYY.",
    }),
  startDate: optionalIsoDateSchema,
  endDate: optionalIsoDateSchema,
  cumulativeUpToMonth: optionalBooleanParamSchema,
});

export const generalLedgerQuerySchema = reportPeriodFilterSchema.extend({
  accountCode: z
    .string({ required_error: "Parameter accountCode wajib diisi." })
    .trim()
    .min(1, "Parameter accountCode wajib diisi.")
    .max(32, "Kode akun maksimal 32 karakter."),
});

function extractQueryObject(
  searchParams: URLSearchParams
): Record<string, string | undefined> {
  const keys = [
    "month",
    "year",
    "startDate",
    "endDate",
    "cumulativeUpToMonth",
    "accountCode",
  ];
  const out: Record<string, string | undefined> = {};
  for (const key of keys) {
    const val = searchParams.get(key);
    if (val !== null) {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Validates URL query parameters for balance-sheet, income-statement, and debt-summary endpoints.
 */
export function parseReportQueryParams(
  searchParams: URLSearchParams
): ReportPeriodFilter {
  const parsed = reportPeriodFilterSchema.safeParse(
    extractQueryObject(searchParams)
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Parameter filter laporan tidak valid.",
      parsed.error.issues
    );
  }
  return parsed.data;
}

/**
 * Validates URL query parameters for the general-ledger endpoint (requiring `accountCode`).
 */
export function parseGeneralLedgerQueryParams(
  searchParams: URLSearchParams
): ReportPeriodFilter & { accountCode: string } {
  const parsed = generalLedgerQuerySchema.safeParse(
    extractQueryObject(searchParams)
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ||
        "Parameter query buku besar tidak valid.",
      parsed.error.issues
    );
  }
  return parsed.data;
}

interface NormalizedPeriodFilter {
  mode: "ALL" | "CUSTOM" | "MONTH" | "YEAR";
  month: string | null;
  year: string | null;
  startDate: string | null;
  endDate: string | null;
  cumulativeUpToMonth: boolean;
}

function normalizePeriodFilter(
  filter?: ReportPeriodFilter
): NormalizedPeriodFilter {
  const rawMonth = filter?.month?.trim() || "";
  const rawYear = filter?.year?.trim() || "";
  const startDate = filter?.startDate?.trim() || null;
  const endDate = filter?.endDate?.trim() || null;
  const cumulativeUpToMonth = Boolean(filter?.cumulativeUpToMonth);

  if (rawMonth === "CUSTOM") {
    return {
      mode: "CUSTOM",
      month: null,
      year: null,
      startDate,
      endDate,
      cumulativeUpToMonth: false,
    };
  }

  let normalizedMonth: string | null = null;
  let normalizedYear: string | null =
    rawYear && rawYear !== "ALL" ? rawYear : null;

  if (rawMonth && rawMonth !== "ALL") {
    if (/^\d{4}-\d{2}$/.test(rawMonth)) {
      if (!normalizedYear) {
        normalizedYear = rawMonth.slice(0, 4);
      }
      normalizedMonth = rawMonth.slice(5, 7);
    } else if (/^\d{1,2}$/.test(rawMonth)) {
      normalizedMonth = rawMonth.padStart(2, "0");
    }
  }

  if (normalizedMonth) {
    return {
      mode: "MONTH",
      month: normalizedMonth,
      year: normalizedYear,
      startDate,
      endDate,
      cumulativeUpToMonth,
    };
  }

  if (startDate || endDate) {
    return {
      mode: "CUSTOM",
      month: null,
      year: normalizedYear,
      startDate,
      endDate,
      cumulativeUpToMonth: false,
    };
  }

  if (normalizedYear) {
    return {
      mode: "YEAR",
      month: null,
      year: normalizedYear,
      startDate: null,
      endDate: null,
      cumulativeUpToMonth: false,
    };
  }

  return {
    mode: "ALL",
    month: null,
    year: null,
    startDate: null,
    endDate: null,
    cumulativeUpToMonth: false,
  };
}

function toIsoDateString(val: string | Date): string {
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  return String(val || "").slice(0, 10);
}

function toIsoTimestampString(
  val: string | Date | null | undefined
): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

interface ScaledReportAccount extends ReportAccountSummary {
  openingDebitScaled: bigint;
  openingCreditScaled: bigint;
}

interface ScaledReportJournal extends NormalizedReportJournal {
  debitScaled: bigint;
  creditScaled: bigint;
  amountScaled: bigint;
}

function normalizeAccountScaled(row: ReportAccountInput): ScaledReportAccount {
  const openingDebitScaled = toScaled8(row.openingDebit);
  const openingCreditScaled = toScaled8(row.openingCredit);

  return {
    code: row.code,
    name: row.name,
    position: row.position === "LR" ? "LABA RUGI" : row.position,
    category: row.category,
    isHeader: Boolean(row.isHeader),
    normalBalance: row.normalBalance === "CREDIT" ? "CREDIT" : "DEBIT",
    openingDebit: fromScaled8(openingDebitScaled),
    openingCredit: fromScaled8(openingCreditScaled),
    openingDebitScaled,
    openingCreditScaled,
  };
}

function toPublicAccountSummary(
  acc: ScaledReportAccount | ReportAccountSummary
): ReportAccountSummary {
  return {
    code: acc.code,
    name: acc.name,
    position: acc.position,
    category: acc.category,
    isHeader: acc.isHeader,
    normalBalance: acc.normalBalance,
    openingDebit: acc.openingDebit,
    openingCredit: acc.openingCredit,
  };
}

function normalizeJournalScaled(row: ReportJournalInput): ScaledReportJournal {
  const debitScaled = toScaled8(row.debit);
  const creditScaled = toScaled8(row.credit);
  const amountScaled =
    row.amount !== undefined && row.amount !== null
      ? toScaled8(row.amount)
      : debitScaled;

  return {
    id: row.id,
    voucherNo: row.voucherNo?.trim() || row.id,
    date: toIsoDateString(row.date),
    description: row.description,
    debitAccount: row.debitAccount,
    debit: fromScaled8(debitScaled),
    creditAccount: row.creditAccount,
    credit: fromScaled8(creditScaled),
    amount: fromScaled8(amountScaled),
    projectCode: row.projectCode ?? null,
    debtCode: row.debtCode ?? null,
    status: row.status,
    createdAt: toIsoTimestampString(row.createdAt),
    debitScaled,
    creditScaled,
    amountScaled,
  };
}

function toPublicJournal(tx: ScaledReportJournal): NormalizedReportJournal {
  return {
    id: tx.id,
    voucherNo: tx.voucherNo,
    date: tx.date,
    description: tx.description,
    debitAccount: tx.debitAccount,
    debit: tx.debit,
    creditAccount: tx.creditAccount,
    credit: tx.credit,
    amount: tx.amount,
    projectCode: tx.projectCode,
    debtCode: tx.debtCode,
    status: tx.status,
    createdAt: tx.createdAt,
  };
}

function sortAccountsByCodeScaled(
  rows: readonly ReportAccountInput[]
): ScaledReportAccount[] {
  return rows
    .map(normalizeAccountScaled)
    .sort((a, b) => a.code.localeCompare(b.code));
}

function compareJournalChronologicalAsc(
  a: NormalizedReportJournal,
  b: NormalizedReportJournal
): number {
  const dateCmp = a.date.localeCompare(b.date);
  if (dateCmp !== 0) return dateCmp;
  const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
  const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (timeA !== timeB) return timeA - timeB;
  return a.id.localeCompare(b.id);
}

function filterTransactionsByPeriodScaled(
  transactions: readonly ReportJournalInput[],
  filter?: ReportPeriodFilter
): ScaledReportJournal[] {
  const norm = normalizePeriodFilter(filter);
  const normalized = transactions.map(normalizeJournalScaled);

  if (norm.mode === "ALL") {
    return normalized;
  }

  return normalized.filter((tx) => {
    const y = tx.date.slice(0, 4);
    const m = tx.date.slice(5, 7);

    if (norm.year && y && y !== norm.year) {
      return false;
    }
    if (norm.startDate && tx.date < norm.startDate) {
      return false;
    }
    if (norm.endDate && tx.date > norm.endDate) {
      return false;
    }
    if (norm.month) {
      if (norm.cumulativeUpToMonth) {
        return m >= "01" && m <= norm.month;
      }
      return m === norm.month;
    }
    return true;
  });
}

/**
 * Filters journal transactions by period (`ALL`, `CUSTOM`, specific month/year, or cumulative YTD).
 */
export function filterTransactionsByPeriod(
  transactions: readonly ReportJournalInput[],
  filter?: ReportPeriodFilter
): NormalizedReportJournal[] {
  return filterTransactionsByPeriodScaled(transactions, filter).map(
    toPublicJournal
  );
}

function getApprovedPeriodTransactionsScaled(
  transactions: readonly ReportJournalInput[],
  filter?: ReportPeriodFilter
): ScaledReportJournal[] {
  return filterTransactionsByPeriodScaled(transactions, filter).filter(
    (tx) => tx.status === "approved"
  );
}

/**
 * Computes raw cumulative debit & credit totals (opening + approved transactions) for an account.
 */
export function getAccountRawTotals(
  account: ReportAccountSummary,
  approvedTxs: readonly NormalizedReportJournal[]
): { debit: number; credit: number } {
  const { debitScaled, creditScaled } = getAccountRawTotalsScaled(
    account,
    approvedTxs
  );
  return {
    debit: fromScaled8(debitScaled),
    credit: fromScaled8(creditScaled),
  };
}

function getAccountRawTotalsScaled(
  account: ReportAccountSummary | ScaledReportAccount,
  approvedTxs: readonly (NormalizedReportJournal | ScaledReportJournal)[]
): { debitScaled: bigint; creditScaled: bigint } {
  let debitScaled =
    "openingDebitScaled" in account
      ? account.openingDebitScaled
      : toScaled8(account.openingDebit);
  let creditScaled =
    "openingCreditScaled" in account
      ? account.openingCreditScaled
      : toScaled8(account.openingCredit);

  for (const tx of approvedTxs) {
    if (tx.debitAccount === account.code) {
      debitScaled +=
        "debitScaled" in tx ? tx.debitScaled : toScaled8(tx.debit);
    }
    if (tx.creditAccount === account.code) {
      creditScaled +=
        "creditScaled" in tx ? tx.creditScaled : toScaled8(tx.credit);
    }
  }
  return { debitScaled, creditScaled };
}

function getAccountBalanceScaled(
  account: ReportAccountSummary | ScaledReportAccount,
  approvedTxs: readonly (NormalizedReportJournal | ScaledReportJournal)[]
): bigint {
  if (account.isHeader) return 0n;
  const { debitScaled, creditScaled } = getAccountRawTotalsScaled(
    account,
    approvedTxs
  );

  if (account.code.startsWith("1") || account.code.startsWith("5")) {
    return debitScaled - creditScaled;
  }
  if (
    account.code.startsWith("2") ||
    account.code.startsWith("3") ||
    account.code.startsWith("4")
  ) {
    return creditScaled - debitScaled;
  }
  return account.normalBalance === "CREDIT"
    ? creditScaled - debitScaled
    : debitScaled - creditScaled;
}

/**
 * Computes an account's display balance matching v1 account-code sign rules (`1`/`5` DEBIT, `2`/`3`/`4` CREDIT).
 */
export function getAccountBalance(
  account: ReportAccountSummary,
  approvedTxs: readonly NormalizedReportJournal[]
): number {
  return fromScaled8(getAccountBalanceScaled(account, approvedTxs));
}

function sumScaledBalances(
  items: readonly { balanceScaled: bigint }[]
): bigint {
  let total = 0n;
  for (const item of items) {
    total += item.balanceScaled;
  }
  return total;
}

interface InternalIncomeStatement {
  report: IncomeStatementReport;
  netProfitScaled: bigint;
}

function computeIncomeStatementCore(
  sortedAccounts: readonly ScaledReportAccount[],
  approvedTxs: readonly ScaledReportJournal[]
): InternalIncomeStatement {
  const revItems = sortedAccounts
    .filter((a) => a.category === "PENDAPATAN" && !a.isHeader)
    .map((account) => {
      const balanceScaled = getAccountBalanceScaled(account, approvedTxs);
      return {
        account: toPublicAccountSummary(account),
        balanceScaled,
        balance: fromScaled8(balanceScaled),
      };
    });
  const totalRevenueScaled = sumScaledBalances(revItems);

  const projItems = sortedAccounts
    .filter((a) => a.category === "BEBAN_PROJECT" && !a.isHeader)
    .map((account) => {
      const balanceScaled = getAccountBalanceScaled(account, approvedTxs);
      return {
        account: toPublicAccountSummary(account),
        balanceScaled,
        balance: fromScaled8(balanceScaled),
      };
    });
  const totalProjectExpenseScaled = sumScaledBalances(projItems);

  const grossProfitScaled = totalRevenueScaled - totalProjectExpenseScaled;

  const opItems = sortedAccounts
    .filter((a) => a.category === "BEBAN_OPERASIONAL" && !a.isHeader)
    .map((account) => {
      const balanceScaled = getAccountBalanceScaled(account, approvedTxs);
      return {
        account: toPublicAccountSummary(account),
        balanceScaled,
        balance: fromScaled8(balanceScaled),
      };
    });
  const totalOperationalExpenseScaled = sumScaledBalances(opItems);

  const profitBeforeTaxScaled =
    grossProfitScaled - totalOperationalExpenseScaled;
  const pph21Scaled = 0n;
  const netProfitScaled = profitBeforeTaxScaled - pph21Scaled;

  return {
    netProfitScaled,
    report: {
      revenueAccounts: revItems.map(({ account, balance }) => ({
        account,
        balance,
      })),
      totalRevenue: fromScaled8(totalRevenueScaled),
      projectExpenseAccounts: projItems.map(({ account, balance }) => ({
        account,
        balance,
      })),
      totalProjectExpense: fromScaled8(totalProjectExpenseScaled),
      grossProfit: fromScaled8(grossProfitScaled),
      operationalExpenseAccounts: opItems.map(({ account, balance }) => ({
        account,
        balance,
      })),
      totalOperationalExpense: fromScaled8(totalOperationalExpenseScaled),
      profitBeforeTax: fromScaled8(profitBeforeTaxScaled),
      pph21Expense: fromScaled8(pph21Scaled),
      netProfitAfterTax: fromScaled8(netProfitScaled),
    },
  };
}

/**
 * Pure Income Statement (Laba Rugi) calculation from account and journal rows.
 */
export function calculateIncomeStatementFromRows(
  accountRows: readonly ReportAccountInput[],
  transactions: readonly ReportJournalInput[],
  filter?: ReportPeriodFilter
): IncomeStatementReport {
  const sortedAccounts = sortAccountsByCodeScaled(accountRows);
  const approvedTxs = getApprovedPeriodTransactionsScaled(transactions, filter);
  return computeIncomeStatementCore(sortedAccounts, approvedTxs).report;
}

/**
 * Pure Balance Sheet (Neraca) calculation with diagnostic accounting-equation verification.
 * Defaults `cumulativeUpToMonth` to `true` when filtering by a specific month unless explicitly overridden.
 */
export function calculateBalanceSheetFromRows(
  accountRows: readonly ReportAccountInput[],
  transactions: readonly ReportJournalInput[],
  filter?: ReportPeriodFilter
): BalanceSheetReport {
  const effectiveFilter: ReportPeriodFilter | undefined = filter
    ? {
        ...filter,
        cumulativeUpToMonth: filter.cumulativeUpToMonth ?? true,
      }
    : undefined;

  const sortedAccounts = sortAccountsByCodeScaled(accountRows);
  const approvedTxs = getApprovedPeriodTransactionsScaled(
    transactions,
    effectiveFilter
  );
  const { report: incomeStatement, netProfitScaled } =
    computeIncomeStatementCore(sortedAccounts, approvedTxs);

  const currentAssetItems = sortedAccounts
    .filter((a) => a.category === "AKTIVA_LANCAR" && !a.isHeader)
    .map((account) => {
      const balanceScaled = getAccountBalanceScaled(account, approvedTxs);
      return {
        account: toPublicAccountSummary(account),
        balanceScaled,
        balance: fromScaled8(balanceScaled),
      };
    });
  const totalCurrentAssetsScaled = sumScaledBalances(currentAssetItems);

  const fixedAssetItems = sortedAccounts
    .filter((a) => a.category === "AKTIVA_TETAP" && !a.isHeader)
    .map((account) => {
      const balanceScaled = getAccountBalanceScaled(account, approvedTxs);
      return {
        account: toPublicAccountSummary(account),
        balanceScaled,
        balance: fromScaled8(balanceScaled),
      };
    });
  const totalFixedAssetsScaled = sumScaledBalances(fixedAssetItems);

  const totalAssetsScaled = totalCurrentAssetsScaled + totalFixedAssetsScaled;

  const liabilityItems = sortedAccounts
    .filter((a) => a.category === "HUTANG" && !a.isHeader)
    .map((account) => {
      const balanceScaled = getAccountBalanceScaled(account, approvedTxs);
      return {
        account: toPublicAccountSummary(account),
        balanceScaled,
        balance: fromScaled8(balanceScaled),
      };
    });
  const totalLiabilitiesScaled = sumScaledBalances(liabilityItems);

  let has3400 = false;
  const equityItems = sortedAccounts
    .filter((a) => a.category === "EKUITAS" && !a.isHeader)
    .map((account) => {
      let balanceScaled = getAccountBalanceScaled(account, approvedTxs);
      if (account.code === "3400") {
        has3400 = true;
        balanceScaled += netProfitScaled;
      }
      return { account: toPublicAccountSummary(account), balanceScaled };
    });

  if (!has3400 && equityItems.length > 0) {
    const lastIdx = equityItems.length - 1;
    equityItems[lastIdx].balanceScaled += netProfitScaled;
  }

  const totalEquityScaled = sumScaledBalances(equityItems);
  const totalLiabilitiesAndEquityScaled =
    totalLiabilitiesScaled + totalEquityScaled;
  const diffScaled = totalAssetsScaled - totalLiabilitiesAndEquityScaled;
  const diff = fromScaled8(diffScaled);
  const isBalanced =
    (diffScaled >= 0n ? diffScaled : -diffScaled) < 1_000_000n;

  const unbalancedTransactions = approvedTxs
    .map((t) => {
      const absDiffScaled =
        t.debitScaled >= t.creditScaled
          ? t.debitScaled - t.creditScaled
          : t.creditScaled - t.debitScaled;
      return { t, absDiffScaled };
    })
    .filter(({ absDiffScaled }) => absDiffScaled > 1_000_000n)
    .map(({ t, absDiffScaled }) => ({
      id: t.id,
      voucherNo: t.voucherNo,
      date: t.date,
      description: t.description,
      debit: t.debit,
      credit: t.credit,
      diff: fromScaled8(absDiffScaled),
      projectCode: t.projectCode,
    }));

  const accountCodeSet = new Set(sortedAccounts.map((a) => a.code));
  const unmappedAccounts: string[] = [];
  for (const t of approvedTxs) {
    if (
      t.debitAccount &&
      !accountCodeSet.has(t.debitAccount) &&
      !unmappedAccounts.includes(t.debitAccount)
    ) {
      unmappedAccounts.push(t.debitAccount);
    }
    if (
      t.creditAccount &&
      !accountCodeSet.has(t.creditAccount) &&
      !unmappedAccounts.includes(t.creditAccount)
    ) {
      unmappedAccounts.push(t.creditAccount);
    }
  }

  const totalEquityBeforeProfitScaled = totalEquityScaled - netProfitScaled;
  const totalAssets = fromScaled8(totalAssetsScaled);
  const totalLiabilities = fromScaled8(totalLiabilitiesScaled);
  const totalLiabilitiesAndEquity = fromScaled8(
    totalLiabilitiesAndEquityScaled
  );

  return {
    currentAssets: currentAssetItems.map(({ account, balance }) => ({
      account,
      balance,
    })),
    totalCurrentAssets: fromScaled8(totalCurrentAssetsScaled),
    fixedAssets: fixedAssetItems.map(({ account, balance }) => ({
      account,
      balance,
    })),
    totalFixedAssets: fromScaled8(totalFixedAssetsScaled),
    totalAssets,
    liabilities: liabilityItems.map(({ account, balance }) => ({
      account,
      balance,
    })),
    totalLiabilities,
    equities: equityItems.map(({ account, balanceScaled }) => ({
      account,
      balance: fromScaled8(balanceScaled),
    })),
    totalEquity: fromScaled8(totalEquityScaled),
    totalLiabilitiesAndEquity,
    isBalanced,
    diagnostic: {
      diff,
      isBalanced,
      unbalancedTransactions,
      unmappedAccounts,
      reconciliation: {
        totalAssets,
        totalLiabilities,
        totalEquityBeforeProfit: fromScaled8(totalEquityBeforeProfitScaled),
        netProfit: incomeStatement.netProfitAfterTax,
        totalLiabilitiesAndEquity,
      },
    },
  };
}

function buildAccountLedgerFromSortedApproved(
  account: ScaledReportAccount,
  sortedApprovedTxs: readonly ScaledReportJournal[]
): AccountLedger {
  const isCreditNormal =
    account.code.startsWith("2") ||
    account.code.startsWith("3") ||
    account.code.startsWith("4") ||
    (!account.code.startsWith("1") &&
      !account.code.startsWith("5") &&
      account.normalBalance === "CREDIT");

  const openDebitScaled = account.openingDebitScaled;
  const openCreditScaled = account.openingCreditScaled;
  const openingScaled = isCreditNormal
    ? openCreditScaled - openDebitScaled
    : openDebitScaled - openCreditScaled;

  let runningScaled = openingScaled;
  let totalDebitScaled = openDebitScaled;
  let totalCreditScaled = openCreditScaled;
  const entries: LedgerEntry[] = [];

  for (const tx of sortedApprovedTxs) {
    const isDebit = tx.debitAccount === account.code;
    const isCredit = tx.creditAccount === account.code;
    if (!isDebit && !isCredit) continue;

    const dScaled = isDebit ? tx.debitScaled : 0n;
    const cScaled = isCredit ? tx.creditScaled : 0n;
    totalDebitScaled += dScaled;
    totalCreditScaled += cScaled;

    if (isCreditNormal) {
      runningScaled += cScaled - dScaled;
    } else {
      runningScaled += dScaled - cScaled;
    }

    entries.push({
      txId: tx.id,
      voucherNo: tx.voucherNo,
      date: tx.date,
      description: tx.description,
      projectCode: tx.projectCode || tx.debtCode || "-",
      debtCode: tx.debtCode,
      debit: fromScaled8(dScaled),
      credit: fromScaled8(cScaled),
      runningBalance: fromScaled8(runningScaled),
    });
  }

  return {
    account: toPublicAccountSummary(account),
    openingBalance: fromScaled8(openingScaled),
    totalDebit: fromScaled8(totalDebitScaled),
    totalCredit: fromScaled8(totalCreditScaled),
    closingBalance: fromScaled8(runningScaled),
    entries,
  };
}

/**
 * Pure General Ledger (Buku Besar) calculation with chronological running balance for a single account.
 */
export function calculateGeneralLedgerFromRows(
  accountRow: ReportAccountInput,
  transactions: readonly ReportJournalInput[],
  filter?: ReportPeriodFilter
): AccountLedger {
  const account = normalizeAccountScaled(accountRow);
  const sortedApproved = getApprovedPeriodTransactionsScaled(
    transactions,
    filter
  )
    .slice()
    .sort(compareJournalChronologicalAsc);
  return buildAccountLedgerFromSortedApproved(account, sortedApproved);
}

/**
 * Pure multi-account General Ledger calculation across all non-header COA accounts.
 */
export function calculateAllGeneralLedgersFromRows(
  accountRows: readonly ReportAccountInput[],
  transactions: readonly ReportJournalInput[],
  filter?: ReportPeriodFilter
): AccountLedger[] {
  const sortedAccounts = sortAccountsByCodeScaled(accountRows).filter(
    (a) => !a.isHeader
  );
  const sortedApproved = getApprovedPeriodTransactionsScaled(
    transactions,
    filter
  )
    .slice()
    .sort(compareJournalChronologicalAsc);

  return sortedAccounts.map((acc) =>
    buildAccountLedgerFromSortedApproved(acc, sortedApproved)
  );
}

/**
 * Pure Debt & Receivable Summary (Rekap Hutang & Piutang) calculation from `debt_codes` and journals.
 * Matches normalized `debtCode`  as well as legacy `projectCode` references.
 */
export function calculateDebtSummaryFromRows(
  debtCodeRows: readonly ReportDebtCodeInput[],
  transactions: readonly ReportJournalInput[],
  filter?: ReportPeriodFilter
): DebtSummaryReport {
  const approvedTxs = getApprovedPeriodTransactionsScaled(transactions, filter);

  const sortedCodes = debtCodeRows
    .map((d) => {
      const normalizedType: "HUTANG" | "PIUTANG" =
        d.type?.trim().toUpperCase() === "PIUTANG" ? "PIUTANG" : "HUTANG";
      const openingBalanceScaled = toScaled8(d.openingBalance);
      const item: DebtSummaryItem = {
        code: d.code.trim(),
        type: normalizedType,
        ownerName: d.ownerName.trim(),
        openingBalance: fromScaled8(openingBalanceScaled),
        accountCode: d.accountCode?.trim() || "",
        notes: d.notes ?? null,
      };
      return { item, openingBalanceScaled };
    })
    .sort((a, b) => a.item.code.localeCompare(b.item.code));

  const computedRows = sortedCodes.map(({ item, openingBalanceScaled }) => {
    const codeTxs = approvedTxs.filter(
      (tx) => tx.debtCode === item.code || tx.projectCode === item.code
    );
    let additionScaled = 0n;
    let paymentScaled = 0n;

    for (const tx of codeTxs) {
      if (item.type === "HUTANG") {
        if (tx.creditAccount === item.accountCode) {
          additionScaled += tx.creditScaled;
        }
        if (tx.debitAccount === item.accountCode) {
          paymentScaled += tx.debitScaled;
        }
      } else {
        if (tx.debitAccount === item.accountCode) {
          additionScaled += tx.debitScaled;
        }
        if (tx.creditAccount === item.accountCode) {
          paymentScaled += tx.creditScaled;
        }
      }
    }

    const endingScaled = openingBalanceScaled + additionScaled - paymentScaled;

    return {
      endingScaled,
      row: {
        item,
        addition: fromScaled8(additionScaled),
        payment: fromScaled8(paymentScaled),
        endingBalance: fromScaled8(endingScaled),
        txCount: codeTxs.length,
      } satisfies DebtSummaryRow,
    };
  });

  let totalHutangScaled = 0n;
  let totalPiutangScaled = 0n;
  const reconMap = new Map<
    string,
    { hutangScaled: bigint; piutangScaled: bigint }
  >();

  for (const { row, endingScaled } of computedRows) {
    if (row.item.type === "HUTANG") {
      totalHutangScaled += endingScaled;
    } else {
      totalPiutangScaled += endingScaled;
    }

    const accCode = row.item.accountCode || "-";
    const bucket = reconMap.get(accCode) ?? {
      hutangScaled: 0n,
      piutangScaled: 0n,
    };
    if (row.item.type === "HUTANG") {
      bucket.hutangScaled += endingScaled;
    } else {
      bucket.piutangScaled += endingScaled;
    }
    reconMap.set(accCode, bucket);
  }

  const accountReconciliation: DebtAccountReconciliation[] = Array.from(
    reconMap.entries()
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([accountCode, sums]) => ({
      accountCode,
      hutangEndingBalance: fromScaled8(sums.hutangScaled),
      piutangEndingBalance: fromScaled8(sums.piutangScaled),
      netDebtBalance: fromScaled8(sums.hutangScaled - sums.piutangScaled),
    }));

  return {
    rows: computedRows.map(({ row }) => row),
    totalHutang: fromScaled8(totalHutangScaled),
    totalPiutang: fromScaled8(totalPiutangScaled),
    totalAccounts: computedRows.length,
    accountReconciliation,
  };
}

function buildApprovedJournalSqlWhere(norm: NormalizedPeriodFilter): SQL {
  const conditions: SQL[] = [eq(journalTransactions.status, "approved")];

  if (norm.year) {
    conditions.push(gte(journalTransactions.date, `${norm.year}-01-01`));
    conditions.push(lte(journalTransactions.date, `${norm.year}-12-31`));
  }

  if (norm.startDate) {
    conditions.push(gte(journalTransactions.date, norm.startDate));
  }

  if (norm.endDate) {
    conditions.push(lte(journalTransactions.date, norm.endDate));
  }

  if (norm.month) {
    const mNum = Number.parseInt(norm.month, 10);
    if (norm.year) {
      const yrNum = Number.parseInt(norm.year, 10);
      const startMonth = norm.cumulativeUpToMonth ? "01" : norm.month;
      const lastDay = new Date(Date.UTC(yrNum, mNum, 0)).getUTCDate();
      conditions.push(
        gte(journalTransactions.date, `${norm.year}-${startMonth}-01`)
      );
      conditions.push(
        lte(
          journalTransactions.date,
          `${norm.year}-${norm.month}-${String(lastDay).padStart(2, "0")}`
        )
      );
    } else if (norm.cumulativeUpToMonth) {
      conditions.push(
        sql`EXTRACT(MONTH FROM ${journalTransactions.date})::int <= ${mNum}`
      );
    } else {
      conditions.push(
        sql`EXTRACT(MONTH FROM ${journalTransactions.date})::int = ${mNum}`
      );
    }
  }

  return and(...conditions) as SQL;
}

async function fetchAccountsAndPeriodJournals(
  database: Database,
  filter?: ReportPeriodFilter,
  accountCodeFilter?: string
) {
  const norm = normalizePeriodFilter(filter);
  const journalWhere = buildApprovedJournalSqlWhere(norm);
  const finalJournalWhere = accountCodeFilter
    ? and(
        journalWhere,
        or(
          eq(journalTransactions.debitAccount, accountCodeFilter),
          eq(journalTransactions.creditAccount, accountCodeFilter)
        )
      )
    : journalWhere;

  const [accountRows, journalRows] = await Promise.all([
    database.select().from(accounts).orderBy(asc(accounts.code)),
    database
      .select()
      .from(journalTransactions)
      .where(finalJournalWhere)
      .orderBy(
        asc(journalTransactions.date),
        asc(journalTransactions.createdAt),
        asc(journalTransactions.id)
      ),
  ]);

  return { accountRows, journalRows };
}

/**
 * Computes the Balance Sheet (Neraca) directly from PostgreSQL via Drizzle.
 */
export async function getBalanceSheet(
  filter?: ReportPeriodFilter,
  database: Database = db
): Promise<BalanceSheetReport> {
  const effectiveFilter: ReportPeriodFilter | undefined = filter
    ? {
        ...filter,
        cumulativeUpToMonth: filter.cumulativeUpToMonth ?? true,
      }
    : undefined;
  const { accountRows, journalRows } = await fetchAccountsAndPeriodJournals(
    database,
    effectiveFilter
  );
  return calculateBalanceSheetFromRows(
    accountRows,
    journalRows,
    effectiveFilter
  );
}

/**
 * Computes the Income Statement (Laba Rugi) directly from PostgreSQL via Drizzle.
 */
export async function getIncomeStatement(
  filter?: ReportPeriodFilter,
  database: Database = db
): Promise<IncomeStatementReport> {
  const { accountRows, journalRows } = await fetchAccountsAndPeriodJournals(
    database,
    filter
  );
  return calculateIncomeStatementFromRows(accountRows, journalRows, filter);
}

/**
 * Computes the General Ledger (Buku Besar) with running balance for a single COA account from PostgreSQL.
 */
export async function getGeneralLedger(
  accountCode: string,
  filter?: ReportPeriodFilter,
  database: Database = db
): Promise<AccountLedger> {
  const cleanCode = accountCode.trim();
  if (!cleanCode) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Parameter accountCode wajib diisi."
    );
  }

  const [accountRow] = await database
    .select()
    .from(accounts)
    .where(eq(accounts.code, cleanCode))
    .limit(1);

  if (!accountRow) {
    throw new ApiError(
      404,
      "ACCOUNT_NOT_FOUND",
      `Kode akun ${cleanCode} tidak ditemukan di Chart of Accounts.`
    );
  }

  const norm = normalizePeriodFilter(filter);
  const journalWhere = and(
    buildApprovedJournalSqlWhere(norm),
    or(
      eq(journalTransactions.debitAccount, cleanCode),
      eq(journalTransactions.creditAccount, cleanCode)
    )
  );

  const journalRows = await database
    .select()
    .from(journalTransactions)
    .where(journalWhere)
    .orderBy(
      asc(journalTransactions.date),
      asc(journalTransactions.createdAt),
      asc(journalTransactions.id)
    );

  return calculateGeneralLedgerFromRows(accountRow, journalRows, filter);
}

/**
 * Computes General Ledger entries across all active or all non-header COA accounts from PostgreSQL.
 */
export async function getGeneralLedgers(
  mode: "ALL" | "ALL_ACTIVE" = "ALL_ACTIVE",
  filter?: ReportPeriodFilter,
  database: Database = db
): Promise<AccountLedger[]> {
  const { accountRows, journalRows } = await fetchAccountsAndPeriodJournals(
    database,
    filter
  );
  const ledgers = calculateAllGeneralLedgersFromRows(
    accountRows,
    journalRows,
    filter
  );
  if (mode === "ALL") {
    return ledgers;
  }
  return ledgers.filter(
    (l) => l.entries.length > 0 || l.openingBalance !== 0
  );
}

/**
 * Computes the Debt & Receivable Summary (Rekap Hutang & Piutang) from PostgreSQL `debt_codes` & journals.
 */
export async function getDebtSummary(
  filter?: ReportPeriodFilter,
  database: Database = db
): Promise<DebtSummaryReport> {
  const norm = normalizePeriodFilter(filter);
  const [debtCodeRows, journalRows] = await Promise.all([
    database.select().from(debtCodes).orderBy(asc(debtCodes.code)),
    database
      .select()
      .from(journalTransactions)
      .where(buildApprovedJournalSqlWhere(norm))
      .orderBy(
        asc(journalTransactions.date),
        asc(journalTransactions.createdAt),
        asc(journalTransactions.id)
      ),
  ]);

  return calculateDebtSummaryFromRows(debtCodeRows, journalRows, filter);
}

/**
 * Loads public-safe company header and director signatory metadata for report rendering.
 */
export async function getReportCompanyInfo(
  database: Database = db
): Promise<ReportCompanySummary> {
  const [row] = await database
    .select({
      name: companyInfo.name,
      subtitle: companyInfo.subtitle,
      city: companyInfo.city,
      periodYear: companyInfo.periodYear,
      logoUrl: companyInfo.logoUrl,
      nib: companyInfo.nib,
      npwp: companyInfo.npwp,
      directorName: companyInfo.directorName,
      directorTitle: companyInfo.directorTitle,
      directorSignatureUrl: companyInfo.directorSignatureUrl,
      stampUrl: companyInfo.stampUrl,
      legacyCutoffDate: companyInfo.legacyCutoffDate,
    })
    .from(companyInfo)
    .limit(1);

  if (!row) {
    return {
      name: "Portal Perusahaan",
      subtitle: null,
      city: null,
      periodYear: 2026,
      logoUrl: null,
      nib: null,
      npwp: null,
      directorName: null,
      directorTitle: null,
      directorSignatureUrl: null,
      stampUrl: null,
      legacyCutoffDate: null,
    };
  }

  return {
    name: row.name || "Portal Perusahaan",
    subtitle: row.subtitle ?? null,
    city: row.city ?? null,
    periodYear: row.periodYear ?? 2026,
    logoUrl: row.logoUrl ?? null,
    nib: row.nib ?? null,
    npwp: row.npwp ?? null,
    directorName: row.directorName ?? null,
    directorTitle: row.directorTitle ?? null,
    directorSignatureUrl: row.directorSignatureUrl ?? null,
    stampUrl: row.stampUrl ?? null,
    legacyCutoffDate: row.legacyCutoffDate ?? null,
  };
}
