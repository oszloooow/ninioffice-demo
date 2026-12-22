import { roundPrecision } from "@/lib/accounting-math";

export interface ProrationItemInput {
  code: string;
  valueBeforeTax: number;
}

export interface ProjectMarginInput {
  poTotalBeforeTax: number;
  buyTotal: number;
  shippingCost: number;
  platformFee: number;
  pphAmount: number;
}

export interface ProjectMarginResult {
  grossMargin: number;
  netMargin: number;
  netMarginPercent: number;
}

function roundToDecimals(value: number, decimals: number): number {
  const safeDecimals = Math.min(8, Math.max(0, Math.trunc(decimals)));
  const factor = 10 ** safeDecimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Prorates a lumpsum purchase cost across multi-item PO lines proportionally to
 * each item's `valueBeforeTax`, reconciling any rounding remainder on the last
 * positive-value item so the sum equals `lumpsumBuy` to the requested precision.
 */
export function prorateLumpsumBuyCost(
  items: readonly ProrationItemInput[],
  lumpsumBuy: number,
  decimals: number = 2
): Map<string, number> {
  const result = new Map<string, number>();
  if (items.length === 0) {
    return result;
  }

  const safeDecimals = Math.min(8, Math.max(0, Math.trunc(decimals)));
  const factor = 10 ** safeDecimals;
  const safeLumpsum =
    Number.isFinite(lumpsumBuy) && lumpsumBuy > 0 ? lumpsumBuy : 0;
  const totalUnits = Math.round(safeLumpsum * factor);

  if (totalUnits <= 0) {
    for (const item of items) {
      result.set(item.code, 0);
    }
    return result;
  }

  const positiveItems = items.filter(
    (it) => Number.isFinite(it.valueBeforeTax) && it.valueBeforeTax > 0
  );

  // If all items have zero valueBeforeTax, distribute equally with remainder on the last item
  if (positiveItems.length === 0) {
    let runningUnits = 0;
    items.forEach((item, idx) => {
      const isLast = idx === items.length - 1;
      const units = isLast
        ? totalUnits - runningUnits
        : Math.min(
            totalUnits - runningUnits,
            Math.round(totalUnits / items.length)
          );
      runningUnits += units;
      result.set(item.code, roundToDecimals(units / factor, safeDecimals));
    });
    return result;
  }

  const totalValue = positiveItems.reduce(
    (sum, it) => sum + it.valueBeforeTax,
    0
  );
  const lastPositiveCode = positiveItems[positiveItems.length - 1]!.code;

  for (const item of items) {
    result.set(item.code, 0);
  }

  let runningUnits = 0;
  for (const item of positiveItems) {
    const isLast = item.code === lastPositiveCode;
    const units = isLast
      ? totalUnits - runningUnits
      : Math.min(
          totalUnits - runningUnits,
          Math.max(0, Math.round((totalUnits * item.valueBeforeTax) / totalValue))
        );
    runningUnits += units;
    result.set(item.code, roundToDecimals(units / factor, safeDecimals));
  }

  return result;
}

/**
 * Computes Gross Margin and Net Margin strictly excluding PPN .
 */
export function computeProjectMargins(
  item: ProjectMarginInput
): ProjectMarginResult {
  const revenue = Number.isFinite(item.poTotalBeforeTax)
    ? item.poTotalBeforeTax
    : 0;
  const buy = Number.isFinite(item.buyTotal) ? item.buyTotal : 0;
  const shipping = Number.isFinite(item.shippingCost) ? item.shippingCost : 0;
  const platformFee = Number.isFinite(item.platformFee) ? item.platformFee : 0;
  const pph = Number.isFinite(item.pphAmount) ? item.pphAmount : 0;

  const grossMargin = roundPrecision(revenue - buy);
  const netMargin = roundPrecision(revenue - buy - shipping - platformFee - pph);
  const netMarginPercent =
    revenue > 0 ? Math.round((netMargin / revenue) * 10000) / 100 : 0;

  return {
    grossMargin,
    netMargin,
    netMarginPercent,
  };
}
