import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  generatedDocuments,
  journalTransactions,
  projects,
  purchaseOrders,
} from "@/db/schema";
import {
  calculatePoTax,
  extractNilaiBarangFromContract,
  roundPrecision,
} from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { getNextInvoiceSequence } from "@/lib/invoice-number";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import {
  assertDateNotInClosedPeriod,
  type DbOrTx,
  upsertDeterministicJournal,
} from "@/services/accounting/journal-service";
import { recordAuditLog } from "@/services/admin/audit-service";
import {
  type CompanyProfileDTO,
  getCompanyProfile,
} from "@/services/admin/company-service";
import {
  buildPoAggregate,
  normalizeDateStr,
  normalizeNullableText,
  parseNum,
  type ProjectItemDTO,
  type PurchaseOrderAggregateDTO,
  type PurchaseOrderDTO,
  syncPoItemsAndAggregatesTx,
  toProjectItemDTO,
  toPurchaseOrderDTO,
} from "@/services/projects/po-service";
import {
  deriveInternalPhase,
  deriveOperationalStatus,
  normalizeOperationalStatus,
} from "@/services/projects/status-service";

export interface PoOpenModalSummary {
  cutoffDate: string | null;
  preCutoffOpen1114: number;
  postCutoffOpen1114: number;
  directOpen1115: number;
  effectiveOpen1115: number;
  effectiveOpen1114: number;
}

export interface InvoicingPoGroupDTO {
  po: PurchaseOrderDTO;
  items: ProjectItemDTO[];
  aggregate: PurchaseOrderAggregateDTO;
  isLegacyInvoice: boolean;
}

export interface ListInvoicingQueueFilters {
  search?: string;
  plant?: string;
  orderCategory?: string;
}

export interface ListInvoicingQueueResult {
  readyToInvoice: InvoicingPoGroupDTO[];
  unshippedPreInvoice: InvoicingPoGroupDTO[];
  alreadyInvoiced: InvoicingPoGroupDTO[];
  plants: string[];
  totals: {
    readyCount: number;
    readyContractTotal: number;
    unshippedCount: number;
    invoicedCount: number;
    invoicedContractTotal: number;
  };
  companyProfile: {
    name: string;
    bankName: string | null;
    bankAccountNumber: string | null;
    bankAccountHolder: string | null;
    invoiceNumberFormat: string | null;
    stampUrl: string | null;
    directorSignatureUrl: string | null;
  };
  company: CompanyProfileDTO;
  nextInvoiceSequence: number;
}

export interface IssuePoInvoiceResult {
  po: PurchaseOrderDTO;
  items: ProjectItemDTO[];
  aggregate: PurchaseOrderAggregateDTO;
  isLegacyInvoice: boolean;
  postedJournalIds: string[];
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
      "Tanggal invoice / faktur wajib menggunakan format YYYY-MM-DD."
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
      `Tanggal invoice / faktur tidak valid: ${clean}.`
    );
  }
  return clean;
}

const safeInvoiceAssetUrlSchema = z
  .string()
  .trim()
  .max(8_000_000, "Ukuran URL atau berkas lampiran terlalu besar.")
  .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: true }), {
    message:
      "URL berkas tidak aman. Hanya path '/', http(s), atau data URI gambar/PDF base64 yang diizinkan.",
  })
  .nullable()
  .optional();

const optionalDateStringSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.string().trim().max(32).nullable().optional()
);

export const issuePoInvoiceSchema = z
  .object({
    invoiceNumber: z
      .string({ required_error: "Nomor Invoice wajib diisi." })
      .trim()
      .min(1, "Nomor Invoice wajib diisi.")
      .max(120, "Nomor Invoice maksimal 120 karakter."),
    invoiceDate: optionalDateStringSchema,
    taxInvoiceNumber: z.string().trim().max(120).nullable().optional(),
    fakturPajakNumber: z.string().trim().max(120).nullable().optional(),
    taxInvoiceDate: optionalDateStringSchema,
    invoiceFileUrl: safeInvoiceAssetUrlSchema,
    invoiceFileName: z.string().trim().max(255).nullable().optional(),
    taxInvoiceFileUrl: safeInvoiceAssetUrlSchema,
    fakturFileUrl: safeInvoiceAssetUrlSchema,
    taxInvoiceFileName: z.string().trim().max(255).nullable().optional(),
    fakturFileName: z.string().trim().max(255).nullable().optional(),
  })
  .transform((val) => ({
    invoiceNumber: val.invoiceNumber,
    invoiceDate: val.invoiceDate ?? null,
    taxInvoiceNumber:
      val.taxInvoiceNumber !== undefined
        ? val.taxInvoiceNumber
        : val.fakturPajakNumber,
    taxInvoiceDate: val.taxInvoiceDate ?? null,
    invoiceFileUrl: val.invoiceFileUrl,
    invoiceFileName: val.invoiceFileName,
    taxInvoiceFileUrl:
      val.taxInvoiceFileUrl !== undefined
        ? val.taxInvoiceFileUrl
        : val.fakturFileUrl,
    taxInvoiceFileName:
      val.taxInvoiceFileName !== undefined
        ? val.taxInvoiceFileName
        : val.fakturFileName,
  }));

