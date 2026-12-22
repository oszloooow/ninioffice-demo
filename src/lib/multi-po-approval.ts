import { roundPrecision } from "@/lib/accounting-math";
import type {
  OperationalStatus,
  PreInvoiceStage,
  StatusProjectInput,
} from "@/services/projects/status-service";

function isNonEmptyText(val: string | null | undefined): boolean {
  return typeof val === "string" && val.trim() !== "";
}

function hasValidInvoiceNumber(val: string | null | undefined): boolean {
  if (!isNonEmptyText(val)) return false;
  return !val!.trim().toUpperCase().startsWith("VSO-");
}

function normalizeWorkStatus(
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

function getPreInvoiceStagePure(project: StatusProjectInput): PreInvoiceStage {
  const normalized = normalizeWorkStatus(project.workStatus);
  if (normalized === "DIBATALKAN") return "DIBATALKAN";

  if (
    normalized === "KIRIM_PLANT" ||
    isNonEmptyText(project.sentToPlantDate) ||
    isNonEmptyText(project.bastNumber) ||
    isNonEmptyText(project.bastDate) ||
    isNonEmptyText(project.trackingNumber) ||
    isNonEmptyText(project.plantReceiveDate)
  ) {
    return "KIRIM_PLANT";
  }

  const buyAmt = Number(project.buyTotal ?? 0);
  const buyUnit = Number(project.buyUnitPrice ?? 0);
  if (
    normalized === "SUDAH_DIBELI" ||
    project.hasDp ||
    isNonEmptyText(project.purchasedByName) ||
    buyAmt > 0 ||
    buyUnit > 0 ||
    isNonEmptyText(project.supplierName) ||
    isNonEmptyText(project.purchaseDate)
  ) {
    return "SUDAH_DIBELI";
  }

  return "PO_BARU";
}

function deriveOperationalStatusPure(
  project: LockCheckProjectInput
): OperationalStatus {
  const explicit = normalizeWorkStatus(project.workStatus);
  if (explicit === "DIBATALKAN") return "DIBATALKAN";

  const isCair =
    (project.disbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
    (project.poDisbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
    explicit === "SELESAI";
  if (isCair) return "SELESAI";

  const hasInvoice = Boolean(
    hasValidInvoiceNumber(project.invoiceNumber) ||
      isNonEmptyText(project.fakturPajakNumber) ||
      isNonEmptyText(project.taxInvoiceNumber) ||
      isNonEmptyText(project.invoiceDate) ||
      explicit === "INVOICE_TERBIT"
  );
  if (hasInvoice) return "INVOICE_TERBIT";

  return getPreInvoiceStagePure(project);
}

export interface RemainingDpInfo {
  dpPaidAmount: number;
  previousDpApprovalIds: string[];
}

export interface ApprovalItemBreakdown {
  projectCode: string;
  itemName: string;
  qty: number;
  unit: string;
  poUnitPrice: number;
  poTotal: number;
  buyUnitPrice: number;
  buyTotal: number;
  selected: boolean;
  isLocked?: boolean;
  lockReason?: string | null;
  canSettleDpBalance?: boolean;
  remainingDpInfo?: RemainingDpInfo | null;
  currentPhase?: number;
  vendorName?: string;
  targetBankName?: string;
  targetAccountNumber?: string;
  targetAccountHolder?: string;
  requestAttachmentUrl?: string;
  requestAttachmentName?: string;
  allocatedShippingCost?: number;
  poNumber?: string;
  plant?: string;
  shippingStage?: "INBOUND_KANTOR" | "OUTBOUND_PLANT";
  sjNumber?: string;
}

export interface LockCheckApprovalInput {
  id: string;
  category: string;
  status: string;
  isDp?: boolean | null;
  amount: number;
  projectCode?: string | null;
  itemBreakdowns?: ReadonlyArray<{
    projectCode?: string;
    selected?: boolean;
    buyTotal?: number;
  }> | null;
}

export interface LockCheckProjectInput extends StatusProjectInput {
  code: string;
  poNumber?: string | null;
  parentGroupId?: string | null;
  dpPaidAmount?: number | string | null;
  poDisbursementStatus?: string | null;
}

export type PurchaseLockErrorCode =
  | "ITEM_LOCKED"
  | "PROJECT_CANCELLED"
  | "ALREADY_DISBURSED";

export interface ItemLockEvaluation {
  isLocked: boolean;
  lockReason: string | null;
  lockErrorCode: PurchaseLockErrorCode | null;
  allowBalanceSettlement: boolean;
  canSettleDpBalance: boolean;
  remainingDpInfo: RemainingDpInfo | null;
}

export interface BreakdownAggregateTotals {
  selectedCount: number;
  lockedCount: number;
  totalCount: number;
  totalPoAmount: number;
  totalBuyAmount: number;
  estimatedMargin: number;
  estimatedMarginPercent: number;
}

/**
 * Returns true if the approval category represents PO/project material procurement.
 */
export function isPurchaseCategory(
  category: string | null | undefined
): boolean {
  const upper = (category ?? "").trim().toUpperCase();
  return upper === "PEMBELIAN_PO_PROJECT" || upper === "MODAL_BELI";
}

/**
 * Returns true if the approval category represents project shipping / logistics costs.
 */
export function isShippingCategory(
  category: string | null | undefined
): boolean {
  const upper = (category ?? "").trim().toUpperCase();
  return upper === "BIAYA_KIRIM_PROYEK" || upper === "ONGKIR";
}

function approvalTargetsProject(
  approval: LockCheckApprovalInput,
  projectCode: string
): boolean {
  if (
    approval.projectCode &&
    approval.projectCode.trim().toUpperCase() === projectCode.toUpperCase()
  ) {
    return true;
  }
  return (approval.itemBreakdowns ?? []).some(
    (b) =>
      b.selected !== false &&
      (b.projectCode ?? "").trim().toUpperCase() === projectCode.toUpperCase()
  );
}

function extractApprovalAmountForProject(
  approval: LockCheckApprovalInput,
  projectCode: string
): number {
  const matched = (approval.itemBreakdowns ?? []).find(
    (b) =>
      b.selected !== false &&
      (b.projectCode ?? "").trim().toUpperCase() === projectCode.toUpperCase()
  );
  if (matched && Number(matched.buyTotal ?? 0) > 0) {
    return roundPrecision(Number(matched.buyTotal));
  }
  return roundPrecision(Number(approval.amount ?? 0));
}

/**
 * Evaluates server-side anti-double-input lock state for a project item during purchase approval.
 * Enforces `DIBATALKAN` (`PROJECT_CANCELLED`), `CAIR` (`ALREADY_DISBURSED`), active/approved
 * lock (`ITEM_LOCKED`), and the single remaining-balance settlement exception after an approved DP.
 */
export function evaluateProjectPurchaseLock(
  project: LockCheckProjectInput,
  approvalsForContext: readonly LockCheckApprovalInput[],
  isNewRequestDp = false
): ItemLockEvaluation {
  const opStatus = deriveOperationalStatusPure(project);

  if (
    opStatus === "DIBATALKAN" ||
    normalizeWorkStatus(project.workStatus) === "DIBATALKAN"
  ) {
    return {
      isLocked: true,
      lockReason: "Dibatalkan",
      lockErrorCode: "PROJECT_CANCELLED",
      allowBalanceSettlement: false,
      canSettleDpBalance: false,
      remainingDpInfo: null,
    };
  }

  const isDisbursed =
    (project.disbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
    (project.poDisbursementStatus ?? "").trim().toUpperCase() === "CAIR" ||
    opStatus === "SELESAI";

  if (isDisbursed) {
    return {
      isLocked: true,
      lockReason: "Sudah Cair (CAIR)",
      lockErrorCode: "ALREADY_DISBURSED",
      allowBalanceSettlement: false,
      canSettleDpBalance: false,
      remainingDpInfo: null,
    };
  }

  const activePurchaseApprovals = approvalsForContext.filter(
    (a) =>
      isPurchaseCategory(a.category) &&
      (a.status === "pending" || a.status === "approved") &&
      approvalTargetsProject(a, project.code)
  );

  if (activePurchaseApprovals.length > 0) {
    const pendingList = activePurchaseApprovals.filter(
      (a) => a.status === "pending"
    );
    if (pendingList.length > 0) {
      return {
        isLocked: true,
        lockReason: "Menunggu Approval",
        lockErrorCode: "ITEM_LOCKED",
        allowBalanceSettlement: false,
        canSettleDpBalance: false,
        remainingDpInfo: null,
      };
    }

    const approvedNonDp = activePurchaseApprovals.filter(
      (a) => a.status === "approved" && !a.isDp
    );
    if (approvedNonDp.length > 0) {
      return {
        isLocked: true,
        lockReason: "Sudah Dibeli (Lunas)",
        lockErrorCode: "ITEM_LOCKED",
        allowBalanceSettlement: false,
        canSettleDpBalance: false,
        remainingDpInfo: null,
      };
    }

    const approvedDp = activePurchaseApprovals.filter(
      (a) => a.status === "approved" && Boolean(a.isDp)
    );
    if (approvedDp.length > 0) {
      const dpPaidFromApprovals = roundPrecision(
        approvedDp.reduce(
          (sum, a) => sum + extractApprovalAmountForProject(a, project.code),
          0
        )
      );
      const dpPaidFromProject = roundPrecision(Number(project.dpPaidAmount ?? 0));
      const dpPaidAmount =
        dpPaidFromProject > 0 ? dpPaidFromProject : dpPaidFromApprovals;

      const remainingDpInfo: RemainingDpInfo = {
        dpPaidAmount,
        previousDpApprovalIds: approvedDp.map((a) => a.id),
      };

      // Only ONE remaining-balance settlement (isDp: false) is permitted after approved DP.
      if (!isNewRequestDp && (Boolean(project.hasDp) || dpPaidAmount > 0)) {
        return {
          isLocked: false,
          lockReason: null,
          lockErrorCode: null,
          allowBalanceSettlement: true,
          canSettleDpBalance: true,
          remainingDpInfo,
        };
      }

      return {
        isLocked: true,
        lockReason: "DP Sudah Diajukan (Hanya Pelunasan)",
        lockErrorCode: "ITEM_LOCKED",
        allowBalanceSettlement: false,
        canSettleDpBalance: false,
        remainingDpInfo,
      };
    }
  }

  // Fallback checks for legacy / direct-edited projects without approval rows
  const stage = getPreInvoiceStagePure(project);
  const buyTotal = roundPrecision(Number(project.buyTotal ?? 0));
  const dpPaid = roundPrecision(Number(project.dpPaidAmount ?? 0));

  if (Boolean(project.hasDp) && buyTotal <= 0) {
    const remainingDpInfo: RemainingDpInfo = {
      dpPaidAmount: dpPaid,
      previousDpApprovalIds: [],
    };
    if (!isNewRequestDp) {
      return {
        isLocked: false,
        lockReason: null,
        lockErrorCode: null,
        allowBalanceSettlement: true,
        canSettleDpBalance: true,
        remainingDpInfo,
      };
    }
    return {
      isLocked: true,
      lockReason: "DP Aktif (Hanya Pelunasan)",
      lockErrorCode: "ITEM_LOCKED",
      allowBalanceSettlement: false,
      canSettleDpBalance: false,
      remainingDpInfo,
    };
  }

  if (buyTotal > 0 && !project.hasDp) {
    return {
      isLocked: true,
      lockReason: "Sudah Dibeli",
      lockErrorCode: "ITEM_LOCKED",
      allowBalanceSettlement: false,
      canSettleDpBalance: false,
      remainingDpInfo: null,
    };
  }

  if (opStatus === "INVOICE_TERBIT" || stage === "KIRIM_PLANT") {
    return {
      isLocked: true,
      lockReason:
        opStatus === "INVOICE_TERBIT" ? "Invoice Terbit" : "Sudah Kirim Plant",
      lockErrorCode: "ITEM_LOCKED",
      allowBalanceSettlement: false,
      canSettleDpBalance: false,
      remainingDpInfo: null,
    };
  }

  return {
    isLocked: false,
    lockReason: null,
    lockErrorCode: null,
    allowBalanceSettlement: false,
    canSettleDpBalance: false,
    remainingDpInfo: null,
  };
}

/**
 * Merges newly added PO breakdown rows into existing rows while preserving user input per `projectCode`.
 */
export function mergePoBreakdowns(
  existing: ApprovalItemBreakdown[],
  newItems: ApprovalItemBreakdown[]
): ApprovalItemBreakdown[] {
  const existingMap = new Map<string, ApprovalItemBreakdown>();
  for (const item of existing) {
    existingMap.set(item.projectCode, item);
  }

  const result: ApprovalItemBreakdown[] = [...existing];
  for (const newItem of newItems) {
    if (!existingMap.has(newItem.projectCode)) {
      result.push(newItem);
      existingMap.set(newItem.projectCode, newItem);
    }
  }
  return result;
}

/**
 * Removes all breakdown rows belonging to a deselected PO number or group key.
 */
export function removePoFromBreakdowns(
  breakdowns: ApprovalItemBreakdown[],
  poNumberOrGroupKey: string,
  projects: readonly LockCheckProjectInput[]
): ApprovalItemBreakdown[] {
  const cleanKey = poNumberOrGroupKey.trim().toLowerCase();
  if (!cleanKey) return breakdowns;

  const matchedCodes = new Set<string>();
  for (const p of projects) {
    const pPo = (p.poNumber || "").trim().toLowerCase();
    const pGroup = (p.parentGroupId || "").trim().toLowerCase();
    const pCode = (p.code || "").trim().toLowerCase();

    if (pPo === cleanKey || pGroup === cleanKey || pCode === cleanKey) {
      matchedCodes.add(p.code);
    }
  }

  return breakdowns.filter((b) => {
    if (b.poNumber && b.poNumber.trim().toLowerCase() === cleanKey) {
      return false;
    }
    return !matchedCodes.has(b.projectCode);
  });
}

/**
 * Builds a concise, human-readable title for single-PO or multi-PO fund requests.
 */
export function generateMultiPoTitle(
  selectedPoNumbers: readonly string[],
  itemCount: number
): string {
  const cleanPos = Array.from(
    new Set(selectedPoNumbers.map((s) => s.trim()).filter(Boolean))
  );

  if (cleanPos.length === 0) {
    return itemCount > 0
      ? `Pembelian Material (${itemCount} Item)`
      : "Pembelian Barang PO";
  }

  if (cleanPos.length === 1) {
    return `Pembelian PO ${cleanPos[0]} (${itemCount} Item)`;
  }

  if (cleanPos.length <= 2) {
    return `Pembelian ${cleanPos.length} PO (PO ${cleanPos.join(", ")} — ${itemCount} Item)`;
  }

  const firstTwo = cleanPos.slice(0, 2).join(", ");
  const remaining = cleanPos.length - 2;
  return `Pembelian ${cleanPos.length} PO (PO ${firstTwo}, +${remaining} lainnya — ${itemCount} Item)`;
}

/**
 * Aggregates counts, PO totals, purchase totals, and estimated margins across unlocked selected breakdowns.
 */
export function aggregateBreakdownTotals(
  breakdowns: readonly ApprovalItemBreakdown[]
): BreakdownAggregateTotals {
  let selectedCount = 0;
  let lockedCount = 0;
  let totalPoAmount = 0;
  let totalBuyAmount = 0;

  for (const row of breakdowns) {
    if (row.isLocked) {
      lockedCount += 1;
      continue;
    }
    if (row.selected !== false) {
      selectedCount += 1;
      totalPoAmount = roundPrecision(totalPoAmount + Number(row.poTotal || 0));
      totalBuyAmount = roundPrecision(
        totalBuyAmount + Number(row.buyTotal || 0)
      );
    }
  }

  const estimatedMargin = roundPrecision(totalPoAmount - totalBuyAmount);
  const estimatedMarginPercent =
    totalPoAmount > 0
      ? roundPrecision((estimatedMargin / totalPoAmount) * 100)
      : 0;

  return {
    selectedCount,
    lockedCount,
    totalCount: breakdowns.length,
    totalPoAmount,
    totalBuyAmount,
    estimatedMargin,
    estimatedMarginPercent,
  };
}

/**
 * Proportionally distributes a manual total across unlocked selected breakdown items by PO value.
 */
export function distributeBreakdownAmountProportionally(
  totalToDistribute: number,
  breakdowns: readonly ApprovalItemBreakdown[]
): ApprovalItemBreakdown[] {
  const activeItems = breakdowns.filter(
    (x) => !x.isLocked && x.selected !== false
  );
  if (activeItems.length === 0 || totalToDistribute <= 0) {
    return breakdowns.map((b) =>
      b.isLocked || b.selected === false
        ? b
        : { ...b, buyTotal: 0, buyUnitPrice: 0 }
    );
  }

  const totalPo = activeItems.reduce(
    (sum, b) => sum + Math.max(1, Number(b.poTotal || 0)),
    0
  );

  let allocatedSum = 0;
  const allocated = breakdowns.map((b) => {
    if (b.isLocked || b.selected === false) return b;
    const poVal = Math.max(1, Number(b.poTotal || 0));
    const share = poVal / totalPo;
    const itemTotal = roundPrecision(totalToDistribute * share);
    allocatedSum = roundPrecision(allocatedSum + itemTotal);
    const qty = Number(b.qty || 1);
    const itemUnitPrice =
      qty > 0 ? roundPrecision(itemTotal / qty) : itemTotal;
    return {
      ...b,
      buyTotal: itemTotal,
      buyUnitPrice: itemUnitPrice,
    };
  });

  const diff = roundPrecision(totalToDistribute - allocatedSum);
  if (Math.abs(diff) > 1e-8) {
    let maxIdx = -1;
    let maxPo = -1;
    allocated.forEach((b, idx) => {
      if (
        !b.isLocked &&
        b.selected !== false &&
        Number(b.poTotal || 0) > maxPo
      ) {
        maxPo = Number(b.poTotal || 0);
        maxIdx = idx;
      }
    });
    if (maxIdx >= 0) {
      const target = allocated[maxIdx]!;
      const newTotal = roundPrecision(Math.max(0, target.buyTotal + diff));
      const qty = Number(target.qty || 1);
      allocated[maxIdx] = {
        ...target,
        buyTotal: newTotal,
        buyUnitPrice: qty > 0 ? roundPrecision(newTotal / qty) : newTotal,
      };
    }
  }

  return allocated;
}
