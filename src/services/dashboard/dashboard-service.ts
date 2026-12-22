import { desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Database } from "@/db";
import { approvals, disbursements } from "@/db/schema";
import { roundPrecision } from "@/lib/accounting-math";
import { ApiError } from "@/lib/rbac";
import {
  getBalanceSheet,
  getIncomeStatement,
  type ReportPeriodFilter,
} from "@/services/accounting/report-service";
import { getCompanyProfile } from "@/services/admin/company-service";
import { getProjectRecap } from "@/services/projects/project-service";
import type { PoAggregateStatusKey } from "@/services/projects/status-service";

export interface DashboardCashAccountDTO {
  code: string;
  name: string;
  balance: number;
}

export interface DashboardFinancialDTO {
  totalCashAndBank: number;
  cashBreakdown: DashboardCashAccountDTO[];
  totalReceivables1114: number;
  totalReceivables1115: number;
  totalRevenue: number;
  grossProfit: number;
  netProfitAfterTax: number;
  isBalanced: boolean;
  totalAssets: number;
  totalProjectExpense: number;
  totalOperationalExpense: number;
}

export interface DashboardOperationsDTO {
  activePoCount: number;
  cancelledPoCount: number;
  poBaruCount: number;
  sudahDibeliCount: number;
  kirimPlantCount: number;
  siapTagihCount: number;
  menungguCairCount: number;
  selesaiCount: number;
  pendingApprovalCount: number;
  pendingApprovalAmount: number;
  totalActiveContractValue: number;
  totalUndisbursedValue: number;
  estimatedNetMargin: number;
}

export interface DashboardRecentApprovalDTO {
  id: string;
  date: string;
  title: string;
  category: string;
  amount: number;
  projectCode: string | null;
  poNumber: string | null;
  requestedByName: string;
}

export interface DashboardRecentDisbursementDTO {
  id: string;
  date: string;
  totalReceived: number;
  bankAccount: string;
  bankAccountName: string;
  referenceNumber: string | null;
  projectCount: number;
  createdByName: string;
}

export interface DashboardDueSoonPoDTO {
  poId: string;
  poNumber: string;
  clientName: string;
  plant: string;
  dueDate: string;
  contractValue: number;
  status: PoAggregateStatusKey;
  statusLabel: string;
  itemCount: number;
  isOverdue: boolean;
}

export interface DashboardPendingShippingItemDTO {
  code: string;
  name: string;
  poId: string | null;
  poNumber: string | null;
  clientName: string;
  plant: string;
  purchaseOrigin: "LOKAL" | "IMPOR";
  shippingCourier: string | null;
  trackingNumber: string | null;
  markingCode: string | null;
}

export interface DashboardSummaryDTO {
  periodLabel: string;
  year: string;
  financial: DashboardFinancialDTO;
  operations: DashboardOperationsDTO;
  recentApprovals: DashboardRecentApprovalDTO[];
  recentDisbursements: DashboardRecentDisbursementDTO[];
  dueSoonPos: DashboardDueSoonPoDTO[];
  pendingShipping: {
    total: number;
    impor: DashboardPendingShippingItemDTO[];
    lokal: DashboardPendingShippingItemDTO[];
  };
}

export interface DashboardFilterInput {
  year?: string;
  month?: string;
}

const MONTH_NAMES_ID = [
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

export const dashboardQuerySchema = z.object({
  year: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v === "" ? undefined : v))
    .refine((v) => v === undefined || v === "ALL" || /^\d{4}$/.test(v), {
      message: "Parameter tahun tidak valid. Gunakan ALL atau 4 digit YYYY.",
    }),
  month: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v === "" ? undefined : v))
    .refine(
      (v) =>
        v === undefined ||
        v === "ALL" ||
        /^(0?[1-9]|1[0-2])$/.test(v) ||
        /^\d{4}-(0[1-9]|1[0-2])$/.test(v),
      {
        message:
          "Parameter bulan tidak valid. Gunakan ALL, 01-12, atau YYYY-MM.",
      }
    ),
});

/**
 * Validates and extracts `year` and `month` query parameters for `GET /api/dashboard`.
 */
export function parseDashboardQueryParams(
  searchParams: URLSearchParams
): DashboardFilterInput {
  const raw: Record<string, string | undefined> = {};
  const yearParam = searchParams.get("year");
  const monthParam = searchParams.get("month");
  if (yearParam !== null) raw.year = yearParam;
  if (monthParam !== null) raw.month = monthParam;

  const parsed = dashboardQuerySchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ||
        "Parameter filter dashboard tidak valid.",
      parsed.error.issues
    );
  }
  return parsed.data;
}

function normalizeIsoDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function resolvePeriodDisplay(
  filters: DashboardFilterInput | undefined,
  companyPeriodYear: number
): {
  reportFilter: ReportPeriodFilter;
  periodLabel: string;
  year: string;
} {
  const rawYear = filters?.year?.trim() || "";
  const rawMonth = filters?.month?.trim() || "";

  let normYear: string | undefined =
    rawYear && rawYear !== "ALL" ? rawYear : undefined;
  let normMonth: string | undefined;

  if (rawMonth && rawMonth !== "ALL") {
    if (/^\d{4}-\d{2}$/.test(rawMonth)) {
      if (!normYear) normYear = rawMonth.slice(0, 4);
      normMonth = rawMonth.slice(5, 7);
    } else if (/^\d{1,2}$/.test(rawMonth)) {
      normMonth = rawMonth.padStart(2, "0");
    }
  }

  const reportFilter: ReportPeriodFilter = {};
  if (normYear) reportFilter.year = normYear;
  if (normMonth) reportFilter.month = normMonth;

  const displayYear = normYear ?? String(companyPeriodYear || 2026);
  let periodLabel = `Semua Periode (Tahun Buku ${displayYear})`;

  if (normMonth) {
    const monthIndex = Number.parseInt(normMonth, 10) - 1;
    const monthName = MONTH_NAMES_ID[monthIndex] ?? normMonth;
    periodLabel = normYear
      ? `${monthName} ${normYear}`
      : `${monthName} (Semua Tahun)`;
  } else if (normYear) {
    periodLabel = `Tahun ${normYear}`;
  }

  return {
    reportFilter,
    periodLabel,
    year: displayYear,
  };
}

/**
 * Computes compact, server-aggregated executive KPIs and top-5 operational slices.
 * Financial figures come directly from `report-service.ts` for exact rupiah parity,
 * while PO-level operational counts come from `getProjectRecap()` (anti-double-counting,
 * excluding `DIBATALKAN` from active queues).
 */
