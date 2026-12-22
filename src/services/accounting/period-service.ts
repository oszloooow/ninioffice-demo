import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, type Database } from "@/db";
import { journalTransactions, periodClosings } from "@/db/schema";
import { roundPrecision } from "@/lib/accounting-math";
import { safeJsonbValue } from "@/lib/jsonb";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { createJournal } from "@/services/accounting/journal-service";
import {
  getBalanceSheet,
  getIncomeStatement,
} from "@/services/accounting/report-service";
import { recordAuditLog } from "@/services/admin/audit-service";

export interface AccountSnapshotItem {
  accountCode: string;
  accountName: string;
  category: string;
  normalBalance: string;
  balance: number;
}

export interface PeriodClosingDTO {
  id: string;
  periodType: "MONTHLY" | "YEARLY";
  periodYear: number;
  periodMonth: number | null;
  periodLabel: string;
  closedAt: string;
  closedBy: string;
  closedByName: string;
  totalRevenue: number;
  totalHpp: number;
  totalOpex: number;
  netProfit: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  isRetainedEarningsTransferred: boolean;
  journalTxId: string | null;
  status: "CLOSED" | "REOPENED";
  notes: string | null;
  accountSnapshots: AccountSnapshotItem[];
  createdAt: string | null;
}

const MONTH_LABELS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

export const closePeriodSchema = z
  .object({
    periodType: z.preprocess(
      (v) => {
        if (typeof v !== "string") return v;
        const up = v.trim().toUpperCase();
        return up === "ANNUAL" ? "YEARLY" : up;
      },
      z.enum(["MONTHLY", "YEARLY"], {
        errorMap: () => ({
          message: "Tipe periode harus MONTHLY atau YEARLY.",
        }),
      })
    ),
    periodYear: z.coerce
      .number({ invalid_type_error: "Tahun periode wajib berupa angka." })
      .int()
      .min(2000, "Tahun periode minimal 2000.")
      .max(2100, "Tahun periode maksimal 2100."),
    periodMonth: z.coerce.number().int().min(1).max(12).nullable().optional(),
    periodLabel: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    transferRetainedEarnings: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.periodType === "MONTHLY" && !val.periodMonth) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["periodMonth"],
        message: "Bulan periode (1-12) wajib dipilih untuk tutup buku bulanan.",
      });
    }
  });

export const reopenPeriodSchema = z.object({
  notes: z.string().trim().max(1000).nullable().optional(),
});

export type ClosePeriodInput = z.input<typeof closePeriodSchema>;
export type ReopenPeriodInput = z.input<typeof reopenPeriodSchema>;

function normalizeSnapshots(raw: unknown): AccountSnapshotItem[] {
  const arr = safeJsonbValue<unknown[]>(raw, []);
  return arr
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null && !Array.isArray(item)
    )
    .map((item) => ({
      accountCode: String(item.accountCode ?? ""),
      accountName: String(item.accountName ?? ""),
      category: String(item.category ?? ""),
      normalBalance: String(item.normalBalance ?? "DEBIT"),
      balance: roundPrecision(Number(item.balance ?? 0)),
    }))
    .filter((item) => item.accountCode.length > 0);
}