export type IssuePoInvoiceInput = z.input<typeof issuePoInvoiceSchema>;

/**
 * Resolves the cut-off-aware open modal balance in accounts `1114` and `1115`
 * across all journals linked to a PO or its child project codes, ensuring neither
 * account can ever be credited into a negative balance.
 */
export async function resolvePoOpenModalTx(
  tx: DbOrTx,
  poId: string,
  childCodes: readonly string[],
  options?: { excludeTxIds?: readonly string[] }
): Promise<PoOpenModalSummary> {
  const cutoffCandidates = await tx
    .select({
      id: journalTransactions.id,
      date: journalTransactions.date,
    })
    .from(journalTransactions)
    .where(
      and(
        eq(journalTransactions.status, "approved"),
        or(
          eq(journalTransactions.id, "TX-0453"),
          and(
            eq(journalTransactions.debitAccount, "1115"),
            eq(journalTransactions.creditAccount, "1114"),
            or(
              isNull(journalTransactions.projectCode),
              eq(journalTransactions.projectCode, ""),
              eq(journalTransactions.projectCode, "-")
            )
          )
        )
      )
    )
    .limit(5);

  const cutoffTx =
    cutoffCandidates.find((c) => c.id === "TX-0453") ?? cutoffCandidates[0];
  const cutoffDate = cutoffTx?.date
    ? String(cutoffTx.date).slice(0, 10)
    : null;

  const poTxFilter =
    childCodes.length > 0
      ? or(
          eq(journalTransactions.id, `TX-INV-${poId}`),
          inArray(journalTransactions.projectCode, [...childCodes])
        )
      : eq(journalTransactions.id, `TX-INV-${poId}`);

  const relatedTxs = await tx
    .select({
      id: journalTransactions.id,
      date: journalTransactions.date,
      debitAccount: journalTransactions.debitAccount,
      debit: journalTransactions.debit,
      creditAccount: journalTransactions.creditAccount,
      credit: journalTransactions.credit,
    })
    .from(journalTransactions)
    .where(and(eq(journalTransactions.status, "approved"), poTxFilter));

  const excludeSet = new Set(options?.excludeTxIds ?? []);
  let preCutoffOpen1114 = 0;
  let postCutoffOpen1114 = 0;
  let directOpen1115 = 0;

  for (const row of relatedTxs) {
    if (excludeSet.has(row.id)) continue;
    const txDate = String(row.date || "").slice(0, 10);
    const isPreCutoff = Boolean(cutoffDate && txDate && txDate <= cutoffDate);
    const debitVal = Number(row.debit ?? 0);
    const creditVal = Number(row.credit ?? 0);

    if (row.debitAccount === "1115") directOpen1115 += debitVal;
    if (row.creditAccount === "1115") directOpen1115 -= creditVal;

    if (row.debitAccount === "1114") {
      if (isPreCutoff) preCutoffOpen1114 += debitVal;
      else postCutoffOpen1114 += debitVal;
    }
    if (row.creditAccount === "1114") {
      if (isPreCutoff) preCutoffOpen1114 -= creditVal;
      else postCutoffOpen1114 -= creditVal;
    }
  }

  const roundedPre = roundPrecision(preCutoffOpen1114);
  const roundedPost = roundPrecision(postCutoffOpen1114);
  const roundedDirect1115 = roundPrecision(directOpen1115);

  const transferredTo1115 = cutoffDate ? Math.max(0, roundedPre) : 0;
  const effectiveOpen1115 = roundPrecision(
    Math.max(0, roundedDirect1115 + transferredTo1115)
  );
  const effectiveOpen1114 = roundPrecision(Math.max(0, roundedPost));

  return {
    cutoffDate,
    preCutoffOpen1114: roundedPre,
    postCutoffOpen1114: roundedPost,
    directOpen1115: roundedDirect1115,
    effectiveOpen1115,
    effectiveOpen1114,
  };
}

