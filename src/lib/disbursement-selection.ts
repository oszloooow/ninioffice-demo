import {
  calculatePlatformFee,
  calculatePoTax,
  extractNilaiBarangFromContract,
  roundPrecision,
  TAX_RATES,
} from "@/lib/accounting-math";

export interface PoSelectionItemInput {
  code: string;
  name?: string;
  poUnitPrice?: number;
  qty?: number;
  poTotalBeforeTax?: number;
  contractValue?: number;
  hasPpn?: boolean;
  isPadi?: boolean;
  orderCategory?: "BARANG" | "JASA";
  padiFeeEstimate?: number;
  pphAmount?: number;
  hasPph?: boolean;
  workStatus?: string | null;
  operationalStatus?: string | null;
}

export interface PoDisbursementBreakdownOptions {
  hasPpn?: boolean;
  isPadi?: boolean;
  orderCategory?: "BARANG" | "JASA";
  platformFeeEnabled?: boolean;
  platformFeeRate?: number;
}

export interface PoDisbursementBreakdown {
  totalNilaiBarang: number;
  dpp: number;
  ppn: number;
  totalKontrak: number;
  platformFee: number;
  padiFee: number;
  pphAmount: number;
  netCair: number;
}

export interface CombinationCandidate {
  id: string;
  amount: number;
}

function resolveItemNilaiBarang(
  item: PoSelectionItemInput,
  fallbackHasPpn: boolean
): number {
  const explicitBeforeTax = Number(item.poTotalBeforeTax ?? 0);
  if (explicitBeforeTax > 0) {
    return roundPrecision(explicitBeforeTax);
  }
  const qty = Number(item.qty ?? 1);
  const unitPrice = Number(item.poUnitPrice ?? 0);
  if (qty > 0 && unitPrice > 0) {
    return roundPrecision(qty * unitPrice);
  }
  const itemHasPpn = item.hasPpn !== undefined ? item.hasPpn : fallbackHasPpn;
  return extractNilaiBarangFromContract(
    Number(item.contractValue ?? 0),
    itemHasPpn !== false
  );
}

/**
 * Computes PO-level billing, 2-stage Coretax DPP/PPN, configurable platform fee,
 * PPh deduction, and net bank disbursement amount across active (non-cancelled) items.
 */
export function calculatePoDisbursementBreakdown(
  items: readonly PoSelectionItemInput[],
  options?: PoDisbursementBreakdownOptions
): PoDisbursementBreakdown {
  const nonCancelled = items.filter((it) => {
    const ws = (it.workStatus ?? "").trim().toUpperCase();
    const os = (it.operationalStatus ?? "").trim().toUpperCase();
    return ws !== "DIBATALKAN" && os !== "DIBATALKAN";
  });
  const activeItems = nonCancelled.length > 0 ? nonCancelled : items;

  let hasPpn = options?.hasPpn ?? true;
  let isPadi = options?.isPadi ?? true;
  let orderCategory: "BARANG" | "JASA" = options?.orderCategory ?? "BARANG";

  if (options?.hasPpn === undefined && activeItems.length > 0) {
    hasPpn = activeItems.every((it) => it.hasPpn !== false);
  }
  if (options?.isPadi === undefined && activeItems.length > 0) {
    isPadi = activeItems.every((it) => it.isPadi !== false);
  }
  if (options?.orderCategory === undefined && activeItems.length > 0) {
    if (activeItems.some((it) => it.orderCategory === "JASA")) {
      orderCategory = "JASA";
    }
  }

  let totalNilaiBarang = 0;
  let totalPphFromItems = 0;

  for (const it of activeItems) {
    totalNilaiBarang = roundPrecision(
      totalNilaiBarang + resolveItemNilaiBarang(it, hasPpn)
    );
    const itemPph = Number(it.pphAmount ?? 0);
    if ((it.hasPph || itemPph > 0) && itemPph > 0) {
      totalPphFromItems = roundPrecision(totalPphFromItems + itemPph);
    }
  }

  const tax = calculatePoTax(totalNilaiBarang, hasPpn);
  const feeEnabled = options?.platformFeeEnabled ?? true;
  const feeRate = options?.platformFeeRate ?? TAX_RATES.PADI_FEE_RATE;
  const platformFee = calculatePlatformFee(
    totalNilaiBarang,
    feeEnabled && isPadi,
    feeRate
  );

  const pphAmount =
    totalPphFromItems > 0
      ? totalPphFromItems
      : orderCategory === "JASA" && totalNilaiBarang > 0
        ? Math.round(totalNilaiBarang * TAX_RATES.PPH23_SERVICE_RATE)
        : 0;

  const netCair = roundPrecision(
    Math.max(0, tax.contractValue - platformFee - pphAmount)
  );

  return {
    totalNilaiBarang,
    dpp: tax.dpp,
    ppn: tax.ppn,
    totalKontrak: tax.contractValue,
    platformFee,
    padiFee: platformFee,
    pphAmount,
    netCair,
  };
}

