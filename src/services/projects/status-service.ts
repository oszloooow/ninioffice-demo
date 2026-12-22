import { ApiError } from "@/lib/rbac";

export const OPERATIONAL_STATUSES = [
  "PO_BARU",
  "SUDAH_DIBELI",
  "KIRIM_PLANT",
  "INVOICE_TERBIT",
  "SELESAI",
  "DIBATALKAN",
] as const;

export type OperationalStatus = (typeof OPERATIONAL_STATUSES)[number];

export type PreInvoiceStage =
  | "PO_BARU"
  | "SUDAH_DIBELI"
  | "KIRIM_PLANT"
  | "DIBATALKAN";

export type PoAggregateStatusKey =
  | "PO_BARU"
  | "SEBAGIAN_BELI"
  | "SIAP_INVOICE"
  | "SUDAH_INVOICE"
  | "SELESAI"
  | "DIBATALKAN";

export const OPERATIONAL_STATUS_LABELS: Record<OperationalStatus, string> = {
  PO_BARU: "PO Baru (Belum Beli)",
  SUDAH_DIBELI: "Sudah Dibeli",
  KIRIM_PLANT: "Kirim Plant",
  INVOICE_TERBIT: "Invoice Terbit",
  SELESAI: "Selesai (Cair)",
  DIBATALKAN: "Dibatalkan",
};

export interface StatusProjectInput {
  workStatus?: string | null;
  disbursementStatus?: string | null;
  invoiceNumber?: string | null;
  fakturPajakNumber?: string | null;
  taxInvoiceNumber?: string | null;
  invoiceDate?: string | null;
  arrivedAtOfficeDate?: string | null;
  sentToPlantDate?: string | null;
  shippingCourier?: string | null;
  trackingNumber?: string | null;
  purchaseOrigin?: string | null;
  originTrackingCode?: string | null;
  markingCode?: string | null;
  bastNumber?: string | null;
  bastDate?: string | null;
  plantReceiveDate?: string | null;
  hasDp?: boolean | null;
  purchasedByName?: string | null;
  buyTotal?: number | string | null;
  buyUnitPrice?: number | string | null;
  supplierName?: string | null;
  purchaseDate?: string | null;
  hasPph?: boolean | null;
  orderCategory?: string | null;
}

export interface StatusPoInput {
  disbursementStatus?: string | null;
  invoiceNumber?: string | null;
  taxInvoiceNumber?: string | null;
  invoiceDate?: string | null;
  orderCategory?: string | null;
}

export interface PoStatusSummary {
  key: PoAggregateStatusKey;
  label: string;
  subLabel: string;
  totalItems: number;
  boughtCount: number;
  shippedCount: number;
  cancelledCount: number;
  isReadyToInvoice: boolean;
  isInvoiced: boolean;
  isCair: boolean;
  isCancelled: boolean;
}

function isNonEmptyText(val: string | null | undefined): boolean {
  return typeof val === "string" && val.trim() !== "";
}

function hasValidInvoiceNumber(val: string | null | undefined): boolean {
  if (!isNonEmptyText(val)) return false;
  return !val!.trim().toUpperCase().startsWith("VSO-");
}

/**
 * Normalizes legacy/raw status strings into one of the 6 operational statuses.
 */
export function normalizeOperationalStatus(
  raw: string | null | undefined
): OperationalStatus | null {
  const upper = (raw ?? "").trim().toUpperCase();
  if (!upper) return null;
  if (upper === "DIBATALKAN" || upper === "CANCEL" || upper === "BATAL") {
    return "DIBATALKAN";
  }
  if (upper === "SELESAI" || upper === "PAYMENT" || upper === "CAIR") {
    return "SELESAI";
  }
  if (upper === "INVOICE_TERBIT" || upper === "INVOICED") {
    return "INVOICE_TERBIT";
  }
  if (upper === "KIRIM_PLANT") return "KIRIM_PLANT";
  if (upper === "SUDAH_DIBELI") return "SUDAH_DIBELI";
  if (upper === "PO_BARU") return "PO_BARU";
  return null;
}

/**
 * Determines an item's pre-invoice operational stage from explicit `workStatus` or physical fields.
 */
export function getPreInvoiceStage(
  project: StatusProjectInput
): PreInvoiceStage {
  const normalized = normalizeOperationalStatus(project.workStatus);
  if (normalized === "DIBATALKAN") return "DIBATALKAN";

  const hasShippingField = Boolean(
    isNonEmptyText(project.sentToPlantDate) ||
      isNonEmptyText(project.bastNumber) ||
      isNonEmptyText(project.bastDate) ||
      isNonEmptyText(project.trackingNumber) ||
      isNonEmptyText(project.plantReceiveDate)
  );
  if (normalized === "KIRIM_PLANT" || hasShippingField) {
    return "KIRIM_PLANT";
  }

  const buyAmt = Number(project.buyTotal ?? 0);
  const buyUnit = Number(project.buyUnitPrice ?? 0);
  const hasPurchaseField = Boolean(
    project.hasDp ||
      isNonEmptyText(project.purchasedByName) ||
      buyAmt > 0 ||
      buyUnit > 0 ||
      isNonEmptyText(project.supplierName) ||
      isNonEmptyText(project.purchaseDate)
  );
  if (normalized === "SUDAH_DIBELI" || hasPurchaseField) {
    return "SUDAH_DIBELI";
  }

  return "PO_BARU";
}

