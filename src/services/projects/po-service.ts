import { asc, desc, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  approvals,
  disbursements,
  documents,
  journalTransactions,
  projects,
  purchaseOrders,
} from "@/db/schema";
import {
  calculatePlatformFee,
  calculatePoTax,
  extractNilaiBarangFromContract,
  roundPrecision,
  TAX_RATES,
} from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { type DbExecutor, recordAuditLog } from "@/services/admin/audit-service";
import {
  type CompanyProfileDTO,
  getCompanyProfile,
} from "@/services/admin/company-service";
import {
  computeProjectMargins,
  prorateLumpsumBuyCost,
} from "@/services/projects/proration-service";
import {
  deriveInternalPhase,
  deriveOperationalStatus,
  derivePoStatusSummary,
  normalizeOperationalStatus,
  OPERATIONAL_STATUS_LABELS,
  type OperationalStatus,
  type PoAggregateStatusKey,
} from "@/services/projects/status-service";

export const ORDER_CATEGORIES = ["BARANG", "JASA"] as const;
export type OrderCategory = (typeof ORDER_CATEGORIES)[number];

export interface PurchaseOrderDTO {
  id: string;
  poNumber: string;
  vsoNumber: string | null;
  clientName: string;
  plant: string;
  poDate: string | null;
  dueDate: string | null;
  orderCategory: OrderCategory;
  isPadi: boolean;
  hasPpn: boolean;
  notes: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  taxInvoiceNumber: string | null;
  taxInvoiceDate: string | null;
  bastNumber: string | null;
  bastDate: string | null;
  disbursementStatus: string;
  paymentDate: string | null;
  disbursementBank: string | null;
  disbursementRef: string | null;
  poFileUrl: string | null;
  poFileName: string | null;
  invoiceFileUrl: string | null;
  invoiceFileName: string | null;
  taxInvoiceFileUrl: string | null;
  taxInvoiceFileName: string | null;
  bastFileUrl: string | null;
  bastFileName: string | null;
  dppAmount: number;
  ppnAmount: number;
  pphAmount: number;
  contractValue: number;
  padiFeeEstimate: number;
  padiNetEstimate: number;
  bankReceived: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ProjectItemDTO {
  code: string;
  internalPoCode: string | null;
  parentGroupId: string | null;
  poItemIndex: number;
  poItemTotal: number;
  poStatusType: string;
  currentPhase: number;
  workStatus: string;
  operationalStatus: OperationalStatus;
  statusLabel: string;
  month: string | null;
  poNumber: string | null;
  name: string;
  clientType: string;
  clientName: string;
  orderCategory: OrderCategory;
  poDate: string | null;
  dueDate: string | null;
  plant: string | null;
  mmNumber: string | null;
  vsoNumber: string | null;
  picId: string | null;
  picName: string | null;
  picPhone: string | null;
  qty: number;
  unit: string;
  poUnitPrice: number;
  poTotalBeforeTax: number;
  dppAmount: number;
  ppnAmount: number;
  contractValue: number;
  isPadi: boolean;
  hasPpn: boolean;
  hasPph: boolean;
  pphAmount: number;
  padiFeeEstimate: number;
  padiNetEstimate: number;
  bankReceived: number;
  buyUnitPrice: number;
  buyTotal: number;
  supplierName: string | null;
  purchaseDate: string | null;
  purchasedByName: string | null;
  arrivedAtOfficeDate: string | null;
  sentToPlantDate: string | null;
  shippingCourier: string | null;
  trackingNumber: string | null;
  purchaseOrigin: "LOKAL" | "IMPOR";
  originTrackingCode: string | null;
  markingCode: string | null;
  shippingCost: number;
  isFreeShipping: boolean;
  plantReceiveStatus: string;
  plantReceiveDate: string | null;
  invoiceNumber: string | null;
  fakturPajakNumber: string | null;
  taxInvoiceNumber: string | null;
  invoiceDate: string | null;
  disbursementStatus: string;
  paidDate: string | null;
  disbursementId: string | null;
  hasDp: boolean;
  dpPaidAmount: number;
  isLegacyInvoice: boolean;
  legacyStatus: string | null;
  invoiceFileUrl: string | null;
  invoiceFileName: string | null;
  fakturFileUrl: string | null;
  fakturFileName: string | null;
  bastNumber: string | null;
  bastDate: string | null;
  bastFileUrl: string | null;
  bastFileName: string | null;
  sjFileUrl: string | null;
  sjFileName: string | null;
  grossMargin: number;
  netMargin: number;
  netMarginPercent: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PurchaseOrderAggregateDTO {
  itemCount: number;
  nilaiBarang: number;
  dppAmount: number;
  ppnAmount: number;
  pphAmount: number;
  contractValue: number;
  platformFee: number;
  netEstimate: number;
  buyTotal: number;
  shippingCost: number;
  grossMargin: number;
  netMargin: number;
  netMarginPercent: number;
  status: PoAggregateStatusKey;
  statusLabel: string;
  statusSubLabel: string;
  boughtCount: number;
  shippedCount: number;
  cancelledCount: number;
  isReadyToInvoice: boolean;
  isInvoiced: boolean;
  isCair: boolean;
  isCancelled: boolean;
}

export interface PurchaseOrderWithItemsDTO {
  po: PurchaseOrderDTO;
  items: ProjectItemDTO[];
  aggregate: PurchaseOrderAggregateDTO;
}

export interface ListPurchaseOrdersFilters {
  search?: string;
  plant?: string;
  status?: string;
  orderCategory?: string;
  clientType?: string;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const optionalDateSchema = z
  .preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z
      .string()
      .trim()
      .refine((v) => ISO_DATE_REGEX.test(v), {
        message: "Format tanggal harus YYYY-MM-DD.",
      })
      .nullable()
      .optional()
  );

export const safeDocumentUrlSchema = z
  .string()
  .trim()
  .max(8_000_000, "Ukuran URL/berkas dokumen terlalu besar.")
  .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: true }), {
    message:
      "URL atau data URI dokumen tidak valid. Hanya path relatif '/', http(s), atau data URI gambar/PDF base64 yang diizinkan.",
  })
  .nullable()
  .optional();

const orderCategorySchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(ORDER_CATEGORIES, {
    errorMap: () => ({
      message: "Kategori order harus BARANG atau JASA.",
    }),
  })
);

export const poHeaderInputSchema = z.object({
  id: z.string().trim().max(80).optional(),
  poNumber: z
    .string({ required_error: "Nomor PO Klien wajib diisi." })
    .trim()
    .min(1, "Nomor PO Klien wajib diisi.")
    .max(120, "Nomor PO maksimal 120 karakter."),
  vsoNumber: z.string().trim().max(120).nullable().optional(),
  clientName: z
    .string({ required_error: "Nama klien wajib diisi." })
    .trim()
    .min(1, "Nama klien wajib diisi.")
    .max(200),
  clientType: z.string().trim().max(40).optional(),
  plant: z.string().trim().max(120).optional().default(""),
  poDate: optionalDateSchema,
  dueDate: optionalDateSchema,
  orderCategory: orderCategorySchema.optional().default("BARANG"),
  isPadi: z.boolean().optional().default(true),
  hasPpn: z.boolean().optional().default(true),
  notes: z.string().trim().max(2000).nullable().optional(),
  poFileUrl: safeDocumentUrlSchema,
  poFileName: z.string().trim().max(255).nullable().optional(),
});

