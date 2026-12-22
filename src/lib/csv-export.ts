export type CsvCellValue = string | number | boolean | null | undefined;

/**
 * Escapes a cell value for RFC-4180 CSV and neutralizes spreadsheet formula injection (CWE-1236).
 */
export function sanitizeCsvCell(val: CsvCellValue): string {
  if (val === null || val === undefined) return "";
  const raw = String(val);
  const safe =
    !/^-?\d+(\.\d+)?$/.test(raw.trim()) && /^[=+\-@\t\r]/.test(raw)
      ? `'${raw}`
      : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Builds a UTF-8 BOM CSV string from headers and row matrices.
 */
export function buildCsvContent(
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[]
): string {
  const lines = [
    headers.map(sanitizeCsvCell).join(","),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

/**
 * Triggers a browser download of a UTF-8 BOM CSV file.
 */
export function downloadCsvFile(
  filename: string,
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[]
): void {
  const csv = buildCsvContent(headers, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
