import { randomUUID } from "node:crypto";
import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import { db, type Database } from "@/db";
import {
  accounts,
  debtCodes,
  journalTransactions,
  periodClosings,
} from "@/db/schema";
import { roundPrecision } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { recordAuditLog } from "@/services/admin/audit-service";

export type DbOrTx =
  | Database
  | Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface JournalTransactionDTO {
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
  disbursementId: string | null;
  status: string;
  createdBy: string;
  createdByName: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  approvalRequestId: string | null;
  receiptUrl: string | null;
  receiptName: string | null;
  notes: string | null;
  createdAt: string | null;
}

export interface ListJournalsFilters {
  search?: string;
  accountCode?: string;
  projectCode?: string;
  debtCode?: string;
  month?: string;
  year?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
}

export interface ListJournalsResult {
  items: JournalTransactionDTO[];
  total: number;
  totalAmount: number;
  page: number;
  pageSize: number;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseOrThrowValidation<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message || "Data jurnal tidak valid.",
      result.error.issues
    );
  }
  return result.data;
}

function parseValidIsoDate(raw: string): string {
  const clean = raw.trim().slice(0, 10);
  if (!DATE_REGEX.test(clean)) {
    throw new ApiError(
      400,
      "INVALID_DATE",
      "Tanggal transaksi jurnal wajib menggunakan format YYYY-MM-DD."
    );
  }
  const [yStr, mStr, dStr] = clean.split("-");
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const day = Number.parseInt(dStr, 10);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(probe.getTime()) ||
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new ApiError(
      400,
      "INVALID_DATE",
      `Tanggal transaksi jurnal tidak valid: ${clean}.`
    );
  }
  return clean;
}

function normalizeOptionalCode(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return null;
  return trimmed;
}

function normalizeOptionalText(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  return trimmed === "" ? null : trimmed;
}

function parseOptionalTimestamp(
  raw: string | null | undefined,
  fallbackNow: boolean
): Date | null {
  const clean = normalizeOptionalText(raw);
  if (!clean) {
    return fallbackNow ? new Date() : null;
  }
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(
      400,
      "INVALID_TIMESTAMP",
      "Format timestamp approvedAt tidak valid."
    );
  }
  return parsed;
}

function formatNumericColumn(val: number): string {
  return roundPrecision(val).toFixed(8);
}

function resolveMonetaryAmount(input: {
  amount?: number;
  debit?: number;
  credit?: number;
}): number {
  const hasAmount = input.amount !== undefined;
  const hasDebit = input.debit !== undefined;
  const hasCredit = input.credit !== undefined;

  if (hasDebit && hasCredit) {
    const d = roundPrecision(input.debit!);
    const c = roundPrecision(input.credit!);
    if (Math.abs(d - c) > 1e-6) {
      throw new ApiError(
        400,
        "UNBALANCED_JOURNAL",
        `Jurnal tidak seimbang: Debit (${d}) tidak sama dengan Kredit (${c}).`
      );
    }
  }

  const candidate = hasAmount
    ? input.amount!
    : hasDebit
      ? input.debit!
      : hasCredit
        ? input.credit!
        : 0;

  if (hasAmount && hasDebit) {
    if (
      Math.abs(roundPrecision(input.amount!) - roundPrecision(input.debit!)) >
      1e-6
    ) {
      throw new ApiError(
        400,
        "UNBALANCED_JOURNAL",
        "Nominal amount dan debit tidak konsisten."
      );
    }
  }

  if (hasAmount && hasCredit) {
    if (
      Math.abs(roundPrecision(input.amount!) - roundPrecision(input.credit!)) >
      1e-6
    ) {
      throw new ApiError(
        400,
        "UNBALANCED_JOURNAL",
        "Nominal amount dan credit tidak konsisten."
      );
    }
  }

  const rounded = roundPrecision(candidate);
  if (!Number.isFinite(rounded) || rounded <= 0) {
    throw new ApiError(
      400,
      "INVALID_AMOUNT",
      "Nominal transaksi jurnal harus lebih besar dari Rp 0."
    );
  }

  return rounded;
}