export const poLineItemInputSchema = z.object({
  code: z.string().trim().max(60).optional(),
  name: z
    .string({ required_error: "Nama barang/jasa wajib diisi." })
    .trim()
    .min(1, "Nama barang/jasa wajib diisi.")
    .max(500),
  mmNumber: z.string().trim().max(120).nullable().optional(),
  qty: z
    .number({ invalid_type_error: "Quantity harus berupa angka." })
    .finite()
    .positive("Quantity harus lebih dari 0.")
    .default(1),
  unit: z.string().trim().min(1).max(30).optional().default("EA"),
  poUnitPrice: z
    .number({ invalid_type_error: "Harga satuan PO harus berupa angka." })
    .finite()
    .min(0, "Harga satuan PO tidak boleh negatif.")
    .default(0),
  buyUnitPrice: z
    .number({ invalid_type_error: "Harga beli satuan harus berupa angka." })
    .finite()
    .min(0, "Harga beli satuan tidak boleh negatif.")
    .optional(),
  buyTotal: z
    .number({ invalid_type_error: "Total modal beli harus berupa angka." })
    .finite()
    .min(0, "Total modal beli tidak boleh negatif.")
    .optional(),
  supplierName: z.string().trim().max(200).nullable().optional(),
  shippingCost: z.number().finite().min(0).optional(),
  isFreeShipping: z.boolean().optional(),
  isLegacyInvoice: z.boolean().optional(),
  legacyStatus: z.string().trim().max(50).nullable().optional(),
});

export const upsertPurchaseOrderWithItemsSchema = z
  .object({
    isEditMode: z.boolean().optional().default(false),
    po: poHeaderInputSchema,
    items: z
      .array(poLineItemInputSchema)
      .min(1, "Minimal harus ada 1 baris item barang/jasa dalam PO."),
    lumpsumBuyCost: z.number().finite().min(0).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.po.poDate && data.po.dueDate && data.po.dueDate < data.po.poDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["po", "dueDate"],
        message:
          "Tanggal jatuh tempo tidak boleh lebih awal dari tanggal terbit PO.",
      });
    }
    const seenCodes = new Set<string>();
    data.items.forEach((item, idx) => {
      const normalized = item.code?.trim().toUpperCase();
      if (normalized) {
        if (seenCodes.has(normalized)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["items", idx, "code"],
            message: `Kode proyek '${normalized}' duplikat dalam form PO ini.`,
          });
        }
        seenCodes.add(normalized);
      }
    });
  });

export const updatePoMetadataSchema = z.object({
  poNumber: z.string().trim().min(1).max(120).optional(),
  vsoNumber: z.string().trim().max(120).nullable().optional(),
  clientName: z.string().trim().min(1).max(200).optional(),
  plant: z.string().trim().max(120).optional(),
  poDate: optionalDateSchema,
  dueDate: optionalDateSchema,
  orderCategory: orderCategorySchema.optional(),
  isPadi: z.boolean().optional(),
  hasPpn: z.boolean().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  invoiceNumber: z.string().trim().max(120).nullable().optional(),
  invoiceDate: optionalDateSchema,
  taxInvoiceNumber: z.string().trim().max(120).nullable().optional(),
  taxInvoiceDate: optionalDateSchema,
  bastNumber: z.string().trim().max(120).nullable().optional(),
  bastDate: optionalDateSchema,
  poFileUrl: safeDocumentUrlSchema,
  poFileName: z.string().trim().max(255).nullable().optional(),
  invoiceFileUrl: safeDocumentUrlSchema,
  invoiceFileName: z.string().trim().max(255).nullable().optional(),
  taxInvoiceFileUrl: safeDocumentUrlSchema,
  taxInvoiceFileName: z.string().trim().max(255).nullable().optional(),
  bastFileUrl: safeDocumentUrlSchema,
  bastFileName: z.string().trim().max(255).nullable().optional(),
  workStatus: z.string().trim().max(40).optional(),
  disbursementStatus: z.string().trim().max(40).optional(),
});

export type UpsertPurchaseOrderWithItemsInput = z.input<
  typeof upsertPurchaseOrderWithItemsSchema
>;
export type UpdatePoMetadataInput = z.input<typeof updatePoMetadataSchema>;

export function parseNum(val: string | number | null | undefined): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function toNumeric8(val: number): string {
  return roundPrecision(val).toFixed(8);
}

export function normalizeNullableText(
  raw: string | null | undefined
): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  return trimmed === "" ? null : trimmed;
}

export function normalizeDateStr(
  raw: string | Date | null | undefined
): string | null {
  if (!raw) return null;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  const trimmed = String(raw).trim();
  return trimmed === "" ? null : trimmed.slice(0, 10);
}

