const ROMAN_MONTHS = [
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
  "XI",
  "XII",
];

export function toRomanMonth(monthIndex1to12: number): string {
  if (monthIndex1to12 <= 1) return ROMAN_MONTHS[0];
  if (monthIndex1to12 >= 12) return ROMAN_MONTHS[11];
  return ROMAN_MONTHS[monthIndex1to12 - 1];
}

export interface FormatInvoiceParams {
  seq: number;
  ptCode: string;
  clientCode: string;
  date: Date | string;
}

export const DEFAULT_INVOICE_FORMAT =
  "{SEQ}/{PT}/{CLIENT}/{ROMAN_MONTH}/{YEAR}";

export function formatInvoiceNumber(
  template: string,
  params: FormatInvoiceParams
): string {
  const d =
    typeof params.date === "string" ? new Date(params.date) : params.date;
  const year = Number.isNaN(d.getTime())
    ? new Date().getFullYear()
    : d.getFullYear();
  const monthNum = Number.isNaN(d.getTime())
    ? new Date().getMonth() + 1
    : d.getMonth() + 1;
  const month2d = String(monthNum).padStart(2, "0");
  const romanMonth = toRomanMonth(monthNum);

  const cleanPt = (params.ptCode || "PT").trim().toUpperCase();
  const cleanClient = (params.clientCode || "CLIENT").trim().toUpperCase();
  const seqNum = Math.max(1, Number(params.seq) || 1);

  let result = template || DEFAULT_INVOICE_FORMAT;

  // Replace padded sequences such as {SEQ3}, {SEQ4}, {SEQ5}
  result = result.replace(/{SEQ(\d+)}/g, (_, pad) => {
    return String(seqNum).padStart(parseInt(pad, 10), "0");
  });

  result = result
    .replace(/{SEQ}/g, String(seqNum))
    .replace(/{PT}/g, cleanPt)
    .replace(/{CLIENT}/g, cleanClient)
    .replace(/{ROMAN_MONTH}/g, romanMonth)
    .replace(/{MONTH}/g, month2d)
    .replace(/{YEAR}/g, String(year));

  return result;
}

export interface InvoiceNumberCarrier {
  invoiceNumber?: string | null;
}

/**
 * Finds the highest existing invoice sequence across projects, POs, or generated documents
 * and returns the next sequence number.
 */
export function getNextInvoiceSequence(
  projects: InvoiceNumberCarrier[] = [],
  purchaseOrders: InvoiceNumberCarrier[] = [],
  extraNumbers: Array<string | null | undefined> = []
): number {
  let maxSeq = 0;

  const checkStr = (val?: string | null) => {
    if (!val) return;
    const clean = val.trim();
    const matchStart = clean.match(/^(\d+)[/-]/);
    if (matchStart) {
      const n = parseInt(matchStart[1], 10);
      if (n > maxSeq && n < 100000) maxSeq = n;
      return;
    }
    const matchAny = clean.match(/(\d+)/g);
    if (matchAny) {
      matchAny.forEach((str) => {
        const n = parseInt(str, 10);
        // Ignore year tokens such as 2024..2035
        if (n >= 2020 && n <= 2035) return;
        if (n > maxSeq && n < 100000) maxSeq = n;
      });
    }
  };

  projects.forEach((p) => checkStr(p.invoiceNumber));
  purchaseOrders.forEach((po) => checkStr(po.invoiceNumber));
  extraNumbers.forEach((num) => checkStr(num));

  return maxSeq + 1;
}