function mapPeriodRow(
  row: typeof periodClosings.$inferSelect
): PeriodClosingDTO {
  const normalizedType: "MONTHLY" | "YEARLY" =
    row.periodType === "MONTHLY" ? "MONTHLY" : "YEARLY";
  const normalizedStatus: "CLOSED" | "REOPENED" =
    row.status === "REOPENED" ? "REOPENED" : "CLOSED";

  return {
    id: row.id,
    periodType: normalizedType,
    periodYear: row.periodYear,
    periodMonth: row.periodMonth ?? null,
    periodLabel: row.periodLabel,
    closedAt: row.closedAt.toISOString(),
    closedBy: row.closedBy,
    closedByName: row.closedByName,
    totalRevenue: roundPrecision(Number(row.totalRevenue ?? 0)),
    totalHpp: roundPrecision(Number(row.totalHpp ?? 0)),
    totalOpex: roundPrecision(Number(row.totalOpex ?? 0)),
    netProfit: roundPrecision(Number(row.netProfit ?? 0)),
    totalAssets: roundPrecision(Number(row.totalAssets ?? 0)),
    totalLiabilities: roundPrecision(Number(row.totalLiabilities ?? 0)),
    totalEquity: roundPrecision(Number(row.totalEquity ?? 0)),
    isRetainedEarningsTransferred: Boolean(row.isRetainedEarningsTransferred),
    journalTxId: row.journalTxId ?? null,
    status: normalizedStatus,
    notes: row.notes ?? null,
    accountSnapshots: normalizeSnapshots(row.accountSnapshots),
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

/**
 * Lists all accounting period closing records ordered descending by `closedAt`.
 */
export async function listPeriodClosings(): Promise<PeriodClosingDTO[]> {
  const rows = await db
    .select()
    .from(periodClosings)
    .orderBy(desc(periodClosings.closedAt), desc(periodClosings.createdAt));

  return rows.map(mapPeriodRow);
}

/**
 * Closes a monthly or yearly accounting period, freezes account snapshots via `safeJsonbValue`,
 * prevents duplicate active closings (`409`), optionally posts a retained earnings closing
 * journal (`3400` <-> `3300`), and records an audit log.
 */
export async function closePeriod(
  input: ClosePeriodInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<PeriodClosingDTO> {
  if (!hasPermission(actor, "periods.close")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'periods.close'."
    );
  }

  const parsedResult = closePeriodSchema.safeParse(input);
  if (!parsedResult.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsedResult.error.issues[0]?.message || "Data tutup buku tidak valid.",
      parsedResult.error.issues
    );
  }
  const parsed = parsedResult.data;
  const periodType = parsed.periodType;
  const periodYear = parsed.periodYear;
  const periodMonth =
    periodType === "MONTHLY" ? (parsed.periodMonth ?? null) : null;

  const transferRetainedEarnings =
    parsed.transferRetainedEarnings ?? periodType === "YEARLY";

  const periodLabel =
    parsed.periodLabel?.trim() ||
    (periodType === "MONTHLY" && periodMonth
      ? `Bulan ${MONTH_LABELS_ID[periodMonth - 1] ?? periodMonth} ${periodYear}`
      : `Tahun Buku ${periodYear}`);

  return db.transaction(async (tx) => {
    // Check duplicate active CLOSED period
    const duplicateCondition =
      periodType === "MONTHLY" && periodMonth
        ? and(
            eq(periodClosings.status, "CLOSED"),
            eq(periodClosings.periodType, "MONTHLY"),
            eq(periodClosings.periodYear, periodYear),
            eq(periodClosings.periodMonth, periodMonth)
          )
        : and(
            eq(periodClosings.status, "CLOSED"),
            inArray(periodClosings.periodType, ["YEARLY", "ANNUAL"]),
            eq(periodClosings.periodYear, periodYear)
          );

    const [existingClosed] = await tx
      .select({ id: periodClosings.id, periodLabel: periodClosings.periodLabel })
      .from(periodClosings)
      .where(duplicateCondition)
      .limit(1);

    if (existingClosed) {
      throw new ApiError(
        409,
        "PERIOD_ALREADY_CLOSED",
        `Periode (${existingClosed.periodLabel}) sudah berstatus CLOSED.`
      );
    }

    const txAsDb = tx as unknown as Database;
    const mm = periodMonth ? String(periodMonth).padStart(2, "0") : undefined;

    const pnlFilter =
      periodType === "MONTHLY" && mm
        ? { year: String(periodYear), month: mm }
        : { year: String(periodYear) };

    const bsFilter =
      periodType === "MONTHLY" && mm
        ? { year: String(periodYear), month: mm, cumulativeUpToMonth: true }
        : { month: "CUSTOM", endDate: `${periodYear}-12-31` };

    const [incomeStatement, balanceSheet] = await Promise.all([
      getIncomeStatement(pnlFilter, txAsDb),
      getBalanceSheet(bsFilter, txAsDb),
    ]);

    const snapshotMap = new Map<string, AccountSnapshotItem>();
    const allRows = [
      ...balanceSheet.currentAssets,
      ...balanceSheet.fixedAssets,
      ...balanceSheet.liabilities,
      ...balanceSheet.equities,
      ...incomeStatement.revenueAccounts,
      ...incomeStatement.projectExpenseAccounts,
      ...incomeStatement.operationalExpenseAccounts,
    ];
    for (const row of allRows) {
      if (!snapshotMap.has(row.account.code)) {
        snapshotMap.set(row.account.code, {
          accountCode: row.account.code,
          accountName: row.account.name,
          category: row.account.category,
          normalBalance: row.account.normalBalance,
          balance: roundPrecision(row.balance),
        });
      }
    }

    const rawSnapshots = Array.from(snapshotMap.values()).sort((a, b) =>
      a.accountCode.localeCompare(b.accountCode)
    );
    const sanitizedSnapshots = safeJsonbValue<Record<string, unknown>[]>(
      rawSnapshots,
      []
    );

    const netProfit = roundPrecision(incomeStatement.netProfitAfterTax);
    let journalTxId: string | null = null;

    if (transferRetainedEarnings && Math.abs(netProfit) > 0) {
      const closeDate =
        periodType === "MONTHLY" && periodMonth
          ? new Date(Date.UTC(periodYear, periodMonth, 0))
              .toISOString()
              .slice(0, 10)
          : `${periodYear}-12-31`;

      const isProfit = netProfit > 0;
      const transferAmount = Math.abs(netProfit);
      const closingJournal = await createJournal(
        {
          voucherNo: `V-CLS-${periodYear}${mm ? `-${mm}` : ""}`,
          date: closeDate,
          description: isProfit
            ? `Jurnal Penutup ${periodLabel}: Pemindahan Laba Bersih ke Laba Ditahan (3300)`
            : `Jurnal Penutup ${periodLabel}: Pemindahan Rugi Bersih ke Laba Ditahan (3300)`,
          debitAccount: isProfit ? "3400" : "3300",
          creditAccount: isProfit ? "3300" : "3400",
          amount: transferAmount,
          projectCode: "CLOSING",
          status: "approved",
          notes: parsed.notes?.trim() || `Tutup buku ${periodLabel}`,
        },
        actor,
        tx,
        ipAddress
      );
      journalTxId = closingJournal.id;
    }

    const closingId = `CLS-${periodYear}${mm ? `-${mm}` : ""}-${randomUUID()
      .slice(0, 6)
      .toUpperCase()}`;

    const [inserted] = await tx
      .insert(periodClosings)
      .values({
        id: closingId,
        periodType,
        periodYear,
        periodMonth,
        periodLabel,
        closedAt: new Date(),
        closedBy: actor.user.username || "system",
        closedByName: actor.user.name || actor.user.username || "System",
        totalRevenue: roundPrecision(incomeStatement.totalRevenue).toFixed(8),
        totalHpp: roundPrecision(incomeStatement.totalProjectExpense).toFixed(
          8
        ),
        totalOpex: roundPrecision(
          incomeStatement.totalOperationalExpense
        ).toFixed(8),
        netProfit: netProfit.toFixed(8),
        totalAssets: roundPrecision(balanceSheet.totalAssets).toFixed(8),
        totalLiabilities: roundPrecision(
          balanceSheet.totalLiabilities
        ).toFixed(8),
        totalEquity: roundPrecision(balanceSheet.totalEquity).toFixed(8),
        isRetainedEarningsTransferred: Boolean(journalTxId),
        journalTxId,
        status: "CLOSED",
        notes: parsed.notes?.trim() || null,
        accountSnapshots: sanitizedSnapshots,
      })
      .returning();

    const dto = mapPeriodRow(inserted);

    await recordAuditLog(tx, {
      action: "CLOSE_PERIOD",
      entityType: "PERIOD_CLOSING",
      entityId: dto.id,
      actor: actor.user,
      details: {
        periodType: dto.periodType,
        periodYear: dto.periodYear,
        periodMonth: dto.periodMonth,
        periodLabel: dto.periodLabel,
        netProfit: dto.netProfit,
        totalAssets: dto.totalAssets,
        journalTxId: dto.journalTxId,
      },
      ipAddress,
    });

    return dto;
  });
}

/**
 * Reopens a CLOSED accounting period, lifts the closed-period journal lock, removes any
 * associated retained earnings closing journal, and records an audit log.
 */
export async function reopenPeriod(
  id: string,
  actor: SessionContext,
  input: ReopenPeriodInput = {},
  ipAddress?: string | null
): Promise<PeriodClosingDTO> {
  if (!hasPermission(actor, "periods.reopen")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'periods.reopen'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(400, "INVALID_PERIOD_ID", "ID periode wajib diisi.");
  }

  const parsedResult = reopenPeriodSchema.safeParse(input ?? {});
  if (!parsedResult.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsedResult.error.issues[0]?.message || "Parameter buka periode tidak valid.",
      parsedResult.error.issues
    );
  }

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(periodClosings)
      .where(eq(periodClosings.id, cleanId))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "PERIOD_NOT_FOUND",
        "Arsip tutup buku periode tidak ditemukan."
      );
    }

    if (existing.status !== "CLOSED") {
      throw new ApiError(
        409,
        "PERIOD_NOT_CLOSED",
        `Periode (${existing.periodLabel}) sudah dalam status terbuka (REOPENED).`
      );
    }

    const [updated] = await tx
      .update(periodClosings)
      .set({
        status: "REOPENED",
      })
      .where(eq(periodClosings.id, cleanId))
      .returning();

    if (existing.journalTxId) {
      await tx
        .delete(journalTransactions)
        .where(eq(journalTransactions.id, existing.journalTxId));
    }

    const dto = mapPeriodRow(updated);

    await recordAuditLog(tx, {
      action: "REOPEN_PERIOD",
      entityType: "PERIOD_CLOSING",
      entityId: dto.id,
      actor: actor.user,
      details: {
        periodLabel: dto.periodLabel,
        periodYear: dto.periodYear,
        periodMonth: dto.periodMonth,
        cancelledJournalTxId: existing.journalTxId ?? null,
        notes:
          parsedResult.data.notes?.trim() ||
          "Pembukaan kembali periode tutup buku",
      },
      ipAddress,
    });

    return dto;
  });
}