export function toPurchaseOrderDTO(
  row: typeof purchaseOrders.$inferSelect
): PurchaseOrderDTO {
  const orderCategory: OrderCategory =
    row.orderCategory?.trim().toUpperCase() === "JASA" ? "JASA" : "BARANG";
  return {
    id: row.id,
    poNumber: row.poNumber,
    vsoNumber: row.vsoNumber ?? null,
    clientName: row.clientName,
    plant: row.plant,
    poDate: normalizeDateStr(row.poDate),
    dueDate: normalizeDateStr(row.dueDate),
    orderCategory,
    isPadi: Boolean(row.isPadi ?? true),
    hasPpn: Boolean(row.hasPpn ?? true),
    notes: row.notes ?? null,
    invoiceNumber: row.invoiceNumber ?? null,
    invoiceDate: normalizeDateStr(row.invoiceDate),
    taxInvoiceNumber: row.taxInvoiceNumber ?? null,
    taxInvoiceDate: normalizeDateStr(row.taxInvoiceDate),
    bastNumber: row.bastNumber ?? null,
    bastDate: normalizeDateStr(row.bastDate),
    disbursementStatus: row.disbursementStatus || "BELUM CAIR",
    paymentDate: normalizeDateStr(row.paymentDate),
    disbursementBank: row.disbursementBank ?? null,
    disbursementRef: row.disbursementRef ?? null,
    poFileUrl: row.poFileUrl ?? null,
    poFileName: row.poFileName ?? null,
    invoiceFileUrl: row.invoiceFileUrl ?? null,
    invoiceFileName: row.invoiceFileName ?? null,
    taxInvoiceFileUrl: row.taxInvoiceFileUrl ?? null,
    taxInvoiceFileName: row.taxInvoiceFileName ?? null,
    bastFileUrl: row.bastFileUrl ?? null,
    bastFileName: row.bastFileName ?? null,
    dppAmount: parseNum(row.dppAmount),
    ppnAmount: parseNum(row.ppnAmount),
    pphAmount: parseNum(row.pphAmount),
    contractValue: parseNum(row.contractValue),
    padiFeeEstimate: parseNum(row.padiFeeEstimate),
    padiNetEstimate: parseNum(row.padiNetEstimate),
    bankReceived: parseNum(row.bankReceived),
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export function toProjectItemDTO(
  row: typeof projects.$inferSelect,
  parentPo: PurchaseOrderDTO | null,
  company: CompanyProfileDTO
): ProjectItemDTO {
  const orderCategory: OrderCategory = parentPo
    ? parentPo.orderCategory
    : row.hasPph || parseNum(row.pphAmount) > 0
      ? "JASA"
      : "BARANG";

  const operationalStatus = deriveOperationalStatus(
    {
      ...row,
      orderCategory,
    },
    parentPo
  );

  const qty = parseNum(row.qty) || 1;
  const poUnitPrice = parseNum(row.poUnitPrice);
  const storedBeforeTax = parseNum(row.poTotalBeforeTax);
  const contractVal = parseNum(row.contractValue);
  const hasPpn = Boolean(row.hasPpn ?? true);
  const isPadi = Boolean(row.isPadi ?? false);
  const poTotalBeforeTax =
    storedBeforeTax > 0
      ? storedBeforeTax
      : poUnitPrice > 0
        ? roundPrecision(qty * poUnitPrice)
        : extractNilaiBarangFromContract(contractVal, hasPpn);

  const buyUnitPrice = parseNum(row.buyUnitPrice);
  const storedBuyTotal = parseNum(row.buyTotal);
  const buyTotal =
    storedBuyTotal > 0
      ? storedBuyTotal
      : buyUnitPrice > 0
        ? roundPrecision(qty * buyUnitPrice)
        : 0;

  const isFreeShipping = Boolean(row.isFreeShipping ?? false);
  const shippingCost = isFreeShipping ? 0 : parseNum(row.shippingCost);
  const pphAmount = parseNum(row.pphAmount);
  const storedFee = parseNum(row.padiFeeEstimate);
  const platformFee =
    company.platformFeeEnabled && isPadi
      ? poTotalBeforeTax > 0
        ? calculatePlatformFee(poTotalBeforeTax, true, company.platformFeeRate)
        : storedFee
      : 0;

  const margins = computeProjectMargins({
    poTotalBeforeTax,
    buyTotal,
    shippingCost,
    platformFee,
    pphAmount,
  });

  return {
    code: row.code,
    internalPoCode: row.internalPoCode ?? null,
    parentGroupId: row.parentGroupId ?? null,
    poItemIndex: row.poItemIndex ?? 1,
    poItemTotal: row.poItemTotal ?? 1,
    poStatusType: row.poStatusType || "HAS_PO",
    currentPhase: row.currentPhase ?? 1,
    workStatus: row.workStatus || "PO_BARU",
    operationalStatus,
    statusLabel: OPERATIONAL_STATUS_LABELS[operationalStatus],
    month: row.month ?? null,
    poNumber: row.poNumber ?? null,
    name: row.name,
    clientType: row.clientType || "SBI",
    clientName: row.clientName,
    orderCategory,
    poDate: normalizeDateStr(row.poDate),
    dueDate: normalizeDateStr(row.dueDate),
    plant: row.plant ?? null,
    mmNumber: row.mmNumber ?? null,
    vsoNumber: row.vsoNumber ?? null,
    picId: row.picId ?? null,
    picName: row.picName ?? null,
    picPhone: row.picPhone ?? null,
    qty,
    unit: row.unit || "EA",
    poUnitPrice,
    poTotalBeforeTax,
    dppAmount: parseNum(row.dppAmount),
    ppnAmount: parseNum(row.ppnAmount),
    contractValue: contractVal,
    isPadi,
    hasPpn,
    hasPph: Boolean(row.hasPph ?? false),
    pphAmount,
    padiFeeEstimate: platformFee,
    padiNetEstimate: parseNum(row.padiNetEstimate),
    bankReceived: parseNum(row.bankReceived),
    buyUnitPrice,
    buyTotal,
    supplierName: row.supplierName ?? null,
    purchaseDate: normalizeDateStr(row.purchaseDate),
    purchasedByName: row.purchasedByName ?? null,
    arrivedAtOfficeDate: normalizeDateStr(row.arrivedAtOfficeDate),
    sentToPlantDate: normalizeDateStr(row.sentToPlantDate),
    shippingCourier: row.shippingCourier ?? null,
    trackingNumber: row.trackingNumber ?? null,
    purchaseOrigin:
      (row.purchaseOrigin || "LOKAL").trim().toUpperCase() === "IMPOR"
        ? "IMPOR"
        : "LOKAL",
    originTrackingCode: row.originTrackingCode ?? null,
    markingCode: row.markingCode ?? null,
    shippingCost,
    isFreeShipping,
    plantReceiveStatus: row.plantReceiveStatus || "BELUM",
    plantReceiveDate: normalizeDateStr(row.plantReceiveDate),
    invoiceNumber: row.invoiceNumber ?? null,
    fakturPajakNumber: row.fakturPajakNumber ?? null,
    taxInvoiceNumber: row.taxInvoiceNumber ?? null,
    invoiceDate: normalizeDateStr(row.invoiceDate),
    disbursementStatus: row.disbursementStatus || "BELUM CAIR",
    paidDate: normalizeDateStr(row.paidDate),
    disbursementId: row.disbursementId ?? null,
    hasDp: Boolean(row.hasDp ?? false),
    dpPaidAmount: parseNum(row.dpPaidAmount),
    isLegacyInvoice: Boolean(row.isLegacyInvoice ?? false),
    legacyStatus: row.legacyStatus ?? null,
    invoiceFileUrl: row.invoiceFileUrl ?? null,
    invoiceFileName: row.invoiceFileName ?? null,
    fakturFileUrl: row.fakturFileUrl ?? null,
    fakturFileName: row.fakturFileName ?? null,
    bastNumber: row.bastNumber ?? null,
    bastDate: normalizeDateStr(row.bastDate),
    bastFileUrl: row.bastFileUrl ?? null,
    bastFileName: row.bastFileName ?? null,
    sjFileUrl: row.sjFileUrl ?? null,
    sjFileName: row.sjFileName ?? null,
    grossMargin: margins.grossMargin,
    netMargin: margins.netMargin,
    netMarginPercent: margins.netMarginPercent,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export function buildPoAggregate(
  po: PurchaseOrderDTO,
  items: readonly ProjectItemDTO[],
  company: CompanyProfileDTO
): PurchaseOrderAggregateDTO {
  const statusSummary = derivePoStatusSummary(po, items);
  const activeItems = statusSummary.isCancelled
    ? items
    : items.filter((it) => it.operationalStatus !== "DIBATALKAN");

  const nilaiBarang = roundPrecision(
    activeItems.reduce((sum, it) => sum + it.poTotalBeforeTax, 0)
  );
  const buyTotal = roundPrecision(
    activeItems.reduce((sum, it) => sum + it.buyTotal, 0)
  );
  const shippingCost = roundPrecision(
    activeItems.reduce(
      (sum, it) => sum + (it.isFreeShipping ? 0 : it.shippingCost),
      0
    )
  );

  const tax =
    nilaiBarang > 0
      ? calculatePoTax(nilaiBarang, po.hasPpn)
      : {
          dpp: po.dppAmount,
          ppn: po.ppnAmount,
          contractValue: po.contractValue,
        };

  const platformFee =
    nilaiBarang > 0
      ? calculatePlatformFee(
          nilaiBarang,
          company.platformFeeEnabled && po.isPadi,
          company.platformFeeRate
        )
      : po.padiFeeEstimate;

  const pphFromItems = roundPrecision(
    activeItems.reduce((sum, it) => sum + it.pphAmount, 0)
  );
  const pphAmount =
    pphFromItems > 0
      ? pphFromItems
      : po.orderCategory === "JASA" && nilaiBarang > 0
        ? Math.round(nilaiBarang * TAX_RATES.PPH23_SERVICE_RATE)
        : po.pphAmount;

  const netEstimate = roundPrecision(
    tax.contractValue - platformFee - pphAmount
  );

  const margins = computeProjectMargins({
    poTotalBeforeTax: nilaiBarang,
    buyTotal,
    shippingCost,
    platformFee,
    pphAmount,
  });

  return {
    itemCount: items.length,
    nilaiBarang,
    dppAmount: tax.dpp,
    ppnAmount: tax.ppn,
    pphAmount,
    contractValue: tax.contractValue,
    platformFee,
    netEstimate,
    buyTotal,
    shippingCost,
    grossMargin: margins.grossMargin,
    netMargin: margins.netMargin,
    netMarginPercent: margins.netMarginPercent,
    status: statusSummary.key,
    statusLabel: statusSummary.label,
    statusSubLabel: statusSummary.subLabel,
    boughtCount: statusSummary.boughtCount,
    shippedCount: statusSummary.shippedCount,
    cancelledCount: statusSummary.cancelledCount,
    isReadyToInvoice: statusSummary.isReadyToInvoice,
    isInvoiced: statusSummary.isInvoiced,
    isCair: statusSummary.isCair,
    isCancelled: statusSummary.isCancelled,
  };
}

/**
 * Re-indexes `poItemIndex`/`poItemTotal` and recalculates PO-level tax, contract value,
 * and configurable platform fee from all child items inside an active transaction.
 */
export async function syncPoItemsAndAggregatesTx(
  tx: DbExecutor,
  poId: string,
  company: CompanyProfileDTO
): Promise<PurchaseOrderDTO> {
  const [poRow] = await tx
    .select()
    .from(purchaseOrders)
    .where(eq(purchaseOrders.id, poId))
    .limit(1);

  if (!poRow) {
    throw new ApiError(404, "NOT_FOUND", `PO '${poId}' tidak ditemukan.`);
  }

  const children = await tx
    .select()
    .from(projects)
    .where(eq(projects.internalPoCode, poId))
    .orderBy(asc(projects.poItemIndex), asc(projects.code));

  const totalCount = children.length;
  for (let i = 0; i < children.length; i++) {
    const child = children[i]!;
    if (child.poItemIndex !== i + 1 || child.poItemTotal !== totalCount) {
      await tx
        .update(projects)
        .set({
          poItemIndex: i + 1,
          poItemTotal: totalCount,
          updatedAt: new Date(),
        })
        .where(eq(projects.code, child.code));
    }
  }

  const activeChildren = children.filter(
    (c) => normalizeOperationalStatus(c.workStatus) !== "DIBATALKAN"
  );
  const basisChildren = activeChildren.length > 0 ? activeChildren : children;

  const nilaiBarang = roundPrecision(
    basisChildren.reduce((sum, c) => {
      const stored = parseNum(c.poTotalBeforeTax);
      if (stored > 0) return sum + stored;
      const qty = parseNum(c.qty) || 1;
      const unitPrice = parseNum(c.poUnitPrice);
      return sum + roundPrecision(qty * unitPrice);
    }, 0)
  );

  const hasPpn = Boolean(poRow.hasPpn ?? true);
  const isPadi = Boolean(poRow.isPadi ?? true);
  const orderCategory: OrderCategory =
    poRow.orderCategory?.trim().toUpperCase() === "JASA" ? "JASA" : "BARANG";

  const tax = calculatePoTax(nilaiBarang, hasPpn);
  const platformFee = calculatePlatformFee(
    nilaiBarang,
    company.platformFeeEnabled && isPadi,
    company.platformFeeRate
  );
  const pphFromItems = roundPrecision(
    basisChildren.reduce((sum, c) => sum + parseNum(c.pphAmount), 0)
  );
  const pphAmount =
    pphFromItems > 0
      ? pphFromItems
      : orderCategory === "JASA"
        ? Math.round(nilaiBarang * TAX_RATES.PPH23_SERVICE_RATE)
        : 0;
  const netEstimate = roundPrecision(
    tax.contractValue - platformFee - pphAmount
  );

  const [updatedPo] = await tx
    .update(purchaseOrders)
    .set({
      dppAmount: toNumeric8(tax.dpp),
      ppnAmount: toNumeric8(tax.ppn),
      pphAmount: toNumeric8(pphAmount),
      contractValue: toNumeric8(tax.contractValue),
      padiFeeEstimate: toNumeric8(platformFee),
      padiNetEstimate: toNumeric8(netEstimate),
      updatedAt: new Date(),
    })
    .where(eq(purchaseOrders.id, poId))
    .returning();

  return toPurchaseOrderDTO(updatedPo!);
}

async function generateNextPoIdTx(tx: DbExecutor): Promise<string> {
  const rows = await tx.select({ id: purchaseOrders.id }).from(purchaseOrders);
  let maxNum = 0;
  for (const row of rows) {
    const match = row.id.match(/^PO-(\d+)$/i);
    if (match) {
      const n = parseInt(match[1]!, 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PO-${maxNum + 1}`;
}

async function getNextProjectCodeStartTx(tx: DbExecutor): Promise<number> {
  const rows = await tx.select({ code: projects.code }).from(projects);
  let maxNum = 0;
  for (const row of rows) {
    const match = row.code.match(/^A(\d+)$/i);
    if (match) {
      const n = parseInt(match[1]!, 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return maxNum + 1;
}

function extractPoNumericSuffix(id: string): number {
  const match = id.match(/^PO-(\d+)$/i);
  return match ? parseInt(match[1]!, 10) : 0;
}

/**
 * Lists all Purchase Orders with their child items and PO-level financial/operational aggregates.
 */
export async function listPurchaseOrdersWithItems(
  filters?: ListPurchaseOrdersFilters
): Promise<PurchaseOrderWithItemsDTO[]> {
  const [poRows, projectRows, company] = await Promise.all([
    db.select().from(purchaseOrders).orderBy(desc(purchaseOrders.createdAt)),
    db
      .select()
      .from(projects)
      .orderBy(asc(projects.poItemIndex), asc(projects.code)),
    getCompanyProfile(),
  ]);

  const poById = new Map<string, PurchaseOrderDTO>();
  const poByNumber = new Map<string, PurchaseOrderDTO>();
  for (const row of poRows) {
    const dto = toPurchaseOrderDTO(row);
    poById.set(dto.id, dto);
    if (dto.poNumber.trim()) {
      poByNumber.set(dto.poNumber.trim(), dto);
    }
  }

  const itemsByPoId = new Map<string, ProjectItemDTO[]>();
  for (const projRow of projectRows) {
    const parentPo =
      (projRow.internalPoCode ? poById.get(projRow.internalPoCode) : undefined) ??
      (projRow.poNumber ? poByNumber.get(projRow.poNumber.trim()) : undefined) ??
      null;
    if (!parentPo) continue;
    const dto = toProjectItemDTO(projRow, parentPo, company);
    const list = itemsByPoId.get(parentPo.id) ?? [];
    list.push(dto);
    itemsByPoId.set(parentPo.id, list);
  }

  let results: PurchaseOrderWithItemsDTO[] = poRows
    .map((row) => {
      const po = poById.get(row.id)!;
      const items = itemsByPoId.get(po.id) ?? [];
      const aggregate = buildPoAggregate(po, items, company);
      return { po, items, aggregate };
    })
    .sort((a, b) => {
      const numDiff =
        extractPoNumericSuffix(b.po.id) - extractPoNumericSuffix(a.po.id);
      if (numDiff !== 0) return numDiff;
      return b.po.id.localeCompare(a.po.id);
    });

  if (filters) {
    const q = filters.search?.trim().toLowerCase() ?? "";
    const plant = filters.plant?.trim();
    const status = filters.status?.trim().toUpperCase();
    const orderCat = filters.orderCategory?.trim().toUpperCase();
    const clientType = filters.clientType?.trim().toUpperCase();

    results = results.filter(({ po, items, aggregate }) => {
      if (plant && plant !== "ALL") {
        if (po.plant.trim().toLowerCase() !== plant.toLowerCase()) {
          return false;
        }
      }
      if (orderCat && orderCat !== "ALL") {
        if (po.orderCategory !== orderCat) {
          return false;
        }
      }
      if (clientType && clientType !== "ALL") {
        if (clientType === "MULTI_ITEM") {
          if (items.length <= 1) return false;
        } else if (
          !items.some((it) => it.clientType.toUpperCase() === clientType)
        ) {
          return false;
        }
      }
      if (status && status !== "ALL") {
        if (status === "BELUM_CAIR") {
          if (aggregate.isCair || aggregate.isCancelled) return false;
        } else if (status === "INVOICE_TERBIT") {
          if (aggregate.status !== "SUDAH_INVOICE") return false;
        } else if (status === "CAIR") {
          if (!aggregate.isCair) return false;
        } else if (
          status === "KIRIM_PLANT" &&
          aggregate.status !== "SIAP_INVOICE"
        ) {
          if (
            !items.some((it) => it.operationalStatus === "KIRIM_PLANT")
          ) {
            return false;
          }
        } else if (
          status === "SUDAH_DIBELI" &&
          aggregate.status !== "SEBAGIAN_BELI"
        ) {
          if (
            !items.some((it) => it.operationalStatus === "SUDAH_DIBELI")
          ) {
            return false;
          }
        } else if (
          aggregate.status !== status &&
          !items.some((it) => it.operationalStatus === status)
        ) {
          return false;
        }
      }
      if (q) {
        const matchesPo =
          po.id.toLowerCase().includes(q) ||
          po.poNumber.toLowerCase().includes(q) ||
          (po.vsoNumber ?? "").toLowerCase().includes(q) ||
          (po.invoiceNumber ?? "").toLowerCase().includes(q) ||
          po.clientName.toLowerCase().includes(q) ||
          po.plant.toLowerCase().includes(q);
        const matchesItem = items.some(
          (it) =>
            it.code.toLowerCase().includes(q) ||
            it.name.toLowerCase().includes(q) ||
            (it.mmNumber ?? "").toLowerCase().includes(q) ||
            (it.supplierName ?? "").toLowerCase().includes(q)
        );
        if (!matchesPo && !matchesItem) return false;
      }
      return true;
    });
  }

  return results;
}

/**
 * Fetches a single Purchase Order with all child items and calculated aggregate summary.
 */
export async function getPurchaseOrderById(
  id: string
): Promise<PurchaseOrderWithItemsDTO> {
  const cleanId = id.trim();
  const [poRow] = await db
    .select()
    .from(purchaseOrders)
    .where(eq(purchaseOrders.id, cleanId))
    .limit(1);

  if (!poRow) {
    throw new ApiError(404, "NOT_FOUND", `PO '${cleanId}' tidak ditemukan.`);
  }

  const [childRows, company] = await Promise.all([
    db
      .select()
      .from(projects)
      .where(
        or(
          eq(projects.internalPoCode, poRow.id),
          eq(projects.poNumber, poRow.poNumber)
        )
      )
      .orderBy(asc(projects.poItemIndex), asc(projects.code)),
    getCompanyProfile(),
  ]);

  const po = toPurchaseOrderDTO(poRow);
  const items = childRows.map((c) => toProjectItemDTO(c, po, company));
  const aggregate = buildPoAggregate(po, items, company);

  return { po, items, aggregate };
}

/**
 * Atomically creates or updates a Purchase Order together with its child project items,
 * computing 2-stage Coretax PPN, configurable platform fee, and optional lumpsum buy proration.
 */
export async function upsertPurchaseOrderWithItems(
  input: UpsertPurchaseOrderWithItemsInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{
  isCreated: boolean;
  purchaseOrder: PurchaseOrderDTO;
  items: ProjectItemDTO[];
  aggregate: PurchaseOrderAggregateDTO;
}> {
  const parsed = upsertPurchaseOrderWithItemsSchema.parse(input);
  const requiredPerm = parsed.isEditMode ? "projects.update" : "projects.create";
  if (!hasPermission(actor, requiredPerm) && !hasPermission(actor, "projects.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      `Akses ditolak: Anda tidak memiliki izin '${requiredPerm}'.`
    );
  }

  const company = await getCompanyProfile();

  const result = await db.transaction(async (tx) => {
    const cleanPoNumber = parsed.po.poNumber.trim();
    const requestedPoId = parsed.po.id?.trim();

    const existingPoCandidates = await tx
      .select()
      .from(purchaseOrders)
      .where(
        requestedPoId
          ? or(
              eq(purchaseOrders.id, requestedPoId),
              eq(purchaseOrders.poNumber, cleanPoNumber)
            )
          : eq(purchaseOrders.poNumber, cleanPoNumber)
      )
      .limit(1);

    const existingPo = existingPoCandidates[0] ?? null;
    const isCreated = !existingPo;
    const poId = existingPo?.id ?? requestedPoId ?? (await generateNextPoIdTx(tx));

    const orderCategory: OrderCategory = parsed.po.orderCategory ?? "BARANG";
    const hasPpn = parsed.po.hasPpn ?? true;
    const isPadi = parsed.po.isPadi ?? true;
    const hasPph = orderCategory === "JASA";
    const isSbi = parsed.po.clientName
      .toLowerCase()
      .includes("solusi bangun indonesia");
    const clientType =
      parsed.po.clientType?.trim() ||
      (isSbi ? "SBI" : company.defaultClientCategory || "NON_SBI");

    // Assign codes cleanly (`A<n>`) for items omitting code
    let nextCodeCounter = await getNextProjectCodeStartTx(tx);
    const allExistingProjects = await tx.select().from(projects);
    const existingProjectMap = new Map(
      allExistingProjects.map((p) => [p.code, p])
    );

    const resolvedCodes = parsed.items.map((item) => {
      if (item.code && item.code.trim()) {
        return item.code.trim().toUpperCase();
      }
      let candidate = `A${nextCodeCounter++}`;
      while (existingProjectMap.has(candidate)) {
        candidate = `A${nextCodeCounter++}`;
      }
      return candidate;
    });

    // Check duplicate code against another PO
    for (const code of resolvedCodes) {
      const existingProj = existingProjectMap.get(code);
      if (existingProj) {
        const belongsToThisPo =
          existingProj.internalPoCode === poId ||
          (existingProj.poNumber && existingProj.poNumber === cleanPoNumber);
        if (!belongsToThisPo) {
          throw new ApiError(
            409,
            "DUPLICATE_PROJECT_CODE",
            `Kode proyek '${code}' sudah digunakan oleh proyek/PO lain.`
          );
        }
      }
    }

    // In edit mode, remove deleted line items only if unused and not yet processed
    if (parsed.isEditMode && existingPo) {
      const resolvedSet = new Set(resolvedCodes);
      const currentPoChildren = allExistingProjects.filter(
        (p) => p.internalPoCode === poId || p.poNumber === cleanPoNumber
      );
      const toRemove = currentPoChildren.filter((p) => !resolvedSet.has(p.code));
      if (toRemove.length > 0) {
        const removeCodes = toRemove.map((r) => r.code);
        const removeCodeSet = new Set(removeCodes);

        for (const rem of toRemove) {
          if (rem.disbursementId || rem.disbursementStatus === "CAIR") {
            throw new ApiError(
              409,
              "PROJECT_IN_USE",
              `Item '${rem.code} - ${rem.name}' tidak dapat dihapus karena sudah masuk pencairan bank.`
            );
          }
        }

        const [journalRef] = await tx
          .select({ id: journalTransactions.id })
          .from(journalTransactions)
          .where(inArray(journalTransactions.projectCode, removeCodes))
          .limit(1);
        if (journalRef) {
          throw new ApiError(
            409,
            "PROJECT_IN_USE",
            "Item yang dihapus sudah memiliki transaksi di Jurnal Umum."
          );
        }

        const [approvalRef] = await tx
          .select({ id: approvals.id })
          .from(approvals)
          .where(inArray(approvals.projectCode, removeCodes))
          .limit(1);
        if (approvalRef) {
          throw new ApiError(
            409,
            "PROJECT_IN_USE",
            "Item yang dihapus sudah memiliki pengajuan dana."
          );
        }

        const allDisb = await tx
          .select({
            id: disbursements.id,
            paidProjects: disbursements.paidProjects,
          })
          .from(disbursements);
        const hasDisbRef = allDisb.some(
          (d) =>
            Array.isArray(d.paidProjects) &&
            d.paidProjects.some((entry) => {
              const rec = entry as Record<string, unknown>;
              return (
                (typeof rec.projectCode === "string" &&
                  removeCodeSet.has(rec.projectCode)) ||
                (typeof rec.code === "string" && removeCodeSet.has(rec.code))
              );
            })
        );
        if (hasDisbRef) {
          throw new ApiError(
            409,
            "PROJECT_IN_USE",
            "Item yang dihapus tercatat pada riwayat pencairan."
          );
        }

        for (const rem of toRemove) {
          const st = deriveOperationalStatus(rem, existingPo);
          if (st !== "PO_BARU" && st !== "DIBATALKAN") {
            throw new ApiError(
              409,
              "ITEM_IN_PROGRESS",
              `Item '${rem.code} - ${rem.name}' tidak dapat dihapus karena sudah diproses (${OPERATIONAL_STATUS_LABELS[st]}).`
            );
          }
        }

        await tx
          .delete(documents)
          .where(inArray(documents.projectCode, removeCodes));
        await tx.delete(projects).where(inArray(projects.code, removeCodes));
      }
    }

    // Upsert PO header first (financial totals recalculated right after item inserts)
    const poDateVal = normalizeDateStr(parsed.po.poDate) ?? normalizeDateStr(existingPo?.poDate) ?? new Date().toISOString().slice(0, 10);
    const dueDateVal =
      parsed.po.dueDate !== undefined
        ? normalizeDateStr(parsed.po.dueDate)
        : normalizeDateStr(existingPo?.dueDate);

    if (existingPo) {
      await tx
        .update(purchaseOrders)
        .set({
          poNumber: cleanPoNumber,
          vsoNumber:
            parsed.po.vsoNumber !== undefined
              ? normalizeNullableText(parsed.po.vsoNumber)
              : existingPo.vsoNumber,
          clientName: parsed.po.clientName.trim(),
          plant: parsed.po.plant.trim() || existingPo.plant,
          poDate: poDateVal,
          dueDate: dueDateVal,
          orderCategory,
          isPadi,
          hasPpn,
          notes:
            parsed.po.notes !== undefined
              ? normalizeNullableText(parsed.po.notes)
              : existingPo.notes,
          poFileUrl:
            parsed.po.poFileUrl !== undefined
              ? normalizeNullableText(parsed.po.poFileUrl)
              : existingPo.poFileUrl,
          poFileName:
            parsed.po.poFileName !== undefined
              ? normalizeNullableText(parsed.po.poFileName)
              : existingPo.poFileName,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, poId));
    } else {
      await tx.insert(purchaseOrders).values({
        id: poId,
        poNumber: cleanPoNumber,
        vsoNumber: normalizeNullableText(parsed.po.vsoNumber),
        clientName: parsed.po.clientName.trim(),
        plant: parsed.po.plant.trim(),
        poDate: poDateVal,
        dueDate: dueDateVal,
        orderCategory,
        isPadi,
        hasPpn,
        notes: normalizeNullableText(parsed.po.notes),
        disbursementStatus: "BELUM CAIR",
        poFileUrl: normalizeNullableText(parsed.po.poFileUrl),
        poFileName: normalizeNullableText(parsed.po.poFileName),
      });
    }

    // Compute per-item value before tax & optional lumpsum proration
    const itemBeforeTaxList = parsed.items.map((item, idx) => ({
      code: resolvedCodes[idx]!,
      valueBeforeTax: roundPrecision(item.qty * item.poUnitPrice),
    }));

    const proratedBuyMap =
      parsed.lumpsumBuyCost !== undefined && parsed.lumpsumBuyCost > 0
        ? prorateLumpsumBuyCost(itemBeforeTaxList, parsed.lumpsumBuyCost)
        : null;

    const poMonth = poDateVal.slice(0, 7);

    for (let i = 0; i < parsed.items.length; i++) {
      const item = parsed.items[i]!;
      const code = resolvedCodes[i]!;
      const prev = existingProjectMap.get(code);
      const poTotalBeforeTax = itemBeforeTaxList[i]!.valueBeforeTax;
      const itemTax = calculatePoTax(poTotalBeforeTax, hasPpn);
      const itemPlatformFee = calculatePlatformFee(
        poTotalBeforeTax,
        company.platformFeeEnabled && isPadi,
        company.platformFeeRate
      );
      const itemPph = hasPph
        ? Math.round(poTotalBeforeTax * TAX_RATES.PPH23_SERVICE_RATE)
        : 0;
      const itemNetEst = roundPrecision(
        itemTax.contractValue - itemPlatformFee - itemPph
      );

      let buyTotal = 0;
      let buyUnitPrice = 0;
      if (proratedBuyMap) {
        buyTotal = proratedBuyMap.get(code) ?? 0;
        buyUnitPrice =
          item.qty > 0 ? roundPrecision(buyTotal / item.qty) : buyTotal;
      } else if (item.buyTotal !== undefined && item.buyTotal > 0) {
        buyTotal = roundPrecision(item.buyTotal);
        buyUnitPrice =
          item.buyUnitPrice !== undefined && item.buyUnitPrice > 0
            ? roundPrecision(item.buyUnitPrice)
            : item.qty > 0
              ? roundPrecision(buyTotal / item.qty)
              : buyTotal;
      } else if (item.buyUnitPrice !== undefined && item.buyUnitPrice > 0) {
        buyUnitPrice = roundPrecision(item.buyUnitPrice);
        buyTotal = roundPrecision(item.qty * buyUnitPrice);
      } else if (prev) {
        buyUnitPrice = parseNum(prev.buyUnitPrice);
        buyTotal = parseNum(prev.buyTotal);
      }

      const nextStatus = prev
        ? deriveOperationalStatus(
            {
              ...prev,
              buyTotal,
              buyUnitPrice,
              supplierName:
                item.supplierName !== undefined
                  ? item.supplierName
                  : prev.supplierName,
              orderCategory,
            },
            existingPo
          )
        : buyTotal > 0 || normalizeNullableText(item.supplierName)
          ? "SUDAH_DIBELI"
          : "PO_BARU";
      const nextPhase = deriveInternalPhase(nextStatus, prev);

      const values = {
        internalPoCode: poId,
        parentGroupId: `GRP-${cleanPoNumber}`,
        poItemIndex: i + 1,
        poItemTotal: parsed.items.length,
        poStatusType: "HAS_PO",
        currentPhase: nextPhase,
        workStatus: nextStatus,
        month: poMonth,
        poNumber: cleanPoNumber,
        name: item.name.trim(),
        clientType,
        clientName: parsed.po.clientName.trim(),
        poDate: poDateVal,
        dueDate: dueDateVal,
        plant: parsed.po.plant.trim() || prev?.plant || null,
        mmNumber:
          orderCategory === "BARANG"
            ? normalizeNullableText(item.mmNumber) ?? prev?.mmNumber ?? null
            : null,
        vsoNumber:
          parsed.po.vsoNumber !== undefined
            ? normalizeNullableText(parsed.po.vsoNumber)
            : prev?.vsoNumber ?? null,
        qty: toNumeric8(item.qty),
        unit: item.unit.trim().toUpperCase(),
        poUnitPrice: toNumeric8(item.poUnitPrice),
        poTotalBeforeTax: toNumeric8(poTotalBeforeTax),
        dppAmount: toNumeric8(itemTax.dpp),
        ppnAmount: toNumeric8(itemTax.ppn),
        contractValue: toNumeric8(itemTax.contractValue),
        isPadi,
        hasPpn,
        hasPph,
        pphAmount: toNumeric8(itemPph),
        padiFeeEstimate: toNumeric8(itemPlatformFee),
        padiNetEstimate: toNumeric8(itemNetEst),
        buyUnitPrice: toNumeric8(buyUnitPrice),
        buyTotal: toNumeric8(buyTotal),
        supplierName:
          item.supplierName !== undefined
            ? normalizeNullableText(item.supplierName)
            : prev?.supplierName ?? null,
        shippingCost:
          item.shippingCost !== undefined
            ? toNumeric8(item.shippingCost)
            : prev?.shippingCost ?? "0.00000000",
        isFreeShipping:
          item.isFreeShipping ?? Boolean(prev?.isFreeShipping ?? false),
        isLegacyInvoice:
          item.isLegacyInvoice ?? Boolean(prev?.isLegacyInvoice ?? false),
        legacyStatus:
          item.legacyStatus !== undefined
            ? normalizeNullableText(item.legacyStatus)
            : prev?.legacyStatus ?? null,
        updatedAt: new Date(),
      };

      if (prev) {
        await tx
          .update(projects)
          .set(values)
          .where(eq(projects.code, code));
      } else {
        await tx.insert(projects).values({
          code,
          ...values,
          disbursementStatus: "BELUM CAIR",
          plantReceiveStatus: "BELUM",
        });
      }
    }

    const syncedPo = await syncPoItemsAndAggregatesTx(tx, poId, company);
    const updatedChildren = await tx
      .select()
      .from(projects)
      .where(eq(projects.internalPoCode, poId))
      .orderBy(asc(projects.poItemIndex), asc(projects.code));

    const itemDtos = updatedChildren.map((c) =>
      toProjectItemDTO(c, syncedPo, company)
    );
    const aggregate = buildPoAggregate(syncedPo, itemDtos, company);

    await recordAuditLog(tx, {
      action: isCreated ? "CREATE_PURCHASE_ORDER" : "UPDATE_PURCHASE_ORDER",
      entityType: "PURCHASE_ORDER",
      entityId: poId,
      actor: actor.user,
      details: {
        message: `${isCreated ? "Membuat" : "Memperbarui"} PO #${cleanPoNumber} (${itemDtos.length} item).`,
        poId,
        poNumber: cleanPoNumber,
        itemCodes: itemDtos.map((i) => i.code),
        contractValue: aggregate.contractValue,
        lumpsumBuyCost: parsed.lumpsumBuyCost ?? null,
      },
      ipAddress,
    });

    return {
      isCreated,
      purchaseOrder: syncedPo,
      items: itemDtos,
      aggregate,
    };
  });

  return result;
}

/**
 * Updates PO-level operational metadata and attachments, syncing shared fields to child items.
 * Never posts manual disbursement journals (`4100`/`5100`) and writes zero journals on `DIBATALKAN`.
 */
export async function updatePurchaseOrderMetadata(
  id: string,
  input: UpdatePoMetadataInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<PurchaseOrderWithItemsDTO> {
  if (!hasPermission(actor, "projects.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'projects.update'."
    );
  }

  const parsed = updatePoMetadataSchema.parse(input);
  const cleanId = id.trim();
  const company = await getCompanyProfile();

  const updated = await db.transaction(async (tx) => {
    const [existingPo] = await tx
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, cleanId))
      .limit(1);

    if (!existingPo) {
      throw new ApiError(404, "NOT_FOUND", `PO '${cleanId}' tidak ditemukan.`);
    }

    if (
      parsed.disbursementStatus &&
      parsed.disbursementStatus.trim().toUpperCase() === "CAIR" &&
      existingPo.disbursementStatus !== "CAIR"
    ) {
      throw new ApiError(
        400,
        "DISBURSEMENT_SINGLE_DOOR",
        "Pencairan PO hanya dapat diproses melalui menu Pencairan Project (/disbursements)."
      );
    }

    const nextPoDate =
      parsed.poDate !== undefined
        ? normalizeDateStr(parsed.poDate)
        : normalizeDateStr(existingPo.poDate);
    const nextDueDate =
      parsed.dueDate !== undefined
        ? normalizeDateStr(parsed.dueDate)
        : normalizeDateStr(existingPo.dueDate);
    if (nextPoDate && nextDueDate && nextDueDate < nextPoDate) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Tanggal jatuh tempo tidak boleh lebih awal dari tanggal terbit PO."
      );
    }

    await tx
      .update(purchaseOrders)
      .set({
        poNumber: parsed.poNumber?.trim() || existingPo.poNumber,
        vsoNumber:
          parsed.vsoNumber !== undefined
            ? normalizeNullableText(parsed.vsoNumber)
            : existingPo.vsoNumber,
        clientName: parsed.clientName?.trim() || existingPo.clientName,
        plant: parsed.plant?.trim() ?? existingPo.plant,
        poDate: nextPoDate,
        dueDate: nextDueDate,
        orderCategory: parsed.orderCategory ?? existingPo.orderCategory,
        isPadi: parsed.isPadi ?? existingPo.isPadi,
        hasPpn: parsed.hasPpn ?? existingPo.hasPpn,
        notes:
          parsed.notes !== undefined
            ? normalizeNullableText(parsed.notes)
            : existingPo.notes,
        invoiceNumber:
          parsed.invoiceNumber !== undefined
            ? normalizeNullableText(parsed.invoiceNumber)
            : existingPo.invoiceNumber,
        invoiceDate:
          parsed.invoiceDate !== undefined
            ? normalizeDateStr(parsed.invoiceDate)
            : normalizeDateStr(existingPo.invoiceDate),
        taxInvoiceNumber:
          parsed.taxInvoiceNumber !== undefined
            ? normalizeNullableText(parsed.taxInvoiceNumber)
            : existingPo.taxInvoiceNumber,
        taxInvoiceDate:
          parsed.taxInvoiceDate !== undefined
            ? normalizeDateStr(parsed.taxInvoiceDate)
            : normalizeDateStr(existingPo.taxInvoiceDate),
        bastNumber:
          parsed.bastNumber !== undefined
            ? normalizeNullableText(parsed.bastNumber)
            : existingPo.bastNumber,
        bastDate:
          parsed.bastDate !== undefined
            ? normalizeDateStr(parsed.bastDate)
            : normalizeDateStr(existingPo.bastDate),
        poFileUrl:
          parsed.poFileUrl !== undefined
            ? normalizeNullableText(parsed.poFileUrl)
            : existingPo.poFileUrl,
        poFileName:
          parsed.poFileName !== undefined
            ? normalizeNullableText(parsed.poFileName)
            : existingPo.poFileName,
        invoiceFileUrl:
          parsed.invoiceFileUrl !== undefined
            ? normalizeNullableText(parsed.invoiceFileUrl)
            : existingPo.invoiceFileUrl,
        invoiceFileName:
          parsed.invoiceFileName !== undefined
            ? normalizeNullableText(parsed.invoiceFileName)
            : existingPo.invoiceFileName,
        taxInvoiceFileUrl:
          parsed.taxInvoiceFileUrl !== undefined
            ? normalizeNullableText(parsed.taxInvoiceFileUrl)
            : existingPo.taxInvoiceFileUrl,
        taxInvoiceFileName:
          parsed.taxInvoiceFileName !== undefined
            ? normalizeNullableText(parsed.taxInvoiceFileName)
            : existingPo.taxInvoiceFileName,
        bastFileUrl:
          parsed.bastFileUrl !== undefined
            ? normalizeNullableText(parsed.bastFileUrl)
            : existingPo.bastFileUrl,
        bastFileName:
          parsed.bastFileName !== undefined
            ? normalizeNullableText(parsed.bastFileName)
            : existingPo.bastFileName,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, cleanId));

    const childUpdate: Partial<typeof projects.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.poNumber !== undefined) childUpdate.poNumber = parsed.poNumber.trim();
    if (parsed.vsoNumber !== undefined)
      childUpdate.vsoNumber = normalizeNullableText(parsed.vsoNumber);
    if (parsed.clientName !== undefined)
      childUpdate.clientName = parsed.clientName.trim();
    if (parsed.plant !== undefined)
      childUpdate.plant = normalizeNullableText(parsed.plant);
    if (parsed.bastNumber !== undefined)
      childUpdate.bastNumber = normalizeNullableText(parsed.bastNumber);
    if (parsed.bastDate !== undefined)
      childUpdate.bastDate = normalizeDateStr(parsed.bastDate);
    if (parsed.bastFileUrl !== undefined)
      childUpdate.bastFileUrl = normalizeNullableText(parsed.bastFileUrl);
    if (parsed.bastFileName !== undefined)
      childUpdate.bastFileName = normalizeNullableText(parsed.bastFileName);
    if (parsed.invoiceNumber !== undefined)
      childUpdate.invoiceNumber = normalizeNullableText(parsed.invoiceNumber);
    if (parsed.invoiceDate !== undefined)
      childUpdate.invoiceDate = normalizeDateStr(parsed.invoiceDate);
    if (parsed.taxInvoiceNumber !== undefined) {
      const cleanTax = normalizeNullableText(parsed.taxInvoiceNumber);
      childUpdate.taxInvoiceNumber = cleanTax;
      childUpdate.fakturPajakNumber = cleanTax;
    }
    if (parsed.invoiceFileUrl !== undefined)
      childUpdate.invoiceFileUrl = normalizeNullableText(parsed.invoiceFileUrl);
    if (parsed.invoiceFileName !== undefined)
      childUpdate.invoiceFileName = normalizeNullableText(parsed.invoiceFileName);
    if (parsed.taxInvoiceFileUrl !== undefined)
      childUpdate.fakturFileUrl = normalizeNullableText(parsed.taxInvoiceFileUrl);
    if (parsed.taxInvoiceFileName !== undefined)
      childUpdate.fakturFileName = normalizeNullableText(parsed.taxInvoiceFileName);

    const requestedStatus = normalizeOperationalStatus(parsed.workStatus);
    if (requestedStatus === "DIBATALKAN") {
      childUpdate.workStatus = "DIBATALKAN";
      childUpdate.currentPhase = 1;
    }

    if (Object.keys(childUpdate).length > 1) {
      await tx
        .update(projects)
        .set(childUpdate)
        .where(eq(projects.internalPoCode, cleanId));
    }

    const syncedPo = await syncPoItemsAndAggregatesTx(tx, cleanId, company);
    const children = await tx
      .select()
      .from(projects)
      .where(eq(projects.internalPoCode, cleanId))
      .orderBy(asc(projects.poItemIndex), asc(projects.code));

    const itemDtos = children.map((c) => toProjectItemDTO(c, syncedPo, company));
    const aggregate = buildPoAggregate(syncedPo, itemDtos, company);

    await recordAuditLog(tx, {
      action:
        requestedStatus === "DIBATALKAN"
          ? "CANCEL_PURCHASE_ORDER"
          : "UPDATE_PURCHASE_ORDER_METADATA",
      entityType: "PURCHASE_ORDER",
      entityId: cleanId,
      actor: actor.user,
      details: {
        message: `Memperbarui metadata PO #${syncedPo.poNumber}.`,
        poId: cleanId,
        poNumber: syncedPo.poNumber,
        status: aggregate.status,
      },
      ipAddress,
    });

    return { po: syncedPo, items: itemDtos, aggregate };
  });

  return updated;
}

