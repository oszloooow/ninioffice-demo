import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  accounts,
  approvals,
  journalTransactions,
  pettyCashExpenses,
} from "@/db/schema";
import { roundPrecision } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import {
  assertDateNotInClosedPeriod,
  createJournal,
  type JournalTransactionDTO,
} from "@/services/accounting/journal-service";
import { recordAuditLog } from "@/services/admin/audit-service";

export interface PettyCashExpenseDTO {
  id: string;
  date: string;
  description: string;
  expenseAccount: string;
  expenseAccountName: string;
  amount: number;
  receiptUrl: string | null;
  receiptName: string | null;
  notes: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string | null;
  journalTxId: string | null;
}

export interface PettyCashTopupDTO {
  id: string;
  date: string;
  title: string;
  description: string | null;
  amount: number;
  debitAccount: string;
  creditAccount: string;
  requestedByName: string;
  reviewedAt: string | null;
  transferProofUrl: string | null;
  transferProofName: string | null;
}

export interface PettyCashMonthlyCarryOverDTO {
  month: string;
  carryOver: number;
  totalTopup: number;
  totalExpense: number;
  endingBalance: number;
}

export interface PettyCashBalanceSummary {
  accountCode: "1111";
  accountName: string;
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  currentBalance: number;
  totalTopups: number;
  totalExpenses: number;
  currentCarryOverBalance: number;
  filteredTotal: number;
  expenseCount: number;
}

export interface ListPettyCashFilters {
  month?: string;
  year?: string;
  search?: string;
}

export interface ListPettyCashResult {
  items: PettyCashExpenseDTO[];
  topups: PettyCashTopupDTO[];
  monthlyCarryOver: Record<string, PettyCashMonthlyCarryOverDTO>;
  summary: PettyCashBalanceSummary;
  availableMonths: string[];
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseValidIsoDate(raw: string): string {
  const clean = raw.trim().slice(0, 10);
  if (!DATE_REGEX.test(clean)) {
    throw new ApiError(
      400,
      "INVALID_DATE",
      "Tanggal pengeluaran kas kecil wajib menggunakan format YYYY-MM-DD."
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
      `Tanggal pengeluaran kas kecil tidak valid: ${clean}.`
    );
  }
  return clean;
}

function normalizeOptionalText(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  return trimmed === "" ? null : trimmed;
}

export const createPettyCashSchema = z.object({
  date: z
    .string({ required_error: "Tanggal pengeluaran wajib diisi." })
    .trim()
    .min(1, "Tanggal pengeluaran wajib diisi."),
  description: z
    .string({ required_error: "Deskripsi pengeluaran kas kecil wajib diisi." })
    .trim()
    .min(1, "Deskripsi pengeluaran kas kecil wajib diisi.")
    .max(500, "Deskripsi pengeluaran maksimal 500 karakter."),
  expenseAccount: z
    .string({ required_error: "Akun beban pengeluaran wajib dipilih." })
    .trim()
    .min(1, "Akun beban pengeluaran wajib dipilih.")
    .max(32),
  creditAccount: z.string().trim().min(1).max(32).optional().default("5170"),
  amount: z.coerce
    .number({
      invalid_type_error: "Nominal pengeluaran harus berupa angka.",
    })
    .finite("Nominal pengeluaran tidak valid.")
    .positive("Nominal pengeluaran harus lebih besar dari Rp 0.")
    .transform((v) => roundPrecision(v)),
  receiptUrl: z
    .string()
    .trim()
    .max(8_000_000, "Ukuran lampiran bukti terlalu besar.")
    .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: true }), {
      message:
        "URL lampiran bukti tidak aman. Hanya path '/', http(s), atau data URI gambar/PDF base64 yang diizinkan.",
    })
    .nullable()
    .optional(),
  receiptName: z.string().trim().max(255).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export type CreatePettyCashInput = z.input<typeof createPettyCashSchema>;

function mapPettyCashRow(
  row: typeof pettyCashExpenses.$inferSelect
): PettyCashExpenseDTO {
  return {
    id: row.id,
    date: String(row.date).slice(0, 10),
    description: row.description,
    expenseAccount: row.expenseAccount,
    expenseAccountName: row.expenseAccountName,
    amount: roundPrecision(Number(row.amount ?? 0)),
    receiptUrl: row.receiptUrl ?? null,
    receiptName: row.receiptName ?? null,
    notes: row.notes ?? null,
    createdBy: row.createdBy,
    createdByName: row.createdByName,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    journalTxId: row.journalTxId ?? null,
  };
}

