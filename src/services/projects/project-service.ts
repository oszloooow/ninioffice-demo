import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, or } from "drizzle-orm";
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
import { recordAuditLog } from "@/services/admin/audit-service";
import { getCompanyProfile } from "@/services/admin/company-service";
import {
  buildPoAggregate,
  normalizeDateStr,
  normalizeNullableText,
  optionalDateSchema,
  type OrderCategory,
  parseNum,
  type ProjectItemDTO,
  type PurchaseOrderAggregateDTO,
  type PurchaseOrderDTO,
  safeDocumentUrlSchema,
  syncPoItemsAndAggregatesTx,
  toNumeric8,
  toProjectItemDTO,
  toPurchaseOrderDTO,
} from "@/services/projects/po-service";
import { computeProjectMargins } from "@/services/projects/proration-service";
import {
  deriveInternalPhase,
  deriveOperationalStatus,
  normalizeOperationalStatus,
  OPERATIONAL_STATUSES,
  type OperationalStatus,
  validateLogisticsGatekeeper,
} from "@/services/projects/status-service";

export const DOSSIER_DOC_CATEGORIES = [
  "PO Klien Resmi",
  "Surat Jalan / Resi",
  "BAST / Cap Basah",
  "Invoice & Faktur Pajak",
  "Nota / Bukti Beli Supplier",
  "Bukti Transfer Bank",
] as const;

export type DossierDocCategory = (typeof DOSSIER_DOC_CATEGORIES)[number];

export interface ProjectDossierDocumentDTO {
  id: string;
  category: string;
  title: string;
  fileName: string;
  fileUrl: string;
  source: "po_field" | "project_field" | "documents" | "approval" | "disbursement";
  directFieldKey?: string;
  uploadedByName: string | null;
  uploadedAt: string | null;
}

export interface ProjectDetailDTO {
  project: ProjectItemDTO;
  parentPo: PurchaseOrderDTO | null;
  siblings: ProjectItemDTO[];
  documents: ProjectDossierDocumentDTO[];
}

export interface ListProjectsFilters {
  search?: string;
  plant?: string;
  status?: string;
  clientType?: string;
  orderCategory?: string;
  poId?: string;
}

export interface ProjectRecapPoRowDTO {
  po: PurchaseOrderDTO;
  items: ProjectItemDTO[];
  itemCount: number;
  nilaiBarang: number;
  dppAmount: number;
  ppnAmount: number;
  contractValue: number;
  buyTotal: number;
  shippingCost: number;
  platformFee: number;
  pphAmount: number;
  grossMargin: number;
  netMargin: number;
  netMarginPercent: number;
  aggregate: PurchaseOrderAggregateDTO;
}

export interface ProjectRecapSummaryDTO {
  pos: ProjectRecapPoRowDTO[];
  totals: {
    totalPos: number;
    totalItems: number;
    totalNilaiBarang: number;
    totalDpp: number;
    totalPpn: number;
    totalContractValue: number;
    totalBuyCost: number;
    totalShippingCost: number;
    totalPlatformFee: number;
    totalPph: number;
    totalGrossMargin: number;
    totalNetMargin: number;
    netMarginPercent: number;
    statusCounts: Record<string, number>;
  };
}

export const updateProjectItemSchema = z.object({
  name: z.string().trim().min(1).max(500).optional(),
  plant: z.string().trim().max(120).nullable().optional(),
  mmNumber: z.string().trim().max(120).nullable().optional(),
  vsoNumber: z.string().trim().max(120).nullable().optional(),
  picId: z.string().trim().max(120).nullable().optional(),
  picName: z.string().trim().max(160).nullable().optional(),
  picPhone: z.string().trim().max(60).nullable().optional(),
  qty: z.number().finite().positive().optional(),
  unit: z.string().trim().min(1).max(30).optional(),
  poUnitPrice: z.number().finite().min(0).optional(),
  hasPpn: z.boolean().optional(),
  isPadi: z.boolean().optional(),
  hasPph: z.boolean().optional(),
  pphAmount: z.number().finite().min(0).optional(),
  buyUnitPrice: z.number().finite().min(0).optional(),
  buyTotal: z.number().finite().min(0).optional(),
  supplierName: z.string().trim().max(200).nullable().optional(),
  purchaseDate: optionalDateSchema,
  purchasedByName: z.string().trim().max(160).nullable().optional(),
  hasDp: z.boolean().optional(),
  dpPaidAmount: z.number().finite().min(0).optional(),
  arrivedAtOfficeDate: optionalDateSchema,
  sentToPlantDate: optionalDateSchema,
  shippingCourier: z.string().trim().max(120).nullable().optional(),
  trackingNumber: z.string().trim().max(120).nullable().optional(),
  purchaseOrigin: z.enum(["LOKAL", "IMPOR"]).optional(),
  originTrackingCode: z.string().trim().max(160).nullable().optional(),
  markingCode: z.string().trim().max(160).nullable().optional(),
  shippingCost: z.number().finite().min(0).optional(),
  isFreeShipping: z.boolean().optional(),
  plantReceiveStatus: z.string().trim().max(40).optional(),
  plantReceiveDate: optionalDateSchema,
  bastNumber: z.string().trim().max(120).nullable().optional(),
  bastDate: optionalDateSchema,
  invoiceNumber: z.string().trim().max(120).nullable().optional(),
  fakturPajakNumber: z.string().trim().max(120).nullable().optional(),
  taxInvoiceNumber: z.string().trim().max(120).nullable().optional(),
  invoiceDate: optionalDateSchema,
  workStatus: z.string().trim().max(40).optional(),
  disbursementStatus: z.string().trim().max(40).optional(),
  paidDate: optionalDateSchema,
  poFileUrl: safeDocumentUrlSchema,
  poFileName: z.string().trim().max(255).nullable().optional(),
  sjFileUrl: safeDocumentUrlSchema,
  sjFileName: z.string().trim().max(255).nullable().optional(),
  bastFileUrl: safeDocumentUrlSchema,
  bastFileName: z.string().trim().max(255).nullable().optional(),
  invoiceFileUrl: safeDocumentUrlSchema,
  invoiceFileName: z.string().trim().max(255).nullable().optional(),
  fakturFileUrl: safeDocumentUrlSchema,
  fakturFileName: z.string().trim().max(255).nullable().optional(),
  attachmentUpload: z
    .object({
      category: z.string().trim().min(1).max(80),
      title: z.string().trim().max(200).optional(),
      fileName: z.string().trim().min(1).max(255),
      fileUrl: z
        .string()
        .trim()
        .min(1)
        .max(8_000_000)
        .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: true }), {
          message: "URL atau data URI berkas tidak valid.",
        }),
    })
    .optional(),
  deleteDocumentId: z.string().trim().min(1).max(120).optional(),
});

export const bulkUpdateProjectsSchema = z.object({
  projectCodes: z
    .array(z.string().trim().min(1))
    .min(1, "Pilih setidaknya 1 project untuk diperbarui."),
  updates: z.object({
    arrivedAtOfficeDate: optionalDateSchema,
    sentToPlantDate: optionalDateSchema,
    shippingCourier: z.string().trim().max(120).nullable().optional(),
    trackingNumber: z.string().trim().max(120).nullable().optional(),
    purchaseOrigin: z.enum(["LOKAL", "IMPOR"]).optional(),
    originTrackingCode: z.string().trim().max(160).nullable().optional(),
    markingCode: z.string().trim().max(160).nullable().optional(),
    plantReceiveStatus: z.string().trim().max(40).optional(),
    plantReceiveDate: optionalDateSchema,
    invoiceNumber: z.string().trim().max(120).nullable().optional(),
    invoiceDate: optionalDateSchema,
    fakturPajakNumber: z.string().trim().max(120).nullable().optional(),
    workStatus: z.string().trim().max(40).optional(),
  }),
});