/**
 * Deletes an unused Purchase Order and its child project items, blocking with `409 PO_IN_USE`
 * if any child item is referenced by journals, approvals, or disbursements.
 */
export async function deletePurchaseOrder(
  id: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<void> {
  if (!hasPermission(actor, "projects.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'projects.delete'."
    );
  }

  const cleanId = id.trim();

  await db.transaction(async (tx) => {
    const [existingPo] = await tx
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, cleanId))
      .limit(1);

    if (!existingPo) {
      throw new ApiError(404, "NOT_FOUND", `PO '${cleanId}' tidak ditemukan.`);
    }

    if (existingPo.disbursementStatus === "CAIR") {
      throw new ApiError(
        409,
        "PO_IN_USE",
        `PO '${existingPo.poNumber}' tidak dapat dihapus karena sudah berstatus CAIR.`
      );
    }

    const childRows = await tx
      .select()
      .from(projects)
      .where(eq(projects.internalPoCode, cleanId));

    const childCodes = childRows.map((c) => c.code);
    if (childCodes.length > 0) {
      if (
        childRows.some(
          (c) => c.disbursementId || c.disbursementStatus === "CAIR"
        )
      ) {
        throw new ApiError(
          409,
          "PO_IN_USE",
          `PO '${existingPo.poNumber}' memiliki item yang sudah cair.`
        );
      }

      const [journalRef] = await tx
        .select({ id: journalTransactions.id })
        .from(journalTransactions)
        .where(inArray(journalTransactions.projectCode, childCodes))
        .limit(1);
      if (journalRef) {
        throw new ApiError(
          409,
          "PO_IN_USE",
          `PO '${existingPo.poNumber}' tidak dapat dihapus karena sudah direferensikan pada Jurnal Umum.`
        );
      }

      const [approvalRef] = await tx
        .select({ id: approvals.id })
        .from(approvals)
        .where(inArray(approvals.projectCode, childCodes))
        .limit(1);
      if (approvalRef) {
        throw new ApiError(
          409,
          "PO_IN_USE",
          `PO '${existingPo.poNumber}' tidak dapat dihapus karena memiliki pengajuan dana.`
        );
      }

      const childCodeSet = new Set(childCodes);
      const allDisb = await tx
        .select({ id: disbursements.id, paidProjects: disbursements.paidProjects })
        .from(disbursements);
      const hasDisbRef = allDisb.some(
        (d) =>
          Array.isArray(d.paidProjects) &&
          d.paidProjects.some((entry) => {
            const rec = entry as Record<string, unknown>;
            return (
              (typeof rec.projectCode === "string" &&
                childCodeSet.has(rec.projectCode)) ||
              (typeof rec.code === "string" && childCodeSet.has(rec.code))
            );
          })
      );
      if (hasDisbRef) {
        throw new ApiError(
          409,
          "PO_IN_USE",
          `PO '${existingPo.poNumber}' tidak dapat dihapus karena tercatat pada riwayat pencairan.`
        );
      }

      await tx.delete(projects).where(inArray(projects.code, childCodes));
    }

    await tx
      .delete(documents)
      .where(
        childCodes.length > 0
          ? or(
              inArray(documents.projectCode, childCodes),
              eq(documents.poNumber, existingPo.poNumber)
            )
          : eq(documents.poNumber, existingPo.poNumber)
      );

    await tx.delete(purchaseOrders).where(eq(purchaseOrders.id, cleanId));

    await recordAuditLog(tx, {
      action: "DELETE_PURCHASE_ORDER",
      entityType: "PURCHASE_ORDER",
      entityId: cleanId,
      actor: actor.user,
      details: {
        message: `Menghapus PO #${existingPo.poNumber} (${cleanId}).`,
        poId: cleanId,
        poNumber: existingPo.poNumber,
        deletedItems: childCodes,
      },
      ipAddress,
    });
  });
}