/**
 * Aggregates PO-level totals from item inputs using configurable company fee settings.
 */
export function aggregatePoTotals(
  items: readonly PoSelectionItemInput[],
  options?: PoDisbursementBreakdownOptions
): PoDisbursementBreakdown {
  return calculatePoDisbursementBreakdown(items, options);
}

/**
 * Proportionally allocates a PO-level amount across items by `nilaiBarang`,
 * assigning any rounding remainder to the final item.
 */
export function allocatePoAmountProportionally(
  items: ReadonlyArray<{ code: string; nilaiBarang: number }>,
  totalAmount: number
): Record<string, number> {
  const result: Record<string, number> = {};
  if (items.length === 0) return result;

  const totalNb = items.reduce(
    (sum, it) => sum + Math.max(0, Number(it.nilaiBarang || 0)),
    0
  );

  if (totalNb <= 0) {
    const equalShare = roundPrecision(totalAmount / items.length);
    let allocated = 0;
    items.forEach((it, idx) => {
      if (idx === items.length - 1) {
        result[it.code] = roundPrecision(totalAmount - allocated);
      } else {
        result[it.code] = equalShare;
        allocated = roundPrecision(allocated + equalShare);
      }
    });
    return result;
  }

  let allocatedSum = 0;
  items.forEach((it, idx) => {
    if (idx === items.length - 1) {
      result[it.code] = roundPrecision(totalAmount - allocatedSum);
    } else {
      const share = roundPrecision(
        (Math.max(0, Number(it.nilaiBarang || 0)) / totalNb) * totalAmount
      );
      result[it.code] = share;
      allocatedSum = roundPrecision(allocatedSum + share);
    }
  });

  return result;
}

/**
 * Alias for proportional allocation of PO-level amounts across line items.
 */
export function allocatePoTax(
  items: ReadonlyArray<{ code: string; nilaiBarang: number }>,
  totalLumpSumModal: number
): Record<string, number> {
  return allocatePoAmountProportionally(items, totalLumpSumModal);
}

/**
 * Finds an exact subset of candidates whose sum matches `targetAmount` within `tolerance`.
 * Caps backtracking steps so large queues never block the browser UI thread.
 */
export function findExactCombination<T extends CombinationCandidate>(
  candidates: readonly T[],
  targetAmount: number,
  tolerance = 1
): T[] | null {
  if (targetAmount <= 0 || candidates.length === 0) return null;

  const valid = candidates.filter((c) => c.amount > 0);
  if (valid.length === 0) return null;

  let bestMatch: T[] | null = null;
  let steps = 0;
  const maxSteps = 50_000;

  function backtrack(idx: number, currentSum: number, selected: T[]): void {
    if (bestMatch || steps >= maxSteps) return;
    steps += 1;

    if (Math.abs(currentSum - targetAmount) <= tolerance) {
      bestMatch = [...selected];
      return;
    }
    if (currentSum > targetAmount + tolerance || idx >= valid.length) {
      return;
    }

    selected.push(valid[idx]!);
    backtrack(idx + 1, currentSum + valid[idx]!.amount, selected);
    selected.pop();

    if (!bestMatch && steps < maxSteps) {
      backtrack(idx + 1, currentSum, selected);
    }
  }

  backtrack(0, 0, []);
  return bestMatch;
}
