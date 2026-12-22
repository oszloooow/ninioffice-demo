export const TAX_RATES = {
  PPN_RATE: 0.12,
  DPP_RATIO: 11 / 12,
  CONTRACT_TAX_MULTIPLIER: 1.11,
  PADI_FEE_RATE: 0.015,
  PPH23_SERVICE_RATE: 0.02,
} as const;

export function roundPrecision(value: number): number {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 1e8) / 1e8;
}

/**
 * 2-stage Coretax rounding:
 * 1. DPP = Math.round((11 / 12) * nilaiBarang)
 * 2. PPN = Math.round(0.12 * DPP)
 */
export function calculatePoTax(
  nilaiBarang: number,
  hasPpn: boolean = true
): { dpp: number; ppn: number; contractValue: number } {
  if (!Number.isFinite(nilaiBarang) || nilaiBarang <= 0) {
    return { dpp: 0, ppn: 0, contractValue: 0 };
  }
  const dpp = hasPpn
    ? Math.round(TAX_RATES.DPP_RATIO * nilaiBarang)
    : nilaiBarang;
  const ppn = hasPpn ? Math.round(dpp * TAX_RATES.PPN_RATE) : 0;
  const contractValue = nilaiBarang + ppn;

  return { dpp, ppn, contractValue };
}

export function extractNilaiBarangFromContract(
  contractValue: number,
  hasPpn: boolean = true
): number {
  if (!Number.isFinite(contractValue) || contractValue <= 0) return 0;
  if (!hasPpn) return contractValue;
  return Math.round(contractValue / TAX_RATES.CONTRACT_TAX_MULTIPLIER);
}

export function calculatePlatformFee(
  nilaiBarang: number,
  enabled: boolean,
  rate: number
): number {
  if (
    !enabled ||
    !Number.isFinite(nilaiBarang) ||
    nilaiBarang <= 0 ||
    !Number.isFinite(rate) ||
    rate <= 0
  ) {
    return 0;
  }
  return Math.round(nilaiBarang * rate);
}

export interface FormatIDROptions {
  exactDecimals?: boolean;
}

export function formatIDR(amount: number, options?: FormatIDROptions): string {
  const num = roundPrecision(amount);
  const abs = Math.abs(num);
  const exact = options?.exactDecimals === true;
  const displayVal = exact ? abs : Math.round(abs * 100) / 100;
  const formatted = displayVal.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: exact ? 8 : 2,
  });
  if (num < 0 && displayVal > 0) {
    return `-Rp ${formatted}`;
  }
  return `Rp ${formatted}`;
}

export function formatRealIDR(amount: number): string {
  return formatIDR(amount, { exactDecimals: true });
}

export function formatDocumentIDR(amount: number): string {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return "Rp 0";
  const rounded = Math.round(Math.abs(num) * 100) / 100;
  const hasCents = Math.abs(rounded - Math.round(rounded)) > 0.005;
  const formatted = rounded.toLocaleString("id-ID", {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  });
  if (num < 0) {
    return `-Rp ${formatted}`;
  }
  return `Rp ${formatted}`;
}