/**
 * Derives the operational status of a project item using live operational, invoicing, and disbursement state.
 */
export function deriveOperationalStatus(
  project: StatusProjectInput,
  po?: StatusPoInput | null
): OperationalStatus {
  const explicit = normalizeOperationalStatus(project.workStatus);
  if (explicit === "DIBATALKAN") {
    return "DIBATALKAN";
  }

  const isCair =
    (project.disbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
    (po?.disbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
    explicit === "SELESAI";
  if (isCair) {
    return "SELESAI";
  }

  const hasInvoice = Boolean(
    hasValidInvoiceNumber(project.invoiceNumber) ||
      isNonEmptyText(project.fakturPajakNumber) ||
      isNonEmptyText(project.taxInvoiceNumber) ||
      isNonEmptyText(project.invoiceDate) ||
      hasValidInvoiceNumber(po?.invoiceNumber) ||
      isNonEmptyText(po?.taxInvoiceNumber) ||
      isNonEmptyText(po?.invoiceDate) ||
      explicit === "INVOICE_TERBIT"
  );
  if (hasInvoice) {
    return "INVOICE_TERBIT";
  }

  return getPreInvoiceStage(project);
}

/**
 * Computes the internal numeric phase (`1..7`) stored in `projects.current_phase` for DB compatibility.
 */
export function deriveInternalPhase(
  status: OperationalStatus,
  project?: StatusProjectInput
): number {
  switch (status) {
    case "DIBATALKAN":
    case "PO_BARU":
      return 1;
    case "SUDAH_DIBELI":
      return 2;
    case "KIRIM_PLANT":
      return isNonEmptyText(project?.plantReceiveDate) ? 4 : 3;
    case "INVOICE_TERBIT":
      return 5;
    case "SELESAI":
      return 7;
  }
}

/**
 * Aggregates item operational statuses into a single PO-level status summary.
 */
export function derivePoStatusSummary(
  po: StatusPoInput | null | undefined,
  items: readonly StatusProjectInput[]
): PoStatusSummary {
  const totalItems = items.length;
  let boughtCount = 0;
  let shippedCount = 0;
  let cancelledCount = 0;

  for (const item of items) {
    const status = deriveOperationalStatus(item, po);
    if (status === "DIBATALKAN") {
      cancelledCount += 1;
    } else if (
      status === "KIRIM_PLANT" ||
      status === "INVOICE_TERBIT" ||
      status === "SELESAI"
    ) {
      boughtCount += 1;
      shippedCount += 1;
    } else if (status === "SUDAH_DIBELI") {
      boughtCount += 1;
    }
  }

  const activeItems = totalItems - cancelledCount;
  if (totalItems > 0 && cancelledCount === totalItems) {
    return {
      key: "DIBATALKAN",
      label: OPERATIONAL_STATUS_LABELS.DIBATALKAN,
      subLabel: "PO Dibatalkan",
      totalItems,
      boughtCount: 0,
      shippedCount: 0,
      cancelledCount,
      isReadyToInvoice: false,
      isInvoiced: false,
      isCair: false,
      isCancelled: true,
    };
  }

  const isCair = Boolean(
    (po?.disbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
      (activeItems > 0 &&
        items.every((it) => {
          const st = deriveOperationalStatus(it, po);
          return st === "DIBATALKAN" || st === "SELESAI";
        }))
  );
  if (isCair) {
    return {
      key: "SELESAI",
      label: OPERATIONAL_STATUS_LABELS.SELESAI,
      subLabel: "Dana sudah masuk bank",
      totalItems,
      boughtCount: activeItems,
      shippedCount: activeItems,
      cancelledCount,
      isReadyToInvoice: false,
      isInvoiced: true,
      isCair: true,
      isCancelled: false,
    };
  }

  const hasPoInvoice = Boolean(
    hasValidInvoiceNumber(po?.invoiceNumber) ||
      isNonEmptyText(po?.taxInvoiceNumber) ||
      isNonEmptyText(po?.invoiceDate) ||
      items.some((it) => deriveOperationalStatus(it, po) === "INVOICE_TERBIT")
  );
  if (hasPoInvoice) {
    return {
      key: "SUDAH_INVOICE",
      label: OPERATIONAL_STATUS_LABELS.INVOICE_TERBIT,
      subLabel: "Menunggu pencairan bank",
      totalItems,
      boughtCount: activeItems,
      shippedCount: activeItems,
      cancelledCount,
      isReadyToInvoice: false,
      isInvoiced: true,
      isCair: false,
      isCancelled: false,
    };
  }

  if (activeItems > 0 && shippedCount === activeItems) {
    return {
      key: "SIAP_INVOICE",
      label: "Siap Invoicing",
      subLabel: `${shippedCount}/${activeItems} Item Kirim Plant`,
      totalItems,
      boughtCount,
      shippedCount,
      cancelledCount,
      isReadyToInvoice: true,
      isInvoiced: false,
      isCair: false,
      isCancelled: false,
    };
  }

  if (boughtCount > 0 || shippedCount > 0) {
    const parts = [`${boughtCount}/${activeItems} Beli`];
    if (shippedCount > 0) {
      parts.push(`${shippedCount}/${activeItems} Kirim`);
    } else if (boughtCount === activeItems) {
      parts.push("Siap Kirim");
    }
    return {
      key: "SEBAGIAN_BELI",
      label:
        boughtCount < activeItems
          ? "Sebagian Beli"
          : "Sudah Beli · Proses Kirim",
      subLabel: parts.join(" · "),
      totalItems,
      boughtCount,
      shippedCount,
      cancelledCount,
      isReadyToInvoice: false,
      isInvoiced: false,
      isCair: false,
      isCancelled: false,
    };
  }

  return {
    key: "PO_BARU",
    label: OPERATIONAL_STATUS_LABELS.PO_BARU,
    subLabel:
      activeItems > 0 ? `0/${activeItems} Item Dibeli` : "Belum ada item",
    totalItems,
    boughtCount: 0,
    shippedCount: 0,
    cancelledCount,
    isReadyToInvoice: false,
    isInvoiced: false,
    isCair: false,
    isCancelled: false,
  };
}

/**
 * Enforces the Warehouse Logistics Gatekeeper: for `BARANG` orders, rejects setting
 * `sentToPlantDate` or advancing `workStatus` to `"KIRIM_PLANT"` when `arrivedAtOfficeDate` is missing.
 */
export function validateLogisticsGatekeeper(
  current: StatusProjectInput,
  patch: StatusProjectInput
): void {
  const effectiveCategory = (
    patch.orderCategory ??
    current.orderCategory ??
    (current.hasPph ? "JASA" : "BARANG")
  )
    .trim()
    .toUpperCase();

  if (effectiveCategory === "JASA") {
    return;
  }

  const prevSentDate = isNonEmptyText(current.sentToPlantDate)
    ? current.sentToPlantDate!.trim().slice(0, 10)
    : null;
  const nextSentDate =
    patch.sentToPlantDate !== undefined && isNonEmptyText(patch.sentToPlantDate)
      ? patch.sentToPlantDate!.trim().slice(0, 10)
      : null;
  const isSettingSentDate =
    patch.sentToPlantDate !== undefined &&
    nextSentDate !== null &&
    nextSentDate !== prevSentDate;

  const prevStatus = deriveOperationalStatus(current);
  const nextStatus = normalizeOperationalStatus(patch.workStatus);
  const isAdvancingToShipped =
    nextStatus === "KIRIM_PLANT" &&
    prevStatus !== "KIRIM_PLANT" &&
    prevStatus !== "INVOICE_TERBIT" &&
    prevStatus !== "SELESAI";

  if (!isSettingSentDate && !isAdvancingToShipped) {
    return;
  }

  const effectiveArrivedDate =
    patch.arrivedAtOfficeDate !== undefined
      ? patch.arrivedAtOfficeDate
      : current.arrivedAtOfficeDate;

  if (!isNonEmptyText(effectiveArrivedDate)) {
    throw new ApiError(
      400,
      "WAREHOUSE_GATEKEEPER",
      `Barang belum tercatat masuk gudang/kantor (arrivedAtOfficeDate wajib diisi sebelum ${
        isSettingSentDate
          ? "mengatur tanggal kirim"
          : "mengubah status ke Kirim Plant"
      }).`
    );
  }

  const effectiveOrigin = (
    patch.purchaseOrigin ??
    current.purchaseOrigin ??
    "LOKAL"
  )
    .trim()
    .toUpperCase();

  if (effectiveOrigin === "IMPOR") {
    const effectiveOriginTracking =
      patch.originTrackingCode !== undefined
        ? patch.originTrackingCode
        : current.originTrackingCode;
    const effectiveMarking =
      patch.markingCode !== undefined ? patch.markingCode : current.markingCode;

    if (
      !isNonEmptyText(effectiveOriginTracking) ||
      !isNonEmptyText(effectiveMarking)
    ) {
      throw new ApiError(
        400,
        "WAREHOUSE_GATEKEEPER",
        "Barang Impor wajib melengkapi Origin Tracking Code dan Marking Code sebelum dikirim ke lokasi klien."
      );
    }
  }
}
