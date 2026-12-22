import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, like, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  accounts,
  approvals,
  journalTransactions,
  projects,
  purchaseOrders,
} from "@/db/schema";
import { extractNilaiBarangFromContract, roundPrecision } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { safeJsonbValue } from "@/lib/jsonb";
import {
  type ApprovalItemBreakdown,
  evaluateProjectPurchaseLock,
  isPurchaseCategory,
  isShippingCategory,
  type RemainingDpInfo,
} from "@/lib/multi-po-approval";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import {
  assertDateNotInClosedPeriod,
  type DbOrTx,
  upsertDeterministicJournal,
} from "@/services/accounting/journal-service";
import { recordAuditLog } from "@/services/admin/audit-service";
import { getCompanyProfile } from "@/services/admin/company-service";
import {
  parseNum,
  toNumeric8,
  toProjectItemDTO,
  toPurchaseOrderDTO,
} from "@/services/projects/po-service";
import {
  deriveInternalPhase,
  deriveOperationalStatus,
  normalizeOperationalStatus,
  type OperationalStatus,
} from "@/services/projects/status-service";

export const SUPPORTED_APPROVAL_CATEGORIES = [
  "PEMBELIAN_PO_PROJECT",
  "MODAL_BELI",
  "BIAYA_KIRIM_PROYEK",
  "ONGKIR",
  "PEMBAYARAN_PAJAK",
  "BIAYA_OPERASIONAL",
  "PEMBAYARAN_HUTANG",
  "KAS_KECIL",
  "LAINNYA",
  "OPERASIONAL",
] as const;

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface ApprovalDTO {
  id: string;
  date: string;
  title: string;
  description: string | null;
  category: string;
  amount: number;
  projectCode: string | null;
  poNumber: string | null;
  vendorName: string | null;
  qty: number | null;
  unit: string | null;
  buyUnitPrice: number | null;
  poUnitPrice: number | null;
  poTotal: number | null;
  itemBreakdowns: ApprovalItemBreakdown[];
  shippingType: string | null;
  shippingStage: "INBOUND_KANTOR" | "OUTBOUND_PLANT" | null;
  shippingCourier: string | null;
  trackingNumber: string | null;
  markingCode: string | null;
  originTrackingCode: string | null;
  sjNumber: string | null;
  targetBankName: string | null;
  targetAccountNumber: string | null;
  targetAccountHolder: string | null;
  requestAttachmentUrl: string | null;
  requestAttachmentName: string | null;
  debitAccount: string;
  creditAccount: string;
  autoPostToHpp: boolean;
  transferProofUrl: string | null;
  transferProofName: string | null;
  journalTxId: string | null;
  status: ApprovalStatus;
  requestedBy: string;
  requestedByName: string | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  createdAt: string | null;
  isDp: boolean;
}

export interface ListApprovalsFilters {
  status?: string;
  category?: string;
  projectCode?: string;
  search?: string;
}

export interface EligiblePoItemDTO {
  projectCode: string;
  internalPoCode: string | null;
  poNumber: string | null;
  itemName: string;
  qty: number;
  unit: string;
  poUnitPrice: number;
  poTotal: number;
  buyUnitPrice: number;
  buyTotal: number;
  supplierName: string | null;
  plant: string | null;
  operationalStatus: OperationalStatus;
  statusLabel: string;
  hasDp: boolean;
  dpPaidAmount: number;
  isLocked: boolean;
  lockReason: string | null;
  canSettleDpBalance: boolean;
  remainingDpInfo: RemainingDpInfo | null;
}

export interface EligiblePoGroupDTO {
  poKey: string;
  internalPoCode: string | null;
  poNumber: string;
  clientName: string;
  plant: string;
  poDate: string | null;
  disbursementStatus: string;
  totalItems: number;
  unlockedCount: number;
  lockedCount: number;
  hasDp: boolean;
  items: EligiblePoItemDTO[];
}

export interface EligiblePoItemsResult {
  groups: EligiblePoGroupDTO[];
  items: EligiblePoItemDTO[];
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeDateStr(raw: string | Date | null | undefined): string | null {
  if (!raw) return null;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  const clean = String(raw).trim();
  return clean === "" ? null : clean.slice(0, 10);
}

function parseValidIsoDate(raw: string): string {
  const clean = raw.trim().slice(0, 10);
  if (!DATE_REGEX.test(clean)) {
    throw new ApiError(
      400,
      "INVALID_DATE",
      "Tanggal pengajuan wajib menggunakan format YYYY-MM-DD."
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
      `Tanggal pengajuan tidak valid: ${clean}.`
    );
  }
  return clean;
}

function normalizeNullableText(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  return trimmed === "" ? null : trimmed;
}

function parseNullablePrecision(
  raw: string | number | null | undefined
): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? roundPrecision(num) : null;
}

const safeAttachmentUrlSchema = z
  .string()
  .trim()
  .max(8_000_000, "Ukuran lampiran URL terlalu besar.")
  .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: true }), {
    message:
      "URL lampiran tidak aman. Hanya path '/', http(s), atau data URI gambar/PDF base64 yang diizinkan.",
  })
  .nullable()
  .optional();

const approvalBreakdownInputSchema = z.object({
  projectCode: z.string().trim().max(100).optional().default(""),
  itemName: z.string().trim().max(500).optional().default(""),
  qty: z.coerce.number().finite().min(0).optional().default(1),
  unit: z.string().trim().max(40).optional().default("EA"),
  poUnitPrice: z.coerce.number().finite().min(0).optional().default(0),
  poTotal: z.coerce.number().finite().min(0).optional().default(0),
  buyUnitPrice: z.coerce.number().finite().min(0).optional().default(0),
  buyTotal: z.coerce.number().finite().min(0).optional().default(0),
  selected: z.boolean().optional().default(true),
  isLocked: z.boolean().optional(),
  lockReason: z.string().trim().max(200).nullable().optional(),
  vendorName: z.string().trim().max(200).optional(),
  targetBankName: z.string().trim().max(120).optional(),
  targetAccountNumber: z.string().trim().max(80).optional(),
  targetAccountHolder: z.string().trim().max(160).optional(),
  requestAttachmentUrl: safeAttachmentUrlSchema,
  requestAttachmentName: z.string().trim().max(255).nullable().optional(),
  allocatedShippingCost: z.coerce.number().finite().min(0).optional(),
  poNumber: z.string().trim().max(120).optional(),
  plant: z.string().trim().max(120).optional(),
  shippingStage: z.enum(["INBOUND_KANTOR", "OUTBOUND_PLANT"]).optional(),
  sjNumber: z.string().trim().max(120).optional(),
});

const categorySchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(SUPPORTED_APPROVAL_CATEGORIES, {
    errorMap: () => ({
      message: "Kategori pengajuan dana tidak valid.",
    }),
  })
);