export async function getDashboardSummary(
  filters?: DashboardFilterInput,
  database: Database = db
): Promise<DashboardSummaryDTO> {
  const company = await getCompanyProfile();
  const { reportFilter, periodLabel, year } = resolvePeriodDisplay(
    filters,
    company.periodYear
  );

  const [
    balanceSheet,
    incomeStatement,
    recap,
    pendingStatsRows,
    recentApprovalRows,
    recentDisbursementRows,
    activeShippingApprovals,
  ] = await Promise.all([
    getBalanceSheet(reportFilter, database),
    getIncomeStatement(reportFilter, database),
    getProjectRecap(),
    database
      .select({
        count: sql<number>`count(*)::int`,
        totalAmount: sql<string>`coalesce(sum(${approvals.amount}), 0)::text`,
      })
      .from(approvals)
      .where(eq(approvals.status, "pending")),
    database
      .select({
        id: approvals.id,
        date: approvals.date,
        title: approvals.title,
        category: approvals.category,
        amount: approvals.amount,
        projectCode: approvals.projectCode,
        poNumber: approvals.poNumber,
        requestedBy: approvals.requestedBy,
        requestedByName: approvals.requestedByName,
      })
      .from(approvals)
      .where(eq(approvals.status, "pending"))
      .orderBy(desc(approvals.date), desc(approvals.createdAt))
      .limit(5),
    database
      .select({
        id: disbursements.id,
        date: disbursements.date,
        totalReceived: disbursements.totalReceived,
        bankAccount: disbursements.bankAccount,
        bankAccountName: disbursements.bankAccountName,
        referenceNumber: disbursements.referenceNumber,
        paidProjects: disbursements.paidProjects,
        createdBy: disbursements.createdBy,
        createdByName: disbursements.createdByName,
      })
      .from(disbursements)
      .orderBy(desc(disbursements.date), desc(disbursements.createdAt))
      .limit(5),
    database
      .select({
        category: approvals.category,
        status: approvals.status,
        projectCode: approvals.projectCode,
        shippingType: approvals.shippingType,
        itemBreakdowns: approvals.itemBreakdowns,
      })
      .from(approvals)
      .where(
        or(
          inArray(approvals.category, ["BIAYA_KIRIM_PROYEK", "ONGKIR"]),
          eq(approvals.shippingType, "IMPOR")
        )
      ),
  ]);

  // Financial KPIs (exact parity with report-service.ts)
  const cashBreakdown: DashboardCashAccountDTO[] = balanceSheet.currentAssets
    .filter(
      (row) =>
        row.account.code === "1111" ||
        row.account.code.startsWith("1112") ||
        row.account.code.startsWith("1113")
    )
    .map((row) => ({
      code: row.account.code,
      name: row.account.name,
      balance: row.balance,
    }));

  const totalCashAndBank = roundPrecision(
    cashBreakdown.reduce((sum, item) => sum + item.balance, 0)
  );
  const totalReceivables1114 =
    balanceSheet.currentAssets.find((row) => row.account.code === "1114")
      ?.balance ?? 0;
  const totalReceivables1115 =
    balanceSheet.currentAssets.find((row) => row.account.code === "1115")
      ?.balance ?? 0;

  // PO-level operational KPIs (anti-double-counting, DIBATALKAN excluded from active queues)
  const activePos = recap.pos.filter((entry) => !entry.aggregate.isCancelled);
  const cancelledPoCount = recap.pos.length - activePos.length;

  let poBaruCount = 0;
  let sudahDibeliCount = 0;
  let kirimPlantCount = 0;
  let siapTagihCount = 0;
  let menungguCairCount = 0;
  let selesaiCount = 0;
  let totalActiveContractValue = 0;
  let totalUndisbursedValue = 0;
  let estimatedNetMargin = 0;

  for (const entry of activePos) {
    const status = entry.aggregate.status;
    if (status === "PO_BARU") poBaruCount += 1;
    else if (status === "SEBAGIAN_BELI") sudahDibeliCount += 1;
    else if (status === "SIAP_INVOICE") kirimPlantCount += 1;
    else if (status === "SUDAH_INVOICE") menungguCairCount += 1;
    else if (status === "SELESAI") selesaiCount += 1;

    if (entry.aggregate.isReadyToInvoice) {
      siapTagihCount += 1;
    }

    totalActiveContractValue = roundPrecision(
      totalActiveContractValue + entry.contractValue
    );
    if (!entry.aggregate.isCair) {
      totalUndisbursedValue = roundPrecision(
        totalUndisbursedValue + entry.contractValue
      );
    }
    estimatedNetMargin = roundPrecision(estimatedNetMargin + entry.netMargin);
  }

  const pendingStats = pendingStatsRows[0];
  const pendingApprovalCount = Number(pendingStats?.count ?? 0);
  const pendingApprovalAmount = roundPrecision(
    Number(pendingStats?.totalAmount ?? 0)
  );

  // Compact top-5 slices
  const recentApprovals: DashboardRecentApprovalDTO[] = recentApprovalRows.map(
    (row) => ({
      id: row.id,
      date: normalizeIsoDate(row.date),
      title: row.title,
      category: row.category,
      amount: roundPrecision(Number(row.amount ?? 0)),
      projectCode: row.projectCode ?? null,
      poNumber: row.poNumber ?? null,
      requestedByName: row.requestedByName?.trim() || row.requestedBy,
    })
  );

  const recentDisbursements: DashboardRecentDisbursementDTO[] =
    recentDisbursementRows.map((row) => ({
      id: row.id,
      date: normalizeIsoDate(row.date),
      totalReceived: roundPrecision(Number(row.totalReceived ?? 0)),
      bankAccount: row.bankAccount,
      bankAccountName: row.bankAccountName,
      referenceNumber: row.referenceNumber ?? null,
      projectCount: Array.isArray(row.paidProjects)
        ? row.paidProjects.length
        : 0,
      createdByName: row.createdByName?.trim() || row.createdBy,
    }));

  const todayIso = new Date().toISOString().slice(0, 10);
  const dueSoonPos: DashboardDueSoonPoDTO[] = activePos
    .filter((entry) => !entry.aggregate.isCair && Boolean(entry.po.dueDate))
    .map((entry) => {
      const dueDate = normalizeIsoDate(entry.po.dueDate);
      return {
        poId: entry.po.id,
        poNumber: entry.po.poNumber,
        clientName: entry.po.clientName,
        plant: entry.po.plant || "-",
        dueDate,
        contractValue: entry.contractValue,
        status: entry.aggregate.status,
        statusLabel: entry.aggregate.statusLabel,
        itemCount: entry.itemCount,
        isOverdue: Boolean(dueDate && dueDate < todayIso),
      };
    })
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) || a.poId.localeCompare(b.poId)
    )
    .slice(0, 5);

  const coveredShippingCodes = new Set<string>();
  const imporFromApprovalCodes = new Set<string>();
  for (const row of activeShippingApprovals) {
    const isShippingCat =
      row.category === "BIAYA_KIRIM_PROYEK" || row.category === "ONGKIR";
    const isActiveStatus =
      row.status === "pending" || row.status === "approved";
    const isImpor = (row.shippingType || "").toUpperCase() === "IMPOR";

    const codes: string[] = [];
    if (row.projectCode) {
      for (const c of row.projectCode.split(",")) {
        const t = c.trim();
        if (t) codes.push(t);
      }
    }
    if (Array.isArray(row.itemBreakdowns)) {
      for (const entry of row.itemBreakdowns) {
        if (entry && typeof entry === "object" && "projectCode" in entry) {
          const pc = String(entry.projectCode ?? "").trim();
          if (pc) codes.push(pc);
        }
      }
    }

    for (const c of codes) {
      if (isShippingCat && isActiveStatus) coveredShippingCodes.add(c);
      if (isImpor) imporFromApprovalCodes.add(c);
    }
  }

  const pendingShippingImpor: DashboardPendingShippingItemDTO[] = [];
  const pendingShippingLokal: DashboardPendingShippingItemDTO[] = [];

  for (const entry of activePos) {
    if (entry.po.orderCategory === "JASA") continue;
    for (const item of entry.items) {
      if (item.operationalStatus === "DIBATALKAN") continue;
      if (item.isFreeShipping) continue;
      if (item.shippingCost > 0) continue;
      if (coveredShippingCodes.has(item.code)) continue;

      const hasLogisticsActivity =
        Boolean(item.arrivedAtOfficeDate) ||
        Boolean(item.sentToPlantDate) ||
        Boolean(item.shippingCourier) ||
        Boolean(item.trackingNumber) ||
        Boolean(item.originTrackingCode) ||
        Boolean(item.markingCode) ||
        item.operationalStatus === "KIRIM_PLANT" ||
        item.operationalStatus === "INVOICE_TERBIT" ||
        item.operationalStatus === "SELESAI";

      if (!hasLogisticsActivity) continue;

      const origin: "LOKAL" | "IMPOR" =
        item.purchaseOrigin === "IMPOR" || imporFromApprovalCodes.has(item.code)
          ? "IMPOR"
          : "LOKAL";

      const dto: DashboardPendingShippingItemDTO = {
        code: item.code,
        name: item.name,
        poId: entry.po.id,
        poNumber: entry.po.poNumber,
        clientName: entry.po.clientName,
        plant: entry.po.plant || "-",
        purchaseOrigin: origin,
        shippingCourier: item.shippingCourier,
        trackingNumber: item.trackingNumber,
        markingCode: item.markingCode,
      };
      if (origin === "IMPOR") pendingShippingImpor.push(dto);
      else pendingShippingLokal.push(dto);
    }
  }

  return {
    periodLabel,
    year,
    financial: {
      totalCashAndBank,
      cashBreakdown,
      totalReceivables1114,
      totalReceivables1115,
      totalRevenue: incomeStatement.totalRevenue,
      grossProfit: incomeStatement.grossProfit,
      netProfitAfterTax: incomeStatement.netProfitAfterTax,
      isBalanced: balanceSheet.isBalanced,
      totalAssets: balanceSheet.totalAssets,
      totalProjectExpense: incomeStatement.totalProjectExpense,
      totalOperationalExpense: incomeStatement.totalOperationalExpense,
    },
    operations: {
      activePoCount: activePos.length,
      cancelledPoCount,
      poBaruCount,
      sudahDibeliCount,
      kirimPlantCount,
      siapTagihCount,
      menungguCairCount,
      selesaiCount,
      pendingApprovalCount,
      pendingApprovalAmount,
      totalActiveContractValue,
      totalUndisbursedValue,
      estimatedNetMargin,
    },
    recentApprovals,
    recentDisbursements,
    dueSoonPos,
    pendingShipping: {
      total: pendingShippingImpor.length + pendingShippingLokal.length,
      impor: pendingShippingImpor,
      lokal: pendingShippingLokal,
    },
  };
}