function buildGroupDto(
  poRow: typeof purchaseOrders.$inferSelect,
  childRows: Array<typeof projects.$inferSelect>,
  company: CompanyProfileDTO
): InvoicingPoGroupDTO {
  const poDto = toPurchaseOrderDTO(poRow);
  const itemDtos = childRows.map((c) => toProjectItemDTO(c, poDto, company));
  const aggregate = buildPoAggregate(poDto, itemDtos, company);
  const activeItems = itemDtos.filter(
    (it) => it.operationalStatus !== "DIBATALKAN"
  );
  const isLegacyInvoice =
    activeItems.length > 0 && activeItems.every((it) => it.isLegacyInvoice);

  return {
    po: poDto,
    items: itemDtos,
    aggregate,
    isLegacyInvoice,
  };
}

/**
 * Lists undisbursed, non-cancelled Purchase Orders grouped into `Siap Tagih (Belum Invoice)`,
 * `Belum Semua Kirim`, and `Sudah Terbit Invoice (Menunggu Cair)`.
 */
export async function listInvoicingQueue(
  filters?: ListInvoicingQueueFilters
): Promise<ListInvoicingQueueResult> {
  const [poRows, projectRows, company, genDocRows] = await Promise.all([
    db
      .select()
      .from(purchaseOrders)
      .orderBy(desc(purchaseOrders.poDate), desc(purchaseOrders.createdAt)),
    db
      .select()
      .from(projects)
      .orderBy(asc(projects.poItemIndex), asc(projects.code)),
    getCompanyProfile(),
    db
      .select({ docNumber: generatedDocuments.docNumber })
      .from(generatedDocuments)
      .where(eq(generatedDocuments.docType, "FAKTUR_KWITANSI")),
  ]);

  const nextInvoiceSequence = getNextInvoiceSequence(
    projectRows,
    poRows,
    genDocRows.map((d) => d.docNumber)
  );

  const projectsByPoId = new Map<string, Array<typeof projects.$inferSelect>>();
  const plantsSet = new Set<string>();

  for (const proj of projectRows) {
    if (proj.plant?.trim()) plantsSet.add(proj.plant.trim());
    if (!proj.internalPoCode) continue;
    const bucket = projectsByPoId.get(proj.internalPoCode) ?? [];
    bucket.push(proj);
    projectsByPoId.set(proj.internalPoCode, bucket);
  }
  for (const po of poRows) {
    if (po.plant?.trim()) plantsSet.add(po.plant.trim());
  }

  const search = filters?.search?.trim().toLowerCase() ?? "";
  const plantFilter = filters?.plant?.trim() ?? "";
  const categoryFilter = filters?.orderCategory?.trim().toUpperCase() ?? "";

  const readyToInvoice: InvoicingPoGroupDTO[] = [];
  const unshippedPreInvoice: InvoicingPoGroupDTO[] = [];
  const alreadyInvoiced: InvoicingPoGroupDTO[] = [];

  for (const poRow of poRows) {
    const children = projectsByPoId.get(poRow.id) ?? [];
    const group = buildGroupDto(poRow, children, company);

    if (group.aggregate.isCancelled || group.aggregate.isCair) {
      continue;
    }

    if (
      plantFilter &&
      plantFilter !== "ALL" &&
      group.po.plant.trim().toLowerCase() !== plantFilter.toLowerCase()
    ) {
      continue;
    }

    if (
      categoryFilter &&
      categoryFilter !== "ALL" &&
      group.po.orderCategory !== categoryFilter
    ) {
      continue;
    }

    if (search) {
      const hay = [
        group.po.id,
        group.po.poNumber,
        group.po.vsoNumber ?? "",
        group.po.clientName,
        group.po.plant,
        group.po.invoiceNumber ?? "",
        group.po.taxInvoiceNumber ?? "",
        ...group.items.map((it) => `${it.code} ${it.name}`),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(search)) continue;
    }

    if (group.aggregate.status === "SUDAH_INVOICE") {
      alreadyInvoiced.push(group);
    } else if (group.aggregate.status === "SIAP_INVOICE") {
      readyToInvoice.push(group);
    } else {
      unshippedPreInvoice.push(group);
    }
  }

  return {
    readyToInvoice,
    unshippedPreInvoice,
    alreadyInvoiced,
    plants: Array.from(plantsSet).sort((a, b) => a.localeCompare(b)),
    totals: {
      readyCount: readyToInvoice.length,
      readyContractTotal: roundPrecision(
        readyToInvoice.reduce((s, g) => s + g.aggregate.contractValue, 0)
      ),
      unshippedCount: unshippedPreInvoice.length,
      invoicedCount: alreadyInvoiced.length,
      invoicedContractTotal: roundPrecision(
        alreadyInvoiced.reduce((s, g) => s + g.aggregate.contractValue, 0)
      ),
    },
    companyProfile: {
      name: company.name,
      bankName: company.bankName,
      bankAccountNumber: company.bankAccountNumber,
      bankAccountHolder: company.bankAccountHolder,
      invoiceNumberFormat: company.invoiceNumberFormat,
      stampUrl: company.stampUrl,
      directorSignatureUrl: company.directorSignatureUrl,
    },
    company,
    nextInvoiceSequence,
  };
}

