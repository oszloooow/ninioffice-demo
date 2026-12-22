import { roundPrecision } from "@/lib/accounting-math";

/**
 * Strips all characters except digits and the first Indonesian decimal comma.
 */
export function sanitizeDecimalRaw(input: string): string {
  const cleaned = input.replace(/[^\d,]/g, "");
  const commaIdx = cleaned.indexOf(",");
  if (commaIdx === -1) return cleaned;
  const intPart = cleaned.slice(0, commaIdx);
  const decPart = cleaned.slice(commaIdx + 1).replace(/,/g, "");
  return `${intPart},${decPart}`;
}

/**
 * Parses a raw Indonesian decimal string (dot thousands ignored, comma decimal) into a rounded number.
 */
export function parseDecimalInput(raw: string): number {
  const sanitized = sanitizeDecimalRaw(raw);
  if (!sanitized || sanitized === ",") return 0;
  const normalized = sanitized.startsWith(",")
    ? `0.${sanitized.slice(1)}`
    : sanitized.replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return 0;
  return roundPrecision(parsed);
}

/**
 * Formats a positive numeric value with Indonesian thousands separators (`id-ID`) for blurred display.
 */
export function formatDecimalDisplay(num: number): string {
  const clean = roundPrecision(num);
  if (!clean) return "";
  return clean.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8,
  });
}

/**
 * Converts a numeric value to an unformatted comma-decimal string for focused editing.
 */
export function toRawDecimalText(num: number): string {
  const clean = roundPrecision(num);
  if (!clean) return "";
  return String(clean).replace(".", ",");
}

/**
 * Parses pasted formatted Indonesian currency strings, DB numeric strings,
 * or raw numeric values into a rounded number consistently:
 * - Any string containing `,` uses Indonesian decimal semantics (dots stripped as thousands).
 * - Multi-dot strings without `,` (e.g. `"1.500.000"`) strip all dots as thousands separators.
 * - Single-dot strings matching `/^\d+\.\d{3}$/` (e.g. `"1.500"`) treat `.` as an Indonesian thousands separator (`1500`).
 * - Single-dot non-3-digit decimals (e.g. `"1500.25"`, `"1500.5"`, `"1500.12345678"`) parse as canonical decimals.
 */
export function parseCurrencyInput(
  raw: string | number | null | undefined
): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? roundPrecision(raw) : 0;
  }
  if (!raw || typeof raw !== "string") return 0;

  const trimmed = raw.trim();
  if (!trimmed) return 0;

  if (trimmed.includes(",")) {
    return parseDecimalInput(trimmed);
  }

  const cleanedDots = trimmed.replace(/[^\d.]/g, "");
  if (!cleanedDots) return 0;

  const dotCount = (cleanedDots.match(/\./g) || []).length;
  if (dotCount === 0) {
    const parsed = Number(cleanedDots);
    return Number.isFinite(parsed) ? roundPrecision(parsed) : 0;
  }

  if (dotCount > 1 || /^\d+\.\d{3}$/.test(cleanedDots)) {
    const parsed = Number(cleanedDots.replace(/\./g, ""));
    return Number.isFinite(parsed) ? roundPrecision(parsed) : 0;
  }

  const parsed = Number(cleanedDots);
  return Number.isFinite(parsed) ? roundPrecision(parsed) : 0;
}

/**
 * Formats a currency value with Indonesian thousands separators (`id-ID`) on blur.
 */
export function formatCurrencyForBlur(
  value: number | string | null | undefined
): string {
  if (value === null || value === undefined || value === "") return "";
  return formatDecimalDisplay(parseCurrencyInput(value));
}

/**
 * Formats a currency value as raw unformatted digits (preserving decimal comma) for focused input.
 */
export function formatCurrencyForFocus(
  value: number | string | null | undefined
): string {
  if (value === null || value === undefined || value === "") return "";
  return toRawDecimalText(parseCurrencyInput(value));
}