export const setFreeShippingSchema = z.object({
  isFreeShipping: z.boolean(),
});

export type UpdateProjectItemInput = z.input<typeof updateProjectItemSchema>;
export type BulkUpdateProjectsInput = z.input<typeof bulkUpdateProjectsSchema>;

function sortProjectCodesNaturally(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/**
 * Lists project line items joined with parent PO metadata and PPN-excluded margins.
 */
export async function listProjects(
  filters?: ListProjectsFilters
): Promise<ProjectItemDTO[]> {
  const [projectRows, poRows, company] = await Promise.all([
    db.select().from(projects).orderBy(asc(projects.code)),
    db.select().from(purchaseOrders),
    getCompanyProfile(),
  ]);

  const poById = new Map<string, PurchaseOrderDTO>();
  const poByNumber = new Map<string, PurchaseOrderDTO>();
  for (const row of poRows) {
    const dto = toPurchaseOrderDTO(row);
    poById.set(dto.id, dto);
    if (dto.poNumber.trim()) poByNumber.set(dto.poNumber.trim(), dto);
  }

  let items = projectRows
    .map((row) => {
      const parentPo =
        (row.internalPoCode ? poById.get(row.internalPoCode) : undefined) ??
        (row.poNumber ? poByNumber.get(row.poNumber.trim()) : undefined) ??
        null;
      return toProjectItemDTO(row, parentPo, company);
    })
    .sort((a, b) => sortProjectCodesNaturally(b.code, a.code));

  if (filters) {
    const q = filters.search?.trim().toLowerCase() ?? "";
    const plant = filters.plant?.trim();
    const status = filters.status?.trim().toUpperCase();
    const clientType = filters.clientType?.trim().toUpperCase();
    const orderCat = filters.orderCategory?.trim().toUpperCase();
    const poId = filters.poId?.trim();

    items = items.filter((item) => {
      if (poId && item.internalPoCode !== poId) return false;
      if (plant && plant !== "ALL") {
        if ((item.plant ?? "").trim().toLowerCase() !== plant.toLowerCase()) {
          return false;
        }
      }
      if (orderCat && orderCat !== "ALL") {
        if (item.orderCategory !== orderCat) return false;
      }
      if (clientType && clientType !== "ALL") {
        if (clientType === "MULTI_ITEM") {
          if (item.poItemTotal <= 1) return false;
        } else if (item.clientType.toUpperCase() !== clientType) {
          return false;
        }
      }
      if (status && status !== "ALL") {
        if (status === "BELUM_CAIR") {
          if (
            item.operationalStatus === "SELESAI" ||
            item.operationalStatus === "DIBATALKAN"
          ) {
            return false;
          }
        } else if (status === "CAIR") {
          if (item.operationalStatus !== "SELESAI") return false;
        } else if (item.operationalStatus !== status) {
          return false;
        }
      }
      if (q) {
        const hay = [
          item.code,
          item.internalPoCode ?? "",
          item.poNumber ?? "",
          item.vsoNumber ?? "",
          item.name,
          item.plant ?? "",
          item.mmNumber ?? "",
          item.supplierName ?? "",
          item.trackingNumber ?? "",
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
 * Fetches a single project item with parent PO, sibling items, and centralized 6-category dossier documents.
 */
export async function getProjectByCode(code: string): Promise<ProjectDetailDTO> {
  const cleanCode = code.trim().toUpperCase();
  const [projRow] = await db
    .select()
    .from(projects)
    .where(eq(projects.code, cleanCode))
    .limit(1);

  if (!projRow) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      `Project '${cleanCode}' tidak ditemukan.`
    );
  }

  const company = await getCompanyProfile();

  let parentPoRow: typeof purchaseOrders.$inferSelect | null = null;
  if (projRow.internalPoCode) {
    const [poRow] = await db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, projRow.internalPoCode))
      .limit(1);
    parentPoRow = poRow ?? null;
  } else if (projRow.poNumber) {
    const [poRow] = await db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.poNumber, projRow.poNumber))
      .limit(1);
    parentPoRow = poRow ?? null;
  }

  const parentPo = parentPoRow ? toPurchaseOrderDTO(parentPoRow) : null;
  const project = toProjectItemDTO(projRow, parentPo, company);

  const siblingRows = parentPo
    ? await db
        .select()
        .from(projects)
        .where(
          or(
            eq(projects.internalPoCode, parentPo.id),
            eq(projects.poNumber, parentPo.poNumber)
          )
        )
        .orderBy(asc(projects.poItemIndex), asc(projects.code))
    : [projRow];

  const siblings = siblingRows.map((s) =>
    toProjectItemDTO(s, parentPo, company)
  );

  // Aggregate 6-category dossier documents cleanly
  const docCondition = parentPo?.poNumber
    ? or(
        eq(documents.projectCode, project.code),
        eq(documents.poNumber, parentPo.poNumber)
      )
    : eq(documents.projectCode, project.code);

  const [docRows, approvalRows, disbRows] = await Promise.all([
    db.select().from(documents).where(docCondition),
    db
      .select()
      .from(approvals)
      .where(eq(approvals.projectCode, project.code)),
    project.disbursementId
      ? db
          .select()
          .from(disbursements)
          .where(eq(disbursements.id, project.disbursementId))
      : Promise.resolve([]),
  ]);

  const aggregatedDocs: ProjectDossierDocumentDTO[] = [];
  const seenKeys = new Set<string>();

  const pushDoc = (entry: ProjectDossierDocumentDTO) => {
    if (!entry.fileUrl || !isSafeAssetUrl(entry.fileUrl, { allowPdfDataUri: true })) {
      return;
    }
    const dedupeKey = `${entry.category}::${entry.fileUrl}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    aggregatedDocs.push(entry);
  };

  if (parentPo?.poFileUrl) {
    pushDoc({
      id: `po-file-${parentPo.id}`,
      category: "PO Klien Resmi",
      title: "PO Klien Resmi",
      fileName: parentPo.poFileName || "PO_Klien.pdf",
      fileUrl: parentPo.poFileUrl,
      source: "po_field",
      directFieldKey: "poFileUrl",
      uploadedByName: null,
      uploadedAt: parentPo.updatedAt,
    });
  }
  if (project.sjFileUrl) {
    pushDoc({
      id: `sj-file-${project.code}`,
      category: "Surat Jalan / Resi",
      title: "Surat Jalan / Resi Pengiriman",
      fileName: project.sjFileName || "Surat_Jalan.pdf",
      fileUrl: project.sjFileUrl,
      source: "project_field",
      directFieldKey: "sjFileUrl",
      uploadedByName: null,
      uploadedAt: project.updatedAt,
    });
  }
  if (project.bastFileUrl || parentPo?.bastFileUrl) {
    const url = project.bastFileUrl || parentPo!.bastFileUrl!;
    pushDoc({
      id: `bast-file-${project.code}`,
      category: "BAST / Cap Basah",
      title: "BAST / Cap Basah Plant",
      fileName:
        project.bastFileName || parentPo?.bastFileName || "BAST_Cap_Basah.pdf",
      fileUrl: url,
      source: project.bastFileUrl ? "project_field" : "po_field",
      directFieldKey: "bastFileUrl",
      uploadedByName: null,
      uploadedAt: project.updatedAt,
    });
  }
  if (project.invoiceFileUrl || parentPo?.invoiceFileUrl) {
    const url = project.invoiceFileUrl || parentPo!.invoiceFileUrl!;
    pushDoc({
      id: `inv-file-${project.code}`,
      category: "Invoice & Faktur Pajak",
      title: "Invoice Penagihan Resmi",
      fileName:
        project.invoiceFileName || parentPo?.invoiceFileName || "Invoice.pdf",
      fileUrl: url,
      source: project.invoiceFileUrl ? "project_field" : "po_field",
      directFieldKey: "invoiceFileUrl",
      uploadedByName: null,
      uploadedAt: project.updatedAt,
    });
  }
  if (project.fakturFileUrl || parentPo?.taxInvoiceFileUrl) {
    const url = project.fakturFileUrl || parentPo!.taxInvoiceFileUrl!;
    pushDoc({
      id: `faktur-file-${project.code}`,
      category: "Invoice & Faktur Pajak",
      title: "Faktur Pajak Coretax",
      fileName:
        project.fakturFileName ||
        parentPo?.taxInvoiceFileName ||
        "Faktur_Pajak.pdf",
      fileUrl: url,
      source: project.fakturFileUrl ? "project_field" : "po_field",
      directFieldKey: "fakturFileUrl",
      uploadedByName: null,
      uploadedAt: project.updatedAt,
    });
  }

  for (const app of approvalRows) {
    if (app.requestAttachmentUrl) {
      pushDoc({
        id: `apr-req-${app.id}`,
        category: "Nota / Bukti Beli Supplier",
        title: `Nota Pengajuan (${app.id})`,
        fileName: app.requestAttachmentName || `Nota_${app.id}.pdf`,
        fileUrl: app.requestAttachmentUrl,
        source: "approval",
        uploadedByName: app.requestedByName ?? app.requestedBy,
        uploadedAt: app.date,
      });
    }
    if (app.transferProofUrl) {
      pushDoc({
        id: `apr-tf-${app.id}`,
        category: "Bukti Transfer Bank",
        title: `Bukti Transfer (${app.id})`,
        fileName: app.transferProofName || `Transfer_${app.id}.pdf`,
        fileUrl: app.transferProofUrl,
        source: "approval",
        uploadedByName: app.reviewedByName ?? app.reviewedBy ?? null,
        uploadedAt: app.reviewedAt ?? app.date,
      });
    }
  }

  for (const disb of disbRows) {
    if (disb.transferProofUrl) {
      pushDoc({
        id: `disb-tf-${disb.id}`,
        category: "Bukti Transfer Bank",
        title: `Bukti Pencairan (${disb.id})`,
        fileName: disb.transferProofName || `Pencairan_${disb.id}.pdf`,
        fileUrl: disb.transferProofUrl,
        source: "disbursement",
        uploadedByName: disb.createdByName ?? disb.createdBy,
        uploadedAt: disb.date,
      });
    }
  }

  for (const d of docRows) {
    pushDoc({
      id: d.id,
      category: d.category,
      title: d.title,
      fileName: d.fileName,
      fileUrl: d.fileUrl,
      source: "documents",
      uploadedByName: d.uploadedByName ?? null,
      uploadedAt: d.uploadedAt ? d.uploadedAt.toISOString() : null,
    });
  }

  return {
    project,
    parentPo,
    siblings,
    documents: aggregatedDocs,
  };
}

/**
 * Updates a single project item with Logistics Gatekeeper validation, atomic parent PO
 * aggregate recalculation, and zero accounting trigger on `DIBATALKAN`.
 */
export async function updateProjectItem(
  code: string,
  input: UpdateProjectItemInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{ project: ProjectItemDTO; parentPo: PurchaseOrderDTO | null }> {
  if (!hasPermission(actor, "projects.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'projects.update'."
    );
  }

  const parsed = updateProjectItemSchema.parse(input);
  const cleanCode = code.trim().toUpperCase();
  const company = await getCompanyProfile();

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(projects)
      .where(eq(projects.code, cleanCode))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        `Project '${cleanCode}' tidak ditemukan.`
      );
    }

    if (
      parsed.disbursementStatus &&
      parsed.disbursementStatus.trim().toUpperCase() === "CAIR" &&
      existing.disbursementStatus !== "CAIR"
    ) {
      throw new ApiError(
        400,
        "DISBURSEMENT_SINGLE_DOOR",
        "Pencairan project hanya dapat diproses melalui menu Pencairan Project (/disbursements)."
      );
    }

    let parentPoRow: typeof purchaseOrders.$inferSelect | null = null;
    if (existing.internalPoCode) {
      const [poRow] = await tx
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, existing.internalPoCode))
        .limit(1);
      parentPoRow = poRow ?? null;
    }

    const orderCategory: OrderCategory = parentPoRow
      ? parentPoRow.orderCategory?.trim().toUpperCase() === "JASA"
        ? "JASA"
        : "BARANG"
      : existing.hasPph || parseNum(existing.pphAmount) > 0
        ? "JASA"
        : "BARANG";

    // Enforce Logistics Warehouse Gatekeeper before persisting
    validateLogisticsGatekeeper(
      {
        ...existing,
        orderCategory,
      },
      {
        ...parsed,
        orderCategory,
      }
    );

    const qty = parsed.qty ?? (parseNum(existing.qty) || 1);
    const poUnitPrice = parsed.poUnitPrice ?? parseNum(existing.poUnitPrice);
    const poTotalBeforeTax = roundPrecision(qty * poUnitPrice);
    const hasPpn = parsed.hasPpn ?? Boolean(existing.hasPpn ?? true);
    const isPadi = parsed.isPadi ?? Boolean(existing.isPadi ?? false);
    const hasPph =
      parsed.hasPph ?? Boolean(existing.hasPph ?? orderCategory === "JASA");

    const itemTax = calculatePoTax(poTotalBeforeTax, hasPpn);
    const itemPlatformFee = calculatePlatformFee(
      poTotalBeforeTax,
      company.platformFeeEnabled && isPadi,
      company.platformFeeRate
    );
    const itemPph =
      parsed.pphAmount !== undefined
        ? roundPrecision(parsed.pphAmount)
        : hasPph
          ? Math.round(poTotalBeforeTax * TAX_RATES.PPH23_SERVICE_RATE)
          : 0;
    const itemNetEst = roundPrecision(
      itemTax.contractValue - itemPlatformFee - itemPph
    );

    let buyUnitPrice = parseNum(existing.buyUnitPrice);
    let buyTotal = parseNum(existing.buyTotal);
    if (parsed.buyTotal !== undefined && parsed.buyUnitPrice === undefined) {
      buyTotal = roundPrecision(parsed.buyTotal);
      buyUnitPrice = qty > 0 ? roundPrecision(buyTotal / qty) : buyTotal;
    } else if (parsed.buyUnitPrice !== undefined) {
      buyUnitPrice = roundPrecision(parsed.buyUnitPrice);
      buyTotal =
        parsed.buyTotal !== undefined
          ? roundPrecision(parsed.buyTotal)
          : roundPrecision(qty * buyUnitPrice);
    }

    const isFreeShipping =
      parsed.isFreeShipping ?? Boolean(existing.isFreeShipping ?? false);
    const shippingCost = isFreeShipping
      ? 0
      : parsed.shippingCost !== undefined
        ? roundPrecision(parsed.shippingCost)
        : parseNum(existing.shippingCost);

    const nextTaxInv =
      parsed.taxInvoiceNumber !== undefined
        ? normalizeNullableText(parsed.taxInvoiceNumber)
        : parsed.fakturPajakNumber !== undefined
          ? normalizeNullableText(parsed.fakturPajakNumber)
          : existing.taxInvoiceNumber;
    const nextFaktur =
      parsed.fakturPajakNumber !== undefined
        ? normalizeNullableText(parsed.fakturPajakNumber)
        : parsed.taxInvoiceNumber !== undefined
          ? normalizeNullableText(parsed.taxInvoiceNumber)
          : existing.fakturPajakNumber;

    const mergedForStatus = {
      ...existing,
      workStatus:
        parsed.workStatus !== undefined ? parsed.workStatus : existing.workStatus,
      supplierName:
        parsed.supplierName !== undefined
          ? parsed.supplierName
          : existing.supplierName,
      purchaseDate:
        parsed.purchaseDate !== undefined
          ? parsed.purchaseDate
          : existing.purchaseDate,
      purchasedByName:
        parsed.purchasedByName !== undefined
          ? parsed.purchasedByName
          : existing.purchasedByName,
      hasDp: parsed.hasDp ?? existing.hasDp,
      buyUnitPrice,
      buyTotal,
      arrivedAtOfficeDate:
        parsed.arrivedAtOfficeDate !== undefined
          ? parsed.arrivedAtOfficeDate
          : existing.arrivedAtOfficeDate,
      sentToPlantDate:
        parsed.sentToPlantDate !== undefined
          ? parsed.sentToPlantDate
          : existing.sentToPlantDate,
      trackingNumber:
        parsed.trackingNumber !== undefined
          ? parsed.trackingNumber
          : existing.trackingNumber,
      bastNumber:
        parsed.bastNumber !== undefined
          ? parsed.bastNumber
          : existing.bastNumber,
      bastDate:
        parsed.bastDate !== undefined ? parsed.bastDate : existing.bastDate,
      plantReceiveDate:
        parsed.plantReceiveDate !== undefined
          ? parsed.plantReceiveDate
          : existing.plantReceiveDate,
      invoiceNumber:
        parsed.invoiceNumber !== undefined
          ? parsed.invoiceNumber
          : existing.invoiceNumber,
      fakturPajakNumber: nextFaktur,
      taxInvoiceNumber: nextTaxInv,
      invoiceDate:
        parsed.invoiceDate !== undefined
          ? parsed.invoiceDate
          : existing.invoiceDate,
      orderCategory,
    };

    const nextStatus =
      normalizeOperationalStatus(parsed.workStatus) === "DIBATALKAN"
        ? "DIBATALKAN"
        : deriveOperationalStatus(mergedForStatus, parentPoRow);
    const nextPhase = deriveInternalPhase(nextStatus, mergedForStatus);

    // Handle optional document attachment or deletion inside the transaction
    let nextSjUrl =
      parsed.sjFileUrl !== undefined
        ? normalizeNullableText(parsed.sjFileUrl)
        : existing.sjFileUrl;
    let nextSjName =
      parsed.sjFileName !== undefined
        ? normalizeNullableText(parsed.sjFileName)
        : existing.sjFileName;
    let nextBastUrl =
      parsed.bastFileUrl !== undefined
        ? normalizeNullableText(parsed.bastFileUrl)
        : existing.bastFileUrl;
    let nextBastName =
      parsed.bastFileName !== undefined
        ? normalizeNullableText(parsed.bastFileName)
        : existing.bastFileName;
    let nextInvUrl =
      parsed.invoiceFileUrl !== undefined
        ? normalizeNullableText(parsed.invoiceFileUrl)
        : existing.invoiceFileUrl;
    let nextInvName =
      parsed.invoiceFileName !== undefined
        ? normalizeNullableText(parsed.invoiceFileName)
        : existing.invoiceFileName;
    let nextFakturUrl =
      parsed.fakturFileUrl !== undefined
        ? normalizeNullableText(parsed.fakturFileUrl)
        : existing.fakturFileUrl;
    let nextFakturName =
      parsed.fakturFileName !== undefined
        ? normalizeNullableText(parsed.fakturFileName)
        : existing.fakturFileName;

    if (parsed.attachmentUpload) {
      const up = parsed.attachmentUpload;
      if (up.category === "PO Klien Resmi" && parentPoRow) {
        await tx
          .update(purchaseOrders)
          .set({
            poFileUrl: up.fileUrl,
            poFileName: up.fileName,
            updatedAt: new Date(),
          })
          .where(eq(purchaseOrders.id, parentPoRow.id));
      } else if (up.category === "Surat Jalan / Resi") {
        nextSjUrl = up.fileUrl;
        nextSjName = up.fileName;
      } else if (up.category === "BAST / Cap Basah") {
        nextBastUrl = up.fileUrl;
        nextBastName = up.fileName;
        if (parentPoRow) {
          await tx
            .update(purchaseOrders)
            .set({
              bastFileUrl: up.fileUrl,
              bastFileName: up.fileName,
              updatedAt: new Date(),
            })
            .where(eq(purchaseOrders.id, parentPoRow.id));
        }
      } else if (up.category === "Invoice & Faktur Pajak") {
        nextInvUrl = up.fileUrl;
        nextInvName = up.fileName;
      } else {
        await tx.insert(documents).values({
          id: `DOC-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`,
          category: up.category,
          title: up.title?.trim() || `${up.category} - ${cleanCode}`,
          fileUrl: up.fileUrl,
          fileName: up.fileName,
          projectCode: cleanCode,
          poNumber: existing.poNumber ?? parentPoRow?.poNumber ?? null,
          uploadedBy: actor.user.username,
          uploadedByName: actor.user.name,
        });
      }
    }

    if (parsed.deleteDocumentId) {
      const poMatch = parentPoRow?.poNumber ?? existing.poNumber;
      const scopeCond = poMatch
        ? or(
            eq(documents.projectCode, cleanCode),
            eq(documents.poNumber, poMatch)
          )
        : eq(documents.projectCode, cleanCode);
      const deletedRows = await tx
        .delete(documents)
        .where(and(eq(documents.id, parsed.deleteDocumentId), scopeCond))
        .returning({ id: documents.id });

      if (deletedRows.length === 0) {
        throw new ApiError(
          404,
          "NOT_FOUND",
          `Dokumen '${parsed.deleteDocumentId}' tidak ditemukan pada proyek ini.`
        );
      }
    }

    if (parentPoRow) {
      const poPatch: Partial<typeof purchaseOrders.$inferInsert> = {};
      if (parsed.poFileUrl !== undefined) {
        poPatch.poFileUrl = normalizeNullableText(parsed.poFileUrl);
      }
      if (parsed.poFileName !== undefined) {
        poPatch.poFileName = normalizeNullableText(parsed.poFileName);
      }
      if (
        parsed.bastFileUrl !== undefined &&
        normalizeNullableText(parsed.bastFileUrl) === null
      ) {
        poPatch.bastFileUrl = null;
        poPatch.bastFileName = null;
      }
      if (
        parsed.invoiceFileUrl !== undefined &&
        normalizeNullableText(parsed.invoiceFileUrl) === null
      ) {
        poPatch.invoiceFileUrl = null;
        poPatch.invoiceFileName = null;
      }
      if (
        parsed.fakturFileUrl !== undefined &&
        normalizeNullableText(parsed.fakturFileUrl) === null
      ) {
        poPatch.taxInvoiceFileUrl = null;
        poPatch.taxInvoiceFileName = null;
      }
      if (Object.keys(poPatch).length > 0) {
        poPatch.updatedAt = new Date();
        await tx
          .update(purchaseOrders)
          .set(poPatch)
          .where(eq(purchaseOrders.id, parentPoRow.id));
      }
    }

    const [savedRow] = await tx
      .update(projects)
      .set({
        name: parsed.name?.trim() || existing.name,
        plant:
          parsed.plant !== undefined
            ? normalizeNullableText(parsed.plant)
            : existing.plant,
        mmNumber:
          parsed.mmNumber !== undefined
            ? normalizeNullableText(parsed.mmNumber)
            : existing.mmNumber,
        vsoNumber:
          parsed.vsoNumber !== undefined
            ? normalizeNullableText(parsed.vsoNumber)
            : existing.vsoNumber,
        picId:
          parsed.picId !== undefined
            ? normalizeNullableText(parsed.picId)
            : existing.picId,
        picName:
          parsed.picName !== undefined
            ? normalizeNullableText(parsed.picName)
            : existing.picName,
        picPhone:
          parsed.picPhone !== undefined
            ? normalizeNullableText(parsed.picPhone)
            : existing.picPhone,
        qty: toNumeric8(qty),
        unit: parsed.unit?.trim().toUpperCase() || existing.unit,
        poUnitPrice: toNumeric8(poUnitPrice),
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
          parsed.supplierName !== undefined
            ? normalizeNullableText(parsed.supplierName)
            : existing.supplierName,
        purchaseDate:
          parsed.purchaseDate !== undefined
            ? normalizeDateStr(parsed.purchaseDate)
            : normalizeDateStr(existing.purchaseDate),
        purchasedByName:
          parsed.purchasedByName !== undefined
            ? normalizeNullableText(parsed.purchasedByName)
            : existing.purchasedByName,
        hasDp: parsed.hasDp ?? existing.hasDp,
        dpPaidAmount:
          parsed.dpPaidAmount !== undefined
            ? toNumeric8(parsed.dpPaidAmount)
            : existing.dpPaidAmount,
        arrivedAtOfficeDate:
          parsed.arrivedAtOfficeDate !== undefined
            ? normalizeDateStr(parsed.arrivedAtOfficeDate)
            : normalizeDateStr(existing.arrivedAtOfficeDate),
        sentToPlantDate:
          parsed.sentToPlantDate !== undefined
            ? normalizeDateStr(parsed.sentToPlantDate)
            : normalizeDateStr(existing.sentToPlantDate),
        shippingCourier:
          parsed.shippingCourier !== undefined
            ? normalizeNullableText(parsed.shippingCourier)
            : existing.shippingCourier,
        trackingNumber:
          parsed.trackingNumber !== undefined
            ? normalizeNullableText(parsed.trackingNumber)
            : existing.trackingNumber,
        purchaseOrigin:
          parsed.purchaseOrigin !== undefined
            ? parsed.purchaseOrigin
            : existing.purchaseOrigin ?? "LOKAL",
        originTrackingCode:
          parsed.originTrackingCode !== undefined
            ? normalizeNullableText(parsed.originTrackingCode)
            : existing.originTrackingCode,
        markingCode:
          parsed.markingCode !== undefined
            ? normalizeNullableText(parsed.markingCode)
            : existing.markingCode,
        shippingCost: toNumeric8(shippingCost),
        isFreeShipping,
        plantReceiveStatus:
          parsed.plantReceiveStatus?.trim() || existing.plantReceiveStatus,
        plantReceiveDate:
          parsed.plantReceiveDate !== undefined
            ? normalizeDateStr(parsed.plantReceiveDate)
            : normalizeDateStr(existing.plantReceiveDate),
        bastNumber:
          parsed.bastNumber !== undefined
            ? normalizeNullableText(parsed.bastNumber)
            : existing.bastNumber,
        bastDate:
          parsed.bastDate !== undefined
            ? normalizeDateStr(parsed.bastDate)
            : normalizeDateStr(existing.bastDate),
        invoiceNumber:
          parsed.invoiceNumber !== undefined
            ? normalizeNullableText(parsed.invoiceNumber)
            : existing.invoiceNumber,
        fakturPajakNumber: nextFaktur,
        taxInvoiceNumber: nextTaxInv,
        invoiceDate:
          parsed.invoiceDate !== undefined
            ? normalizeDateStr(parsed.invoiceDate)
            : normalizeDateStr(existing.invoiceDate),
        paidDate:
          parsed.paidDate !== undefined
            ? normalizeDateStr(parsed.paidDate)
            : normalizeDateStr(existing.paidDate),
        sjFileUrl: nextSjUrl,
        sjFileName: nextSjName,
        bastFileUrl: nextBastUrl,
        bastFileName: nextBastName,
        invoiceFileUrl: nextInvUrl,
        invoiceFileName: nextInvName,
        fakturFileUrl: nextFakturUrl,
        fakturFileName: nextFakturName,
        workStatus: nextStatus,
        currentPhase: nextPhase,
        updatedAt: new Date(),
      })
      .where(eq(projects.code, cleanCode))
      .returning();

    let syncedParentPo: PurchaseOrderDTO | null = null;
    if (existing.internalPoCode) {
      syncedParentPo = await syncPoItemsAndAggregatesTx(
        tx,
        existing.internalPoCode,
        company
      );
    }

    const dto = toProjectItemDTO(savedRow!, syncedParentPo, company);

    await recordAuditLog(tx, {
      action:
        nextStatus === "DIBATALKAN" ? "CANCEL_PROJECT" : "UPDATE_PROJECT",
      entityType: "PROJECT",
      entityId: cleanCode,
      actor: actor.user,
      details: {
        message: `Memperbarui item proyek ${cleanCode} (${dto.name}) -> status ${dto.operationalStatus}.`,
        code: cleanCode,
        operationalStatus: dto.operationalStatus,
      },
      ipAddress,
    });

    return { project: dto, parentPo: syncedParentPo };
  });

  return updated;
}

/**
 * Bulk-updates logistics or invoicing metadata across multiple project items atomically,
 * rejecting the entire batch if any `BARANG` item fails the Warehouse Logistics Gatekeeper.
 */
export async function bulkUpdateProjects(
  input: BulkUpdateProjectsInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{ updatedCount: number; projects: ProjectItemDTO[] }> {
  if (!hasPermission(actor, "projects.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'projects.update'."
    );
  }

  const parsed = bulkUpdateProjectsSchema.parse(input);
  const targetCodes = Array.from(
    new Set(parsed.projectCodes.map((c) => c.trim().toUpperCase()))
  );
  const company = await getCompanyProfile();

  const updatedItems = await db.transaction(async (tx) => {
    const targetRows = await tx
      .select()
      .from(projects)
      .where(inArray(projects.code, targetCodes));

    if (targetRows.length === 0) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        "Tidak ada proyek terpilih yang ditemukan."
      );
    }

    const poIds = Array.from(
      new Set(
        targetRows
          .map((r) => r.internalPoCode)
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
    const poMap = new Map(poRows.map((p) => [p.id, p]));

    // Validate Gatekeeper for all rows BEFORE updating any
    for (const row of targetRows) {
      const parentPo = row.internalPoCode
        ? poMap.get(row.internalPoCode)
        : undefined;
      const orderCategory: OrderCategory = parentPo
        ? parentPo.orderCategory?.trim().toUpperCase() === "JASA"
          ? "JASA"
          : "BARANG"
        : row.hasPph
          ? "JASA"
          : "BARANG";

      validateLogisticsGatekeeper(
        { ...row, orderCategory },
        { ...parsed.updates, orderCategory }
      );
    }

    const results: ProjectItemDTO[] = [];
    for (const row of targetRows) {
      const parentPo = row.internalPoCode
        ? poMap.get(row.internalPoCode) ?? null
        : null;
      const parentPoDto = parentPo ? toPurchaseOrderDTO(parentPo) : null;
      const orderCategory: OrderCategory = parentPoDto
        ? parentPoDto.orderCategory
        : row.hasPph
          ? "JASA"
          : "BARANG";

      const nextTaxInv =
        parsed.updates.fakturPajakNumber !== undefined
          ? normalizeNullableText(parsed.updates.fakturPajakNumber)
          : row.taxInvoiceNumber;
      const nextFaktur =
        parsed.updates.fakturPajakNumber !== undefined
          ? normalizeNullableText(parsed.updates.fakturPajakNumber)
          : row.fakturPajakNumber;

      const merged = {
        ...row,
        arrivedAtOfficeDate:
          parsed.updates.arrivedAtOfficeDate !== undefined
            ? parsed.updates.arrivedAtOfficeDate
            : row.arrivedAtOfficeDate,
        sentToPlantDate:
          parsed.updates.sentToPlantDate !== undefined
            ? parsed.updates.sentToPlantDate
            : row.sentToPlantDate,
        shippingCourier:
          parsed.updates.shippingCourier !== undefined
            ? parsed.updates.shippingCourier
            : row.shippingCourier,
        trackingNumber:
          parsed.updates.trackingNumber !== undefined
            ? parsed.updates.trackingNumber
            : row.trackingNumber,
        plantReceiveStatus:
          parsed.updates.plantReceiveStatus ?? row.plantReceiveStatus,
        plantReceiveDate:
          parsed.updates.plantReceiveDate !== undefined
            ? parsed.updates.plantReceiveDate
            : row.plantReceiveDate,
        invoiceNumber:
          parsed.updates.invoiceNumber !== undefined
            ? parsed.updates.invoiceNumber
            : row.invoiceNumber,
        invoiceDate:
          parsed.updates.invoiceDate !== undefined
            ? parsed.updates.invoiceDate
            : row.invoiceDate,
        fakturPajakNumber: nextFaktur,
        taxInvoiceNumber: nextTaxInv,
        workStatus:
          parsed.updates.workStatus !== undefined
            ? parsed.updates.workStatus
            : row.workStatus,
        orderCategory,
      };

      const nextStatus =
        normalizeOperationalStatus(parsed.updates.workStatus) === "DIBATALKAN"
          ? "DIBATALKAN"
          : deriveOperationalStatus(merged, parentPoDto);
      const nextPhase = deriveInternalPhase(nextStatus, merged);

      const [saved] = await tx
        .update(projects)
        .set({
          arrivedAtOfficeDate:
            parsed.updates.arrivedAtOfficeDate !== undefined
              ? normalizeDateStr(parsed.updates.arrivedAtOfficeDate)
              : normalizeDateStr(row.arrivedAtOfficeDate),
          sentToPlantDate:
            parsed.updates.sentToPlantDate !== undefined
              ? normalizeDateStr(parsed.updates.sentToPlantDate)
              : normalizeDateStr(row.sentToPlantDate),
          shippingCourier:
            parsed.updates.shippingCourier !== undefined
              ? normalizeNullableText(parsed.updates.shippingCourier)
              : row.shippingCourier,
          trackingNumber:
            parsed.updates.trackingNumber !== undefined
              ? normalizeNullableText(parsed.updates.trackingNumber)
              : row.trackingNumber,
          purchaseOrigin:
            parsed.updates.purchaseOrigin !== undefined
              ? parsed.updates.purchaseOrigin
              : row.purchaseOrigin ?? "LOKAL",
          originTrackingCode:
            parsed.updates.originTrackingCode !== undefined
              ? normalizeNullableText(parsed.updates.originTrackingCode)
              : row.originTrackingCode,
          markingCode:
            parsed.updates.markingCode !== undefined
              ? normalizeNullableText(parsed.updates.markingCode)
              : row.markingCode,
          plantReceiveStatus:
            parsed.updates.plantReceiveStatus ?? row.plantReceiveStatus,
          plantReceiveDate:
            parsed.updates.plantReceiveDate !== undefined
              ? normalizeDateStr(parsed.updates.plantReceiveDate)
              : normalizeDateStr(row.plantReceiveDate),
          invoiceNumber:
            parsed.updates.invoiceNumber !== undefined
              ? normalizeNullableText(parsed.updates.invoiceNumber)
              : row.invoiceNumber,
          invoiceDate:
            parsed.updates.invoiceDate !== undefined
              ? normalizeDateStr(parsed.updates.invoiceDate)
              : normalizeDateStr(row.invoiceDate),
          fakturPajakNumber: nextFaktur,
          taxInvoiceNumber: nextTaxInv,
          workStatus: nextStatus,
          currentPhase: nextPhase,
          updatedAt: new Date(),
        })
        .where(eq(projects.code, row.code))
        .returning();

      results.push(toProjectItemDTO(saved!, parentPoDto, company));
    }

    await recordAuditLog(tx, {
      action: "BULK_UPDATE_PROJECTS",
      entityType: "PROJECT",
      entityId: targetCodes.join(","),
      actor: actor.user,
      details: {
        message: `Memperbarui ${results.length} proyek secara massal.`,
        projectCodes: targetCodes,
        updates: parsed.updates,
      },
      ipAddress,
    });

    return results;
  });

  return {
    updatedCount: updatedItems.length,
    projects: updatedItems,
  };
}

/**
 * Toggles `isFreeShipping` on a project item and zeroes `shippingCost` when enabled.
 */
export async function setFreeShipping(
  code: string,
  isFreeShipping: boolean,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<ProjectItemDTO> {
  if (!hasPermission(actor, "projects.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'projects.update'."
    );
  }

  const parsed = setFreeShippingSchema.parse({ isFreeShipping });
  const cleanCode = code.trim().toUpperCase();
  const company = await getCompanyProfile();

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(projects)
      .where(eq(projects.code, cleanCode))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        `Project '${cleanCode}' tidak ditemukan.`
      );
    }

    const [saved] = await tx
      .update(projects)
      .set({
        isFreeShipping: parsed.isFreeShipping,
        ...(parsed.isFreeShipping ? { shippingCost: "0.00000000" } : {}),
        updatedAt: new Date(),
      })
      .where(eq(projects.code, cleanCode))
      .returning();

    let parentPoDto: PurchaseOrderDTO | null = null;
    if (existing.internalPoCode) {
      const [poRow] = await tx
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, existing.internalPoCode))
        .limit(1);
      parentPoDto = poRow ? toPurchaseOrderDTO(poRow) : null;
    }

    await recordAuditLog(tx, {
      action: "SET_FREE_SHIPPING",
      entityType: "PROJECT",
      entityId: cleanCode,
      actor: actor.user,
      details: {
        message: `${parsed.isFreeShipping ? "Mengaktifkan" : "Menonaktifkan"} gratis ongkir untuk ${cleanCode}.`,
        code: cleanCode,
        isFreeShipping: parsed.isFreeShipping,
      },
      ipAddress,
    });

    return toProjectItemDTO(saved!, parentPoDto, company);
  });
}

/**
 * Deletes an unused project item, blocking with `409 PROJECT_IN_USE` when referenced
 * by journals, approvals, or disbursements, and recalculating its parent PO aggregates.
 */
export async function deleteProject(
  code: string,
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

  const cleanCode = code.trim().toUpperCase();
  const company = await getCompanyProfile();

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(projects)
      .where(eq(projects.code, cleanCode))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        `Project '${cleanCode}' tidak ditemukan.`
      );
    }

    if (existing.disbursementId || existing.disbursementStatus === "CAIR") {
      throw new ApiError(
        409,
        "PROJECT_IN_USE",
        `Proyek '${cleanCode}' tidak dapat dihapus karena sudah masuk pencairan bank.`
      );
    }

    const [journalRef] = await tx
      .select({ id: journalTransactions.id })
      .from(journalTransactions)
      .where(eq(journalTransactions.projectCode, cleanCode))
      .limit(1);
    if (journalRef) {
      throw new ApiError(
        409,
        "PROJECT_IN_USE",
        `Proyek '${cleanCode}' tidak dapat dihapus karena sudah memiliki transaksi di Jurnal Umum.`
      );
    }

    const [approvalRef] = await tx
      .select({ id: approvals.id })
      .from(approvals)
      .where(eq(approvals.projectCode, cleanCode))
      .limit(1);
    if (approvalRef) {
      throw new ApiError(
        409,
        "PROJECT_IN_USE",
        `Proyek '${cleanCode}' tidak dapat dihapus karena memiliki pengajuan dana.`
      );
    }

    const allDisb = await tx
      .select({ id: disbursements.id, paidProjects: disbursements.paidProjects })
      .from(disbursements);
    const hasDisbRef = allDisb.some(
      (d) =>
        Array.isArray(d.paidProjects) &&
        d.paidProjects.some((entry) => {
          const rec = entry as Record<string, unknown>;
          return rec.projectCode === cleanCode || rec.code === cleanCode;
        })
    );
    if (hasDisbRef) {
      throw new ApiError(
        409,
        "PROJECT_IN_USE",
        `Proyek '${cleanCode}' tidak dapat dihapus karena tercatat pada riwayat pencairan.`
      );
    }

    await tx.delete(projects).where(eq(projects.code, cleanCode));
    await tx.delete(documents).where(eq(documents.projectCode, cleanCode));

    if (existing.internalPoCode) {
      await syncPoItemsAndAggregatesTx(tx, existing.internalPoCode, company);
    }

    await recordAuditLog(tx, {
      action: "DELETE_PROJECT",
      entityType: "PROJECT",
      entityId: cleanCode,
      actor: actor.user,
      details: {
        message: `Menghapus item proyek ${cleanCode} (${existing.name}).`,
        code: cleanCode,
        poNumber: existing.poNumber,
      },
      ipAddress,
    });
  });
}

/**
 * Computes PO-level anti-double-counting recap with PPN-excluded Gross/Net Margin totals
 * and configurable platform fee (`company.platformFeeRate`).
 */
export async function getProjectRecap(
  filters?: ListProjectsFilters
): Promise<ProjectRecapSummaryDTO> {
  const [poRows, projectRows, approvedTxs, company] = await Promise.all([
    db.select().from(purchaseOrders),
    db
      .select()
      .from(projects)
      .orderBy(asc(projects.poItemIndex), asc(projects.code)),
    db
      .select({
        projectCode: journalTransactions.projectCode,
        debitAccount: journalTransactions.debitAccount,
        debit: journalTransactions.debit,
      })
      .from(journalTransactions)
      .where(eq(journalTransactions.status, "approved")),
    getCompanyProfile(),
  ]);

  // Index approved journal debits per projectCode for modal/shipping fallback
  const journalStatsByCode = new Map<
    string,
    { modal1114: number; modal1115: number; hpp5100: number; ship5200: number }
  >();
  for (const tx of approvedTxs) {
    if (!tx.projectCode) continue;
    const rec = journalStatsByCode.get(tx.projectCode) ?? {
      modal1114: 0,
      modal1115: 0,
      hpp5100: 0,
      ship5200: 0,
    };
    const amt = parseNum(tx.debit);
    if (tx.debitAccount === "1114") rec.modal1114 += amt;
    if (tx.debitAccount === "1115") rec.modal1115 += amt;
    if (tx.debitAccount === "5100") rec.hpp5100 += amt;
    if (tx.debitAccount === "5200") rec.ship5200 += amt;
    journalStatsByCode.set(tx.projectCode, rec);
  }

  const poById = new Map<string, PurchaseOrderDTO>();
  const poByNumber = new Map<string, PurchaseOrderDTO>();
  for (const row of poRows) {
    const dto = toPurchaseOrderDTO(row);
    poById.set(dto.id, dto);
    if (dto.poNumber.trim()) poByNumber.set(dto.poNumber.trim(), dto);
  }

  const itemsByPoId = new Map<string, ProjectItemDTO[]>();
  const orphanItems: ProjectItemDTO[] = [];
  for (const projRow of projectRows) {
    const parentPo =
      (projRow.internalPoCode ? poById.get(projRow.internalPoCode) : undefined) ??
      (projRow.poNumber ? poByNumber.get(projRow.poNumber.trim()) : undefined) ??
      null;
    const dto = toProjectItemDTO(projRow, parentPo, company);
    if (parentPo) {
      const list = itemsByPoId.get(parentPo.id) ?? [];
      list.push(dto);
      itemsByPoId.set(parentPo.id, list);
    } else {
      orphanItems.push(dto);
    }
  }

  let poEntries: ProjectRecapPoRowDTO[] = poRows.map((poRow) => {
    const po = poById.get(poRow.id)!;
    const items = itemsByPoId.get(po.id) ?? [];
    const aggregate = buildPoAggregate(po, items, company);

    const activeItems = aggregate.isCancelled
      ? items
      : items.filter((it) => it.operationalStatus !== "DIBATALKAN");

    // Effective buy total: explicit item buyTotal or fallback from approved journals
    const buyTotal = roundPrecision(
      activeItems.reduce((sum, it) => {
        if (it.buyTotal > 0) return sum + it.buyTotal;
        const j = journalStatsByCode.get(it.code);
        const fallbackBuy = j
          ? j.modal1114 > 0
            ? j.modal1114
            : j.modal1115 > 0
              ? j.modal1115
              : j.hpp5100
          : 0;
        return sum + fallbackBuy;
      }, 0)
    );

    const shippingCost = roundPrecision(
      activeItems.reduce((sum, it) => {
        if (it.isFreeShipping) return sum;
        if (it.shippingCost > 0) return sum + it.shippingCost;
        const j = journalStatsByCode.get(it.code);
        return sum + (j?.ship5200 ?? 0);
      }, 0)
    );

    const nilaiBarang =
      aggregate.nilaiBarang > 0
        ? aggregate.nilaiBarang
        : extractNilaiBarangFromContract(po.contractValue, po.hasPpn);

    const tax =
      nilaiBarang > 0
        ? calculatePoTax(nilaiBarang, po.hasPpn)
        : {
            dpp: po.dppAmount,
            ppn: po.ppnAmount,
            contractValue: po.contractValue,
          };

    const platformFee = calculatePlatformFee(
      nilaiBarang,
      company.platformFeeEnabled && po.isPadi,
      company.platformFeeRate
    );
    const pphAmount = aggregate.pphAmount;
    const margins = computeProjectMargins({
      poTotalBeforeTax: nilaiBarang,
      buyTotal,
      shippingCost,
      platformFee,
      pphAmount,
    });

    return {
      po,
      items,
      itemCount: items.length,
      nilaiBarang,
      dppAmount: tax.dpp,
      ppnAmount: tax.ppn,
      contractValue: tax.contractValue,
      buyTotal,
      shippingCost,
      platformFee,
      pphAmount,
      grossMargin: margins.grossMargin,
      netMargin: margins.netMargin,
      netMarginPercent: margins.netMarginPercent,
      aggregate: {
        ...aggregate,
        buyTotal,
        shippingCost,
        platformFee,
        grossMargin: margins.grossMargin,
        netMargin: margins.netMargin,
        netMarginPercent: margins.netMarginPercent,
      },
    };
  });

  // Include any orphan projects without a purchaseOrders parent as standalone entries
  for (const orphan of orphanItems) {
    const syntheticPo: PurchaseOrderDTO = {
      id: orphan.code,
      poNumber: orphan.poNumber || orphan.code,
      vsoNumber: orphan.vsoNumber,
      clientName: orphan.clientName,
      plant: orphan.plant || "",
      poDate: orphan.poDate,
      dueDate: orphan.dueDate,
      orderCategory: orphan.orderCategory,
      isPadi: orphan.isPadi,
      hasPpn: orphan.hasPpn,
      notes: null,
      invoiceNumber: orphan.invoiceNumber,
      invoiceDate: orphan.invoiceDate,
      taxInvoiceNumber: orphan.taxInvoiceNumber,
      taxInvoiceDate: null,
      bastNumber: orphan.bastNumber,
      bastDate: orphan.bastDate,
      disbursementStatus: orphan.disbursementStatus,
      paymentDate: orphan.paidDate,
      disbursementBank: null,
      disbursementRef: orphan.disbursementId,
      poFileUrl: null,
      poFileName: null,
      invoiceFileUrl: orphan.invoiceFileUrl,
      invoiceFileName: orphan.invoiceFileName,
      taxInvoiceFileUrl: orphan.fakturFileUrl,
      taxInvoiceFileName: orphan.fakturFileName,
      bastFileUrl: orphan.bastFileUrl,
      bastFileName: orphan.bastFileName,
      dppAmount: orphan.dppAmount,
      ppnAmount: orphan.ppnAmount,
      pphAmount: orphan.pphAmount,
      contractValue: orphan.contractValue,
      padiFeeEstimate: orphan.padiFeeEstimate,
      padiNetEstimate: orphan.padiNetEstimate,
      bankReceived: orphan.bankReceived,
      createdAt: orphan.createdAt,
      updatedAt: orphan.updatedAt,
    };
    const aggregate = buildPoAggregate(syntheticPo, [orphan], company);
    poEntries.push({
      po: syntheticPo,
      items: [orphan],
      itemCount: 1,
      nilaiBarang: orphan.poTotalBeforeTax,
      dppAmount: orphan.dppAmount,
      ppnAmount: orphan.ppnAmount,
      contractValue: orphan.contractValue,
      buyTotal: orphan.buyTotal,
      shippingCost: orphan.shippingCost,
      platformFee: orphan.padiFeeEstimate,
      pphAmount: orphan.pphAmount,
      grossMargin: orphan.grossMargin,
      netMargin: orphan.netMargin,
      netMarginPercent: orphan.netMarginPercent,
      aggregate,
    });
  }

  // Apply optional filters
  if (filters) {
    const q = filters.search?.trim().toLowerCase() ?? "";
    const plant = filters.plant?.trim();
    const status = filters.status?.trim().toUpperCase();
    const orderCat = filters.orderCategory?.trim().toUpperCase();
    const clientType = filters.clientType?.trim().toUpperCase();

    poEntries = poEntries.filter(({ po, items, aggregate }) => {
      if (plant && plant !== "ALL") {
        if (po.plant.trim().toLowerCase() !== plant.toLowerCase()) return false;
      }
      if (orderCat && orderCat !== "ALL") {
        if (po.orderCategory !== orderCat) return false;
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
          aggregate.status !== status &&
          !items.some((it) => it.operationalStatus === status)
        ) {
          return false;
        }
      }
      if (q) {
        const poMatch =
          po.id.toLowerCase().includes(q) ||
          po.poNumber.toLowerCase().includes(q) ||
          (po.vsoNumber ?? "").toLowerCase().includes(q) ||
          (po.invoiceNumber ?? "").toLowerCase().includes(q) ||
          po.clientName.toLowerCase().includes(q) ||
          po.plant.toLowerCase().includes(q);
        const itemMatch = items.some(
          (it) =>
            it.code.toLowerCase().includes(q) ||
            it.name.toLowerCase().includes(q) ||
            (it.mmNumber ?? "").toLowerCase().includes(q)
        );
        if (!poMatch && !itemMatch) return false;
      }
      return true;
    });
  }

  // Sort newest PO numeric ID first
  poEntries.sort((a, b) => {
    const mA = a.po.id.match(/^PO-(\d+)$/i);
    const mB = b.po.id.match(/^PO-(\d+)$/i);
    const nA = mA ? parseInt(mA[1]!, 10) : 0;
    const nB = mB ? parseInt(mB[1]!, 10) : 0;
    if (nA !== nB) return nB - nA;
    return b.po.id.localeCompare(a.po.id);
  });

  const statusCounts: Record<string, number> = {
    ALL: poEntries.length,
  };
  for (const st of OPERATIONAL_STATUSES) {
    statusCounts[st] = 0;
  }

  let totalItems = 0;
  let totalNilaiBarang = 0;
  let totalDpp = 0;
  let totalPpn = 0;
  let totalContractValue = 0;
  let totalBuyCost = 0;
  let totalShippingCost = 0;
  let totalPlatformFee = 0;
  let totalPph = 0;

  const includeCancelledInTotals =
    filters?.status?.trim().toUpperCase() === "DIBATALKAN";

  for (const entry of poEntries) {
    const mappedStatus: OperationalStatus =
      entry.aggregate.status === "DIBATALKAN"
        ? "DIBATALKAN"
        : entry.aggregate.status === "SELESAI"
          ? "SELESAI"
          : entry.aggregate.status === "SUDAH_INVOICE"
            ? "INVOICE_TERBIT"
            : entry.aggregate.status === "SIAP_INVOICE"
              ? "KIRIM_PLANT"
              : entry.aggregate.status === "SEBAGIAN_BELI"
                ? "SUDAH_DIBELI"
                : "PO_BARU";
    statusCounts[mappedStatus] = (statusCounts[mappedStatus] ?? 0) + 1;
    statusCounts[entry.aggregate.status] =
      (statusCounts[entry.aggregate.status] ?? 0) + 1;

    if (!includeCancelledInTotals && entry.aggregate.isCancelled) {
      continue;
    }

    totalItems += entry.itemCount;
    totalNilaiBarang = roundPrecision(totalNilaiBarang + entry.nilaiBarang);
    totalDpp = roundPrecision(totalDpp + entry.dppAmount);
    totalPpn = roundPrecision(totalPpn + entry.ppnAmount);
    totalContractValue = roundPrecision(totalContractValue + entry.contractValue);
    totalBuyCost = roundPrecision(totalBuyCost + entry.buyTotal);
    totalShippingCost = roundPrecision(totalShippingCost + entry.shippingCost);
    totalPlatformFee = roundPrecision(totalPlatformFee + entry.platformFee);
    totalPph = roundPrecision(totalPph + entry.pphAmount);
  }

  const totalMargins = computeProjectMargins({
    poTotalBeforeTax: totalNilaiBarang,
    buyTotal: totalBuyCost,
    shippingCost: totalShippingCost,
    platformFee: totalPlatformFee,
    pphAmount: totalPph,
  });

  return {
    pos: poEntries,
    totals: {
      totalPos: poEntries.length,
      totalItems,
      totalNilaiBarang,
      totalDpp,
      totalPpn,
      totalContractValue,
      totalBuyCost,
      totalShippingCost,
      totalPlatformFee,
      totalPph,
      totalGrossMargin: totalMargins.grossMargin,
      totalNetMargin: totalMargins.netMargin,
      netMarginPercent: totalMargins.netMarginPercent,
      statusCounts,
    },
  };
}
