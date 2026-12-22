import ExcelJS from "exceljs";

/**
 * Universal Excel (.xlsx) & CSV Export Helper for Enterprise Financial Portal.
 * Neutralizes CSV/Excel Formula Injection (CWE-1236) and supports UTF-8 BOM CSV
 * plus styled multi-column ExcelJS `.xlsx` workbooks.
 */

export type ExportCellValue = string | number | boolean | null | undefined;

/**
 * Sanitizes cell values to neutralize CSV/Excel Formula Injection (CWE-1236).
 * Any string starting with =, +, -, @, \t, or \r is prefixed with a single quote.
 * Pure numeric forms (numbers or numeric strings) are preserved intact.
 */
export function sanitizeCell(val: ExportCellValue): ExportCellValue {
  if (
    typeof val === "number" ||
    typeof val === "boolean" ||
    val === null ||
    val === undefined
  ) {
    return val;
  }
  const str = String(val);
  if (/^-?\d+(\.\d+)?$/.test(str.trim())) {
    return str;
  }
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Builds a UTF-8 BOM CSV string with CWE-1236 formula neutralization.
 */
export function buildCsvContent(
  headers: string[],
  rows: ExportCellValue[][],
  sheetTitle?: string
): string {
  const escapeCell = (val: ExportCellValue): string => {
    if (val === null || val === undefined) return '""';
    const sanitized = sanitizeCell(val);
    const str = String(sanitized);
    if (
      str.includes(",") ||
      str.includes('"') ||
      str.includes("\n") ||
      str.includes(";")
    ) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return `"${str}"`;
  };

  const lines: string[] = [];

  if (sheetTitle) {
    lines.push(escapeCell(sheetTitle));
    lines.push(`"Tanggal Unduh: ${new Date().toLocaleString("id-ID")}"`);
    lines.push("");
  }

  lines.push(headers.map(escapeCell).join(","));

  rows.forEach((row) => {
    lines.push(row.map(escapeCell).join(","));
  });

  return "\uFEFF" + lines.join("\r\n");
}

/**
 * Triggers a browser download of a UTF-8 BOM CSV file compatible with Excel.
 */
export function exportToExcel(
  filename: string,
  headers: string[],
  rows: ExportCellValue[][],
  sheetTitle?: string
): void {
  if (typeof document === "undefined") return;
  const cleanFilename = filename.endsWith(".csv")
    ? filename
    : `${filename}.csv`;

  const csvContent = buildCsvContent(headers, rows, sheetTitle);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", cleanFilename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ExcelWorkbookOptions {
  sheetName?: string;
  title?: string;
  headers: string[];
  rows: ExportCellValue[][];
}

/**
 * Generates a real `.xlsx` workbook buffer via ExcelJS with styled header row
 * and CWE-1236 formula injection sanitization.
 */
export async function buildExcelWorkbookBuffer(
  options: ExcelWorkbookOptions
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Niniworks Office";
  workbook.created = new Date();

  const safeSheetName = (options.sheetName || "Laporan")
    .replace(/[\\/*?:[\]]/g, " ")
    .trim()
    .slice(0, 31) || "Laporan";

  const worksheet = workbook.addWorksheet(safeSheetName);

  if (options.title) {
    const titleRow = worksheet.addRow([String(sanitizeCell(options.title))]);
    titleRow.font = { bold: true, size: 12 };
    worksheet.addRow([`Tanggal Unduh: ${new Date().toLocaleString("id-ID")}`]);
    worksheet.addRow([]);
  }

  const headerRow = worksheet.addRow(
    options.headers.map((h) => String(sanitizeCell(h) ?? ""))
  );
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF10243A" },
    };
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
  });

  for (const row of options.rows) {
    const sanitizedRow = row.map((val) => {
      const cleaned = sanitizeCell(val);
      return cleaned === undefined ? "" : cleaned;
    });
    const added = worksheet.addRow(sanitizedRow);
    added.eachCell((cell) => {
      if (typeof cell.value === "number") {
        cell.numFmt = "#,##0";
      }
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
    });
  }

  worksheet.columns.forEach((column) => {
    let maxLen = 12;
    column.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? "").length;
      if (len > maxLen) maxLen = Math.min(48, len + 3);
    });
    column.width = maxLen;
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer);
}

/**
 * Triggers a browser download of a native `.xlsx` workbook built with ExcelJS.
 */
export async function downloadExcelWorkbook(
  filename: string,
  options: ExcelWorkbookOptions
): Promise<void> {
  if (typeof document === "undefined") return;
  const cleanFilename = filename.endsWith(".xlsx")
    ? filename
    : `${filename}.xlsx`;
  const bytes = await buildExcelWorkbookBuffer(options);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", cleanFilename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Convenience drop-in replacement for CSV export that downloads a native styled `.xlsx` workbook.
 */
export function exportTableToXlsx(
  filename: string,
  headers: string[],
  rows: ExportCellValue[][],
  sheetTitle?: string
): Promise<void> {
  const baseName = filename.replace(/\.(csv|xlsx)$/i, "");
  return downloadExcelWorkbook(`${baseName}.xlsx`, {
    sheetName: sheetTitle || "Laporan",
    title: sheetTitle,
    headers,
    rows,
  });
}