/**
 * Issues or updates a PO-level invoice atomically inside a `FOR UPDATE` transaction:
 * syncs invoice/faktur metadata across the PO and active child items, and for non-legacy POs
 * posts idempotent `TX-INV-<poId>` (`1115 -> 1114`) and `TX-PPN-INV-<poId>` (`5180 -> 2400`) journals.
 */
export async function issuePoInvoice(
  poId: string,
  input: IssuePoInvoiceInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<IssuePoInvoiceResult> {
  if (!hasPermission(actor, "invoicing.issue")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'invoicing.issue'."
    );
  }

  const cleanPoId = poId.trim();
  if (!cleanPoId) {
    throw new ApiError(400, "INVALID_PO_ID", "ID Purchase Order wajib diisi.");
  }

  const parsedResult = issuePoInvoiceSchema.safeParse(input);
  if (!parsedResult.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsedResult.error.issues[0]?.message || "Data invoice PO tidak valid.",
      parsedResult.error.issues
    );
  }
  const parsed = parsedResult.data;

  const invoiceDate = parseValidIsoDate(parsed.invoiceDate ?? todayIsoDate());
  const taxInvoiceDate = parsed.taxInvoiceDate
    ? parseValidIsoDate(parsed.taxInvoiceDate)
    : invoiceDate;
  const invoiceNumber = parsed.invoiceNumber.trim();
  const taxInvoiceNumber =
    parsed.taxInvoiceNumber !== undefined
      ? normalizeNullableText(parsed.taxInvoiceNumber)
      : undefined;
  const invoiceFileUrl =
    parsed.invoiceFileUrl !== undefined
      ? normalizeNullableText(parsed.invoiceFileUrl)
      : undefined;
  const invoiceFileName =
    parsed.invoiceFileName !== undefined
      ? normalizeNullableText(parsed.invoiceFileName)
      : undefined;
  const taxInvoiceFileUrl =
    parsed.taxInvoiceFileUrl !== undefined
      ? normalizeNullableText(parsed.taxInvoiceFileUrl)
      : undefined;
  const taxInvoiceFileName =
    parsed.taxInvoiceFileName !== undefined
      ? normalizeNullableText(parsed.taxInvoiceFileName)
      : undefined;

  const company = await getCompanyProfile();

  return db.transaction(async (tx) => {
    const [lockedPo] = await tx
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, cleanPoId))
      .for("update");

    if (!lockedPo) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        `Purchase Order '${cleanPoId}' tidak ditemukan.`
      );
    }

    const lockedChildren = await tx
      .select()
      .from(projects)
      .where(eq(projects.internalPoCode, cleanPoId))
      .orderBy(asc(projects.code))
      .for("update");

    const activeChildren = lockedChildren.filter(
      (c) => normalizeOperationalStatus(c.workStatus) !== "DIBATALKAN"
    );

    if (lockedChildren.length > 0 && activeChildren.length === 0) {
      throw new ApiError(
        409,
        "PROJECT_CANCELLED",
        `PO '${lockedPo.poNumber}' berstatus DIBATALKAN dan tidak dapat diterbitkan invoice.`
      );
    }

    await assertDateNotInClosedPeriod(invoiceDate, tx);

    const nextTaxInvoiceNumber =
      taxInvoiceNumber !== undefined
        ? taxInvoiceNumber
        : lockedPo.taxInvoiceNumber;
    const nextTaxInvoiceDate = nextTaxInvoiceNumber
      ? taxInvoiceDate
      : normalizeDateStr(lockedPo.taxInvoiceDate);
    const nextInvoiceFileUrl =
      invoiceFileUrl !== undefined ? invoiceFileUrl : lockedPo.invoiceFileUrl;
    const nextInvoiceFileName =
      invoiceFileName !== undefined
        ? invoiceFileName
        : lockedPo.invoiceFileName;
    const nextTaxInvoiceFileUrl =
      taxInvoiceFileUrl !== undefined
        ? taxInvoiceFileUrl
        : lockedPo.taxInvoiceFileUrl;
    const nextTaxInvoiceFileName =
      taxInvoiceFileName !== undefined
        ? taxInvoiceFileName
        : lockedPo.taxInvoiceFileName;

    await tx
      .update(purchaseOrders)
      .set({
        invoiceNumber,
        invoiceDate,
        taxInvoiceNumber: nextTaxInvoiceNumber,
        taxInvoiceDate: nextTaxInvoiceDate,
        invoiceFileUrl: nextInvoiceFileUrl,
        invoiceFileName: nextInvoiceFileName,
        taxInvoiceFileUrl: nextTaxInvoiceFileUrl,
        taxInvoiceFileName: nextTaxInvoiceFileName,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, cleanPoId));

    const poIsCair =
      (lockedPo.disbursementStatus ?? "").trim().toUpperCase() === "CAIR";

    for (const child of activeChildren) {
      const childIsCair =
        poIsCair ||
        (child.disbursementStatus ?? "").trim().toUpperCase() === "CAIR";
      const nextStatus = childIsCair
        ? "SELESAI"
        : deriveOperationalStatus(
            {
              ...child,
              workStatus: "INVOICE_TERBIT",
              invoiceNumber,
              invoiceDate,
              taxInvoiceNumber: nextTaxInvoiceNumber,
            },
            {
              disbursementStatus: lockedPo.disbursementStatus,
              invoiceNumber,
              invoiceDate,
              taxInvoiceNumber: nextTaxInvoiceNumber,
            }
          );

      await tx
        .update(projects)
        .set({
          invoiceNumber,
          invoiceDate,
          taxInvoiceNumber: nextTaxInvoiceNumber,
          fakturPajakNumber: nextTaxInvoiceNumber,
          invoiceFileUrl:
            invoiceFileUrl !== undefined
              ? invoiceFileUrl
              : child.invoiceFileUrl,
          invoiceFileName:
            invoiceFileName !== undefined
              ? invoiceFileName
              : child.invoiceFileName,
          fakturFileUrl:
            taxInvoiceFileUrl !== undefined
              ? taxInvoiceFileUrl
              : child.fakturFileUrl,
          fakturFileName:
            taxInvoiceFileName !== undefined
              ? taxInvoiceFileName
              : child.fakturFileName,
          workStatus: nextStatus,
          currentPhase: deriveInternalPhase(nextStatus, child),
          updatedAt: new Date(),
        })
        .where(eq(projects.code, child.code));
    }

    const syncedPo = await syncPoItemsAndAggregatesTx(tx, cleanPoId, company);
    const updatedChildren = await tx
      .select()
      .from(projects)
      .where(eq(projects.internalPoCode, cleanPoId))
      .orderBy(asc(projects.poItemIndex), asc(projects.code));

    const nonLegacyChildren = updatedChildren.filter(
      (c) =>
        normalizeOperationalStatus(c.workStatus) !== "DIBATALKAN" &&
        !Boolean(c.isLegacyInvoice)
    );
    const isLegacyPo =
      activeChildren.length > 0 && nonLegacyChildren.length === 0;

    const poInvTxId = `TX-INV-${cleanPoId}`;
    const poPpnTxId = `TX-PPN-INV-${cleanPoId}`;
    const legacyPerItemIds = activeChildren.flatMap((c) => [
      `TX-INV-${c.code}`,
      `TX-PPN-INV-${c.code}`,
    ]);
    const postedJournalIds: string[] = [];

    if (isLegacyPo) {
      // Legacy cut-off POs record physical metadata only — zero 1115/1114 or 5180/2400 journals
      if (!poIsCair) {
        const staleIds = [poInvTxId, poPpnTxId, ...legacyPerItemIds];
        const existingStale = await tx
          .select({ id: journalTransactions.id, date: journalTransactions.date })
          .from(journalTransactions)
          .where(inArray(journalTransactions.id, staleIds));
        if (existingStale.length > 0) {
          for (const s of existingStale) {
            await assertDateNotInClosedPeriod(String(s.date).slice(0, 10), tx);
          }
          await tx
            .delete(journalTransactions)
            .where(
              inArray(
                journalTransactions.id,
                existingStale.map((s) => s.id)
              )
            );
        }
      }
    } else {
      const nonLegacyCodes = nonLegacyChildren.map((c) => c.code);
      const primaryProjectCode = nonLegacyCodes[0] ?? null;

      const nonLegacyNilaiBarang = roundPrecision(
        nonLegacyChildren.reduce((sum, c) => {
          const stored = parseNum(c.poTotalBeforeTax);
          if (stored > 0) return sum + stored;
          const qty = parseNum(c.qty) || 1;
          const unitPrice = parseNum(c.poUnitPrice);
          if (qty > 0 && unitPrice > 0) return sum + roundPrecision(qty * unitPrice);
          return (
            sum +
            extractNilaiBarangFromContract(
              parseNum(c.contractValue),
              Boolean(c.hasPpn ?? true)
            )
          );
        }, 0)
      );
      const poHasPpn = Boolean(syncedPo.hasPpn);
      const { ppn: ppnAmount } = calculatePoTax(nonLegacyNilaiBarang, poHasPpn);

      // Consolidate any legacy per-item TX-INV-* / TX-PPN-INV-* rows onto the PO-level deterministic IDs
      const perItemCandidateIds = nonLegacyCodes.flatMap((code) => [
        `TX-INV-${code}`,
        `TX-PPN-INV-${code}`,
      ]);
      const existingEstafetTxs = await tx
        .select({
          id: journalTransactions.id,
          date: journalTransactions.date,
          debitAccount: journalTransactions.debitAccount,
          creditAccount: journalTransactions.creditAccount,
          voucherNo: journalTransactions.voucherNo,
        })
        .from(journalTransactions)
        .where(
          or(
            eq(journalTransactions.id, poInvTxId),
            eq(journalTransactions.id, poPpnTxId),
            ...(perItemCandidateIds.length > 0
              ? [inArray(journalTransactions.id, perItemCandidateIds)]
              : []),
            ...(nonLegacyCodes.length > 0
              ? [
                  and(
                    inArray(journalTransactions.projectCode, nonLegacyCodes),
                    eq(journalTransactions.debitAccount, "1115"),
                    eq(journalTransactions.creditAccount, "1114")
                  ),
                ]
              : [])
          )
        );

      const excludeIdsForOpen1114 = existingEstafetTxs
        .filter(
          (t) =>
            t.id === poInvTxId ||
            (t.debitAccount === "1115" &&
              t.creditAccount === "1114" &&
              (t.id.startsWith("TX-INV-") ||
                (t.voucherNo ?? "").startsWith("VCH-INV-")))
        )
        .map((t) => t.id);

      // When PO is already CAIR, never delete existing 1115/1114 relay rows (TX-INV-<code>) since
      // we do not recreate TX-INV-<poId> for CAIR POs; preserve existing 1115/1114 balance against DISB-*.
      const oldPerItemToRemove = existingEstafetTxs.filter((t) => {
        if (t.id === poInvTxId || t.id === poPpnTxId) return false;
        const isModalRelay =
          t.id.startsWith("TX-INV-") ||
          (t.debitAccount === "1115" &&
            t.creditAccount === "1114" &&
            (t.voucherNo ?? "").startsWith("VCH-INV-"));
        if (poIsCair && isModalRelay) {
          return false;
        }
        const isPpnAccrual = t.id.startsWith("TX-PPN-INV-");
        if (poIsCair && isPpnAccrual && !(poHasPpn && ppnAmount > 0)) {
          return false;
        }
        return perItemCandidateIds.includes(t.id) || isModalRelay;
      });
      if (oldPerItemToRemove.length > 0) {
        for (const oldTx of oldPerItemToRemove) {
          await assertDateNotInClosedPeriod(
            String(oldTx.date).slice(0, 10),
            tx
          );
        }
        await tx
          .delete(journalTransactions)
          .where(
            inArray(
              journalTransactions.id,
              oldPerItemToRemove.map((t) => t.id)
            )
          );
      }

      // 1. PPN accrual journal: Debit 5180 / Kredit 2400 (TX-PPN-INV-<poId>)
      if (poHasPpn && ppnAmount > 0) {
        await upsertDeterministicJournal(
          poPpnTxId,
          {
            voucherNo: `VCH-PPN-INV-${invoiceNumber}`,
            date: invoiceDate,
            description: `[PPN Invoice] Pengakuan Beban PPN Faktur ${
              nextTaxInvoiceNumber || invoiceNumber
            } PO ${syncedPo.poNumber}`,
            debitAccount: "5180",
            creditAccount: "2400",
            amount: ppnAmount,
            projectCode: primaryProjectCode,
            status: "approved",
            approvedBy: actor.user.username,
            notes:
              "Pengakuan Beban PPN Coretax pada Bulan Invoicing (5180 -> 2400 Hutang Pajak PPN)",
          },
          actor,
          tx,
          ipAddress
        );
        postedJournalIds.push(poPpnTxId);
      } else if (!poIsCair) {
        const [existingPpn] = await tx
          .select({ id: journalTransactions.id, date: journalTransactions.date })
          .from(journalTransactions)
          .where(eq(journalTransactions.id, poPpnTxId))
          .limit(1);
        if (existingPpn) {
          await assertDateNotInClosedPeriod(
            String(existingPpn.date).slice(0, 10),
            tx
          );
          await tx
            .delete(journalTransactions)
            .where(eq(journalTransactions.id, poPpnTxId));
        }
      }

      // 2. Modal relay journal: Debit 1115 / Kredit 1114 (TX-INV-<poId>), capped at actual open 1114 balance
      if (!poIsCair) {
        const openModal = await resolvePoOpenModalTx(
          tx,
          cleanPoId,
          nonLegacyCodes,
          { excludeTxIds: excludeIdsForOpen1114 }
        );

        if (openModal.effectiveOpen1114 > 0) {
          await upsertDeterministicJournal(
            poInvTxId,
            {
              voucherNo: `VCH-INV-${invoiceNumber}`,
              date: invoiceDate,
              description: `[Invoice] Estafet Modal ke Piutang Invoice ${invoiceNumber} PO ${syncedPo.poNumber}`,
              debitAccount: "1115",
              creditAccount: "1114",
              amount: openModal.effectiveOpen1114,
              projectCode: primaryProjectCode,
              status: "approved",
              approvedBy: actor.user.username,
              notes: "Estafet Modal Proyek: Piutang Barang -> Piutang Invoice",
            },
            actor,
            tx,
            ipAddress
          );
          postedJournalIds.push(poInvTxId);
        } else {
          const [existingModal] = await tx
            .select({
              id: journalTransactions.id,
              date: journalTransactions.date,
            })
            .from(journalTransactions)
            .where(eq(journalTransactions.id, poInvTxId))
            .limit(1);
          if (existingModal) {
            await assertDateNotInClosedPeriod(
              String(existingModal.date).slice(0, 10),
              tx
            );
            await tx
              .delete(journalTransactions)
              .where(eq(journalTransactions.id, poInvTxId));
          }
        }
      }
    }

    const itemDtos = updatedChildren.map((c) =>
      toProjectItemDTO(c, syncedPo, company)
    );
    const aggregate = buildPoAggregate(syncedPo, itemDtos, company);

    await recordAuditLog(tx, {
      action: "ISSUE_PO_INVOICE",
      entityType: "PURCHASE_ORDER",
      entityId: cleanPoId,
      actor: actor.user,
      details: {
        message: `Menerbitkan Invoice ${invoiceNumber} untuk PO #${syncedPo.poNumber}.`,
        poId: cleanPoId,
        poNumber: syncedPo.poNumber,
        invoiceNumber,
        invoiceDate,
        taxInvoiceNumber: nextTaxInvoiceNumber ?? null,
        isLegacyInvoice: isLegacyPo,
        postedJournalIds,
      },
      ipAddress,
    });

    return {
      po: syncedPo,
      items: itemDtos,
      aggregate,
      isLegacyInvoice: isLegacyPo,
      postedJournalIds,
    };
  });
}
