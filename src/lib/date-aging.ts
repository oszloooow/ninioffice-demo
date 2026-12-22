/**
 * Pure Asia/Jakarta (WIB, UTC+7) calendar-date helpers for PO due-date alerts
 * and unpaid invoice aging badges.
 */

export type PoDueLevel = "NONE" | "SAFE" | "DUE_SOON" | "OVERDUE";

export interface PoDueStatusResult {
  level: PoDueLevel;
  daysUntilDue: number | null;
  label: string;
}

export type InvoiceAgingLevel = "NONE" | "FRESH" | "WATCH_15_30" | "OVERDUE_30";

export interface InvoiceAgingResult {
  level: InvoiceAgingLevel;
  ageDays: number | null;
  label: string;
}

const JAKARTA_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Returns today's calendar date in Asia/Jakarta (UTC+7) formatted as YYYY-MM-DD.
 */
export function getJakartaTodayIso(now: Date = new Date()): string {
  return JAKARTA_DATE_FORMATTER.format(now);
}

function parseIsoUtcMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const trimmed = iso.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return Date.UTC(year, month - 1, day);
}

function diffCalendarDays(
  fromIso: string | null | undefined,
  toIso: string | null | undefined
): number | null {
  const fromMs = parseIsoUtcMs(fromIso);
  const toMs = parseIsoUtcMs(toIso);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / 86_400_000);
}

const DUE_INACTIVE_STATUSES = new Set([
  "KIRIM_PLANT",
  "SIAP_INVOICE",
  "INVOICE_TERBIT",
  "SUDAH_INVOICE",
  "LUNAS",
  "CAIR",
  "SELESAI",
  "DIBATALKAN",
]);

/**
 * Evaluates PO due-date urgency for unshipped active POs/items:
 * - daysUntilDue < 0   => OVERDUE (red)
 * - 0 <= daysUntilDue <= 3 => DUE_SOON (amber)
 * - daysUntilDue > 3   => SAFE
 * - shipped/invoiced/paid/cancelled or missing dueDate => NONE
 */
export function evaluatePoDueStatus(
  dueDate: string | null | undefined,
  operationalStatus: string,
  todayIso: string = getJakartaTodayIso()
): PoDueStatusResult {
  if (!dueDate || DUE_INACTIVE_STATUSES.has(operationalStatus)) {
    return { level: "NONE", daysUntilDue: null, label: "" };
  }

  const daysUntilDue = diffCalendarDays(todayIso, dueDate);
  if (daysUntilDue === null) {
    return { level: "NONE", daysUntilDue: null, label: "" };
  }

  if (daysUntilDue < 0) {
    return {
      level: "OVERDUE",
      daysUntilDue,
      label: `Telat ${Math.abs(daysUntilDue)} hr`,
    };
  }

  if (daysUntilDue === 0) {
    return {
      level: "DUE_SOON",
      daysUntilDue: 0,
      label: "Hari Ini",
    };
  }

  if (daysUntilDue <= 3) {
    return {
      level: "DUE_SOON",
      daysUntilDue,
      label: `H-${daysUntilDue} Kirim`,
    };
  }

  return {
    level: "SAFE",
    daysUntilDue,
    label: `H-${daysUntilDue}`,
  };
}

/**
 * Evaluates unpaid invoice aging from invoiceDate:
 * - > 30 days    => OVERDUE_30 (red)
 * - 15..30 days  => WATCH_15_30 (amber)
 * - < 15 days    => FRESH
 * - not invoiced or already paid => NONE
 */
export function evaluateInvoiceAging(
  invoiceDate: string | null | undefined,
  hasInvoice: boolean,
  isPaid: boolean,
  todayIso: string = getJakartaTodayIso()
): InvoiceAgingResult {
  if (!hasInvoice || isPaid || !invoiceDate) {
    return { level: "NONE", ageDays: null, label: "" };
  }

  const rawAge = diffCalendarDays(invoiceDate, todayIso);
  if (rawAge === null) {
    return { level: "NONE", ageDays: null, label: "" };
  }

  const ageDays = Math.max(0, rawAge);

  if (ageDays > 30) {
    return {
      level: "OVERDUE_30",
      ageDays,
      label: `Umur ${ageDays} hr`,
    };
  }

  if (ageDays >= 15) {
    return {
      level: "WATCH_15_30",
      ageDays,
      label: `Umur ${ageDays} hr`,
    };
  }

  return {
    level: "FRESH",
    ageDays,
    label: `Umur ${ageDays} hr`,
  };
}
