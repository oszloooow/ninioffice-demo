import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, like, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  accounts,
  disbursements,
  journalTransactions,
  masterData,
  projects,
  purchaseOrders,
} from "@/db/schema";
import { roundPrecision } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import {
  allocatePoAmountProportionally,
  calculatePoDisbursementBreakdown,
  type PoDisbursementBreakdown,
} from "@/lib/disbursement-selection";
import { safeJsonbValue } from "@/lib/jsonb";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import {
  assertDateNotInClosedPeriod,
  upsertDeterministicJournal,
} from "@/services/accounting/journal-service";
import { recordAuditLog } from "@/services/admin/audit-service";
import {
  type CompanyProfileDTO,
  getCompanyProfile,
} from "@/services/admin/company-service";
import { resolvePoOpenModalTx } from "@/services/invoicing/invoicing-service";
import {
  buildPoAggregate,
  normalizeDateStr,
  normalizeNullableText,
  parseNum,
  type ProjectItemDTO,
  type PurchaseOrderAggregateDTO,
  type PurchaseOrderDTO,
  toNumeric8,
  toProjectItemDTO,
  toPurchaseOrderDTO,
} from "@/services/projects/po-service";
import {
  deriveInternalPhase,
  deriveOperationalStatus,
  normalizeOperationalStatus,
} from "@/services/projects/status-service";

export interface DisbursementPaidProjectItem {
  poId?: string;
  projectCode: string;
  poNumber?: string;
  invoiceNumber?: string;
  itemName?: string;
  orderCategory?: string;
  clientName?: string;
  billedAmount: number;
  paidAmount: number;
  platformFee?: number;
  ppnAmount?: number;
  pphAmount?: number;
}

export interface DisbursementDrilldownSummary {
  poNumbers: string[];
  totalGrossBilled: number;
  totalPlatformFee: number;
  totalPpn: number;
  totalPph: number;
  totalNetReceived: number;
}

export interface DisbursementRecordDTO {
  id: string;
  date: string;
  totalReceived: number;
  bankAccount: string;
  bankAccountName: string;
  referenceNumber: string | null;
  transferProofUrl: string | null;
  transferProofName: string | null;
  notes: string | null;
  paidProjects: DisbursementPaidProjectItem[];
  drilldown: DisbursementDrilldownSummary;
  createdBy: string;
  createdByName: string | null;
  createdAt: string | null;
}

export interface DisbursementPoQueueDTO {
  po: PurchaseOrderDTO;
  items: ProjectItemDTO[];
  aggregate: PurchaseOrderAggregateDTO;
  breakdown: PoDisbursementBreakdown;
  hasInvoice: boolean;
}

export interface BankAccountOptionDTO {
  code: string;
  name: string;
  category: string;
}

export interface ListDisbursementsFilters {
  search?: string;
  orderCategory?: string;
  invoiceStatus?: string;
}

export interface ListDisbursementsResult {
  queue: DisbursementPoQueueDTO[];
  disbursements: DisbursementRecordDTO[];
  bankAccounts: BankAccountOptionDTO[];
  masterBanks: Array<{ code: string; name: string }>;
  totals: {
    totalUnpaidNominal: number;
    unpaidPoCount: number;
    totalCairNominal: number;
    disbursementCount: number;
  };
  companyProfile: {
    name: string;
    platformFeeEnabled: boolean;
    platformFeeLabel: string;
    platformFeeRate: number;
  };
}

export interface ExecuteBatchDisbursementResult {
  disbursement: DisbursementRecordDTO;
  postedJournalIds: string[];
  disbursedPoIds: string[];
}

export interface DeleteDisbursementResult {
  deletedId: string;
  deletedJournalIds: string[];
  revertedPoIds: string[];
  revertedProjectCodes: string[];
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseValidIsoDate(raw: string): string {
  const clean = raw.trim().slice(0, 10);
  if (!DATE_REGEX.test(clean)) {
    throw new ApiError(
      400,
      "INVALID_DATE",
      "Tanggal pencairan wajib menggunakan format YYYY-MM-DD."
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
      `Tanggal pencairan tidak valid: ${clean}.`
    );
  }
  return clean;
}

const safeTransferProofUrlSchema = z
  .string()
  .trim()
  .max(8_000_000, "Ukuran lampiran bukti transfer terlalu besar.")
  .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: true }), {
    message:
      "URL bukti transfer tidak aman. Hanya path '/', http(s), atau data URI gambar/PDF base64 yang diizinkan.",
  })
  .nullable()
  .optional();

const disbursementItemInputSchema = z.object({
  poId: z
    .string({ required_error: "ID Purchase Order wajib diisi." })
    .trim()
    .min(1, "ID Purchase Order wajib diisi.")
    .max(100),
  allocatedAmount: z.coerce.number().finite().min(0).optional(),
  platformFee: z.coerce.number().finite().min(0).optional(),
  padiFee: z.coerce.number().finite().min(0).optional(),
  pphAmount: z.coerce.number().finite().min(0).optional(),
  grossBilledAmount: z.coerce.number().finite().min(0).optional(),
  invoiceNumber: z.string().trim().max(120).nullable().optional(),
});

export const executeBatchDisbursementSchema = z
  .object({
    date: z.string().trim().max(32).optional(),
    bankAccount: z.string().trim().min(1).max(32).default("1112"),
    totalReceived: z.coerce.number().finite().min(0).optional(),
    referenceNumber: z.string().trim().max(200).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    transferProofUrl: safeTransferProofUrlSchema,
    transferProofName: z.string().trim().max(255).nullable().optional(),
    items: z
      .array(disbursementItemInputSchema)
      .min(1, "Pilih setidaknya 1 Purchase Order untuk dicairkan."),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.items.forEach((it, idx) => {
      if (seen.has(it.poId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", idx, "poId"],
          message: `PO '${it.poId}' tercantum lebih dari sekali dalam batch pencairan.`,
        });
      }
      seen.add(it.poId);
    });
  });