const optionalNumberField = z
  .union([z.number(), z.string()])
  .transform((v) => Number(v))
  .refine((v) => Number.isFinite(v), {
    message: "Nominal transaksi harus berupa angka yang valid.",
  })
  .optional();

const safeReceiptUrlSchema = z
  .string()
  .trim()
  .max(8_000_000, "Ukuran lampiran URL terlalu besar.")
  .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: true }), {
    message:
      "URL lampiran bukti tidak aman. Hanya path '/', http(s), atau data URI gambar/PDF base64 yang diizinkan.",
  })
  .nullable()
  .optional();

export const createJournalSchema = z.object({
  voucherNo: z.string().trim().max(120).optional().nullable(),
  date: z
    .string({ required_error: "Tanggal transaksi jurnal wajib diisi." })
    .trim()
    .min(1, "Tanggal transaksi jurnal wajib diisi."),
  description: z
    .string({ required_error: "Keterangan transaksi jurnal wajib diisi." })
    .trim()
    .min(1, "Keterangan transaksi jurnal wajib diisi.")
    .max(1000, "Keterangan transaksi maksimal 1000 karakter."),
  debitAccount: z
    .string({ required_error: "Akun Debit wajib dipilih." })
    .trim()
    .min(1, "Akun Debit wajib dipilih.")
    .max(32),
  creditAccount: z
    .string({ required_error: "Akun Kredit wajib dipilih." })
    .trim()
    .min(1, "Akun Kredit wajib dipilih.")
    .max(32),
  amount: optionalNumberField,
  debit: optionalNumberField,
  credit: optionalNumberField,
  projectCode: z.string().trim().max(100).optional().nullable(),
  debtCode: z.string().trim().max(100).optional().nullable(),
  disbursementId: z.string().trim().max(120).optional().nullable(),
  status: z.enum(["approved", "pending", "rejected"]).optional().default("approved"),
  approvedBy: z.string().trim().max(120).optional().nullable(),
  approvedAt: z.string().trim().max(64).optional().nullable(),
  approvalRequestId: z.string().trim().max(120).optional().nullable(),
  receiptUrl: safeReceiptUrlSchema,
  receiptName: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const updateJournalSchema = z.object({
  voucherNo: z.string().trim().min(1).max(120).optional(),
  date: z.string().trim().min(1).optional(),
  description: z
    .string()
    .trim()
    .min(1, "Keterangan transaksi jurnal tidak boleh kosong.")
    .max(1000)
    .optional(),
  debitAccount: z.string().trim().min(1).max(32).optional(),
  creditAccount: z.string().trim().min(1).max(32).optional(),
  amount: optionalNumberField,
  debit: optionalNumberField,
  credit: optionalNumberField,
  projectCode: z.string().trim().max(100).optional().nullable(),
  debtCode: z.string().trim().max(100).optional().nullable(),
  disbursementId: z.string().trim().max(120).optional().nullable(),
  status: z.enum(["approved", "pending", "rejected"]).optional(),
  receiptUrl: safeReceiptUrlSchema,
  receiptName: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export type CreateJournalInput = z.input<typeof createJournalSchema>;
export type UpdateJournalInput = z.input<typeof updateJournalSchema>;

function mapJournalRow(
  row: typeof journalTransactions.$inferSelect
): JournalTransactionDTO {
  return {
    id: row.id,
    voucherNo: row.voucherNo,
    date: String(row.date).slice(0, 10),
    description: row.description,
    debitAccount: row.debitAccount,
    debit: roundPrecision(Number(row.debit ?? 0)),
    creditAccount: row.creditAccount,
    credit: roundPrecision(Number(row.credit ?? 0)),
    amount: roundPrecision(Number(row.amount ?? 0)),
    projectCode: row.projectCode ?? null,
    debtCode: row.debtCode ?? null,
    disbursementId: row.disbursementId ?? null,
    status: row.status,
    createdBy: row.createdBy,
    createdByName: row.createdByName ?? null,
    approvedBy: row.approvedBy ?? null,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    approvalRequestId: row.approvalRequestId ?? null,
    receiptUrl: row.receiptUrl ?? null,
    receiptName: row.receiptName ?? null,
    notes: row.notes ?? null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

async function assertValidPostingAccounts(
  tx: DbOrTx,
  debitCode: string,
  creditCode: string
): Promise<void> {
  if (debitCode === creditCode) {
    throw new ApiError(
      400,
      "SAME_ACCOUNT",
      "Akun Debit dan Akun Kredit tidak boleh sama."
    );
  }

  const foundAccounts = await tx
    .select({
      code: accounts.code,
      name: accounts.name,
      isHeader: accounts.isHeader,
    })
    .from(accounts)
    .where(inArray(accounts.code, [debitCode, creditCode]));

  const byCode = new Map(foundAccounts.map((a) => [a.code, a]));
  const debitAcc = byCode.get(debitCode);
  const creditAcc = byCode.get(creditCode);

  if (!debitAcc || debitAcc.isHeader) {
    throw new ApiError(
      400,
      "INVALID_ACCOUNT",
      `Akun Debit (${debitCode}) tidak ditemukan atau merupakan akun Header (Induk). Pilih akun transaksi aktif.`
    );
  }

  if (!creditAcc || creditAcc.isHeader) {
    throw new ApiError(
      400,
      "INVALID_ACCOUNT",
      `Akun Kredit (${creditCode}) tidak ditemukan atau merupakan akun Header (Induk). Pilih akun transaksi aktif.`
    );
  }
}

async function assertValidDebtCodeIfPresent(
  tx: DbOrTx,
  debtCode: string | null
): Promise<void> {
  if (!debtCode) return;
  const [found] = await tx
    .select({ code: debtCodes.code })
    .from(debtCodes)
    .where(eq(debtCodes.code, debtCode))
    .limit(1);
  if (!found) {
    throw new ApiError(
      400,
      "INVALID_DEBT_CODE",
      `Kode Hutang/Piutang (${debtCode}) tidak ditemukan di master data.`
    );
  }
}

/**
 * Verifies that `dateStr` (YYYY-MM-DD) does not fall inside any CLOSED monthly or yearly accounting period.
 * Throws `ApiError(409, "CLOSED_PERIOD", ...)` if a matching closed period exists.
 */
export async function assertDateNotInClosedPeriod(
  dateStr: string,
  txOrDb: DbOrTx = db
): Promise<void> {
  const cleanDate = parseValidIsoDate(dateStr);
  const yyyy = Number.parseInt(cleanDate.slice(0, 4), 10);
  const mm = Number.parseInt(cleanDate.slice(5, 7), 10);

  const [closed] = await txOrDb
    .select({
      id: periodClosings.id,
      periodType: periodClosings.periodType,
      periodYear: periodClosings.periodYear,
      periodMonth: periodClosings.periodMonth,
      periodLabel: periodClosings.periodLabel,
    })
    .from(periodClosings)
    .where(
      and(
        eq(periodClosings.status, "CLOSED"),
        or(
          and(
            eq(periodClosings.periodType, "MONTHLY"),
            eq(periodClosings.periodYear, yyyy),
            eq(periodClosings.periodMonth, mm)
          ),
          and(
            inArray(periodClosings.periodType, ["YEARLY", "ANNUAL"]),
            eq(periodClosings.periodYear, yyyy)
          )
        )
      )
    )
    .limit(1);

  if (closed) {
    throw new ApiError(
      409,
      "CLOSED_PERIOD",
      `Periode akuntansi (${closed.periodLabel}) telah ditutup buku (CLOSED). Buka kembali periode tersebut sebelum mencatat, mengubah, atau menghapus transaksi.`,
      {
        periodId: closed.id,
        periodLabel: closed.periodLabel,
        periodType: closed.periodType,
        periodYear: closed.periodYear,
        periodMonth: closed.periodMonth,
      }
    );
  }
}

function buildMonthDateRange(year: number, month: number): {
  start: string;
  end: string;
} {
  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

/**
 * Queries journal transactions with server-side filters, pagination, and deterministic ordering
 * (`date DESC, voucher_no DESC, id DESC`).
 */
export async function listJournals(
  filters: ListJournalsFilters = {}
): Promise<ListJournalsResult> {
  const page = Math.max(1, Math.floor(Number(filters.page) || 1));
  const pageSize = Math.min(
    1000,
    Math.max(1, Math.floor(Number(filters.pageSize) || 50))
  );

  const conditions: SQL[] = [];

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search}%`;
    const searchCond = or(
      ilike(journalTransactions.description, pattern),
      ilike(journalTransactions.voucherNo, pattern),
      ilike(journalTransactions.id, pattern),
      ilike(journalTransactions.projectCode, pattern),
      ilike(journalTransactions.debtCode, pattern),
      ilike(journalTransactions.debitAccount, pattern),
      ilike(journalTransactions.creditAccount, pattern),
      ilike(journalTransactions.notes, pattern)
    );
    if (searchCond) conditions.push(searchCond);
  }

  const accountCode = filters.accountCode?.trim();
  if (accountCode && accountCode !== "ALL") {
    const accCond = or(
      eq(journalTransactions.debitAccount, accountCode),
      eq(journalTransactions.creditAccount, accountCode)
    );
    if (accCond) conditions.push(accCond);
  }

  const projectCode = filters.projectCode?.trim();
  if (projectCode && projectCode !== "ALL") {
    conditions.push(eq(journalTransactions.projectCode, projectCode));
  }

  const debtCode = filters.debtCode?.trim();
  if (debtCode && debtCode !== "ALL") {
    conditions.push(eq(journalTransactions.debtCode, debtCode));
  }

  const monthRaw = filters.month?.trim();
  const yearRaw = filters.year?.trim();

  if (monthRaw && monthRaw !== "ALL") {
    if (/^\d{4}-\d{2}$/.test(monthRaw)) {
      const y = Number.parseInt(monthRaw.slice(0, 4), 10);
      const m = Number.parseInt(monthRaw.slice(5, 7), 10);
      if (m >= 1 && m <= 12) {
        const range = buildMonthDateRange(y, m);
        conditions.push(gte(journalTransactions.date, range.start));
        conditions.push(lte(journalTransactions.date, range.end));
      }
    } else if (/^\d{1,2}$/.test(monthRaw)) {
      const m = Number.parseInt(monthRaw, 10);
      if (m >= 1 && m <= 12) {
        if (yearRaw && yearRaw !== "ALL" && /^\d{4}$/.test(yearRaw)) {
          const range = buildMonthDateRange(Number.parseInt(yearRaw, 10), m);
          conditions.push(gte(journalTransactions.date, range.start));
          conditions.push(lte(journalTransactions.date, range.end));
        } else {
          conditions.push(
            sql`EXTRACT(MONTH FROM ${journalTransactions.date})::int = ${m}`
          );
        }
      }
    }
  } else if (yearRaw && yearRaw !== "ALL" && /^\d{4}$/.test(yearRaw)) {
    conditions.push(gte(journalTransactions.date, `${yearRaw}-01-01`));
    conditions.push(lte(journalTransactions.date, `${yearRaw}-12-31`));
  }

  if (filters.startDate?.trim()) {
    const start = parseValidIsoDate(filters.startDate);
    conditions.push(gte(journalTransactions.date, start));
  }

  if (filters.endDate?.trim()) {
    const end = parseValidIsoDate(filters.endDate);
    conditions.push(lte(journalTransactions.date, end));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [aggRow] = await db
    .select({
      total: sql<number>`COUNT(*)::int`,
      totalAmount: sql<string>`COALESCE(SUM(${journalTransactions.amount}), 0)`,
    })
    .from(journalTransactions)
    .where(whereClause);

  const rows = await db
    .select()
    .from(journalTransactions)
    .where(whereClause)
    .orderBy(
      desc(journalTransactions.date),
      desc(journalTransactions.voucherNo),
      desc(journalTransactions.id)
    )
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    items: rows.map(mapJournalRow),
    total: aggRow?.total ?? 0,
    totalAmount: roundPrecision(Number(aggRow?.totalAmount ?? 0)),
    page,
    pageSize,
  };
}

/**
 * Returns distinct `YYYY-MM` months present in `journal_transactions`, ordered descending.
 */
export async function listJournalMonths(): Promise<string[]> {
  const rows = await db
    .selectDistinct({
      ym: sql<string>`TO_CHAR(${journalTransactions.date}, 'YYYY-MM')`,
    })
    .from(journalTransactions)
    .orderBy(desc(sql`TO_CHAR(${journalTransactions.date}, 'YYYY-MM')`));

  return rows.map((r) => r.ym).filter(Boolean);
}

/**
 * Creates a new balanced double-entry journal transaction inside an existing transaction or a new one.
 * Enforces closed-period lock, valid non-header accounts, safe receipt URLs, and writes an audit log.
 */
export async function createJournal(
  input: CreateJournalInput,
  actor: SessionContext,
  tx?: DbOrTx,
  ipAddress?: string | null
): Promise<JournalTransactionDTO> {
  if (!tx && !hasPermission(actor, "journal.create")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'journal.create'."
    );
  }

  const parsed = parseOrThrowValidation(createJournalSchema, input);
  const dateStr = parseValidIsoDate(parsed.date);
  const amountVal = resolveMonetaryAmount({
    amount: parsed.amount,
    debit: parsed.debit,
    credit: parsed.credit,
  });
  const numericStr = formatNumericColumn(amountVal);
  const voucherNo =
    normalizeOptionalText(parsed.voucherNo) ??
    `JV-${dateStr.replace(/-/g, "")}-${randomUUID().slice(0, 4).toUpperCase()}`;
  const projectCode = normalizeOptionalCode(parsed.projectCode);
  const debtCode = normalizeOptionalCode(parsed.debtCode);
  const disbursementId = normalizeOptionalText(parsed.disbursementId);
  const receiptUrl = normalizeOptionalText(parsed.receiptUrl);
  const receiptName = normalizeOptionalText(parsed.receiptName);
  const notes = normalizeOptionalText(parsed.notes);
  const approvedAtDate = parseOptionalTimestamp(
    parsed.approvedAt,
    parsed.status === "approved"
  );

  const execute = async (dbTx: DbOrTx): Promise<JournalTransactionDTO> => {
    await assertDateNotInClosedPeriod(dateStr, dbTx);
    await assertValidPostingAccounts(
      dbTx,
      parsed.debitAccount,
      parsed.creditAccount
    );
    await assertValidDebtCodeIfPresent(dbTx, debtCode);

    const id = `TX-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const [inserted] = await dbTx
      .insert(journalTransactions)
      .values({
        id,
        voucherNo,
        date: dateStr,
        description: parsed.description,
        debitAccount: parsed.debitAccount,
        debit: numericStr,
        creditAccount: parsed.creditAccount,
        credit: numericStr,
        amount: numericStr,
        projectCode,
        debtCode,
        disbursementId,
        status: parsed.status,
        createdBy: actor.user.username || "system",
        createdByName: actor.user.name || actor.user.username || "System",
        approvedBy:
          normalizeOptionalText(parsed.approvedBy) ??
          (parsed.status === "approved" ? actor.user.username || "system" : null),
        approvedAt: approvedAtDate,
        approvalRequestId: normalizeOptionalText(parsed.approvalRequestId),
        receiptUrl,
        receiptName,
        notes,
      })
      .returning();

    const dto = mapJournalRow(inserted);
    await recordAuditLog(dbTx, {
      action: "CREATE_JOURNAL",
      entityType: "JOURNAL",
      entityId: dto.id,
      actor: actor.user,
      details: { journal: dto },
      ipAddress,
    });
    return dto;
  };

  if (tx) {
    return execute(tx);
  }
  return db.transaction(execute);
}

/**
 * Atomically inserts or updates a deterministic-ID journal transaction (`APR-*`, `TX-INV-*`,
 * `TX-PPN-INV-*`, `DISB-*`) using `ON CONFLICT DO UPDATE`, enforcing closed-period locking and
 * valid non-header accounts so repeated workflow actions never produce duplicate ledger rows.
 */
export async function upsertDeterministicJournal(
  id: string,
  input: CreateJournalInput,
  actor: SessionContext,
  tx: DbOrTx,
  ipAddress?: string | null
): Promise<JournalTransactionDTO> {
  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(
      400,
      "INVALID_JOURNAL_ID",
      "ID deterministik transaksi jurnal wajib diisi."
    );
  }

  const parsed = parseOrThrowValidation(createJournalSchema, input);
  const dateStr = parseValidIsoDate(parsed.date);
  const amountVal = resolveMonetaryAmount({
    amount: parsed.amount,
    debit: parsed.debit,
    credit: parsed.credit,
  });
  const numericStr = formatNumericColumn(amountVal);
  const voucherNo = normalizeOptionalText(parsed.voucherNo) ?? cleanId;
  const projectCode = normalizeOptionalCode(parsed.projectCode);
  const debtCode = normalizeOptionalCode(parsed.debtCode);
  const disbursementId = normalizeOptionalText(parsed.disbursementId);
  const receiptUrl = normalizeOptionalText(parsed.receiptUrl);
  const receiptName = normalizeOptionalText(parsed.receiptName);
  const notes = normalizeOptionalText(parsed.notes);
  const approvedAtDate = parseOptionalTimestamp(
    parsed.approvedAt,
    parsed.status === "approved"
  );

  const [existing] = await tx
    .select()
    .from(journalTransactions)
    .where(eq(journalTransactions.id, cleanId))
    .limit(1);

  if (existing) {
    await assertDateNotInClosedPeriod(String(existing.date).slice(0, 10), tx);
  }
  await assertDateNotInClosedPeriod(dateStr, tx);
  await assertValidPostingAccounts(
    tx,
    parsed.debitAccount,
    parsed.creditAccount
  );
  await assertValidDebtCodeIfPresent(tx, debtCode);

  const [upserted] = await tx
    .insert(journalTransactions)
    .values({
      id: cleanId,
      voucherNo,
      date: dateStr,
      description: parsed.description,
      debitAccount: parsed.debitAccount,
      debit: numericStr,
      creditAccount: parsed.creditAccount,
      credit: numericStr,
      amount: numericStr,
      projectCode,
      debtCode,
      disbursementId,
      status: parsed.status,
      createdBy: actor.user.username || "system",
      createdByName: actor.user.name || actor.user.username || "System",
      approvedBy:
        normalizeOptionalText(parsed.approvedBy) ??
        (parsed.status === "approved" ? actor.user.username || "system" : null),
      approvedAt: approvedAtDate,
      approvalRequestId: normalizeOptionalText(parsed.approvalRequestId),
      receiptUrl,
      receiptName,
      notes,
    })
    .onConflictDoUpdate({
      target: journalTransactions.id,
      set: {
        voucherNo,
        date: dateStr,
        description: parsed.description,
        debitAccount: parsed.debitAccount,
        debit: numericStr,
        creditAccount: parsed.creditAccount,
        credit: numericStr,
        amount: numericStr,
        projectCode,
        debtCode,
        disbursementId,
        status: parsed.status,
        approvedBy:
          normalizeOptionalText(parsed.approvedBy) ??
          (parsed.status === "approved"
            ? actor.user.username || "system"
            : null),
        approvedAt: approvedAtDate,
        approvalRequestId: normalizeOptionalText(parsed.approvalRequestId),
        receiptUrl,
        receiptName,
        notes,
      },
    })
    .returning();

  const dto = mapJournalRow(upserted);
  await recordAuditLog(tx, {
    action: existing ? "UPSERT_JOURNAL_UPDATE" : "UPSERT_JOURNAL_CREATE",
    entityType: "JOURNAL",
    entityId: dto.id,
    actor: actor.user,
    details: existing
      ? { before: mapJournalRow(existing), after: dto }
      : { journal: dto },
    ipAddress,
  });
  return dto;
}

/**
 * Updates an existing journal entry. Requires `journal.update`, enforces closed-period lock on
 * BOTH the existing date and the updated date, and records an audit log.
 */
export async function updateJournal(
  id: string,
  input: UpdateJournalInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<JournalTransactionDTO> {
  if (!hasPermission(actor, "journal.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'journal.update'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(
      400,
      "INVALID_JOURNAL_ID",
      "ID transaksi jurnal wajib diisi."
    );
  }

  const parsed = parseOrThrowValidation(updateJournalSchema, input);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(journalTransactions)
      .where(eq(journalTransactions.id, cleanId))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "JOURNAL_NOT_FOUND",
        "Transaksi jurnal tidak ditemukan."
      );
    }

    const beforeDto = mapJournalRow(existing);
    await assertDateNotInClosedPeriod(beforeDto.date, tx);

    const nextDate = parsed.date
      ? parseValidIsoDate(parsed.date)
      : beforeDto.date;
    await assertDateNotInClosedPeriod(nextDate, tx);

    const nextDebitAccount = parsed.debitAccount ?? beforeDto.debitAccount;
    const nextCreditAccount = parsed.creditAccount ?? beforeDto.creditAccount;
    await assertValidPostingAccounts(tx, nextDebitAccount, nextCreditAccount);

    const hasNewAmount =
      parsed.amount !== undefined ||
      parsed.debit !== undefined ||
      parsed.credit !== undefined;
    const nextAmount = hasNewAmount
      ? resolveMonetaryAmount({
          amount: parsed.amount,
          debit: parsed.debit,
          credit: parsed.credit,
        })
      : beforeDto.amount;
    const numericStr = formatNumericColumn(nextAmount);

    const nextDebtCode =
      parsed.debtCode !== undefined
        ? normalizeOptionalCode(parsed.debtCode)
        : beforeDto.debtCode;
    await assertValidDebtCodeIfPresent(tx, nextDebtCode);

    const nextProjectCode =
      parsed.projectCode !== undefined
        ? normalizeOptionalCode(parsed.projectCode)
        : beforeDto.projectCode;
    const nextDisbursementId =
      parsed.disbursementId !== undefined
        ? normalizeOptionalText(parsed.disbursementId)
        : beforeDto.disbursementId;
    const nextReceiptUrl =
      parsed.receiptUrl !== undefined
        ? normalizeOptionalText(parsed.receiptUrl)
        : beforeDto.receiptUrl;
    const nextReceiptName =
      parsed.receiptName !== undefined
        ? normalizeOptionalText(parsed.receiptName)
        : beforeDto.receiptName;
    const nextNotes =
      parsed.notes !== undefined
        ? normalizeOptionalText(parsed.notes)
        : beforeDto.notes;

    const [updated] = await tx
      .update(journalTransactions)
      .set({
        voucherNo: parsed.voucherNo ?? beforeDto.voucherNo,
        date: nextDate,
        description: parsed.description ?? beforeDto.description,
        debitAccount: nextDebitAccount,
        debit: numericStr,
        creditAccount: nextCreditAccount,
        credit: numericStr,
        amount: numericStr,
        projectCode: nextProjectCode,
        debtCode: nextDebtCode,
        disbursementId: nextDisbursementId,
        status: parsed.status ?? beforeDto.status,
        receiptUrl: nextReceiptUrl,
        receiptName: nextReceiptName,
        notes: nextNotes,
      })
      .where(eq(journalTransactions.id, cleanId))
      .returning();

    const afterDto = mapJournalRow(updated);
    await recordAuditLog(tx, {
      action: "UPDATE_JOURNAL",
      entityType: "JOURNAL",
      entityId: cleanId,
      actor: actor.user,
      details: {
        before: beforeDto,
        after: afterDto,
      },
      ipAddress,
    });
    return afterDto;
  });
}

/**
 * Deletes a journal transaction by ID. Requires `journal.delete`, enforces closed-period lock on the
 * entry's date, and writes an audit log inside the transaction.
 */
export async function deleteJournal(
  id: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<void> {
  if (!hasPermission(actor, "journal.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'journal.delete'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(
      400,
      "INVALID_JOURNAL_ID",
      "ID transaksi jurnal wajib diisi."
    );
  }

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(journalTransactions)
      .where(eq(journalTransactions.id, cleanId))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "JOURNAL_NOT_FOUND",
        "Transaksi jurnal tidak ditemukan."
      );
    }

    const dto = mapJournalRow(existing);
    await assertDateNotInClosedPeriod(dto.date, tx);

    await tx
      .delete(journalTransactions)
      .where(eq(journalTransactions.id, cleanId));

    await recordAuditLog(tx, {
      action: "DELETE_JOURNAL",
      entityType: "JOURNAL",
      entityId: cleanId,
      actor: actor.user,
      details: { deletedJournal: dto },
      ipAddress,
    });
  });
}