function buildMonthRange(year: number, month: number): {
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
 * Lists petty cash expenses with optional month/year/search filters alongside the live
 * balance summary of account `1111` (Kas Kecil / Bank Operasional).
 */
export async function listPettyCashExpenses(
  filters: ListPettyCashFilters = {}
): Promise<ListPettyCashResult> {
  const conditions: SQL[] = [];

  const monthRaw = filters.month?.trim();
  const yearRaw = filters.year?.trim();

  if (monthRaw && monthRaw !== "ALL") {
    if (/^\d{4}-\d{2}$/.test(monthRaw)) {
      const y = Number.parseInt(monthRaw.slice(0, 4), 10);
      const m = Number.parseInt(monthRaw.slice(5, 7), 10);
      if (m >= 1 && m <= 12) {
        const range = buildMonthRange(y, m);
        conditions.push(gte(pettyCashExpenses.date, range.start));
        conditions.push(lte(pettyCashExpenses.date, range.end));
      }
    } else if (/^\d{1,2}$/.test(monthRaw)) {
      const m = Number.parseInt(monthRaw, 10);
      if (m >= 1 && m <= 12) {
        if (yearRaw && yearRaw !== "ALL" && /^\d{4}$/.test(yearRaw)) {
          const range = buildMonthRange(Number.parseInt(yearRaw, 10), m);
          conditions.push(gte(pettyCashExpenses.date, range.start));
          conditions.push(lte(pettyCashExpenses.date, range.end));
        } else {
          conditions.push(
            sql`EXTRACT(MONTH FROM ${pettyCashExpenses.date})::int = ${m}`
          );
        }
      }
    }
  } else if (yearRaw && yearRaw !== "ALL" && /^\d{4}$/.test(yearRaw)) {
    conditions.push(gte(pettyCashExpenses.date, `${yearRaw}-01-01`));
    conditions.push(lte(pettyCashExpenses.date, `${yearRaw}-12-31`));
  }

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search}%`;
    const searchCond = or(
      ilike(pettyCashExpenses.description, pattern),
      ilike(pettyCashExpenses.expenseAccount, pattern),
      ilike(pettyCashExpenses.expenseAccountName, pattern),
      ilike(pettyCashExpenses.notes, pattern),
      ilike(pettyCashExpenses.id, pattern)
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [
    rows,
    allExpenseRows,
    approvedApprovalRows,
    acc1111Rows,
    debit1111Agg,
    credit1111Agg,
  ] = await Promise.all([
    db
      .select()
      .from(pettyCashExpenses)
      .where(whereClause)
      .orderBy(desc(pettyCashExpenses.date), desc(pettyCashExpenses.createdAt)),
    db
      .select({
        date: pettyCashExpenses.date,
        amount: pettyCashExpenses.amount,
      })
      .from(pettyCashExpenses),
    db
      .select({
        id: approvals.id,
        date: approvals.date,
        title: approvals.title,
        description: approvals.description,
        category: approvals.category,
        amount: approvals.amount,
        debitAccount: approvals.debitAccount,
        creditAccount: approvals.creditAccount,
        requestedBy: approvals.requestedBy,
        requestedByName: approvals.requestedByName,
        reviewedAt: approvals.reviewedAt,
        transferProofUrl: approvals.transferProofUrl,
        transferProofName: approvals.transferProofName,
      })
      .from(approvals)
      .where(eq(approvals.status, "approved"))
      .orderBy(desc(approvals.date)),
    db.select().from(accounts).where(eq(accounts.code, "1111")).limit(1),
    db
      .select({
        total: sql<string>`COALESCE(SUM(${journalTransactions.debit}), 0)`,
      })
      .from(journalTransactions)
      .where(
        and(
          eq(journalTransactions.status, "approved"),
          eq(journalTransactions.debitAccount, "1111")
        )
      ),
    db
      .select({
        total: sql<string>`COALESCE(SUM(${journalTransactions.credit}), 0)`,
      })
      .from(journalTransactions)
      .where(
        and(
          eq(journalTransactions.status, "approved"),
          eq(journalTransactions.creditAccount, "1111")
        )
      ),
  ]);

  const items = rows.map(mapPettyCashRow);
  const filteredTotal = roundPrecision(
    items.reduce((sum, item) => sum + item.amount, 0)
  );
  const totalExpenses = roundPrecision(
    allExpenseRows.reduce((sum, r) => sum + Number(r.amount ?? 0), 0)
  );

  // Match v1 SGI Petty Cash Top-Ups (approved KAS_KECIL or 5170/kas kecil operational advances)
  const topups: PettyCashTopupDTO[] = approvedApprovalRows
    .filter((req) => {
      const cat = (req.category || "").toUpperCase();
      const titleLower = (req.title || "").toLowerCase();
      const descLower = (req.description || "").toLowerCase();
      if (cat === "KAS_KECIL") return true;
      if (
        (cat === "BIAYA_OPERASIONAL" || cat === "OPERASIONAL") &&
        (req.debitAccount === "5170" ||
          titleLower.includes("kas kecil") ||
          descLower.includes("kas kecil"))
      ) {
        return true;
      }
      if (
        cat === "LAINNYA" &&
        (titleLower.includes("kas kecil") || descLower.includes("kas kecil"))
      ) {
        return true;
      }
      return false;
    })
    .map((req) => ({
      id: req.id,
      date: String(req.reviewedAt || req.date).slice(0, 10),
      title: req.title,
      description: req.description ?? null,
      amount: roundPrecision(Number(req.amount ?? 0)),
      debitAccount: req.debitAccount || "5170",
      creditAccount: req.creditAccount || "1112",
      requestedByName: req.requestedByName || req.requestedBy,
      reviewedAt: req.reviewedAt ?? null,
      transferProofUrl: req.transferProofUrl ?? null,
      transferProofName: req.transferProofName ?? null,
    }));

  const totalTopups = roundPrecision(
    topups.reduce((sum, t) => sum + t.amount, 0)
  );
  const currentCarryOverBalance = roundPrecision(totalTopups - totalExpenses);

  const monthSet = new Set<string>();
  monthSet.add(new Date().toISOString().slice(0, 7));
  for (const r of allExpenseRows) {
    const ym = String(r.date ?? "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) monthSet.add(ym);
  }
  for (const t of topups) {
    const ym = t.date.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) monthSet.add(ym);
  }

  const sortedMonthsAsc = Array.from(monthSet).sort();
  const monthlyCarryOver: Record<string, PettyCashMonthlyCarryOverDTO> = {};
  let running = 0;
  for (const ym of sortedMonthsAsc) {
    const monthTopup = roundPrecision(
      topups
        .filter((t) => t.date.slice(0, 7) === ym)
        .reduce((sum, t) => sum + t.amount, 0)
    );
    const monthExpense = roundPrecision(
      allExpenseRows
        .filter((r) => String(r.date ?? "").slice(0, 7) === ym)
        .reduce((sum, r) => sum + Number(r.amount ?? 0), 0)
    );
    const carryOver = running;
    const endingBalance = roundPrecision(carryOver + monthTopup - monthExpense);
    monthlyCarryOver[ym] = {
      month: ym,
      carryOver,
      totalTopup: monthTopup,
      totalExpense: monthExpense,
      endingBalance,
    };
    running = endingBalance;
  }

  const acc1111 = acc1111Rows[0];
  const openDebit = roundPrecision(Number(acc1111?.openingDebit ?? 0));
  const openCredit = roundPrecision(Number(acc1111?.openingCredit ?? 0));
  const openingBalance = roundPrecision(openDebit - openCredit);
  const mutDebit = roundPrecision(Number(debit1111Agg[0]?.total ?? 0));
  const mutCredit = roundPrecision(Number(credit1111Agg[0]?.total ?? 0));
  const currentBalance = roundPrecision(openingBalance + mutDebit - mutCredit);

  return {
    items,
    topups,
    monthlyCarryOver,
    summary: {
      accountCode: "1111",
      accountName: acc1111?.name || "Bank Operasional / Kas Kecil",
      openingBalance,
      totalDebit: roundPrecision(openDebit + mutDebit),
      totalCredit: roundPrecision(openCredit + mutCredit),
      currentBalance,
      totalTopups,
      totalExpenses,
      currentCarryOverBalance,
      filteredTotal,
      expenseCount: items.length,
    },
    availableMonths: Array.from(monthSet).sort().reverse(),
  };
}

/**
 * Atomically records a petty cash expense and posts `Debit <expenseAccount> / Kredit 1111`
 * to `journal_transactions`, enforcing closed-period locking, non-header expense accounts,
 * safe receipt URLs, and audit logging.
 */
export async function createPettyCashExpense(
  input: CreatePettyCashInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{ expense: PettyCashExpenseDTO; journal: JournalTransactionDTO }> {
  if (!hasPermission(actor, "petty_cash.create")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'petty_cash.create'."
    );
  }

  const parsedResult = createPettyCashSchema.safeParse(input);
  if (!parsedResult.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsedResult.error.issues[0]?.message ||
        "Data pengeluaran kas kecil tidak valid.",
      parsedResult.error.issues
    );
  }
  const parsed = parsedResult.data;
  const dateStr = parseValidIsoDate(parsed.date);
  const receiptUrl = normalizeOptionalText(parsed.receiptUrl);
  const receiptName = normalizeOptionalText(parsed.receiptName);
  const notes = normalizeOptionalText(parsed.notes);

  return db.transaction(async (tx) => {
    await assertDateNotInClosedPeriod(dateStr, tx);

    const [expenseAcc] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.code, parsed.expenseAccount))
      .limit(1);

    const targetCreditAccount = (parsed.creditAccount || "5170").trim();
    const isExpenseCategory =
      expenseAcc?.code.startsWith("5") ||
      expenseAcc?.category === "BEBAN_OPERASIONAL" ||
      expenseAcc?.category === "BEBAN_PROJECT";

    if (
      !expenseAcc ||
      expenseAcc.isHeader ||
      expenseAcc.code === "1111" ||
      !isExpenseCategory
    ) {
      throw new ApiError(
        400,
        "INVALID_EXPENSE_ACCOUNT",
        `Akun beban (${parsed.expenseAccount}) tidak valid atau merupakan akun Header. Pilih akun beban operasional aktif (5xxx).`
      );
    }

    if (expenseAcc.code === targetCreditAccount) {
      throw new ApiError(
        400,
        "INVALID_EXPENSE_ACCOUNT",
        `Akun beban (${expenseAcc.code}) tidak boleh sama dengan akun pos penampung (${targetCreditAccount}). Pilih akun beban riil seperti 5150 (Konsumsi), 5160 (ATK), atau 5120 (Listrik/Internet).`
      );
    }

    const expId = `PCE-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    const journal = await createJournal(
      {
        voucherNo: expId,
        date: dateStr,
        description: `[Kas Kecil] ${parsed.description}`,
        debitAccount: expenseAcc.code,
        creditAccount: targetCreditAccount,
        amount: parsed.amount,
        status: "approved",
        receiptUrl,
        receiptName,
        notes,
      },
      actor,
      tx,
      ipAddress
    );

    const [inserted] = await tx
      .insert(pettyCashExpenses)
      .values({
        id: expId,
        date: dateStr,
        description: parsed.description,
        expenseAccount: expenseAcc.code,
        expenseAccountName: expenseAcc.name,
        amount: roundPrecision(parsed.amount).toFixed(8),
        receiptUrl,
        receiptName,
        notes,
        createdBy: actor.user.username || "system",
        createdByName: actor.user.name || actor.user.username || "System",
        journalTxId: journal.id,
      })
      .returning();

    const dto = mapPettyCashRow(inserted);

    await recordAuditLog(tx, {
      action: "CREATE_PETTY_CASH_EXPENSE",
      entityType: "PETTY_CASH",
      entityId: dto.id,
      actor: actor.user,
      details: { expense: dto, journalId: journal.id },
      ipAddress,
    });

    return { expense: dto, journal };
  });
}