export type ExecuteBatchDisbursementInput = z.input<
  typeof executeBatchDisbursementSchema
>;

function parsePaidProjectsJsonb(raw: unknown): DisbursementPaidProjectItem[] {
  const arr = safeJsonbValue<Record<string, unknown>[]>(raw, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((entry) => entry && typeof entry === "object")
    .map((entry) => ({
      poId:
        typeof entry.poId === "string" && entry.poId.trim()
          ? entry.poId.trim()
          : undefined,
      projectCode: String(entry.projectCode ?? entry.code ?? "").trim(),
      poNumber:
        typeof entry.poNumber === "string" && entry.poNumber.trim()
          ? entry.poNumber.trim()
          : undefined,
      invoiceNumber:
        typeof entry.invoiceNumber === "string" && entry.invoiceNumber.trim()
          ? entry.invoiceNumber.trim()
          : undefined,
      itemName:
        typeof entry.itemName === "string" ? entry.itemName.trim() : undefined,
      orderCategory:
        typeof entry.orderCategory === "string"
          ? entry.orderCategory.trim()
          : undefined,
      clientName:
        typeof entry.clientName === "string"
          ? entry.clientName.trim()
          : undefined,
      billedAmount: roundPrecision(Number(entry.billedAmount ?? 0)),
      paidAmount: roundPrecision(Number(entry.paidAmount ?? 0)),
      platformFee:
        entry.platformFee !== undefined
          ? roundPrecision(Number(entry.platformFee))
          : undefined,
      ppnAmount:
        entry.ppnAmount !== undefined
          ? roundPrecision(Number(entry.ppnAmount))
          : undefined,
      pphAmount:
        entry.pphAmount !== undefined
          ? roundPrecision(Number(entry.pphAmount))
          : undefined,
    }));
}

function buildDrilldownSummary(
  row: typeof disbursements.$inferSelect,
  paidProjects: readonly DisbursementPaidProjectItem[],
  linkedJournals: ReadonlyArray<{
    debitAccount: string;
    creditAccount: string;
    amount: string | number | null;
  }>,
  poByNumber: ReadonlyMap<string, typeof purchaseOrders.$inferSelect>,
  projectByCode: ReadonlyMap<string, typeof projects.$inferSelect>
): DisbursementDrilldownSummary {
  const totalNetReceived = roundPrecision(Number(row.totalReceived ?? 0));
  const poSet = new Set<string>();
  const poSeenForPpn = new Set<string>();

  let grossFromItems = 0;
  let feeFromItems = 0;
  let ppnFromItems = 0;
  let pphFromItems = 0;
  let hasExplicitFee = false;
  let hasExplicitPpn = false;
  let hasExplicitPph = false;

  for (const item of paidProjects) {
    if (item.poNumber) poSet.add(item.poNumber);
    else if (item.projectCode) poSet.add(item.projectCode);

    grossFromItems = roundPrecision(grossFromItems + item.billedAmount);
    if (item.platformFee !== undefined) {
      hasExplicitFee = true;
      feeFromItems = roundPrecision(feeFromItems + item.platformFee);
    }
    if (item.ppnAmount !== undefined) {
      hasExplicitPpn = true;
      ppnFromItems = roundPrecision(ppnFromItems + item.ppnAmount);
    }
    if (item.pphAmount !== undefined) {
      hasExplicitPph = true;
      pphFromItems = roundPrecision(pphFromItems + item.pphAmount);
    }

    // Fallback PPN lookup from linked PO / project if historical snapshot omitted ppnAmount
    if (item.ppnAmount === undefined) {
      const matchedPo = item.poNumber ? poByNumber.get(item.poNumber) : undefined;
      if (matchedPo && !poSeenForPpn.has(matchedPo.id)) {
        poSeenForPpn.add(matchedPo.id);
        if (matchedPo.hasPpn !== false) {
          ppnFromItems = roundPrecision(
            ppnFromItems + parseNum(matchedPo.ppnAmount)
          );
        }
      } else if (!matchedPo && item.projectCode) {
        const matchedProj = projectByCode.get(item.projectCode);
        if (matchedProj && matchedProj.hasPpn !== false) {
          ppnFromItems = roundPrecision(
            ppnFromItems + parseNum(matchedProj.ppnAmount)
          );
        }
      }
    }
  }

  let feeFromJournals = 0;
  let pphFromJournals = 0;
  for (const j of linkedJournals) {
    if (j.debitAccount === "5300" && j.creditAccount === "4100") {
      feeFromJournals = roundPrecision(feeFromJournals + Number(j.amount ?? 0));
    }
    if (j.debitAccount === "5180" && j.creditAccount === "4100") {
      pphFromJournals = roundPrecision(pphFromJournals + Number(j.amount ?? 0));
    }
  }

  const totalPlatformFee = hasExplicitFee ? feeFromItems : feeFromJournals;
  const totalPph = hasExplicitPph ? pphFromItems : pphFromJournals;
  const totalPpn = hasExplicitPpn ? ppnFromItems : ppnFromItems;
  const totalGrossBilled =
    grossFromItems > 0
      ? grossFromItems
      : roundPrecision(totalNetReceived + totalPlatformFee + totalPph);

  return {
    poNumbers: Array.from(poSet),
    totalGrossBilled,
    totalPlatformFee,
    totalPpn,
    totalPph,
    totalNetReceived,
  };
}

function buildQueueRow(
  poRow: typeof purchaseOrders.$inferSelect,
  childRows: Array<typeof projects.$inferSelect>,
  company: CompanyProfileDTO
): DisbursementPoQueueDTO {
  const poDto = toPurchaseOrderDTO(poRow);
  const itemDtos = childRows.map((c) => toProjectItemDTO(c, poDto, company));
  const aggregate = buildPoAggregate(poDto, itemDtos, company);
  const breakdown = calculatePoDisbursementBreakdown(
    itemDtos.map((it) => ({
      code: it.code,
      name: it.name,
      qty: it.qty,
      poUnitPrice: it.poUnitPrice,
      poTotalBeforeTax: it.poTotalBeforeTax,
      contractValue: it.contractValue,
      hasPpn: it.hasPpn,
      isPadi: it.isPadi,
      orderCategory: it.orderCategory,
      hasPph: it.hasPph,
      pphAmount: it.pphAmount,
      workStatus: it.workStatus,
      operationalStatus: it.operationalStatus,
    })),
    {
      hasPpn: poDto.hasPpn,
      isPadi: poDto.isPadi,
      orderCategory: poDto.orderCategory,
      platformFeeEnabled: company.platformFeeEnabled,
      platformFeeRate: company.platformFeeRate,
    }
  );

  return {
    po: poDto,
    items: itemDtos,
    aggregate,
    breakdown,
    hasInvoice: aggregate.isInvoiced,
  };
}

/**
 * Lists undisbursed, non-cancelled POs (with invoice sub-filtering) alongside historical
 * batch disbursements enriched with 6-point drilldown breakdown and active COA bank accounts.
 */
export async function listDisbursementsAndQueue(
  filters?: ListDisbursementsFilters
): Promise<ListDisbursementsResult> {
  const [
    poRows,
    projectRows,
    disbRows,
    disbJournals,
    coaRows,
    masterBankRows,
    company,
  ] = await Promise.all([
    db
      .select()
      .from(purchaseOrders)
      .orderBy(desc(purchaseOrders.poDate), desc(purchaseOrders.createdAt)),
    db
      .select()
      .from(projects)
      .orderBy(asc(projects.poItemIndex), asc(projects.code)),
    db
      .select()
      .from(disbursements)
      .orderBy(desc(disbursements.date), desc(disbursements.createdAt)),
    db
      .select({
        id: journalTransactions.id,
        voucherNo: journalTransactions.voucherNo,
        disbursementId: journalTransactions.disbursementId,
        debitAccount: journalTransactions.debitAccount,
        creditAccount: journalTransactions.creditAccount,
        amount: journalTransactions.amount,
      })
      .from(journalTransactions)
      .where(
        or(
          isNotNull(journalTransactions.disbursementId),
          like(journalTransactions.id, "DISB-%")
        )
      ),
    db.select().from(accounts).orderBy(asc(accounts.code)),
    db
      .select()
      .from(masterData)
      .where(and(eq(masterData.kind, "BANK"), eq(masterData.active, true)))
      .orderBy(asc(masterData.name)),
    getCompanyProfile(),
  ]);

  const projectsByPoId = new Map<string, Array<typeof projects.$inferSelect>>();
  const projectByCode = new Map<string, typeof projects.$inferSelect>();
  const poByNumber = new Map<string, typeof purchaseOrders.$inferSelect>();

  for (const po of poRows) {
    if (po.poNumber.trim()) {
      poByNumber.set(po.poNumber.trim(), po);
    }
  }
  for (const proj of projectRows) {
    projectByCode.set(proj.code, proj);
    if (!proj.internalPoCode) continue;
    const list = projectsByPoId.get(proj.internalPoCode) ?? [];
    list.push(proj);
    projectsByPoId.set(proj.internalPoCode, list);
  }

  const allUnpaidQueue: DisbursementPoQueueDTO[] = [];
  for (const poRow of poRows) {
    const children = projectsByPoId.get(poRow.id) ?? [];
    const queueRow = buildQueueRow(poRow, children, company);
    if (queueRow.aggregate.isCancelled || queueRow.aggregate.isCair) {
      continue;
    }
    allUnpaidQueue.push(queueRow);
  }

  const search = filters?.search?.trim().toLowerCase() ?? "";
  const categoryFilter = filters?.orderCategory?.trim().toUpperCase() ?? "ALL";
  const invoiceStatusFilter =
    filters?.invoiceStatus?.trim().toUpperCase() ?? "ALL";

  const filteredQueue = allUnpaidQueue
    .filter((g) => {
      if (
        categoryFilter &&
        categoryFilter !== "ALL" &&
        g.po.orderCategory !== categoryFilter
      ) {
        return false;
      }
      if (invoiceStatusFilter === "HAS_INVOICE" && !g.hasInvoice) {
        return false;
      }
      if (invoiceStatusFilter === "NO_INVOICE" && g.hasInvoice) {
        return false;
      }
      if (search) {
        const hay = [
          g.po.id,
          g.po.poNumber,
          g.po.vsoNumber ?? "",
          g.po.invoiceNumber ?? "",
          g.po.clientName,
          g.po.plant,
          ...g.items.map((it) => `${it.code} ${it.name}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .sort((a, b) => b.breakdown.netCair - a.breakdown.netCair);

  const journalsByDisbId = new Map<
    string,
    Array<{
      debitAccount: string;
      creditAccount: string;
      amount: string | number | null;
    }>
  >();
  for (const j of disbJournals) {
    const key = j.disbursementId || j.voucherNo;
    if (!key) continue;
    const arr = journalsByDisbId.get(key) ?? [];
    arr.push(j);
    journalsByDisbId.set(key, arr);
  }

  const disbursementDtos: DisbursementRecordDTO[] = disbRows.map((row) => {
    const paidProjects = parsePaidProjectsJsonb(row.paidProjects);
    const linked = journalsByDisbId.get(row.id) ?? [];
    const drilldown = buildDrilldownSummary(
      row,
      paidProjects,
      linked,
      poByNumber,
      projectByCode
    );
    return {
      id: row.id,
      date: normalizeDateStr(row.date) ?? "",
      totalReceived: roundPrecision(Number(row.totalReceived ?? 0)),
      bankAccount: row.bankAccount,
      bankAccountName: row.bankAccountName,
      referenceNumber: row.referenceNumber ?? null,
      transferProofUrl: row.transferProofUrl ?? null,
      transferProofName: row.transferProofName ?? null,
      notes: row.notes ?? null,
      paidProjects,
      drilldown,
      createdBy: row.createdBy,
      createdByName: row.createdByName ?? null,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    };
  });

  const bankAccounts: BankAccountOptionDTO[] = coaRows
    .filter(
      (a) =>
        !a.isHeader &&
        !["1114", "1115", "1116"].includes(a.code) &&
        (a.code.startsWith("111") || a.name.toLowerCase().includes("bank"))
    )
    .map((a) => ({
      code: a.code,
      name: a.name,
      category: a.category,
    }));

  return {
    queue: filteredQueue,
    disbursements: disbursementDtos,
    bankAccounts,
    masterBanks: masterBankRows.map((b) => ({
      code: b.code || b.id,
      name: b.name,
    })),
    totals: {
      totalUnpaidNominal: roundPrecision(
        allUnpaidQueue.reduce((s, g) => s + g.breakdown.totalKontrak, 0)
      ),
      unpaidPoCount: allUnpaidQueue.length,
      totalCairNominal: roundPrecision(
        disbursementDtos.reduce((s, d) => s + d.totalReceived, 0)
      ),
      disbursementCount: disbursementDtos.length,
    },
    companyProfile: {
      name: company.name,
      platformFeeEnabled: company.platformFeeEnabled,
      platformFeeLabel: company.platformFeeLabel,
      platformFeeRate: company.platformFeeRate,
    },
  };
}

/**
 * Executes a concurrency-safe PO-level batch disbursement inside a PostgreSQL transaction
 * using `FOR UPDATE` row locks on selected POs and child projects, posting deterministic
 * `DISB-*` cash receipt (`4100`), configurable platform fee (`5300`), PPh (`5180`), and
 * cut-off-aware non-negative HPP closure (`5100 -> 1115 / 1114`).
 */
export async function executeBatchDisbursement(
  input: ExecuteBatchDisbursementInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<ExecuteBatchDisbursementResult> {
  if (!hasPermission(actor, "disbursements.execute")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'disbursements.execute'."
    );
  }

  const parsedResult = executeBatchDisbursementSchema.safeParse(input);
  if (!parsedResult.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsedResult.error.issues[0]?.message || "Data pencairan tidak valid.",
      parsedResult.error.issues
    );
  }
  const parsed = parsedResult.data;

  const txDate = parseValidIsoDate(parsed.date ?? todayIsoDate());
  const selectedBankAcc = parsed.bankAccount.trim();
  const referenceNumber = normalizeNullableText(parsed.referenceNumber);
  const notes = normalizeNullableText(parsed.notes);
  const transferProofUrl = normalizeNullableText(parsed.transferProofUrl);
  const transferProofName = normalizeNullableText(parsed.transferProofName);

  const company = await getCompanyProfile();

  return db.transaction(async (tx) => {
    await assertDateNotInClosedPeriod(txDate, tx);

    const [bankAccRow] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.code, selectedBankAcc))
      .limit(1);
    if (!bankAccRow || bankAccRow.isHeader) {
      throw new ApiError(
        400,
        "INVALID_ACCOUNT",
        `Rekening bank '${selectedBankAcc}' tidak ditemukan atau merupakan akun header.`
      );
    }
    const bankName = bankAccRow.name;

    // Sort PO IDs deterministically before acquiring FOR UPDATE locks to avoid deadlocks
    const itemByPoId = new Map(parsed.items.map((it) => [it.poId, it]));
    const sortedPoIds = Array.from(itemByPoId.keys()).sort((a, b) =>
      a.localeCompare(b)
    );

    const lockedPoEntries: Array<{
      po: typeof purchaseOrders.$inferSelect;
      allChildren: Array<typeof projects.$inferSelect>;
      activeChildren: Array<typeof projects.$inferSelect>;
      inputItem: (typeof parsed.items)[number];
    }> = [];

    for (const poId of sortedPoIds) {
      const [poRow] = await tx
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, poId))
        .for("update");

      if (!poRow) {
        throw new ApiError(
          404,
          "NOT_FOUND",
          `Purchase Order '${poId}' tidak ditemukan.`
        );
      }

      const childRows = await tx
        .select()
        .from(projects)
        .where(eq(projects.internalPoCode, poId))
        .orderBy(asc(projects.code))
        .for("update");

      const activeChildren = childRows.filter(
        (c) => normalizeOperationalStatus(c.workStatus) !== "DIBATALKAN"
      );

      if (childRows.length > 0 && activeChildren.length === 0) {
        throw new ApiError(
          409,
          "PROJECT_CANCELLED",
          `PO '${poRow.poNumber}' berstatus DIBATALKAN dan tidak dapat dicairkan.`
        );
      }

      const poAlreadyCair =
        (poRow.disbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
        activeChildren.some(
          (c) => (c.disbursementStatus ?? "").trim().toUpperCase() === "CAIR"
        );
      if (poAlreadyCair) {
        throw new ApiError(
          409,
          "ALREADY_DISBURSED",
          `PO '${poRow.poNumber}' sudah berstatus CAIR. Pencairan ganda ditolak.`
        );
      }

      const activeCodes = activeChildren.map((c) => c.code);
      if (activeCodes.length > 0) {
        const [existingRealization] = await tx
          .select({ id: journalTransactions.id })
          .from(journalTransactions)
          .where(
            and(
              eq(journalTransactions.status, "approved"),
              inArray(journalTransactions.projectCode, activeCodes),
              or(
                eq(journalTransactions.creditAccount, "4100"),
                eq(journalTransactions.debitAccount, "5100")
              )
            )
          )
          .limit(1);

        if (existingRealization) {
          throw new ApiError(
            409,
            "ALREADY_DISBURSED",
            `PO '${poRow.poNumber}' sudah memiliki jurnal realisasi 4100/5100 (${existingRealization.id}). Pencairan ganda ditolak.`
          );
        }
      }

      lockedPoEntries.push({
        po: poRow,
        allChildren: childRows,
        activeChildren,
        inputItem: itemByPoId.get(poId)!,
      });
    }

    const resolvedPos = lockedPoEntries.map((entry) => {
      const poDto = toPurchaseOrderDTO(entry.po);
      const activeDtos = entry.activeChildren.map((c) =>
        toProjectItemDTO(c, poDto, company)
      );
      const breakdown = calculatePoDisbursementBreakdown(
        activeDtos.map((it) => ({
          code: it.code,
          name: it.name,
          qty: it.qty,
          poUnitPrice: it.poUnitPrice,
          poTotalBeforeTax: it.poTotalBeforeTax,
          contractValue: it.contractValue,
          hasPpn: it.hasPpn,
          isPadi: it.isPadi,
          orderCategory: it.orderCategory,
          hasPph: it.hasPph,
          pphAmount: it.pphAmount,
          workStatus: it.workStatus,
          operationalStatus: it.operationalStatus,
        })),
        {
          hasPpn: poDto.hasPpn,
          isPadi: poDto.isPadi,
          orderCategory: poDto.orderCategory,
          platformFeeEnabled: company.platformFeeEnabled,
          platformFeeRate: company.platformFeeRate,
        }
      );

      const platformFee = roundPrecision(
        entry.inputItem.platformFee ??
          entry.inputItem.padiFee ??
          breakdown.platformFee
      );
      const pphAmount = roundPrecision(
        entry.inputItem.pphAmount ?? breakdown.pphAmount
      );
      const grossBilledAmount = roundPrecision(
        entry.inputItem.grossBilledAmount ?? breakdown.totalKontrak
      );
      const allocatedAmount = roundPrecision(
        entry.inputItem.allocatedAmount ?? breakdown.netCair
      );
      const effectiveInvoiceNo =
        normalizeNullableText(entry.inputItem.invoiceNumber) ??
        poDto.invoiceNumber ??
        activeDtos.find((d) => d.invoiceNumber)?.invoiceNumber ??
        null;

      return {
        ...entry,
        poDto,
        activeDtos,
        breakdown,
        platformFee,
        pphAmount,
        grossBilledAmount,
        allocatedAmount,
        effectiveInvoiceNo,
      };
    });

    const sumAllocated = roundPrecision(
      resolvedPos.reduce((s, r) => s + r.allocatedAmount, 0)
    );
    const expectedTotal = roundPrecision(parsed.totalReceived ?? 0);
    if (expectedTotal > 0 && Math.abs(sumAllocated - expectedTotal) > 100) {
      throw new ApiError(
        400,
        "ALLOCATION_MISMATCH",
        `Total dana diterima (Rp ${expectedTotal.toLocaleString("id-ID")}) tidak cocok dengan total alokasi PO (Rp ${sumAllocated.toLocaleString("id-ID")}).`
      );
    }
    const finalTotalReceived = expectedTotal > 0 ? expectedTotal : sumAllocated;

    const disbId = `DISB-${txDate.replace(/-/g, "")}-${Date.now()}-${randomUUID()
      .slice(0, 6)
      .toUpperCase()}`;

    const paidProjects: DisbursementPaidProjectItem[] = [];
    for (const r of resolvedPos) {
      if (r.activeDtos.length === 0) {
        paidProjects.push({
          poId: r.po.id,
          projectCode: r.po.id,
          poNumber: r.po.poNumber,
          invoiceNumber: r.effectiveInvoiceNo ?? undefined,
          itemName: r.po.poNumber,
          orderCategory: r.poDto.orderCategory,
          clientName: r.po.clientName,
          billedAmount: r.grossBilledAmount,
          paidAmount: r.allocatedAmount,
          platformFee: r.platformFee,
          ppnAmount: r.breakdown.ppn,
          pphAmount: r.pphAmount,
        });
        continue;
      }

      const itemBasis = r.activeDtos.map((d) => ({
        code: d.code,
        nilaiBarang: d.poTotalBeforeTax,
      }));
      const paidAlloc = allocatePoAmountProportionally(
        itemBasis,
        r.allocatedAmount
      );
      const billedAlloc = allocatePoAmountProportionally(
        itemBasis,
        r.grossBilledAmount
      );
      const feeAlloc = allocatePoAmountProportionally(itemBasis, r.platformFee);
      const ppnAlloc = allocatePoAmountProportionally(
        itemBasis,
        r.breakdown.ppn
      );
      const pphAlloc = allocatePoAmountProportionally(itemBasis, r.pphAmount);

      for (const item of r.activeDtos) {
        paidProjects.push({
          poId: r.po.id,
          projectCode: item.code,
          poNumber: r.po.poNumber,
          invoiceNumber:
            item.invoiceNumber ?? r.effectiveInvoiceNo ?? undefined,
          itemName: item.name,
          orderCategory: item.orderCategory,
          clientName: item.clientName,
          billedAmount: billedAlloc[item.code] ?? item.contractValue,
          paidAmount: paidAlloc[item.code] ?? 0,
          platformFee: feeAlloc[item.code] ?? 0,
          ppnAmount: ppnAlloc[item.code] ?? 0,
          pphAmount: pphAlloc[item.code] ?? 0,
        });
      }
    }

    const sanitizedPaidProjects = safeJsonbValue<Record<string, unknown>[]>(
      paidProjects.map((p) => ({ ...p })),
      []
    );

    const [insertedDisb] = await tx
      .insert(disbursements)
      .values({
        id: disbId,
        date: txDate,
        totalReceived: toNumeric8(finalTotalReceived),
        bankAccount: selectedBankAcc,
        bankAccountName: bankName,
        referenceNumber,
        transferProofUrl,
        transferProofName,
        notes,
        paidProjects: sanitizedPaidProjects,
        createdBy: actor.user.username || "system",
        createdByName: actor.user.name || actor.user.username || "Finance",
      })
      .returning();

    const postedJournalIds: string[] = [];

    for (let idx = 0; idx < resolvedPos.length; idx++) {
      const r = resolvedPos[idx]!;
      const suffix = resolvedPos.length > 1 ? `-${idx + 1}` : "";
      const activeCodes = r.activeChildren.map((c) => c.code);
      const primaryCode = activeCodes[0] ?? null;

      // 1. Net cash received in bank: Debit <bankAccount> / Kredit 4100
      if (r.allocatedAmount > 0) {
        const bankTxId = `${disbId}-BANK${suffix}`;
        await upsertDeterministicJournal(
          bankTxId,
          {
            voucherNo: disbId,
            date: txDate,
            description: `[${disbId}] Penerimaan Pencairan Inv ${
              r.effectiveInvoiceNo || "-"
            } PO ${r.po.poNumber} ke ${bankName}`,
            debitAccount: selectedBankAcc,
            creditAccount: "4100",
            amount: r.allocatedAmount,
            projectCode: primaryCode,
            disbursementId: disbId,
            status: "approved",
            approvedBy: actor.user.username,
            receiptUrl: transferProofUrl,
            receiptName: transferProofName,
            notes: `Pencairan Project Batch ${disbId} ke ${bankName}`,
          },
          actor,
          tx,
          ipAddress
        );
        postedJournalIds.push(bankTxId);
      }

      // 2. Configurable Platform Fee: Debit 5300 / Kredit 4100
      if (r.platformFee > 0) {
        const feeTxId = `${disbId}-FEE${suffix}`;
        await upsertDeterministicJournal(
          feeTxId,
          {
            voucherNo: disbId,
            date: txDate,
            description: `[${disbId}] Biaya ${company.platformFeeLabel} PO ${r.po.poNumber}`,
            debitAccount: "5300",
            creditAccount: "4100",
            amount: r.platformFee,
            projectCode: primaryCode,
            disbursementId: disbId,
            status: "approved",
            approvedBy: actor.user.username,
            notes: `Potongan ${company.platformFeeLabel} (${(company.platformFeeRate * 100).toFixed(2)}%)`,
          },
          actor,
          tx,
          ipAddress
        );
        postedJournalIds.push(feeTxId);
      }

      // 3. PPh Deduction: Debit 5180 / Kredit 4100
      if (r.pphAmount > 0) {
        const pphTxId = `${disbId}-PPH${suffix}`;
        await upsertDeterministicJournal(
          pphTxId,
          {
            voucherNo: disbId,
            date: txDate,
            description: `[${disbId}] Potongan PPh Proyek PO ${r.po.poNumber}`,
            debitAccount: "5180",
            creditAccount: "4100",
            amount: r.pphAmount,
            projectCode: primaryCode,
            disbursementId: disbId,
            status: "approved",
            approvedBy: actor.user.username,
            notes: "Potongan PPh saat pencairan",
          },
          actor,
          tx,
          ipAddress
        );
        postedJournalIds.push(pphTxId);
      }

      // 4. Cut-off-aware non-negative HPP closure (5100 -> 1115 and/or 1114)
      const openModal = await resolvePoOpenModalTx(tx, r.po.id, activeCodes);
      const hppClosures: Array<{
        creditAcc: "1115" | "1114";
        amount: number;
        txId: string;
      }> = [];

      if (openModal.effectiveOpen1115 > 0) {
        hppClosures.push({
          creditAcc: "1115",
          amount: openModal.effectiveOpen1115,
          txId: `${disbId}-HPP${suffix}`,
        });
      }
      if (openModal.effectiveOpen1114 > 0) {
        hppClosures.push({
          creditAcc: "1114",
          amount: openModal.effectiveOpen1114,
          txId:
            openModal.effectiveOpen1115 > 0
              ? `${disbId}-HPP-1114${suffix}`
              : `${disbId}-HPP${suffix}`,
        });
      }

      for (const closure of hppClosures) {
        await upsertDeterministicJournal(
          closure.txId,
          {
            voucherNo: disbId,
            date: txDate,
            description: `[${disbId}] Realisasi HPP PO ${r.po.poNumber}`,
            debitAccount: "5100",
            creditAccount: closure.creditAcc,
            amount: closure.amount,
            projectCode: primaryCode,
            disbursementId: disbId,
            status: "approved",
            approvedBy: actor.user.username,
            notes: `Realisasi HPP Proyek menutup saldo modal terbuka di ${closure.creditAcc}`,
          },
          actor,
          tx,
          ipAddress
        );
        postedJournalIds.push(closure.txId);
      }

      // 5. Update Purchase Order & child project items to CAIR / SELESAI
      await tx
        .update(purchaseOrders)
        .set({
          disbursementStatus: "CAIR",
          paymentDate: txDate,
          disbursementBank: bankName,
          disbursementRef: referenceNumber,
          invoiceNumber: r.effectiveInvoiceNo ?? r.po.invoiceNumber,
          bankReceived: toNumeric8(r.allocatedAmount),
          padiFeeEstimate: toNumeric8(r.platformFee),
          pphAmount: toNumeric8(r.pphAmount),
          padiNetEstimate: toNumeric8(r.allocatedAmount),
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, r.po.id));

      if (r.activeDtos.length > 0) {
        const itemReceivedAlloc = allocatePoAmountProportionally(
          r.activeDtos.map((d) => ({
            code: d.code,
            nilaiBarang: d.poTotalBeforeTax,
          })),
          r.allocatedAmount
        );
        for (const child of r.activeChildren) {
          await tx
            .update(projects)
            .set({
              disbursementStatus: "CAIR",
              workStatus: "SELESAI",
              currentPhase: 7,
              paidDate: txDate,
              disbursementId: disbId,
              bankReceived: toNumeric8(itemReceivedAlloc[child.code] ?? 0),
              invoiceNumber:
                child.invoiceNumber ?? r.effectiveInvoiceNo ?? null,
              updatedAt: new Date(),
            })
            .where(eq(projects.code, child.code));
        }
      }
    }

    await recordAuditLog(tx, {
      action: "EXECUTE_BATCH_DISBURSEMENT",
      entityType: "DISBURSEMENT",
      entityId: disbId,
      actor: actor.user,
      details: {
        message: `Mencairkan ${resolvedPos.length} PO senilai Rp ${finalTotalReceived.toLocaleString("id-ID")} ke ${bankName}.`,
        disbursementId: disbId,
        date: txDate,
        bankAccount: selectedBankAcc,
        bankAccountName: bankName,
        totalReceived: finalTotalReceived,
        poIds: sortedPoIds,
        postedJournalIds,
      },
      ipAddress,
    });

    const poByNumMap = new Map(resolvedPos.map((r) => [r.po.poNumber, r.po]));
    const projByCodeMap = new Map(
      resolvedPos.flatMap((r) => r.activeChildren.map((c) => [c.code, c]))
    );
    const drilldown = buildDrilldownSummary(
      insertedDisb,
      paidProjects,
      resolvedPos.flatMap((r) => [
        ...(r.platformFee > 0
          ? [
              {
                debitAccount: "5300",
                creditAccount: "4100",
                amount: r.platformFee,
              },
            ]
          : []),
        ...(r.pphAmount > 0
          ? [
              {
                debitAccount: "5180",
                creditAccount: "4100",
                amount: r.pphAmount,
              },
            ]
          : []),
      ]),
      poByNumMap,
      projByCodeMap
    );

    return {
      disbursement: {
        id: insertedDisb.id,
        date: normalizeDateStr(insertedDisb.date) ?? txDate,
        totalReceived: finalTotalReceived,
        bankAccount: insertedDisb.bankAccount,
        bankAccountName: insertedDisb.bankAccountName,
        referenceNumber: insertedDisb.referenceNumber ?? null,
        transferProofUrl: insertedDisb.transferProofUrl ?? null,
        transferProofName: insertedDisb.transferProofName ?? null,
        notes: insertedDisb.notes ?? null,
        paidProjects,
        drilldown,
        createdBy: insertedDisb.createdBy,
        createdByName: insertedDisb.createdByName ?? null,
        createdAt: insertedDisb.createdAt
          ? insertedDisb.createdAt.toISOString()
          : null,
      },
      postedJournalIds,
      disbursedPoIds: sortedPoIds,
    };
  });
}

/**
 * Atomically cancels and deletes a batch disbursement (`disbursements.delete` required):
 * removes all linked `DISB-*` journals, reverts affected POs & child projects back to
 * `BELUM CAIR` with derived pre-disbursement `workStatus`, and logs an audit entry.
 */
export async function deleteDisbursement(
  id: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<DeleteDisbursementResult> {
  if (!hasPermission(actor, "disbursements.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'disbursements.delete'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(400, "INVALID_ID", "ID pencairan wajib diisi.");
  }

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(disbursements)
      .where(eq(disbursements.id, cleanId))
      .for("update");

    if (!existing) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        `Catatan pencairan '${cleanId}' tidak ditemukan.`
      );
    }

    const disbDate = String(existing.date).slice(0, 10);
    await assertDateNotInClosedPeriod(disbDate, tx);

    const linkedJournals = await tx
      .select({
        id: journalTransactions.id,
        date: journalTransactions.date,
      })
      .from(journalTransactions)
      .where(
        or(
          eq(journalTransactions.disbursementId, cleanId),
          eq(journalTransactions.voucherNo, cleanId),
          eq(journalTransactions.id, cleanId),
          like(journalTransactions.id, `${cleanId}-%`)
        )
      );

    for (const j of linkedJournals) {
      await assertDateNotInClosedPeriod(String(j.date).slice(0, 10), tx);
    }

    const deletedJournalIds = linkedJournals.map((j) => j.id);
    if (deletedJournalIds.length > 0) {
      await tx
        .delete(journalTransactions)
        .where(inArray(journalTransactions.id, deletedJournalIds));
    }

    const paidProjects = parsePaidProjectsJsonb(existing.paidProjects);
    const snapshotProjectCodes = paidProjects
      .map((p) => p.projectCode)
      .filter(Boolean);
    const snapshotPoIds = paidProjects
      .map((p) => p.poId)
      .filter((v): v is string => Boolean(v));
    const snapshotPoNumbers = paidProjects
      .map((p) => p.poNumber)
      .filter((v): v is string => Boolean(v));

    // Lock-free discovery of all affected PO IDs & project codes so we can acquire locks in canonical order:
    // 1. purchase_orders (sorted by id) -> 2. projects (sorted by code)
    const affectedPoIdSet = new Set<string>(snapshotPoIds);
    if (snapshotPoNumbers.length > 0) {
      const matchedPosByNum = await tx
        .select({ id: purchaseOrders.id })
        .from(purchaseOrders)
        .where(inArray(purchaseOrders.poNumber, snapshotPoNumbers));
      for (const p of matchedPosByNum) affectedPoIdSet.add(p.id);
    }

    const candidateMeta = await tx
      .select({
        code: projects.code,
        internalPoCode: projects.internalPoCode,
      })
      .from(projects)
      .where(
        or(
          eq(projects.disbursementId, cleanId),
          ...(snapshotProjectCodes.length > 0
            ? [inArray(projects.code, snapshotProjectCodes)]
            : []),
          ...(affectedPoIdSet.size > 0
            ? [inArray(projects.internalPoCode, Array.from(affectedPoIdSet))]
            : [])
        )
      );

    const affectedProjectCodeSet = new Set<string>(snapshotProjectCodes);
    for (const row of candidateMeta) {
      affectedProjectCodeSet.add(row.code);
      if (row.internalPoCode) affectedPoIdSet.add(row.internalPoCode);
    }

    const sortedPoIds = Array.from(affectedPoIdSet).sort((a, b) =>
      a.localeCompare(b)
    );
    const lockedPoMap = new Map<string, typeof purchaseOrders.$inferSelect>();
    if (sortedPoIds.length > 0) {
      const lockedPos = await tx
        .select()
        .from(purchaseOrders)
        .where(inArray(purchaseOrders.id, sortedPoIds))
        .orderBy(asc(purchaseOrders.id))
        .for("update");
      for (const po of lockedPos) {
        lockedPoMap.set(po.id, po);
      }
    }

    const sortedProjectCodes = Array.from(affectedProjectCodeSet).sort((a, b) =>
      a.localeCompare(b)
    );
    const projectLockFilter =
      sortedProjectCodes.length > 0 && sortedPoIds.length > 0
        ? or(
            eq(projects.disbursementId, cleanId),
            inArray(projects.code, sortedProjectCodes),
            inArray(projects.internalPoCode, sortedPoIds)
          )
        : sortedProjectCodes.length > 0
          ? or(
              eq(projects.disbursementId, cleanId),
              inArray(projects.code, sortedProjectCodes)
            )
          : sortedPoIds.length > 0
            ? or(
                eq(projects.disbursementId, cleanId),
                inArray(projects.internalPoCode, sortedPoIds)
              )
            : eq(projects.disbursementId, cleanId);

    const projectCandidates = await tx
      .select()
      .from(projects)
      .where(projectLockFilter)
      .orderBy(asc(projects.code))
      .for("update");

    const revertedProjectCodes: string[] = [];
    for (const proj of projectCandidates) {
      if (normalizeOperationalStatus(proj.workStatus) === "DIBATALKAN") {
        continue;
      }
      const parentPo = proj.internalPoCode
        ? lockedPoMap.get(proj.internalPoCode)
        : undefined;
      const derivedStatus = deriveOperationalStatus(
        {
          ...proj,
          workStatus: undefined,
          disbursementStatus: "BELUM CAIR",
        },
        parentPo
          ? {
              ...parentPo,
              disbursementStatus: "BELUM CAIR",
            }
          : undefined
      );
      const nextPhase = deriveInternalPhase(derivedStatus, proj);

      await tx
        .update(projects)
        .set({
          disbursementStatus: "BELUM CAIR",
          workStatus: derivedStatus,
          currentPhase: nextPhase,
          paidDate: null,
          disbursementId: null,
          bankReceived: toNumeric8(0),
          updatedAt: new Date(),
        })
        .where(eq(projects.code, proj.code));
      revertedProjectCodes.push(proj.code);
    }

    const revertedPoIds: string[] = [];
    for (const poId of sortedPoIds) {
      if (!lockedPoMap.has(poId)) continue;
      await tx
        .update(purchaseOrders)
        .set({
          disbursementStatus: "BELUM CAIR",
          paymentDate: null,
          disbursementBank: null,
          disbursementRef: null,
          bankReceived: toNumeric8(0),
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, poId));
      revertedPoIds.push(poId);
    }

    await tx.delete(disbursements).where(eq(disbursements.id, cleanId));

    await recordAuditLog(tx, {
      action: "DELETE_DISBURSEMENT_RECORD",
      entityType: "DISBURSEMENT",
      entityId: cleanId,
      actor: actor.user,
      details: {
        message: `Membatalkan pencairan ${cleanId} (${revertedPoIds.length} PO, ${revertedProjectCodes.length} item proyek dikembalikan ke BELUM CAIR).`,
        disbursementId: cleanId,
        date: disbDate,
        totalReceived: roundPrecision(Number(existing.totalReceived ?? 0)),
        bankAccount: existing.bankAccount,
        deletedJournalIds,
        revertedPoIds,
        revertedProjectCodes,
      },
      ipAddress,
    });

    return {
      deletedId: cleanId,
      deletedJournalIds,
      revertedPoIds,
      revertedProjectCodes,
    };
  });
}
