/**
 * Pure parser for pasting multi-row Purchase Order items from Excel, Google Sheets,
 * or semicolon-delimited text into QuickPoModal.
 */

export interface ParsedPoPasteRow {
  rawLine: string;
  mmNumber: string;
  name: string;
  qty: number;
  unit: string;
  poUnitPrice: number;
  valid: boolean;
  reason?: string;
}

/**
 * Parses Indonesian ("1.250.000,50", "Rp 75.000", "450.000") and standard ("1250000.50")
 * numeric strings into a finite JavaScript number, or null if malformed.
 */
export function parseFlexibleNumber(raw: string): number | null {
  const stripped = raw
    .trim()
    .replace(/^(rp\.?|idr)\s*/i, "")
    .replace(/\s+/g, "");
  if (!stripped) return null;

  // Reject if contains invalid characters beyond digits, dot, comma, leading minus
  if (!/^-?[\d.,]+$/.test(stripped)) return null;

  const hasDot = stripped.includes(".");
  const hasComma = stripped.includes(",");
  let normalized = stripped;

  if (hasDot && hasComma) {
    const lastDot = stripped.lastIndexOf(".");
    const lastComma = stripped.lastIndexOf(",");
    if (lastComma > lastDot) {
      // Indonesian: 1.250.000,50
      normalized = stripped.replace(/\./g, "").replace(",", ".");
    } else {
      // Standard US: 1,250,000.50
      normalized = stripped.replace(/,/g, "");
    }
  } else if (hasDot) {
    const parts = stripped.split(".");
    if (parts.length > 2) {
      // Multiple dots = thousands separators: 1.250.000
      normalized = stripped.replace(/\./g, "");
    } else if (parts.length === 2) {
      const [intPart, fracPart] = parts;
      // Single dot with exactly 3 trailing digits (e.g. 75.000, 450.000) -> Indonesian thousands
      // Guard leading zero ("0.125") so sub-unit decimals are preserved!
      if (
        intPart &&
        !/^-?0$/.test(intPart) &&
        intPart !== "-" &&
        fracPart &&
        fracPart.length === 3
      ) {
        normalized = `${intPart}${fracPart}`;
      }
    }
  } else if (hasComma) {
    const parts = stripped.split(",");
    if (parts.length > 2) {
      normalized = stripped.replace(/,/g, "");
    } else if (parts.length === 2) {
      const [intPart, fracPart] = parts;
      if (
        intPart &&
        !/^-?0$/.test(intPart) &&
        intPart !== "-" &&
        fracPart &&
        fracPart.length === 3
      ) {
        normalized = `${intPart}${fracPart}`;
      } else {
        normalized = stripped.replace(",", ".");
      }
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function isHeaderRow(cells: readonly string[]): boolean {
  if (cells.length < 3) return false;
  const joined = cells.map((c) => c.trim().toLowerCase());
  const hasNameHeader = joined.some((c) =>
    /^(nama|nama barang|nama item|deskripsi|uraian|item|material|pekerjaan)$/i.test(
      c
    )
  );
  const hasQtyOrPriceHeader = joined.some((c) =>
    /^(qty|jumlah|vol|volume|kuantitas|harga|harga satuan|price|nilai|unit price)$/i.test(
      c
    )
  );
  return hasNameHeader && hasQtyOrPriceHeader;
}

function splitRowCells(line: string): string[] {
  if (line.includes("\t")) {
    return line.split("\t").map((c) => c.trim());
  }
  if (line.includes(";")) {
    return line.split(";").map((c) => c.trim());
  }
  return line.split(",").map((c) => c.trim());
}

/**
 * Parses clipboard text into structured PO item rows:
 * - 5+ columns: No MM | Nama | Qty | Satuan | Harga Satuan
 * - 4 columns:  Nama | Qty | Satuan | Harga Satuan
 * - 3 columns:  Nama | Qty | Harga Satuan (default Satuan = "EA")
 */
export function parsePastedPoRows(rawText: string): ParsedPoPasteRow[] {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const results: ParsedPoPasteRow[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i]!;
    const cells = splitRowCells(rawLine);

    if (i === 0 && isHeaderRow(cells)) {
      continue;
    }

    if (cells.length < 3) {
      results.push({
        rawLine,
        mmNumber: "",
        name: cells[0] ?? "",
        qty: 0,
        unit: "EA",
        poUnitPrice: 0,
        valid: false,
        reason: "Minimal 3 kolom (Nama, Qty, Harga)",
      });
      continue;
    }

    let mmNumber = "";
    let name = "";
    let rawQty = "";
    let unit = "EA";
    let rawPrice = "";

    if (cells.length >= 5) {
      mmNumber = cells[0] ?? "";
      name = cells[1] ?? "";
      rawQty = cells[2] ?? "";
      unit = cells[3] || "EA";
      rawPrice = cells[4] ?? "";
    } else if (cells.length === 4) {
      name = cells[0] ?? "";
      rawQty = cells[1] ?? "";
      unit = cells[2] || "EA";
      rawPrice = cells[3] ?? "";
    } else {
      name = cells[0] ?? "";
      rawQty = cells[1] ?? "";
      unit = "EA";
      rawPrice = cells[2] ?? "";
    }

    const parsedQty = parseFlexibleNumber(rawQty);
    const parsedPrice = parseFlexibleNumber(rawPrice);

    const reasons: string[] = [];
    if (!name.trim()) reasons.push("Nama barang kosong");
    if (parsedQty === null || parsedQty <= 0) reasons.push("Qty tidak valid");
    if (parsedPrice === null || parsedPrice < 0)
      reasons.push("Harga tidak valid");

    results.push({
      rawLine,
      mmNumber: mmNumber.trim(),
      name: name.trim(),
      qty: parsedQty !== null && parsedQty > 0 ? parsedQty : 0,
      unit: unit.trim() || "EA",
      poUnitPrice: parsedPrice !== null && parsedPrice >= 0 ? parsedPrice : 0,
      valid: reasons.length === 0,
      reason: reasons.length > 0 ? reasons.join(", ") : undefined,
    });
  }

  return results;
}