export const createApprovalSchema = z.object({
  date: z.string().trim().optional(),
  title: z
    .string({ required_error: "Judul pengajuan dana wajib diisi." })
    .trim()
    .min(1, "Judul pengajuan dana wajib diisi.")
    .max(500, "Judul pengajuan maksimal 500 karakter."),
  description: z.string().trim().max(2000).nullable().optional(),
  category: categorySchema.default("PEMBELIAN_PO_PROJECT"),
  amount: z.coerce.number().finite().min(0).optional(),
  projectCode: z.string().trim().max(100).nullable().optional(),
  poNumber: z.string().trim().max(200).nullable().optional(),
  vendorName: z.string().trim().max(200).nullable().optional(),
  qty: z.coerce.number().finite().min(0).nullable().optional(),
  unit: z.string().trim().max(40).nullable().optional(),
  buyUnitPrice: z.coerce.number().finite().min(0).nullable().optional(),
  poUnitPrice: z.coerce.number().finite().min(0).nullable().optional(),
  poTotal: z.coerce.number().finite().min(0).nullable().optional(),
  itemBreakdowns: z.array(approvalBreakdownInputSchema).optional(),
  shippingType: z.string().trim().max(60).nullable().optional(),
  shippingStage: z
    .enum(["INBOUND_KANTOR", "OUTBOUND_PLANT"])
    .nullable()
    .optional(),
  shippingCourier: z.string().trim().max(120).nullable().optional(),
  trackingNumber: z.string().trim().max(120).nullable().optional(),
  markingCode: z.string().trim().max(120).nullable().optional(),
  originTrackingCode: z.string().trim().max(120).nullable().optional(),
  sjNumber: z.string().trim().max(120).nullable().optional(),
  targetBankName: z.string().trim().max(120).nullable().optional(),
  targetAccountNumber: z.string().trim().max(80).nullable().optional(),
  targetAccountHolder: z.string().trim().max(160).nullable().optional(),
  requestAttachmentUrl: safeAttachmentUrlSchema,
  requestAttachmentName: z.string().trim().max(255).nullable().optional(),
  debitAccount: z.string().trim().max(32).nullable().optional(),
  creditAccount: z.string().trim().max(32).nullable().optional(),
  autoPostToHpp: z.boolean().optional(),
  isDp: z.boolean().optional().default(false),
});

export const decideApprovalSchema = z.object({
  decision: z.enum(["approved", "rejected"], {
    errorMap: () => ({
      message: "Keputusan approval harus 'approved' atau 'rejected'.",
    }),
  }),
  debitAccount: z.string().trim().max(32).optional(),
  creditAccount: z.string().trim().max(32).optional(),
  reviewNotes: z.string().trim().max(2000).nullable().optional(),
  transferProofUrl: safeAttachmentUrlSchema,
  transferProofName: z.string().trim().max(255).nullable().optional(),
  date: z.string().trim().optional(),
  amount: z.coerce.number().finite().positive().optional(),
  projectCode: z.string().trim().max(100).nullable().optional(),
  autoPostToHpp: z.boolean().optional(),
});

export type CreateApprovalInput = z.input<typeof createApprovalSchema>;
export type DecideApprovalInput = z.input<typeof decideApprovalSchema>;

function parseOrThrowValidation<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message || "Data pengajuan tidak valid.",
      result.error.issues
    );
  }
  return result.data;
}

function parseItemBreakdowns(raw: unknown): ApprovalItemBreakdown[] {
  const arr = safeJsonbValue<Record<string, unknown>[]>(raw, []);
  if (!Array.isArray(arr)) return [];

  return arr
    .filter((entry) => entry && typeof entry === "object")
    .map((b) => ({
      projectCode: String(b.projectCode ?? "").trim(),
      itemName: String(b.itemName ?? "").trim(),
      qty: roundPrecision(Number(b.qty ?? 1) || 1),
      unit: String(b.unit ?? "EA").trim() || "EA",
      poUnitPrice: roundPrecision(Number(b.poUnitPrice ?? 0)),
      poTotal: roundPrecision(Number(b.poTotal ?? 0)),
      buyUnitPrice: roundPrecision(Number(b.buyUnitPrice ?? 0)),
      buyTotal: roundPrecision(Number(b.buyTotal ?? 0)),
      selected: b.selected !== false,
      isLocked: typeof b.isLocked === "boolean" ? b.isLocked : undefined,
      lockReason:
        typeof b.lockReason === "string" ? b.lockReason : undefined,
      vendorName:
        typeof b.vendorName === "string" ? b.vendorName : undefined,
      targetBankName:
        typeof b.targetBankName === "string" ? b.targetBankName : undefined,
      targetAccountNumber:
        typeof b.targetAccountNumber === "string"
          ? b.targetAccountNumber
          : undefined,
      targetAccountHolder:
        typeof b.targetAccountHolder === "string"
          ? b.targetAccountHolder
          : undefined,
      requestAttachmentUrl:
        typeof b.requestAttachmentUrl === "string"
          ? b.requestAttachmentUrl
          : undefined,
      requestAttachmentName:
        typeof b.requestAttachmentName === "string"
          ? b.requestAttachmentName
          : undefined,
      allocatedShippingCost:
        b.allocatedShippingCost !== undefined && b.allocatedShippingCost !== null
          ? roundPrecision(Number(b.allocatedShippingCost))
          : undefined,
      poNumber: typeof b.poNumber === "string" ? b.poNumber : undefined,
      plant: typeof b.plant === "string" ? b.plant : undefined,
      shippingStage:
        b.shippingStage === "INBOUND_KANTOR" ||
        b.shippingStage === "OUTBOUND_PLANT"
          ? b.shippingStage
          : undefined,
      sjNumber: typeof b.sjNumber === "string" ? b.sjNumber : undefined,
    }));
}

export function mapApprovalRow(
  row: typeof approvals.$inferSelect
): ApprovalDTO {
  const breakdowns = parseItemBreakdowns(row.itemBreakdowns);
  const firstStage = breakdowns.find((b) => b.shippingStage)?.shippingStage;
  const firstSj = breakdowns.find((b) => b.sjNumber)?.sjNumber;
  const rawStatus = (row.status || "pending").trim().toLowerCase();
  const status: ApprovalStatus =
    rawStatus === "approved" || rawStatus === "rejected"
      ? rawStatus
      : "pending";

  return {
    id: row.id,
    date: normalizeDateStr(row.date) ?? todayIsoDate(),
    title: row.title,
    description: row.description ?? null,
    category: row.category,
    amount: roundPrecision(Number(row.amount ?? 0)),
    projectCode: row.projectCode ?? null,
    poNumber: row.poNumber ?? null,
    vendorName: row.vendorName ?? null,
    qty: parseNullablePrecision(row.qty),
    unit: row.unit ?? null,
    buyUnitPrice: parseNullablePrecision(row.buyUnitPrice),
    poUnitPrice: parseNullablePrecision(row.poUnitPrice),
    poTotal: parseNullablePrecision(row.poTotal),
    itemBreakdowns: breakdowns,
    shippingType: row.shippingType ?? null,
    shippingStage: firstStage ?? null,
    shippingCourier: row.shippingCourier ?? null,
    trackingNumber: row.trackingNumber ?? null,
    markingCode: row.markingCode ?? null,
    originTrackingCode: row.originTrackingCode ?? null,
    sjNumber: firstSj ?? null,
    targetBankName: row.targetBankName ?? null,
    targetAccountNumber: row.targetAccountNumber ?? null,
    targetAccountHolder: row.targetAccountHolder ?? null,
    requestAttachmentUrl: row.requestAttachmentUrl ?? null,
    requestAttachmentName: row.requestAttachmentName ?? null,
    debitAccount: row.debitAccount || "1114",
    creditAccount: row.creditAccount || "1111",
    autoPostToHpp: false,
    transferProofUrl: row.transferProofUrl ?? null,
    transferProofName: row.transferProofName ?? null,
    journalTxId: row.journalTxId ?? null,
    status,
    requestedBy: row.requestedBy,
    requestedByName: row.requestedByName ?? null,
    reviewedBy: row.reviewedBy ?? null,
    reviewedByName: row.reviewedByName ?? null,
    reviewedAt: normalizeDateStr(row.reviewedAt),
    reviewNotes: row.reviewNotes ?? null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    isDp: Boolean(row.isDp ?? false),
  };
}

function defaultDebitAccountForCategory(category: string): string {
  if (isPurchaseCategory(category)) return "1114";
  if (isShippingCategory(category)) return "5200";
  const upper = category.trim().toUpperCase();
  if (upper === "PEMBAYARAN_PAJAK") return "2400";
  if (upper === "PEMBAYARAN_HUTANG") return "2100";
  if (upper === "BIAYA_OPERASIONAL" || upper === "OPERASIONAL") return "5130";
  return "5170";
}