/**
 * Deletes a petty cash expense and its linked journal transaction atomically,
 * requiring `petty_cash.delete`, enforcing closed-period locking, and recording an audit log.
 */
export async function deletePettyCashExpense(
  id: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{ deletedId: string; deletedJournalTxId: string | null }> {
  if (!hasPermission(actor, "petty_cash.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'petty_cash.delete'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(
      400,
      "INVALID_PETTY_CASH_ID",
      "ID pengeluaran kas kecil wajib diisi."
    );
  }

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(pettyCashExpenses)
      .where(eq(pettyCashExpenses.id, cleanId))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "PETTY_CASH_NOT_FOUND",
        "Data pengeluaran kas kecil tidak ditemukan."
      );
    }

    const dto = mapPettyCashRow(existing);
    await assertDateNotInClosedPeriod(dto.date, tx);

    let deletedJournalTxId: string | null = null;
    if (dto.journalTxId) {
      const [linkedJournal] = await tx
        .select({
          id: journalTransactions.id,
          date: journalTransactions.date,
        })
        .from(journalTransactions)
        .where(eq(journalTransactions.id, dto.journalTxId))
        .limit(1);

      if (linkedJournal) {
        await assertDateNotInClosedPeriod(
          String(linkedJournal.date).slice(0, 10),
          tx
        );
        await tx
          .delete(journalTransactions)
          .where(eq(journalTransactions.id, linkedJournal.id));
        deletedJournalTxId = linkedJournal.id;
      }
    }

    await tx.delete(pettyCashExpenses).where(eq(pettyCashExpenses.id, cleanId));

    await recordAuditLog(tx, {
      action: "DELETE_PETTY_CASH_EXPENSE",
      entityType: "PETTY_CASH",
      entityId: cleanId,
      actor: actor.user,
      details: {
        deletedExpense: dto,
        deletedJournalTxId,
      },
      ipAddress,
    });

    return {
      deletedId: cleanId,
      deletedJournalTxId,
    };
  });
}