function categoryMatchesFilter(rowCategory: string, filter: string): boolean {
  const f = filter.trim().toUpperCase();
  if (!f || f === "ALL") return true;
  if (isPurchaseCategory(f)) return isPurchaseCategory(rowCategory);
  if (isShippingCategory(f)) return isShippingCategory(rowCategory);
  return rowCategory.trim().toUpperCase() === f;
}

/**
 * Lists approval requests ordered newest-first with optional status, category, projectCode, and search filters.
 */
export async function listApprovals(
  filters?: ListApprovalsFilters
): Promise<ApprovalDTO[]> {
  const rows = await db
    .select()
    .from(approvals)
    .orderBy(desc(approvals.date), desc(approvals.createdAt), desc(approvals.id));

  let items = rows.map(mapApprovalRow);

  if (filters) {
    const statusFilter = filters.status?.trim().toLowerCase();
    const catFilter = filters.category?.trim();
    const projFilter = filters.projectCode?.trim().toUpperCase();
    const q = filters.search?.trim().toLowerCase();

    items = items.filter((item) => {
      if (statusFilter && statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }
      if (catFilter && !categoryMatchesFilter(item.category, catFilter)) {
        return false;
      }
      if (projFilter) {
        const directMatch = (item.projectCode ?? "").toUpperCase() === projFilter;
        const breakdownMatch = item.itemBreakdowns.some(
          (b) => b.projectCode.toUpperCase() === projFilter
        );
        if (!directMatch && !breakdownMatch) return false;
      }
      if (q) {
        const hay = [
          item.id,
          item.title,
          item.description ?? "",
          item.projectCode ?? "",
          item.poNumber ?? "",
          item.vendorName ?? "",
          item.requestedByName ?? "",
          item.requestedBy,
          item.targetBankName ?? "",
          item.targetAccountHolder ?? "",
          ...item.itemBreakdowns.map((b) => `${b.projectCode} ${b.itemName}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  return items;
}

/**
 * Fetches a single approval request by ID or throws `404 APPROVAL_NOT_FOUND`.
 */
export async function getApprovalById(id: string): Promise<ApprovalDTO> {
  const cleanId = id.trim();
  const [row] = await db
    .select()
    .from(approvals)
    .where(eq(approvals.id, cleanId))
    .limit(1);

  if (!row) {
    throw new ApiError(
      404,
      "APPROVAL_NOT_FOUND",
      `Pengajuan dana '${cleanId}' tidak ditemukan.`
    );
  }
  return mapApprovalRow(row);
}

/**
 * Returns PO groups and line items with server-computed `isLocked`, `lockReason`,
 * and `canSettleDpBalance` flags. Excludes fully `DIBATALKAN` and `CAIR` POs while
 * keeping processed siblings visible as locked reference rows.
 */
export async function getEligiblePoItemsForApproval(): Promise<EligiblePoItemsResult> {
  const [poRows, projectRows, approvalRows, company] = await Promise.all([
    db.select().from(purchaseOrders),
    db.select().from(projects).orderBy(asc(projects.poItemIndex), asc(projects.code)),
    db.select().from(approvals),
    getCompanyProfile(),
  ]);

  const approvalDTOs = approvalRows.map(mapApprovalRow);
  const poById = new Map(poRows.map((p) => [p.id, toPurchaseOrderDTO(p)]));
  const poByNumber = new Map(
    poRows
      .filter((p) => p.poNumber.trim() !== "")
      .map((p) => [p.poNumber.trim(), toPurchaseOrderDTO(p)])
  );

  const grouped = new Map<
    string,
    {
      po: ReturnType<typeof toPurchaseOrderDTO> | null;
      rows: typeof projectRows;
    }
  >();

  for (const row of projectRows) {
    if (!row.name.trim() && !(row.poNumber ?? "").trim()) continue;
    const parentPo =
      (row.internalPoCode ? poById.get(row.internalPoCode) : undefined) ??
      (row.poNumber ? poByNumber.get(row.poNumber.trim()) : undefined) ??
      null;
    const key =
      parentPo?.id ??
      ((row.poNumber ?? "").trim() ||
        (row.parentGroupId ?? "").trim() ||
        row.code);

    const existing = grouped.get(key);
    if (existing) {
      existing.rows.push(row);
    } else {
      grouped.set(key, { po: parentPo, rows: [row] });
    }
  }

  const groups: EligiblePoGroupDTO[] = [];
  const flatItems: EligiblePoItemDTO[] = [];

  for (const [poKey, entry] of grouped.entries()) {
    const parentPo = entry.po;
    const itemDTOs = entry.rows.map((r) =>
      toProjectItemDTO(r, parentPo, company)
    );

    const allCancelled =
      itemDTOs.length > 0 &&
      itemDTOs.every((it) => it.operationalStatus === "DIBATALKAN");
    const poIsCair =
      (parentPo?.disbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
      (itemDTOs.length > 0 &&
        itemDTOs.every(
          (it) =>
            it.disbursementStatus.trim().toUpperCase() === "CAIR" ||
            it.operationalStatus === "SELESAI"
        ));

    if (allCancelled || poIsCair) {
      continue;
    }

    const items: EligiblePoItemDTO[] = itemDTOs.map((it) => {
      const lockEval = evaluateProjectPurchaseLock(
        {
          code: it.code,
          workStatus: it.workStatus,
          disbursementStatus: it.disbursementStatus,
          poDisbursementStatus: parentPo?.disbursementStatus ?? null,
          invoiceNumber: it.invoiceNumber,
          fakturPajakNumber: it.fakturPajakNumber,
          taxInvoiceNumber: it.taxInvoiceNumber,
          invoiceDate: it.invoiceDate,
          sentToPlantDate: it.sentToPlantDate,
          trackingNumber: it.trackingNumber,
          bastNumber: it.bastNumber,
          bastDate: it.bastDate,
          plantReceiveDate: it.plantReceiveDate,
          hasDp: it.hasDp,
          dpPaidAmount: it.dpPaidAmount,
          buyTotal: it.buyTotal,
          buyUnitPrice: it.buyUnitPrice,
          supplierName: it.supplierName,
          purchaseDate: it.purchaseDate,
          purchasedByName: it.purchasedByName,
          poNumber: it.poNumber,
          parentGroupId: it.parentGroupId,
        },
        approvalDTOs,
        false
      );

      const poBeforeTax = roundPrecision(
        it.poTotalBeforeTax > 0
          ? it.poTotalBeforeTax
          : it.poUnitPrice > 0
            ? roundPrecision(it.qty * it.poUnitPrice)
            : extractNilaiBarangFromContract(it.contractValue, it.hasPpn)
      );
      const poUnit = roundPrecision(
        it.poUnitPrice > 0
          ? it.poUnitPrice
          : it.qty > 0
            ? roundPrecision(poBeforeTax / it.qty)
            : 0
      );

      const dto: EligiblePoItemDTO = {
        projectCode: it.code,
        internalPoCode: it.internalPoCode,
        poNumber: it.poNumber,
        itemName: it.name,
        qty: it.qty,
        unit: it.unit,
        poUnitPrice: poUnit,
        poTotal: poBeforeTax,
        buyUnitPrice: it.buyUnitPrice,
        buyTotal: it.buyTotal,
        supplierName: it.supplierName,
        plant: it.plant,
        operationalStatus: it.operationalStatus,
        statusLabel: it.statusLabel,
        hasDp: it.hasDp,
        dpPaidAmount: it.dpPaidAmount,
        isLocked: lockEval.isLocked,
        lockReason: lockEval.lockReason,
        canSettleDpBalance: lockEval.canSettleDpBalance,
        remainingDpInfo: lockEval.remainingDpInfo,
      };
      flatItems.push(dto);
      return dto;
    });

    const unlockedCount = items.filter((i) => !i.isLocked).length;
    const lockedCount = items.length - unlockedCount;
    const first = itemDTOs[0]!;

    groups.push({
      poKey,
      internalPoCode: parentPo?.id ?? first.internalPoCode ?? null,
      poNumber: (parentPo?.poNumber ?? first.poNumber ?? first.code).trim(),
      clientName: parentPo?.clientName ?? first.clientName,
      plant: parentPo?.plant ?? first.plant ?? "",
      poDate: parentPo?.poDate ?? first.poDate ?? null,
      disbursementStatus:
        parentPo?.disbursementStatus ?? first.disbursementStatus,
      totalItems: items.length,
      unlockedCount,
      lockedCount,
      hasDp: items.some((i) => i.hasDp || i.canSettleDpBalance),
      items,
    });
  }

  groups.sort((a, b) => {
    if (a.unlockedCount > 0 && b.unlockedCount === 0) return -1;
    if (a.unlockedCount === 0 && b.unlockedCount > 0) return 1;
    return a.poNumber.localeCompare(b.poNumber, undefined, { numeric: true });
  });

  return { groups, items: flatItems };
}

/**
 * Creates a new fund approval request inside a transaction with `FOR UPDATE` row locking
 * on target projects to enforce anti-double-input (`409 ITEM_LOCKED`, `409 PROJECT_CANCELLED`,
 * `409 ALREADY_DISBURSED`) and the single DP remaining-balance settlement rule.
 */
export async function createApproval(
  input: CreateApprovalInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<ApprovalDTO> {
  if (!hasPermission(actor, "approvals.create")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'approvals.create'."
    );
  }

  const parsed = parseOrThrowValidation(createApprovalSchema, input);
  const dateStr = parseValidIsoDate(parsed.date || todayIsoDate());
  const category = parsed.category;
  const isDpRequest = Boolean(parsed.isDp);

  const rawBreakdowns = (parsed.itemBreakdowns ?? []).filter(
    (b) => b.selected !== false && !b.isLocked
  );
  const cleanBreakdowns: ApprovalItemBreakdown[] = rawBreakdowns.map((b) => {
    const qty = roundPrecision(b.qty || 1);
    const buyTotal = roundPrecision(b.buyTotal);
    const buyUnitPrice =
      b.buyUnitPrice > 0
        ? roundPrecision(b.buyUnitPrice)
        : qty > 0 && buyTotal > 0
          ? roundPrecision(buyTotal / qty)
          : 0;
    return {
      projectCode: b.projectCode.trim().toUpperCase(),
      itemName: b.itemName.trim(),
      qty,
      unit: b.unit.trim() || "EA",
      poUnitPrice: roundPrecision(b.poUnitPrice),
      poTotal: roundPrecision(b.poTotal),
      buyUnitPrice,
      buyTotal,
      selected: true,
      vendorName: normalizeNullableText(b.vendorName) ?? undefined,
      targetBankName: normalizeNullableText(b.targetBankName) ?? undefined,
      targetAccountNumber:
        normalizeNullableText(b.targetAccountNumber) ?? undefined,
      targetAccountHolder:
        normalizeNullableText(b.targetAccountHolder) ?? undefined,
      requestAttachmentUrl:
        normalizeNullableText(b.requestAttachmentUrl) ?? undefined,
      requestAttachmentName:
        normalizeNullableText(b.requestAttachmentName) ?? undefined,
      allocatedShippingCost:
        b.allocatedShippingCost !== undefined
          ? roundPrecision(b.allocatedShippingCost)
          : undefined,
      poNumber: normalizeNullableText(b.poNumber) ?? undefined,
      plant: normalizeNullableText(b.plant) ?? undefined,
      shippingStage: b.shippingStage ?? parsed.shippingStage ?? undefined,
      sjNumber: normalizeNullableText(b.sjNumber ?? parsed.sjNumber) ?? undefined,
    };
  });

  // Preserve shippingStage/sjNumber metadata on shipping requests even without project breakdown rows
  if (
    isShippingCategory(category) &&
    cleanBreakdowns.length === 0 &&
    (parsed.shippingStage || parsed.sjNumber)
  ) {
    cleanBreakdowns.push({
      projectCode: (parsed.projectCode ?? "").trim().toUpperCase(),
      itemName: parsed.title,
      qty: 1,
      unit: "LOT",
      poUnitPrice: 0,
      poTotal: 0,
      buyUnitPrice: 0,
      buyTotal: 0,
      selected: true,
      shippingStage: parsed.shippingStage ?? undefined,
      sjNumber: normalizeNullableText(parsed.sjNumber) ?? undefined,
    });
  }

  const breakdownBuyTotal = roundPrecision(
    cleanBreakdowns.reduce((sum, b) => sum + Number(b.buyTotal || 0), 0)
  );
  const resolvedAmount = roundPrecision(
    parsed.amount !== undefined && parsed.amount > 0
      ? parsed.amount
      : breakdownBuyTotal
  );

  if (!Number.isFinite(resolvedAmount) || resolvedAmount <= 0) {
    throw new ApiError(
      400,
      "INVALID_AMOUNT",
      "Nominal pengajuan dana harus lebih besar dari Rp 0."
    );
  }

  const normalizedProjectCode = normalizeNullableText(
    parsed.projectCode
  )?.toUpperCase() ?? null;

  const targetPurchaseCodes = isPurchaseCategory(category)
    ? Array.from(
        new Set(
          [
            ...cleanBreakdowns.map((b) => b.projectCode).filter(Boolean),
            ...(cleanBreakdowns.length === 0 && normalizedProjectCode
              ? [normalizedProjectCode]
              : []),
          ].map((c) => c.trim().toUpperCase())
        )
      ).sort()
    : [];

  if (isPurchaseCategory(category) && targetPurchaseCodes.length === 0) {
    throw new ApiError(
      400,
      "PROJECT_REQUIRED",
      "Pembelian barang PO wajib memilih minimal 1 item proyek."
    );
  }

  const defaultDebit = defaultDebitAccountForCategory(category);
  let resolvedDebit =
    normalizeNullableText(parsed.debitAccount) ?? defaultDebit;
  if (isPurchaseCategory(category) && resolvedDebit === "5100") {
    resolvedDebit = "1114";
  }
  const resolvedCredit =
    normalizeNullableText(parsed.creditAccount) ?? "1112";

  const sanitizedBreakdowns = safeJsonbValue<Record<string, unknown>[]>(
    cleanBreakdowns as unknown as Record<string, unknown>[],
    []
  );

  return db.transaction(async (tx) => {
    let lockedProjects: Array<typeof projects.$inferSelect> = [];
    if (targetPurchaseCodes.length > 0) {
      lockedProjects = await tx
        .select()
        .from(projects)
        .where(inArray(projects.code, targetPurchaseCodes))
        .orderBy(asc(projects.code))
        .for("update");

      const foundCodeSet = new Set(
        lockedProjects.map((p) => p.code.toUpperCase())
      );
      for (const code of targetPurchaseCodes) {
        if (!foundCodeSet.has(code)) {
          throw new ApiError(
            404,
            "PROJECT_NOT_FOUND",
            `Item proyek '${code}' tidak ditemukan.`
          );
        }
      }

      const poIds = Array.from(
        new Set(
          lockedProjects
            .map((p) => p.internalPoCode)
            .filter((v): v is string => Boolean(v))
        )
      );
      const poRows =
        poIds.length > 0
          ? await tx
              .select()
              .from(purchaseOrders)
              .where(inArray(purchaseOrders.id, poIds))
          : [];
      const poMap = new Map(poRows.map((po) => [po.id, po]));

      const activeApprovals = await tx
        .select()
        .from(approvals)
        .where(
          and(
            inArray(approvals.status, ["pending", "approved"]),
            inArray(approvals.category, [
              "PEMBELIAN_PO_PROJECT",
              "MODAL_BELI",
            ])
          )
        );
      const activeApprovalDTOs = activeApprovals.map(mapApprovalRow);

      for (const projRow of lockedProjects) {
        const parentPo = projRow.internalPoCode
          ? poMap.get(projRow.internalPoCode)
          : undefined;
        const lockEval = evaluateProjectPurchaseLock(
          {
            code: projRow.code,
            workStatus: projRow.workStatus,
            disbursementStatus: projRow.disbursementStatus,
            poDisbursementStatus: parentPo?.disbursementStatus ?? null,
            invoiceNumber: projRow.invoiceNumber,
            fakturPajakNumber: projRow.fakturPajakNumber,
            taxInvoiceNumber: projRow.taxInvoiceNumber,
            invoiceDate: projRow.invoiceDate,
            sentToPlantDate: projRow.sentToPlantDate,
            trackingNumber: projRow.trackingNumber,
            bastNumber: projRow.bastNumber,
            bastDate: projRow.bastDate,
            plantReceiveDate: projRow.plantReceiveDate,
            hasDp: projRow.hasDp,
            dpPaidAmount: projRow.dpPaidAmount,
            buyTotal: projRow.buyTotal,
            buyUnitPrice: projRow.buyUnitPrice,
            supplierName: projRow.supplierName,
            purchaseDate: projRow.purchaseDate,
            purchasedByName: projRow.purchasedByName,
            poNumber: projRow.poNumber,
            parentGroupId: projRow.parentGroupId,
          },
          activeApprovalDTOs,
          isDpRequest
        );

        if (lockEval.isLocked) {
          if (lockEval.lockErrorCode === "PROJECT_CANCELLED") {
            throw new ApiError(
              409,
              "PROJECT_CANCELLED",
              `Item proyek [${projRow.code}] berstatus DIBATALKAN dan tidak dapat diajukan.`
            );
          }
          if (lockEval.lockErrorCode === "ALREADY_DISBURSED") {
            throw new ApiError(
              409,
              "ALREADY_DISBURSED",
              `Item proyek [${projRow.code}] sudah berstatus CAIR dan terkunci.`
            );
          }
          throw new ApiError(
            409,
            "ITEM_LOCKED",
            `Item proyek [${projRow.code}] sudah memiliki pengajuan pembelian aktif/disetujui (${lockEval.lockReason || "terkunci"}).`
          );
        }
      }
    }

    let resolvedPoTotal =
      parsed.poTotal !== undefined && parsed.poTotal !== null
        ? roundPrecision(parsed.poTotal)
        : null;
    if (resolvedPoTotal === null && cleanBreakdowns.length > 0) {
      resolvedPoTotal = roundPrecision(
        cleanBreakdowns.reduce((sum, b) => sum + Number(b.poTotal || 0), 0)
      );
    } else if (resolvedPoTotal === null && lockedProjects.length === 1) {
      const p = lockedProjects[0]!;
      resolvedPoTotal = roundPrecision(
        parseNum(p.poTotalBeforeTax) ||
          parseNum(p.contractValue) ||
          roundPrecision((parseNum(p.qty) || 1) * parseNum(p.poUnitPrice))
      );
    }

    const resolvedPoUnitPrice =
      parsed.poUnitPrice !== undefined && parsed.poUnitPrice !== null
        ? roundPrecision(parsed.poUnitPrice)
        : cleanBreakdowns.length === 1
          ? cleanBreakdowns[0]!.poUnitPrice
          : lockedProjects.length === 1
            ? parseNum(lockedProjects[0]!.poUnitPrice)
            : null;

    const resolvedBuyUnitPrice =
      parsed.buyUnitPrice !== undefined && parsed.buyUnitPrice !== null
        ? roundPrecision(parsed.buyUnitPrice)
        : cleanBreakdowns.length === 1
          ? cleanBreakdowns[0]!.buyUnitPrice
          : null;

    const resolvedQty =
      parsed.qty !== undefined && parsed.qty !== null
        ? roundPrecision(parsed.qty)
        : cleanBreakdowns.length === 1
          ? cleanBreakdowns[0]!.qty
          : null;

    const resolvedPrimaryProjectCode =
      cleanBreakdowns.length === 1 && cleanBreakdowns[0]!.projectCode
        ? cleanBreakdowns[0]!.projectCode
        : normalizedProjectCode ??
          (cleanBreakdowns[0]?.projectCode || null);

    const resolvedPoNumber =
      normalizeNullableText(parsed.poNumber) ??
      (Array.from(
        new Set(
          cleanBreakdowns
            .map((b) => b.poNumber)
            .filter((v): v is string => Boolean(v))
        )
      ).join(", ") ||
        lockedProjects[0]?.poNumber ||
        null);

    const approvalId = `REQ-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4).toLowerCase()}`;

    const [inserted] = await tx
      .insert(approvals)
      .values({
        id: approvalId,
        date: dateStr,
        title: parsed.title,
        description: normalizeNullableText(parsed.description),
        category,
        amount: toNumeric8(resolvedAmount),
        projectCode: resolvedPrimaryProjectCode,
        poNumber: resolvedPoNumber,
        vendorName: normalizeNullableText(parsed.vendorName),
        qty: resolvedQty !== null ? toNumeric8(resolvedQty) : null,
        unit: normalizeNullableText(parsed.unit) ?? cleanBreakdowns[0]?.unit ?? null,
        buyUnitPrice:
          resolvedBuyUnitPrice !== null
            ? toNumeric8(resolvedBuyUnitPrice)
            : null,
        poUnitPrice:
          resolvedPoUnitPrice !== null ? toNumeric8(resolvedPoUnitPrice) : null,
        poTotal:
          resolvedPoTotal !== null ? toNumeric8(resolvedPoTotal) : null,
        itemBreakdowns: sanitizedBreakdowns,
        shippingType: normalizeNullableText(parsed.shippingType),
        shippingCourier: normalizeNullableText(parsed.shippingCourier),
        trackingNumber: normalizeNullableText(parsed.trackingNumber),
        markingCode: normalizeNullableText(parsed.markingCode),
        originTrackingCode: normalizeNullableText(parsed.originTrackingCode),
        targetBankName: normalizeNullableText(parsed.targetBankName),
        targetAccountNumber: normalizeNullableText(parsed.targetAccountNumber),
        targetAccountHolder: normalizeNullableText(parsed.targetAccountHolder),
        requestAttachmentUrl: normalizeNullableText(parsed.requestAttachmentUrl),
        requestAttachmentName: normalizeNullableText(
          parsed.requestAttachmentName
        ),
        debitAccount: resolvedDebit,
        creditAccount: resolvedCredit,
        autoPostToHpp: false,
        status: "pending",
        requestedBy: actor.user.username || "system",
        requestedByName: actor.user.name || actor.user.username || "User",
        isDp: isDpRequest,
      })
      .returning();

    const vendorClean = normalizeNullableText(parsed.vendorName);
    if (isPurchaseCategory(category) && vendorClean && lockedProjects.length > 0) {
      for (const projRow of lockedProjects) {
        if (!projRow.supplierName) {
          await tx
            .update(projects)
            .set({ supplierName: vendorClean, updatedAt: new Date() })
            .where(eq(projects.code, projRow.code));
        }
      }
    }

    const dto = mapApprovalRow(inserted);
    await recordAuditLog(tx, {
      action: "CREATE_APPROVAL",
      entityType: "APPROVAL",
      entityId: dto.id,
      actor: actor.user,
      details: {
        approval: {
          id: dto.id,
          category: dto.category,
          amount: dto.amount,
          projectCode: dto.projectCode,
          isDp: dto.isDp,
          itemCount: dto.itemBreakdowns.length,
        },
      },
      ipAddress,
    });

    return dto;
  });
}

function collectAffectedProjectCodes(approval: ApprovalDTO): string[] {
  const codes = new Set<string>();
  if (approval.projectCode) {
    codes.add(approval.projectCode.trim().toUpperCase());
  }
  for (const b of approval.itemBreakdowns) {
    if (b.selected !== false && b.projectCode) {
      codes.add(b.projectCode.trim().toUpperCase());
    }
  }
  return Array.from(codes).sort();
}

function extractBreakdownAmount(
  approval: ApprovalDTO,
  projectCode: string
): { buyTotal: number; buyUnitPrice: number; vendorName: string | null } {
  const matched = approval.itemBreakdowns.find(
    (b) =>
      b.selected !== false &&
      b.projectCode.trim().toUpperCase() === projectCode.toUpperCase()
  );
  if (matched && matched.buyTotal > 0) {
    return {
      buyTotal: roundPrecision(matched.buyTotal),
      buyUnitPrice: roundPrecision(matched.buyUnitPrice),
      vendorName: matched.vendorName || approval.vendorName,
    };
  }
  return {
    buyTotal: roundPrecision(approval.amount),
    buyUnitPrice: roundPrecision(approval.buyUnitPrice ?? 0),
    vendorName: approval.vendorName,
  };
}

/**
 * Re-synchronizes a project item's procurement (`hasDp`, `dpPaidAmount`, `buyTotal`,
 * `buyUnitPrice`, `supplierName`, `workStatus`, `currentPhase`) and shipping (`shippingCost`)
 * from remaining approved approvals and `5200` journals inside an active transaction.
 */
async function syncProjectProcurementTx(
  tx: DbOrTx,
  projectCode: string,
  approvalDate: string | null,
  approvalAuthorName: string | null,
  company: Awaited<ReturnType<typeof getCompanyProfile>>,
  forceRevertPurchaseIfEmpty = false
): Promise<void> {
  const [projRow] = await tx
    .select()
    .from(projects)
    .where(eq(projects.code, projectCode))
    .for("update");

  if (!projRow) return;

  const parentPoRow = projRow.internalPoCode
    ? (
        await tx
          .select()
          .from(purchaseOrders)
          .where(eq(purchaseOrders.id, projRow.internalPoCode))
          .limit(1)
      )[0] ?? null
    : null;
  const parentPo = parentPoRow ? toPurchaseOrderDTO(parentPoRow) : null;

  const allApprovals = (await tx.select().from(approvals)).map(mapApprovalRow);
  const projectApprovals = allApprovals.filter(
    (a) =>
      (a.projectCode ?? "").toUpperCase() === projectCode ||
      a.itemBreakdowns.some(
        (b) => b.selected !== false && b.projectCode.toUpperCase() === projectCode
      )
  );

  const approvedPurchases = projectApprovals.filter(
    (a) => a.status === "approved" && isPurchaseCategory(a.category)
  );
  const pendingPurchases = projectApprovals.filter(
    (a) => a.status === "pending" && isPurchaseCategory(a.category)
  );
  const allPurchaseApprovals = projectApprovals.filter((a) =>
    isPurchaseCategory(a.category)
  );

  const modalJournals = await tx
    .select({ id: journalTransactions.id })
    .from(journalTransactions)
    .where(
      and(
        eq(journalTransactions.projectCode, projectCode),
        eq(journalTransactions.debitAccount, "1114"),
        eq(journalTransactions.status, "approved")
      )
    );

  const shippingJournals = await tx
    .select({ debit: journalTransactions.debit })
    .from(journalTransactions)
    .where(
      and(
        eq(journalTransactions.projectCode, projectCode),
        eq(journalTransactions.debitAccount, "5200"),
        eq(journalTransactions.status, "approved")
      )
    );

  const nextShippingCost = roundPrecision(
    shippingJournals.reduce((sum, j) => sum + parseNum(j.debit), 0)
  );

  let nextHasDp = Boolean(projRow.hasDp ?? false);
  let nextDpPaidAmount = parseNum(projRow.dpPaidAmount);
  let nextBuyTotal = parseNum(projRow.buyTotal);
  let nextBuyUnitPrice = parseNum(projRow.buyUnitPrice);
  let nextSupplierName = projRow.supplierName;
  let nextPurchaseDate = normalizeDateStr(projRow.purchaseDate);
  let nextPurchasedByName = projRow.purchasedByName;
  let nextWorkStatus = projRow.workStatus;

  const qty = parseNum(projRow.qty) || 1;

  if (approvedPurchases.length > 0) {
    const hasOnlyDp = approvedPurchases.every((a) => a.isDp);
    if (hasOnlyDp) {
      let dpSum = 0;
      let vendor: string | null = null;
      for (const a of approvedPurchases) {
        const info = extractBreakdownAmount(a, projectCode);
        dpSum = roundPrecision(dpSum + info.buyTotal);
        if (info.vendorName) vendor = info.vendorName;
      }
      nextHasDp = true;
      nextDpPaidAmount = dpSum;
      nextBuyTotal = 0;
      nextBuyUnitPrice = 0;
      if (vendor && !nextSupplierName) nextSupplierName = vendor;
      if (!nextPurchaseDate && approvalDate) nextPurchaseDate = approvalDate;
      if (!nextPurchasedByName && approvalAuthorName) {
        nextPurchasedByName = approvalAuthorName;
      }
      if (normalizeOperationalStatus(nextWorkStatus) === "PO_BARU") {
        nextWorkStatus = "SUDAH_DIBELI";
      }
    } else {
      let totalBuy = 0;
      let lastUnitPrice = 0;
      let vendor: string | null = null;
      for (const a of approvedPurchases) {
        const info = extractBreakdownAmount(a, projectCode);
        totalBuy = roundPrecision(totalBuy + info.buyTotal);
        if (info.buyUnitPrice > 0) lastUnitPrice = info.buyUnitPrice;
        if (info.vendorName) vendor = info.vendorName;
      }
      nextHasDp = false;
      nextDpPaidAmount = 0;
      nextBuyTotal = totalBuy;
      nextBuyUnitPrice =
        approvedPurchases.length === 1 && lastUnitPrice > 0
          ? lastUnitPrice
          : qty > 0
            ? roundPrecision(totalBuy / qty)
            : totalBuy;
      if (vendor && !nextSupplierName) nextSupplierName = vendor;
      if (!nextPurchaseDate && approvalDate) nextPurchaseDate = approvalDate;
      if (!nextPurchasedByName && approvalAuthorName) {
        nextPurchasedByName = approvalAuthorName;
      }
      if (normalizeOperationalStatus(nextWorkStatus) === "PO_BARU") {
        nextWorkStatus = "SUDAH_DIBELI";
      }
    }
  } else if (
    modalJournals.length === 0 &&
    (allPurchaseApprovals.length > 0 || forceRevertPurchaseIfEmpty)
  ) {
    nextHasDp = false;
    nextDpPaidAmount = 0;
    nextBuyTotal = 0;
    nextBuyUnitPrice = 0;
    nextPurchaseDate = null;
    nextPurchasedByName = null;
    if (pendingPurchases.length === 0) {
      nextSupplierName = null;
    }
    if (
      !normalizeDateStr(projRow.sentToPlantDate) &&
      !projRow.invoiceNumber &&
      normalizeOperationalStatus(nextWorkStatus) === "SUDAH_DIBELI"
    ) {
      nextWorkStatus = "PO_BARU";
    }
  }

  const nextOpStatus = deriveOperationalStatus(
    {
      ...projRow,
      workStatus: nextWorkStatus,
      hasDp: nextHasDp,
      buyTotal: nextBuyTotal,
      buyUnitPrice: nextBuyUnitPrice,
      supplierName: nextSupplierName,
      purchaseDate: nextPurchaseDate,
      purchasedByName: nextPurchasedByName,
      orderCategory: parentPo?.orderCategory ?? "BARANG",
    },
    parentPo
  );
  const nextPhase = deriveInternalPhase(nextOpStatus, projRow);

  await tx
    .update(projects)
    .set({
      hasDp: nextHasDp,
      dpPaidAmount: toNumeric8(nextDpPaidAmount),
      buyTotal: toNumeric8(nextBuyTotal),
      buyUnitPrice: toNumeric8(nextBuyUnitPrice),
      supplierName: nextSupplierName,
      purchaseDate: nextPurchaseDate,
      purchasedByName: nextPurchasedByName,
      shippingCost: toNumeric8(nextShippingCost),
      workStatus: nextWorkStatus,
      currentPhase: nextPhase,
      updatedAt: new Date(),
    })
    .where(eq(projects.code, projectCode));

  void company;
}

/**
 * Approves or rejects a pending approval request atomically inside `db.transaction()`.
 * Enforces `FOR UPDATE` locking, `409 ALREADY_DECIDED`, Segregation of Duties,
 * closed-period lock (`409 CLOSED_PERIOD`), `autoPostToHpp = false` permanently,
 * and deterministic `APR-<id>` journal posting.
 */
export async function decideApproval(
  id: string,
  input: DecideApprovalInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{
  approval: ApprovalDTO;
  journals: Awaited<ReturnType<typeof upsertDeterministicJournal>>[];
}> {
  if (!hasPermission(actor, "approvals.decide")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'approvals.decide'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(400, "INVALID_ID", "ID pengajuan dana wajib diisi.");
  }

  const parsed = parseOrThrowValidation(decideApprovalSchema, input);
  const company = await getCompanyProfile();

  return db.transaction(async (tx) => {
    const [existingRow] = await tx
      .select()
      .from(approvals)
      .where(eq(approvals.id, cleanId))
      .for("update");

    if (!existingRow) {
      throw new ApiError(
        404,
        "APPROVAL_NOT_FOUND",
        `Pengajuan dana '${cleanId}' tidak ditemukan.`
      );
    }

    const existing = mapApprovalRow(existingRow);
    if (existing.status !== "pending") {
      throw new ApiError(
        409,
        "ALREADY_DECIDED",
        `Pengajuan '${cleanId}' sudah diputuskan (${existing.status.toUpperCase()}) dan tidak dapat diputuskan ulang.`
      );
    }

    if (
      parsed.decision === "approved" &&
      !actor.isSuperOrDev &&
      existing.requestedBy.trim().toLowerCase() ===
        actor.user.username.trim().toLowerCase()
    ) {
      throw new ApiError(
        403,
        "SEGREGATION_OF_DUTIES",
        "Pemisahan tugas (Segregation of Duties): Pengaju tidak diperbolehkan menyetujui pengajuannya sendiri kecuali Superadmin / Developer."
      );
    }

    const txDate = parsed.date ? parseValidIsoDate(parsed.date) : existing.date;
    await assertDateNotInClosedPeriod(existing.date, tx);
    if (txDate !== existing.date) {
      await assertDateNotInClosedPeriod(txDate, tx);
    }

    const reviewedAt = todayIsoDate();
    const finalAmount =
      parsed.amount !== undefined
        ? roundPrecision(parsed.amount)
        : existing.amount;
    const finalProjectCode =
      parsed.projectCode !== undefined
        ? normalizeNullableText(parsed.projectCode)?.toUpperCase() ?? null
        : existing.projectCode;
    const finalReviewNotes =
      parsed.reviewNotes !== undefined
        ? normalizeNullableText(parsed.reviewNotes)
        : existing.reviewNotes;
    const finalProofUrl =
      parsed.transferProofUrl !== undefined
        ? normalizeNullableText(parsed.transferProofUrl)
        : existing.transferProofUrl;
    const finalProofName =
      parsed.transferProofName !== undefined
        ? normalizeNullableText(parsed.transferProofName)
        : existing.transferProofName;

    let finalDebit =
      normalizeNullableText(parsed.debitAccount) ??
      existing.debitAccount ??
      defaultDebitAccountForCategory(existing.category);

    // CRITICAL BUSINESS RULE: autoPostToHpp is PERMANENTLY false.
    // MODAL_BELI / PEMBELIAN_PO_PROJECT MUST ONLY debit 1114, NEVER 5100 HPP.
    if (isPurchaseCategory(existing.category)) {
      if (!finalDebit || finalDebit === "5100") {
        finalDebit = "1114";
      }
      if (finalDebit !== "1114") {
        finalDebit = "1114";
      }
    } else if (isShippingCategory(existing.category)) {
      if (!finalDebit || finalDebit === "1114") {
        finalDebit = "5200";
      }
    }

    const finalCredit =
      normalizeNullableText(parsed.creditAccount) ??
      existing.creditAccount ??
      "1112";

    const postedJournals: Awaited<
      ReturnType<typeof upsertDeterministicJournal>
    >[] = [];

    if (parsed.decision === "approved") {
      const [creditAcc] = await tx
        .select({ code: accounts.code, isHeader: accounts.isHeader })
        .from(accounts)
        .where(eq(accounts.code, finalCredit))
        .limit(1);
      if (!creditAcc || creditAcc.isHeader) {
        throw new ApiError(
          400,
          "INVALID_ACCOUNT",
          `Akun Kredit '${finalCredit}' tidak valid atau merupakan akun header.`
        );
      }

      const validBreakdowns = existing.itemBreakdowns.filter(
        (b) => b.selected !== false && b.projectCode
      );
      const baseTxId = `APR-${existing.id}`;

      if (isShippingCategory(existing.category)) {
        if (validBreakdowns.length > 1) {
          let allocatedSoFar = 0;
          const basePerItem = roundPrecision(finalAmount / validBreakdowns.length);
          for (let idx = 0; idx < validBreakdowns.length; idx++) {
            const b = validBreakdowns[idx]!;
            const isLast = idx === validBreakdowns.length - 1;
            const itemCost =
              b.allocatedShippingCost && b.allocatedShippingCost > 0
                ? roundPrecision(b.allocatedShippingCost)
                : isLast
                  ? roundPrecision(Math.max(0, finalAmount - allocatedSoFar))
                  : basePerItem;
            allocatedSoFar = roundPrecision(allocatedSoFar + itemCost);
            if (itemCost <= 0) continue;

            const j = await upsertDeterministicJournal(
              `${baseTxId}-${idx + 1}`,
              {
                voucherNo: `${baseTxId}-${idx + 1}`,
                date: txDate,
                description: `${existing.title} — [${b.projectCode}] ${b.itemName}`,
                debitAccount: finalDebit,
                creditAccount: finalCredit,
                amount: itemCost,
                projectCode: b.projectCode,
                status: "approved",
                approvedBy: actor.user.username,
                approvalRequestId: existing.id,
                receiptUrl: finalProofUrl,
                receiptName: finalProofName,
              },
              actor,
              tx,
              ipAddress
            );
            postedJournals.push(j);
          }
        } else {
          const singleProjectCode =
            validBreakdowns[0]?.projectCode || finalProjectCode;
          const j = await upsertDeterministicJournal(
            baseTxId,
            {
              voucherNo: baseTxId,
              date: txDate,
              description: existing.title,
              debitAccount: finalDebit,
              creditAccount: finalCredit,
              amount: finalAmount,
              projectCode: singleProjectCode,
              status: "approved",
              approvedBy: actor.user.username,
              approvalRequestId: existing.id,
              receiptUrl: finalProofUrl,
              receiptName: finalProofName,
            },
            actor,
            tx,
            ipAddress
          );
          postedJournals.push(j);
        }
      } else {
        const purchaseBreakdowns = validBreakdowns.filter((b) => b.buyTotal > 0);
        if (purchaseBreakdowns.length > 1) {
          for (let idx = 0; idx < purchaseBreakdowns.length; idx++) {
            const b = purchaseBreakdowns[idx]!;
            const txId = `${baseTxId}-${idx + 1}`;
            const j = await upsertDeterministicJournal(
              txId,
              {
                voucherNo: txId,
                date: txDate,
                description: `${existing.title} — [${b.projectCode}] ${b.itemName}`,
                debitAccount: finalDebit,
                creditAccount: finalCredit,
                amount: b.buyTotal,
                projectCode: b.projectCode,
                status: "approved",
                approvedBy: actor.user.username,
                approvalRequestId: existing.id,
                receiptUrl: finalProofUrl,
                receiptName: finalProofName,
              },
              actor,
              tx,
              ipAddress
            );
            postedJournals.push(j);
          }
        } else {
          const singleProjectCode =
            purchaseBreakdowns[0]?.projectCode || finalProjectCode;
          const j = await upsertDeterministicJournal(
            baseTxId,
            {
              voucherNo: baseTxId,
              date: txDate,
              description: existing.title,
              debitAccount: finalDebit,
              creditAccount: finalCredit,
              amount: finalAmount,
              projectCode: singleProjectCode,
              status: "approved",
              approvedBy: actor.user.username,
              approvalRequestId: existing.id,
              receiptUrl: finalProofUrl,
              receiptName: finalProofName,
            },
            actor,
            tx,
            ipAddress
          );
          postedJournals.push(j);
        }
      }
    }

    const primaryJournalTxId = postedJournals[0]?.id ?? null;

    const [updatedRow] = await tx
      .update(approvals)
      .set({
        status: parsed.decision,
        debitAccount: finalDebit,
        creditAccount: finalCredit,
        amount: toNumeric8(finalAmount),
        projectCode: finalProjectCode,
        autoPostToHpp: false,
        reviewedBy: actor.user.username,
        reviewedByName: actor.user.name || actor.user.username,
        reviewedAt,
        reviewNotes: finalReviewNotes,
        transferProofUrl: finalProofUrl,
        transferProofName: finalProofName,
        journalTxId: primaryJournalTxId,
      })
      .where(eq(approvals.id, cleanId))
      .returning();

    const updatedDto = mapApprovalRow(updatedRow);
    const affectedCodes = collectAffectedProjectCodes(updatedDto);

    if (parsed.decision === "approved") {
      if (isShippingCategory(updatedDto.category)) {
        const stage = updatedDto.shippingStage ?? "OUTBOUND_PLANT";
        for (const code of affectedCodes) {
          const [proj] = await tx
            .select()
            .from(projects)
            .where(eq(projects.code, code))
            .for("update");
          if (!proj) continue;

          const shippingUpdate: Partial<typeof projects.$inferInsert> = {
            updatedAt: new Date(),
          };
          if (stage === "OUTBOUND_PLANT") {
            if (!proj.invoiceNumber && proj.disbursementStatus !== "CAIR") {
              shippingUpdate.sentToPlantDate =
                proj.sentToPlantDate ?? txDate;
              shippingUpdate.workStatus = "KIRIM_PLANT";
              shippingUpdate.currentPhase = 3;
            }
            if (updatedDto.shippingCourier) {
              shippingUpdate.shippingCourier = updatedDto.shippingCourier;
            }
            if (updatedDto.trackingNumber) {
              shippingUpdate.trackingNumber = updatedDto.trackingNumber;
            }
          } else if (stage === "INBOUND_KANTOR") {
            shippingUpdate.arrivedAtOfficeDate =
              proj.arrivedAtOfficeDate ?? txDate;
          }

          await tx
            .update(projects)
            .set(shippingUpdate)
            .where(eq(projects.code, code));

          await syncProjectProcurementTx(
            tx,
            code,
            txDate,
            updatedDto.requestedByName ?? updatedDto.requestedBy,
            company
          );
        }
      } else if (isPurchaseCategory(updatedDto.category)) {
        for (const code of affectedCodes) {
          await syncProjectProcurementTx(
            tx,
            code,
            txDate,
            updatedDto.requestedByName ?? updatedDto.requestedBy,
            company
          );
        }
      }
    } else if (
      parsed.decision === "rejected" &&
      isPurchaseCategory(updatedDto.category)
    ) {
      for (const code of affectedCodes) {
        await syncProjectProcurementTx(tx, code, null, null, company);
      }
    }

    await recordAuditLog(tx, {
      action:
        parsed.decision === "approved"
          ? "APPROVE_APPROVAL"
          : "REJECT_APPROVAL",
      entityType: "APPROVAL",
      entityId: updatedDto.id,
      actor: actor.user,
      details: {
        decision: parsed.decision,
        debitAccount: finalDebit,
        creditAccount: finalCredit,
        amount: finalAmount,
        autoPostToHpp: false,
        journalTxIds: postedJournals.map((j) => j.id),
      },
      ipAddress,
    });

    return {
      approval: updatedDto,
      journals: postedJournals,
    };
  });
}

/**
 * Permanently deletes an approval request and any linked `APR-*` journal entries inside a
 * transaction. Requires `approvals.delete` and enforces closed-period locking.
 */
export async function deleteApproval(
  id: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{ deletedId: string; deletedJournalIds: string[] }> {
  if (!hasPermission(actor, "approvals.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'approvals.delete'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(400, "INVALID_ID", "ID pengajuan dana wajib diisi.");
  }

  const company = await getCompanyProfile();

  return db.transaction(async (tx) => {
    const [existingRow] = await tx
      .select()
      .from(approvals)
      .where(eq(approvals.id, cleanId))
      .for("update");

    if (!existingRow) {
      throw new ApiError(
        404,
        "APPROVAL_NOT_FOUND",
        `Pengajuan dana '${cleanId}' tidak ditemukan.`
      );
    }

    const dto = mapApprovalRow(existingRow);
    await assertDateNotInClosedPeriod(dto.date, tx);

    const affectedCodes = collectAffectedProjectCodes(dto);
    if (
      isPurchaseCategory(dto.category) &&
      dto.status === "approved" &&
      affectedCodes.length > 0
    ) {
      const affectedProjects = await tx
        .select()
        .from(projects)
        .where(inArray(projects.code, affectedCodes));
      for (const proj of affectedProjects) {
        if ((proj.disbursementStatus ?? "").trim().toUpperCase() === "CAIR") {
          throw new ApiError(
            409,
            "ALREADY_DISBURSED",
            `Gagal menghapus pengajuan. Proyek [${proj.code}] sudah berstatus CAIR.`
          );
        }
      }
    }

    const linkedConditions = [
      eq(journalTransactions.approvalRequestId, dto.id),
      eq(journalTransactions.id, `APR-${dto.id}`),
      like(journalTransactions.id, `APR-${dto.id}-%`),
    ];
    if (dto.journalTxId) {
      linkedConditions.push(eq(journalTransactions.id, dto.journalTxId));
    }

    const linkedJournals = await tx
      .select()
      .from(journalTransactions)
      .where(or(...linkedConditions));

    for (const j of linkedJournals) {
      await assertDateNotInClosedPeriod(String(j.date).slice(0, 10), tx);
    }

    const deletedJournalIds = linkedJournals.map((j) => j.id);
    if (deletedJournalIds.length > 0) {
      await tx
        .delete(journalTransactions)
        .where(inArray(journalTransactions.id, deletedJournalIds));
    }

    await tx.delete(approvals).where(eq(approvals.id, dto.id));

    const revertPurchase = isPurchaseCategory(dto.category);
    for (const code of affectedCodes) {
      await syncProjectProcurementTx(
        tx,
        code,
        null,
        null,
        company,
        revertPurchase
      );
    }

    await recordAuditLog(tx, {
      action: "DELETE_APPROVAL",
      entityType: "APPROVAL",
      entityId: dto.id,
      actor: actor.user,
      details: {
        deletedApproval: {
          id: dto.id,
          title: dto.title,
          amount: dto.amount,
          category: dto.category,
          status: dto.status,
        },
        deletedJournalIds,
      },
      ipAddress,
    });

    return {
      deletedId: dto.id,
      deletedJournalIds,
    };
  });
}
