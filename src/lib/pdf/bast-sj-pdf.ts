import { jsPDF } from "jspdf";
import {
  extractNilaiBarangFromContract,
  roundPrecision,
} from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { toRomanMonth } from "@/lib/invoice-number";
import { terbilangRupiah } from "@/lib/number-to-words";
import { cleanPoNumber, formatPdfCurrency } from "@/lib/pdf/faktur-pdf";
import {
  drawPdfStampAndSignature,
  loadPdfImage,
  type LoadedPdfImage,
} from "@/lib/pdf/pdf-image-helpers";

/**
 * Logo resmi PT Solusi Bangun Indonesia Tbk (digunakan hanya bila enableBastSbiTemplate aktif).
 */
export const SBI_LOGO_BASE64 =
  "data:image/jpeg;base64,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";

const BULAN_BAST_SHORT = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MEI",
  "JUN",
  "JUL",
  "AGU",
  "SEP",
  "OKT",
  "NOV",
  "DES",
];

export interface BastSjItemRow {
  no: number;
  projectCode?: string;
  mmNumber: string;
  name: string;
  qty: number;
  unit: string;
  price: number;
  total: number;
  selected?: boolean;
}

export interface BastSjProjectSource {
  code?: string | null;
  name?: string | null;
  mmNumber?: string | null;
  qty?: number | string | null;
  unit?: string | null;
  poUnitPrice?: number | string | null;
  poTotalBeforeTax?: number | string | null;
  contractValue?: number | string | null;
  hasPpn?: boolean | null;
  poNumber?: string | null;
  poDate?: string | null;
  dueDate?: string | null;
  clientName?: string | null;
  workStatus?: string | null;
  bastNumber?: string | null;
  sjNumber?: string | null;
}

export interface BastSjPoSource {
  id?: string | null;
  poNumber?: string | null;
  poDate?: string | null;
  dueDate?: string | null;
  clientName?: string | null;
  contractValue?: number | string | null;
  bastNumber?: string | null;
}

export interface BastSjCompanySource {
  name?: string | null;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  vendorNumber?: string | null;
  directorName?: string | null;
  sjSignerName?: string | null;
  letterheadHeaderUrl?: string | null;
  letterheadFooterUrl?: string | null;
  stampUrl?: string | null;
  directorSignatureUrl?: string | null;
  sjSignatureUrl?: string | null;
  featureFlags?: { enableBastSbiTemplate?: boolean } | null;
}

export interface BastSjDocumentData {
  bastNumber: string;
  bastDate: string;
  bastDateFormatted: string;
  sjNumber: string;
  sjDate: string;
  sjDateFormatted: string;
  docDate?: string;
  deliveryNote?: string;
  billOfLading?: string;
  poNumber: string;
  poDateFormatted: string;
  poDeliveryDateFormatted: string;
  poTotalValue: number;
  vendorNumber: string;
  vendorName: string;
  vendorAddress: string;
  vendorPhone: string;
  city: string;
  clientName: string;
  clientDestination: string;
  bastSignerName: string;
  sjSignerName: string;
  items: BastSjItemRow[];
  total: number;
  terbilang: string;
  headerUrl?: string;
  footerUrl?: string;
  stampUrl?: string;
  bastSignatureUrl?: string;
  sjSignatureUrl?: string;
  showStampAndSignature?: boolean;
  /** Respects company.featureFlags.enableBastSbiTemplate (default true). */
  useSbiTemplate?: boolean;
}

function sanitizeAsset(raw: string | null | undefined, fallback: string): string {
  if (raw === "") return "";
  if (raw && isSafeAssetUrl(raw, { allowPdfDataUri: false })) {
    return raw.trim();
  }
  return fallback;
}

function parseDateParts(dateStr?: string | Date | null): {
  year: number;
  month: number;
  day: number;
} | null {
  if (!dateStr) return null;
  if (dateStr instanceof Date) {
    if (Number.isNaN(dateStr.getTime())) return null;
    return {
      year: dateStr.getFullYear(),
      month: dateStr.getMonth() + 1,
      day: dateStr.getDate(),
    };
  }
  const s = String(dateStr).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return {
      year: parseInt(isoMatch[1], 10),
      month: parseInt(isoMatch[2], 10),
      day: parseInt(isoMatch[3], 10),
    };
  }
  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    return {
      year: parseInt(slashMatch[3], 10),
      month: parseInt(slashMatch[2], 10),
      day: parseInt(slashMatch[1], 10),
    };
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
  };
}

export function cleanCodeNumber(raw?: string | null): string {
  if (!raw) return "";
  return String(raw).trim().replace(/\.0+$/, "");
}

export function formatDateBastUpper(dateStr?: string | null): string {
  const parts = parseDateParts(dateStr);
  if (!parts) return "";
  const monthLabel =
    BULAN_BAST_SHORT[Math.max(0, Math.min(11, parts.month - 1))];
  return `${parts.day} ${monthLabel} ${parts.year}`;
}

export function formatDateSjSlash(dateStr?: string | null): string {
  const parts = parseDateParts(dateStr);
  if (!parts) return "";
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.month).padStart(2, "0");
  return `${dd}/${mm}/${parts.year}`;
}

export function formatBastSjNumber(params: {
  seq: number;
  ptCode: string;
  clientCode?: string;
  date: Date | string;
}): string {
  const parts = parseDateParts(params.date) || parseDateParts(new Date())!;
  const romanMonth = toRomanMonth(parts.month);
  const seqStr = String(Math.max(1, Number(params.seq) || 1)).padStart(3, "0");
  const pt = (params.ptCode || "DEMO").trim().toUpperCase();
  const client = (params.clientCode || "SBI").trim().toUpperCase();
  return `${seqStr}/${pt}/${client}/${romanMonth}/${parts.year}`;
}

function extractMaxSeqFromStrings(
  values: Array<string | undefined | null>
): number {
  let maxSeq = 0;
  for (const raw of values) {
    if (!raw) continue;
    const clean = String(raw).trim();
    const matchStart = clean.match(/^(\d+)[/-]/);
    if (matchStart) {
      const n = parseInt(matchStart[1], 10);
      if (n > maxSeq && n < 100000) maxSeq = n;
      continue;
    }
    const matchAny = clean.match(/(\d+)/g);
    if (matchAny) {
      matchAny.forEach((str) => {
        const n = parseInt(str, 10);
        if (n >= 2020 && n <= 2035) return;
        if (n > maxSeq && n < 100000) maxSeq = n;
      });
    }
  }
  return maxSeq;
}

export function getNextBastSequence(
  projects: BastSjProjectSource[] = [],
  purchaseOrders: BastSjPoSource[] = [],
  generatedDocs: {
    docType: string;
    docNumber: string;
    payload?: Record<string, unknown> | null;
  }[] = []
): number {
  const candidates: Array<string | undefined | null> = [];
  projects.forEach((p) => candidates.push(p.bastNumber));
  purchaseOrders.forEach((po) => candidates.push(po.bastNumber));
  generatedDocs
    .filter((d) => d.docType === "BAST_SJ")
    .forEach((d) => {
      candidates.push(d.docNumber);
      if (typeof d.payload?.bastNumber === "string") {
        candidates.push(d.payload.bastNumber);
      }
    });
  return extractMaxSeqFromStrings(candidates) + 1;
}

export function getNextSjSequence(
  projects: BastSjProjectSource[] = [],
  generatedDocs: {
    docType: string;
    docNumber: string;
    payload?: Record<string, unknown> | null;
  }[] = []
): number {
  const candidates: Array<string | undefined | null> = [];
  projects.forEach((p) => candidates.push(p.sjNumber));
  generatedDocs
    .filter((d) => d.docType === "BAST_SJ")
    .forEach((d) => {
      if (typeof d.payload?.sjNumber === "string") {
        candidates.push(d.payload.sjNumber);
      }
    });
  return extractMaxSeqFromStrings(candidates) + 1;
}

export function resolveClientShortCode(clientName?: string | null): string {
  const upper = (clientName || "").toUpperCase();
  if (!upper || upper.includes("SOLUSI") || upper.includes("SBI")) return "SBI";
  if (upper.includes("EEZEE")) return "EZE";
  const words = upper
    .replace(/^(PT\.?|CV\.?|UD\.?)\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 3) {
    return words
      .slice(0, 3)
      .map((w) => w[0])
      .join("");
  }
  if (words.length > 0 && words[0].length >= 3) {
    return words[0].slice(0, 3);
  }
  return "CLI";
}

export function prepareBastSjDataFromPo(params: {
  po?: BastSjPoSource | null;
  projects: BastSjProjectSource[];
  selectedCodes?: string[];
  qtyOverrides?: Record<string, number>;
  companyInfo: BastSjCompanySource;
  bastNumber: string;
  bastDate: string;
  sjNumber: string;
  sjDate?: string;
  docDate?: string;
  deliveryNote?: string;
  billOfLading?: string;
  bastSignerName?: string;
  sjSignerName?: string;
  clientDestination?: string;
  stampUrl?: string;
  bastSignatureUrl?: string;
  sjSignatureUrl?: string;
  showStampAndSignature?: boolean;
}): BastSjDocumentData {
  const {
    po,
    projects,
    selectedCodes,
    qtyOverrides,
    companyInfo,
    bastNumber,
    bastDate,
    sjNumber,
    sjDate,
    docDate,
    deliveryNote,
    billOfLading,
    bastSignerName,
    sjSignerName,
    clientDestination,
    stampUrl,
    bastSignatureUrl,
    sjSignatureUrl,
    showStampAndSignature,
  } = params;

  const first = projects[0];
  const poNumber = cleanPoNumber(po?.poNumber || first?.poNumber);
  const poDateRaw = po?.poDate || first?.poDate || "";
  const poDeliveryRaw = po?.dueDate || first?.dueDate || "";
  const effectiveSjDate = sjDate || bastDate;

  let computedPoTotal = Number(po?.contractValue || 0);
  if (computedPoTotal <= 0) {
    computedPoTotal = projects.reduce((sum, p) => {
      const origQty = Number(p.qty || 1);
      const unitPrice = Number(p.poUnitPrice || 0);
      const val =
        Number(p.contractValue || 0) > 0
          ? Number(p.contractValue)
          : Number(p.poTotalBeforeTax || 0) > 0
            ? Number(p.poTotalBeforeTax)
            : roundPrecision(origQty * unitPrice);
      return sum + val;
    }, 0);
  }

  const chosenProjects = selectedCodes
    ? projects.filter((p) => p.code && selectedCodes.includes(p.code))
    : projects.filter((p) => p.workStatus !== "DIBATALKAN");

  let partialTotal = 0;
  const items: BastSjItemRow[] = chosenProjects.map((p, idx) => {
    const origQty = Math.max(1, Number(p.qty || 1));
    const qty =
      p.code && qtyOverrides && qtyOverrides[p.code] !== undefined
        ? Math.max(0, Number(qtyOverrides[p.code]))
        : origQty;

    const hasPpn = p.hasPpn !== false;
    let unitPrice = Number(p.poUnitPrice || 0);
    if (unitPrice <= 0) {
      const baseTotal =
        Number(p.poTotalBeforeTax || 0) > 0
          ? Number(p.poTotalBeforeTax)
          : extractNilaiBarangFromContract(Number(p.contractValue || 0), hasPpn);
      unitPrice = origQty > 0 ? roundPrecision(baseTotal / origQty) : 0;
    }

    const rowTotal = roundPrecision(qty * unitPrice);
    partialTotal += rowTotal;

    return {
      no: idx + 1,
      projectCode: p.code ?? undefined,
      mmNumber: cleanCodeNumber(p.mmNumber),
      name: (p.name || `Item ${idx + 1}`).trim(),
      qty,
      unit: (p.unit || "EA").trim().toUpperCase(),
      price: unitPrice,
      total: rowTotal,
      selected: true,
    };
  });

  const roundedTotal = roundPrecision(partialTotal);
  const vendorName = (companyInfo.name || "PT DEMO NINIWORKS")
    .trim()
    .toUpperCase();
  const clientName = (
    po?.clientName ||
    first?.clientName ||
    "PT. SOLUSI BANGUN INDONESIA"
  ).trim();
  const useSbiTemplate =
    companyInfo.featureFlags?.enableBastSbiTemplate !== false;

  return {
    bastNumber: (bastNumber || "").trim(),
    bastDate,
    bastDateFormatted: formatDateBastUpper(bastDate),
    sjNumber: (sjNumber || "").trim(),
    sjDate: effectiveSjDate,
    sjDateFormatted: formatDateSjSlash(effectiveSjDate),
    docDate: docDate || "",
    deliveryNote: deliveryNote || "",
    billOfLading: billOfLading || "",
    poNumber,
    poDateFormatted: formatDateBastUpper(poDateRaw),
    poDeliveryDateFormatted: formatDateBastUpper(poDeliveryRaw),
    poTotalValue: roundPrecision(computedPoTotal),
    vendorNumber: (companyInfo.vendorNumber || "5110187").trim(),
    vendorName,
    vendorAddress: (companyInfo.address || "").trim(),
    vendorPhone: (companyInfo.phone || "").trim(),
    city: (companyInfo.city || "Cilacap").trim(),
    clientName,
    clientDestination: (clientDestination || "Di Tempat").trim(),
    bastSignerName: (
      bastSignerName ||
      companyInfo.directorName ||
      "Direktur Demo"
    ).trim(),
    sjSignerName: (sjSignerName || companyInfo.sjSignerName || "PENANDATANGAN")
      .trim()
      .toUpperCase(),
    items,
    total: roundedTotal,
    terbilang: terbilangRupiah(roundedTotal).toUpperCase(),
    headerUrl: sanitizeAsset(
      companyInfo.letterheadHeaderUrl,
      "/templates/demo-kop-header.svg"
    ),
    footerUrl: sanitizeAsset(
      companyInfo.letterheadFooterUrl,
      "/templates/demo-kop-footer.svg"
    ),
    stampUrl: sanitizeAsset(
      stampUrl !== undefined ? stampUrl : companyInfo.stampUrl,
      "/templates/demo-stamp.svg"
    ),
    bastSignatureUrl: sanitizeAsset(
      bastSignatureUrl !== undefined
        ? bastSignatureUrl
        : companyInfo.directorSignatureUrl,
      "/templates/demo-ttd.svg"
    ),
    sjSignatureUrl: sanitizeAsset(
      sjSignatureUrl !== undefined
        ? sjSignatureUrl
        : companyInfo.sjSignatureUrl,
      "/templates/demo-ttd.svg"
    ),
    showStampAndSignature: showStampAndSignature !== false,
    useSbiTemplate,
  };
}

function drawFittedMultilineText(
  pdf: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  maxHeight: number,
  startFontSize: number,
  minFontSize: number = 6,
  lineHeightFactor: number = 1.25
): { linesUsed: number; fontSize: number; endY: number } {
  const cleanText = String(text || "");
  if (!cleanText) return { linesUsed: 0, fontSize: startFontSize, endY: y };

  let fontSize = startFontSize;
  let lines: string[] = [];

  while (fontSize >= minFontSize) {
    pdf.setFontSize(fontSize);
    lines = pdf.splitTextToSize(cleanText, maxWidth);
    const lineHeightMm = fontSize * 0.352778 * lineHeightFactor;
    if (lines.length * lineHeightMm <= maxHeight) {
      break;
    }
    fontSize -= 0.5;
  }

  if (fontSize < minFontSize) {
    fontSize = minFontSize;
    pdf.setFontSize(fontSize);
    lines = pdf.splitTextToSize(cleanText, maxWidth);
    const lineHeightMm = fontSize * 0.352778 * lineHeightFactor;
    const maxLines = Math.max(1, Math.floor(maxHeight / lineHeightMm));
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -3)}...` : last;
    }
  }

  const lineHeightMm = fontSize * 0.352778 * lineHeightFactor;
  lines.forEach((line, idx) => {
    pdf.text(line, x, y + idx * lineHeightMm);
  });

  return {
    linesUsed: lines.length,
    fontSize,
    endY: y + lines.length * lineHeightMm,
  };
}

function drawFittedSingleLineText(
  pdf: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  startFontSize: number,
  minFontSize: number = 5.5,
  align: "left" | "center" | "right" = "left"
): void {
  const cleanText = String(text || "");
  if (!cleanText) return;

  let fontSize = startFontSize;
  while (fontSize > minFontSize) {
    pdf.setFontSize(fontSize);
    if (pdf.getTextWidth(cleanText) <= maxWidth) break;
    fontSize -= 0.5;
  }
  pdf.setFontSize(Math.max(minFontSize, fontSize));
  pdf.text(cleanText, x, y, { align });
}

function drawBastPages(
  pdf: jsPDF,
  data: BastSjDocumentData,
  startOnCurrentPage: boolean,
  stampImg?: LoadedPdfImage | null,
  bastSigImg?: LoadedPdfImage | null
): void {
  const pageChunks: BastSjItemRow[][] = [];
  if (data.items.length === 0) {
    pageChunks.push([]);
  } else {
    for (let i = 0; i < data.items.length; i += 11) {
      pageChunks.push(data.items.slice(i, i + 11));
    }
  }

  const totalPages = pageChunks.length;
  const dottedMask = "......................................";
  const isSbi = data.useSbiTemplate !== false;

  pageChunks.forEach((chunk, chunkIdx) => {
    if (!startOnCurrentPage || chunkIdx > 0) {
      pdf.addPage();
    }

    const X_LEFT = 9.2;
    const X_NO_END = 17.3;
    const X_MM_END = 46.6;
    const X_UOM_END = 56.7;
    const X_QTY_END = 68.6;
    const X_NAME_END = 151.6;
    const X_UNIT_PRICE_END = 176.1;
    const X_RIGHT = 204.3;

    const Y_TOP = 10.4;
    const Y_TITLE_BOTTOM = 23.7;
    const Y_SBI_BOTTOM = 47.9;
    const Y_HEADER_BOTTOM = 74.9;
    const Y_THEAD_BOTTOM = 82.6;
    const ROW_H = 12.45;
    const Y_TABLE_BOTTOM = Y_THEAD_BOTTOM + 11 * ROW_H;
    const Y_TOTAL_BOTTOM = Y_TABLE_BOTTOM + 7.6;

    pdf.setDrawColor(0, 0, 0);
    pdf.setTextColor(0, 0, 0);
    pdf.setLineWidth(0.45);

    pdf.line(X_LEFT, Y_TOP, X_LEFT, Y_TABLE_BOTTOM);
    pdf.line(X_QTY_END, Y_TOP, X_QTY_END, Y_TABLE_BOTTOM);
    pdf.line(X_NAME_END, Y_TOP, X_NAME_END, Y_TOTAL_BOTTOM);
    pdf.line(X_RIGHT, Y_TOP, X_RIGHT, Y_TOTAL_BOTTOM);

    pdf.line(X_NO_END, Y_HEADER_BOTTOM, X_NO_END, Y_TABLE_BOTTOM);
    pdf.line(X_MM_END, Y_HEADER_BOTTOM, X_MM_END, Y_TABLE_BOTTOM);
    pdf.line(X_UOM_END, Y_HEADER_BOTTOM, X_UOM_END, Y_TABLE_BOTTOM);
    pdf.line(
      X_UNIT_PRICE_END,
      Y_HEADER_BOTTOM,
      X_UNIT_PRICE_END,
      Y_TOTAL_BOTTOM
    );

    pdf.line(X_LEFT, Y_TOP, X_RIGHT, Y_TOP);
    pdf.line(X_QTY_END, Y_TITLE_BOTTOM, X_RIGHT, Y_TITLE_BOTTOM);
    pdf.line(X_LEFT, Y_SBI_BOTTOM, X_QTY_END, Y_SBI_BOTTOM);
    pdf.line(X_LEFT, Y_HEADER_BOTTOM, X_RIGHT, Y_HEADER_BOTTOM);
    pdf.line(X_LEFT, Y_THEAD_BOTTOM, X_RIGHT, Y_THEAD_BOTTOM);

    for (let r = 1; r <= 11; r++) {
      const rowBottomY = Y_THEAD_BOTTOM + r * ROW_H;
      pdf.line(X_LEFT, rowBottomY, X_RIGHT, rowBottomY);
    }

    pdf.line(X_NAME_END, Y_TOTAL_BOTTOM, X_RIGHT, Y_TOTAL_BOTTOM);

    // Top-left block: SBI template vs Generic Contractor BAST
    if (isSbi) {
      try {
        pdf.addImage(SBI_LOGO_BASE64, "JPEG", 9.8, 10.8, 30.2, 7.8);
      } catch {
        // Ignore in headless environments without image decoder
      }

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      const sbiLines = [
        "PT Solusi Bangun Indonesia Tbk.",
        "Talavera Suite Lt. 15,",
        "Talavera Office Park, Jl. Letjen, TB Simatupang",
        "Kav 22-26 RT 001, Cilandak Barat, Jakarta Selatan",
        "DKI Jakarta 12430",
        "Tel. (62-21) 2986 1000, Fax, (62-21) 2986 3333",
        "www.solusibangunindonesia.co.id",
      ];
      sbiLines.forEach((line, idx) => {
        pdf.text(line, 9.8, 21.5 + idx * 3.4);
      });
    } else {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.text("PENERIMA / KLIEN", 9.8, 15.0);
      pdf.setFont("helvetica", "normal");
      drawFittedMultilineText(
        pdf,
        data.clientName || "-",
        9.8,
        20.5,
        57.5,
        12,
        8,
        6,
        1.25
      );
      drawFittedMultilineText(
        pdf,
        data.clientDestination || "Di Tempat",
        9.8,
        34.0,
        57.5,
        12,
        7.2,
        5.5,
        1.25
      );
    }

    // Vendor block
    pdf.setFont("helvetica", "normal");
    drawFittedSingleLineText(
      pdf,
      `NOMOR VENDOR : ${data.vendorNumber || "-"}`,
      9.8,
      51.2,
      57.5,
      7.8
    );
    drawFittedSingleLineText(
      pdf,
      `NAMA VENDOR : ${data.vendorName || "-"}`,
      9.8,
      54.9,
      57.5,
      7.8
    );
    pdf.setFontSize(7.8);
    pdf.text("ALAMAT  :", 9.8, 58.6);
    const fullAddress = [
      data.vendorAddress || "-",
      data.vendorPhone ? `Telp: ${data.vendorPhone}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    drawFittedMultilineText(
      pdf,
      fullAddress,
      9.8,
      62.2,
      57.5,
      11.8,
      7.5,
      5.5,
      1.25
    );

    const titleCenterX = (X_QTY_END + X_NAME_END) / 2;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text("BERITA ACARA SERAH TERIMA", titleCenterX, 15.2, {
      align: "center",
    });
    pdf.text("BARANG", titleCenterX, 21.4, { align: "center" });

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(
      `Halaman : ${chunkIdx + 1}${totalPages > 1 ? ` / ${totalPages}` : ""}`,
      153.2,
      18.2
    );

    const midX = X_QTY_END + 1.2;
    const midColonX = X_QTY_END + 19.5;
    const midMaxW = X_NAME_END - midColonX - 1.5;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.8);
    pdf.text("NO   BAST", midX, 28.5);
    drawFittedSingleLineText(
      pdf,
      `: ${data.bastNumber || "-"}`,
      midColonX,
      28.5,
      midMaxW,
      7.8
    );

    pdf.text("TGL  BAST", midX, 32.3);
    drawFittedSingleLineText(
      pdf,
      `: ${data.bastDateFormatted || "-"}`,
      midColonX,
      32.3,
      midMaxW,
      7.8
    );

    pdf.text("DOC DATE", midX, 36.1);
    drawFittedSingleLineText(
      pdf,
      `: ${data.docDate ? data.docDate : dottedMask}`,
      midColonX,
      36.1,
      midMaxW,
      7.8
    );

    pdf.text("Delivery Note", midX, 39.9);
    drawFittedSingleLineText(
      pdf,
      `: ${data.deliveryNote ? data.deliveryNote : dottedMask}`,
      midColonX,
      39.9,
      midMaxW,
      7.8
    );

    pdf.text("Bill Of Lading", midX, 43.7);
    drawFittedSingleLineText(
      pdf,
      `: ${data.billOfLading ? data.billOfLading : dottedMask}`,
      midColonX,
      43.7,
      midMaxW,
      7.8
    );

    const poX = X_NAME_END + 1.2;
    const poColonX = X_NAME_END + 26.0;
    const poMaxW = X_RIGHT - poColonX - 1.2;

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.text("NOMOR PO", poX, 27.0);
    drawFittedSingleLineText(
      pdf,
      `: ${data.poNumber || "-"}`,
      poColonX,
      27.0,
      poMaxW,
      7.5
    );

    pdf.text("TGL PO", poX, 30.8);
    drawFittedSingleLineText(
      pdf,
      `: ${data.poDateFormatted || ""}`,
      poColonX,
      30.8,
      poMaxW,
      7.5
    );

    pdf.text("DELIVERY DATE PO", poX, 34.6);
    drawFittedSingleLineText(
      pdf,
      `: ${data.poDeliveryDateFormatted || ""}`,
      poColonX,
      34.6,
      poMaxW,
      7.5
    );

    pdf.text("NILAI PO", poX, 38.4);
    drawFittedSingleLineText(
      pdf,
      `: Rp.${formatPdfCurrency(data.poTotalValue)}`,
      poColonX,
      38.4,
      poMaxW,
      7.5
    );

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.5);
    pdf.text("No", (X_LEFT + X_NO_END) / 2, 79.5, { align: "center" });
    pdf.text(isSbi ? "Material Master" : "Kode Barang", (X_NO_END + X_MM_END) / 2, 79.5, {
      align: "center",
    });
    pdf.text("Uom", (X_MM_END + X_UOM_END) / 2, 79.5, { align: "center" });
    pdf.text("Jumlah", (X_UOM_END + X_QTY_END) / 2, 78.0, { align: "center" });
    pdf.text("Barang", (X_UOM_END + X_QTY_END) / 2, 81.2, { align: "center" });
    pdf.text("Nama Barang", (X_QTY_END + X_NAME_END) / 2, 79.5, {
      align: "center",
    });
    pdf.text("Harga Satuan (IDR)", (X_NAME_END + X_UNIT_PRICE_END) / 2, 79.5, {
      align: "center",
    });
    pdf.text("Jumlah Harga (IDR)", (X_UNIT_PRICE_END + X_RIGHT) / 2, 79.5, {
      align: "center",
    });

    for (let r = 0; r < 11; r++) {
      const globalNo = chunkIdx * 11 + r + 1;
      const rowTop = Y_THEAD_BOTTOM + r * ROW_H;
      const rowMidY = rowTop + 7.2;
      const item = chunk[r];

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8.5);
      pdf.text(String(globalNo), (X_LEFT + X_NO_END) / 2, rowMidY, {
        align: "center",
      });

      if (item) {
        if (item.mmNumber) {
          drawFittedSingleLineText(
            pdf,
            item.mmNumber,
            (X_NO_END + X_MM_END) / 2,
            rowMidY,
            X_MM_END - X_NO_END - 1.5,
            8.5,
            6.0,
            "center"
          );
        }

        drawFittedSingleLineText(
          pdf,
          String(item.qty ?? ""),
          (X_MM_END + X_UOM_END) / 2,
          rowMidY,
          X_UOM_END - X_MM_END - 1.2,
          8.5,
          6.0,
          "center"
        );
        drawFittedSingleLineText(
          pdf,
          item.unit || "EA",
          (X_UOM_END + X_QTY_END) / 2,
          rowMidY,
          X_QTY_END - X_UOM_END - 1.2,
          8.5,
          6.0,
          "center"
        );

        const nameLinesPreview = pdf.splitTextToSize(
          item.name || "",
          X_NAME_END - X_QTY_END - 3.0
        );
        const startTextY = nameLinesPreview.length > 1 ? rowTop + 4.4 : rowMidY;
        drawFittedMultilineText(
          pdf,
          item.name || "",
          X_QTY_END + 1.5,
          startTextY,
          X_NAME_END - X_QTY_END - 3.0,
          ROW_H - 2.0,
          8.5,
          6.0,
          1.2
        );

        pdf.setFontSize(7.8);
        pdf.text("Rp", X_NAME_END + 1.2, rowMidY);
        drawFittedSingleLineText(
          pdf,
          formatPdfCurrency(item.price),
          X_UNIT_PRICE_END - 1.2,
          rowMidY,
          X_UNIT_PRICE_END - X_NAME_END - 7.5,
          7.8,
          5.5,
          "right"
        );

        pdf.setFontSize(7.8);
        pdf.text("Rp", X_UNIT_PRICE_END + 1.2, rowMidY);
        drawFittedSingleLineText(
          pdf,
          formatPdfCurrency(item.total),
          X_RIGHT - 1.2,
          rowMidY,
          X_RIGHT - X_UNIT_PRICE_END - 7.5,
          7.8,
          5.5,
          "right"
        );
      }
    }

    const isLastBastPage = chunkIdx === totalPages - 1;
    const totalCenterY = Y_TABLE_BOTTOM + 5.0;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text("TOTAL", (X_NAME_END + X_UNIT_PRICE_END) / 2, totalCenterY, {
      align: "center",
    });

    if (isLastBastPage) {
      pdf.setFontSize(8.2);
      pdf.text("Rp", X_UNIT_PRICE_END + 1.2, totalCenterY);
      drawFittedSingleLineText(
        pdf,
        formatPdfCurrency(data.total),
        X_RIGHT - 1.2,
        totalCenterY,
        X_RIGHT - X_UNIT_PRICE_END - 7.5,
        8.2,
        5.5,
        "right"
      );

      const Y_IDR_TOP = 242.1;
      const Y_IDR_BOTTOM = 246.5;
      const Y_IDR_TEXT = 245.2;
      pdf.rect(
        X_UNIT_PRICE_END,
        Y_IDR_TOP,
        X_RIGHT - X_UNIT_PRICE_END,
        Y_IDR_BOTTOM - Y_IDR_TOP
      );

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.text("Dengan huruf", 29.7, Y_IDR_TEXT);

      pdf.setFont("helvetica", "normal");
      const TERBILANG_MAX_WIDTH = 82.0;
      const terbilangRes = drawFittedMultilineText(
        pdf,
        data.terbilang,
        78.3,
        Y_IDR_TEXT,
        TERBILANG_MAX_WIDTH,
        10.0,
        8.2,
        6.0,
        1.25
      );
      pdf.setLineWidth(0.25);
      const lineStep = terbilangRes.fontSize * 0.352778 * 1.25;
      const wrappedTerbilang = pdf.splitTextToSize(
        data.terbilang,
        TERBILANG_MAX_WIDTH
      );
      wrappedTerbilang.forEach((lineText: string, lIdx: number) => {
        const lw = Math.min(
          TERBILANG_MAX_WIDTH,
          Math.max(20.0, pdf.getTextWidth(lineText) + 1.5)
        );
        const ly = Y_IDR_TEXT + 1.0 + lIdx * lineStep;
        pdf.line(78.3, ly, 78.3 + lw, ly);
      });

      pdf.setFontSize(8);
      pdf.text("IDR", X_UNIT_PRICE_END - 3.0, Y_IDR_TEXT, { align: "right" });
      pdf.text("Rp", X_UNIT_PRICE_END + 1.2, Y_IDR_TEXT);
      drawFittedSingleLineText(
        pdf,
        formatPdfCurrency(data.total),
        X_RIGHT - 1.2,
        Y_IDR_TEXT,
        X_RIGHT - X_UNIT_PRICE_END - 7.5,
        8.2,
        5.5,
        "right"
      );
    }

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    const leftSigX = 80.0;
    const rightSigX = 175.0;

    const receiverLabel = isSbi
      ? "PT. SOLUSI BANGUN INDONESIA"
      : (data.clientName || "PENERIMA").toUpperCase();
    drawFittedSingleLineText(pdf, receiverLabel, leftSigX, 255.0, 58, 8, 6, "center");
    pdf.text("Yang Menerima", leftSigX, 258.8, { align: "center" });
    pdf.text(".........................................", leftSigX, 282.5, {
      align: "center",
    });

    drawFittedSingleLineText(
      pdf,
      data.vendorName || "PT DEMO NINIWORKS",
      rightSigX,
      255.0,
      54,
      8,
      6,
      "center"
    );
    pdf.text("Yang Menyerahkan", rightSigX, 258.8, { align: "center" });
    if (data.showStampAndSignature !== false) {
      drawPdfStampAndSignature(pdf, {
        centerX: rightSigX,
        topY: 258.2,
        stampImg,
        sigImg: bastSigImg,
        stampSizeMm: 19.5,
        sigMaxWMm: 27.0,
        sigMaxHMm: 20.0,
      });
    }
    drawFittedSingleLineText(
      pdf,
      data.bastSignerName || "",
      rightSigX,
      278.5,
      54,
      8,
      6,
      "center"
    );
    pdf.text("............................................", rightSigX, 282.5, {
      align: "center",
    });
  });
}

function drawSuratJalanPages(
  pdf: jsPDF,
  data: BastSjDocumentData,
  headerImg: LoadedPdfImage | null,
  footerImg: LoadedPdfImage | null,
  startOnCurrentPage: boolean,
  stampImg?: LoadedPdfImage | null,
  sjSigImg?: LoadedPdfImage | null
): void {
  const pageWidth = 210;
  const pageHeight = 297;

  const drawKop = () => {
    if (headerImg) {
      pdf.addImage(headerImg.dataUrl, headerImg.format, 0, 0, pageWidth, 24);
    }
    if (footerImg) {
      pdf.addImage(
        footerImg.dataUrl,
        footerImg.format,
        0,
        pageHeight - 12,
        pageWidth,
        12
      );
    }
  };

  const X_LEFT = 23.8;
  const X_NO_END = 36.8;
  const X_MM_END = 68.1;
  const X_DESC_END = 154.8;
  const X_RIGHT = 175.0;

  const Y_TABLE_TOP = 89.0;
  const Y_TABLE_TOP_INNER = 89.45;
  const Y_THEAD_BOTTOM = 93.2;
  const Y_TABLE_BOTTOM = 208.4;

  const startSjPage = (isFirstPage: boolean) => {
    if (!startOnCurrentPage || !isFirstPage) {
      pdf.addPage();
    }
    drawKop();

    pdf.setDrawColor(0, 0, 0);
    pdf.setTextColor(0, 0, 0);

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.text("SURAT JALAN", pageWidth / 2, 51.7, { align: "center" });

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.text(`${data.city || "Cilacap"},`, 24.5, 62.5);
    pdf.text(data.sjDateFormatted || "-", 38.0, 62.5);

    pdf.text("No SJ :", 24.5, 69.8);
    drawFittedSingleLineText(
      pdf,
      data.sjNumber || "-",
      38.0,
      69.8,
      98,
      8.5,
      6.5
    );

    pdf.text("No PO :", 24.5, 77.0);
    drawFittedSingleLineText(
      pdf,
      data.poNumber || "-",
      38.0,
      77.0,
      98,
      8.5,
      6.5
    );

    pdf.text("Kepada Yth,", 143.3, 62.5);
    drawFittedMultilineText(
      pdf,
      data.clientName || "-",
      143.3,
      69.8,
      52,
      10,
      8.5,
      6.5,
      1.2
    );
    pdf.setFontSize(8.5);
    pdf.text(data.clientDestination || "Di Tempat", 143.3, 77.0);

    pdf.setLineWidth(0.3);
    pdf.line(X_LEFT, Y_TABLE_TOP, X_RIGHT, Y_TABLE_TOP);
    pdf.line(X_LEFT, Y_TABLE_TOP_INNER, X_RIGHT, Y_TABLE_TOP_INNER);
    pdf.line(X_LEFT, Y_THEAD_BOTTOM, X_RIGHT, Y_THEAD_BOTTOM);
    pdf.line(X_LEFT, Y_TABLE_BOTTOM, X_RIGHT, Y_TABLE_BOTTOM);

    pdf.line(X_LEFT, Y_TABLE_TOP, X_LEFT, Y_TABLE_BOTTOM);
    pdf.line(X_NO_END, Y_TABLE_TOP_INNER, X_NO_END, Y_TABLE_BOTTOM);
    pdf.line(X_MM_END, Y_TABLE_TOP_INNER, X_MM_END, Y_TABLE_BOTTOM);
    pdf.line(X_DESC_END, Y_TABLE_TOP_INNER, X_DESC_END, Y_TABLE_BOTTOM);
    pdf.line(X_RIGHT, Y_TABLE_TOP, X_RIGHT, Y_TABLE_BOTTOM);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.2);
    pdf.text("NO", (X_LEFT + X_NO_END) / 2, 92.2, { align: "center" });
    pdf.text("MMID", (X_NO_END + X_MM_END) / 2, 92.2, { align: "center" });
    pdf.text("Description", (X_MM_END + X_DESC_END) / 2, 92.2, {
      align: "center",
    });
    pdf.text("Qty", (X_DESC_END + X_RIGHT) / 2, 92.2, { align: "center" });
  };

  const drawSignatures = () => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    const leftSigX = 42.0;
    const rightSigX = 158.0;

    pdf.text("Diterima,", leftSigX, 221.7, { align: "center" });
    pdf.text(".............................", leftSigX, 241.0, {
      align: "center",
    });

    pdf.text("Hormat Kami,", rightSigX, 221.7, { align: "center" });
    drawFittedSingleLineText(
      pdf,
      data.vendorName || "PT DEMO NINIWORKS",
      rightSigX,
      225.2,
      54,
      7.5,
      6.0,
      "center"
    );
    if (data.showStampAndSignature !== false) {
      drawPdfStampAndSignature(pdf, {
        centerX: rightSigX,
        topY: 225.5,
        stampImg,
        sigImg: sjSigImg,
        stampSizeMm: 15.0,
        sigMaxWMm: 24.0,
        sigMaxHMm: 12.0,
      });
    }
    drawFittedSingleLineText(
      pdf,
      data.sjSignerName || "",
      rightSigX,
      241.0,
      54,
      7.5,
      6.0,
      "center"
    );
  };

  startSjPage(true);

  let curY = Y_THEAD_BOTTOM + 5.0;
  const maxContentY = Y_TABLE_BOTTOM - 4.0;
  const descMaxWidth = X_DESC_END - X_MM_END - 3.0;

  data.items.forEach((item, idx) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    const descLines: string[] = pdf.splitTextToSize(
      item.name || "",
      descMaxWidth
    );
    const blockHeight = Math.max(6.2, descLines.length * 4.0 + 2.2);

    if (curY + blockHeight > maxContentY && idx > 0) {
      drawSignatures();
      startSjPage(false);
      curY = Y_THEAD_BOTTOM + 5.0;
    }

    pdf.setFontSize(8.5);
    pdf.text(String(item.no || idx + 1), (X_LEFT + X_NO_END) / 2, curY, {
      align: "center",
    });

    if (item.mmNumber) {
      drawFittedSingleLineText(
        pdf,
        item.mmNumber,
        X_NO_END + 1.2,
        curY,
        X_MM_END - X_NO_END - 2.4,
        9.0,
        6.5,
        "left"
      );
    }

    descLines.forEach((line, lIdx) => {
      pdf.setFontSize(8.5);
      pdf.text(line, X_MM_END + 1.2, curY + lIdx * 4.0);
    });

    drawFittedSingleLineText(
      pdf,
      String(item.qty ?? ""),
      X_DESC_END + 8.5,
      curY,
      8.0,
      8.5,
      6.0,
      "right"
    );
    drawFittedSingleLineText(
      pdf,
      item.unit || "EA",
      X_DESC_END + 11.2,
      curY,
      8.0,
      8.5,
      6.0,
      "left"
    );

    curY += blockHeight;
  });

  drawSignatures();
}

function buildSafeFileSuffix(val: string, fallback: string): string {
  const cleaned = (val || fallback).trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  return cleaned || fallback;
}

async function resolveBastSjAssets(data: BastSjDocumentData, withKop: boolean) {
  const showSig = data.showStampAndSignature !== false;
  const targetHeaderUrl = sanitizeAsset(
    data.headerUrl,
    "/templates/demo-kop-header.svg"
  );
  const targetFooterUrl = sanitizeAsset(
    data.footerUrl,
    "/templates/demo-kop-footer.svg"
  );
  const targetStampUrl = sanitizeAsset(
    data.stampUrl,
    "/templates/demo-stamp.svg"
  );
  const targetBastSigUrl = sanitizeAsset(
    data.bastSignatureUrl,
    "/templates/demo-ttd.svg"
  );
  const targetSjSigUrl = sanitizeAsset(
    data.sjSignatureUrl,
    "/templates/demo-ttd.svg"
  );

  const [headerImg, footerImg, stampImg, bastSigImg, sjSigImg] =
    await Promise.all([
      withKop && targetHeaderUrl
        ? loadPdfImage(targetHeaderUrl)
        : Promise.resolve(null),
      withKop && targetFooterUrl
        ? loadPdfImage(targetFooterUrl)
        : Promise.resolve(null),
      showSig && targetStampUrl
        ? loadPdfImage(targetStampUrl, { stripWhiteBg: true })
        : Promise.resolve(null),
      showSig && targetBastSigUrl
        ? loadPdfImage(targetBastSigUrl, { stripWhiteBg: true })
        : Promise.resolve(null),
      showSig && targetSjSigUrl
        ? loadPdfImage(targetSjSigUrl, { stripWhiteBg: true })
        : Promise.resolve(null),
    ]);
  return { headerImg, footerImg, stampImg, bastSigImg, sjSigImg };
}

export async function generateBastPdfBlob(
  data: BastSjDocumentData
): Promise<{ blob: Blob; dataUrl: string; fileName: string }> {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const { stampImg, bastSigImg } = await resolveBastSjAssets(data, false);
  drawBastPages(pdf, data, true, stampImg, bastSigImg);

  const poTag = buildSafeFileSuffix(data.poNumber, "PO");
  const bastTag = buildSafeFileSuffix(data.bastNumber, "BAST");
  const fileName = `BAST_${poTag}_${bastTag}.pdf`;
  return {
    blob: pdf.output("blob"),
    dataUrl: pdf.output("datauristring"),
    fileName,
  };
}

export async function generateSuratJalanPdfBlob(
  data: BastSjDocumentData
): Promise<{ blob: Blob; dataUrl: string; fileName: string }> {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const { headerImg, footerImg, stampImg, sjSigImg } =
    await resolveBastSjAssets(data, true);
  drawSuratJalanPages(
    pdf,
    data,
    headerImg,
    footerImg,
    true,
    stampImg,
    sjSigImg
  );

  const poTag = buildSafeFileSuffix(data.poNumber, "PO");
  const sjTag = buildSafeFileSuffix(data.sjNumber, "SJ");
  const fileName = `SJ_${poTag}_${sjTag}.pdf`;
  return {
    blob: pdf.output("blob"),
    dataUrl: pdf.output("datauristring"),
    fileName,
  };
}

export async function generateCombinedBastSjPdfBlob(
  data: BastSjDocumentData
): Promise<{ blob: Blob; dataUrl: string; fileName: string }> {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const { headerImg, footerImg, stampImg, bastSigImg, sjSigImg } =
    await resolveBastSjAssets(data, true);

  drawBastPages(pdf, data, true, stampImg, bastSigImg);
  drawSuratJalanPages(
    pdf,
    data,
    headerImg,
    footerImg,
    false,
    stampImg,
    sjSigImg
  );

  const poTag = buildSafeFileSuffix(data.poNumber, "PO");
  const bastTag = buildSafeFileSuffix(data.bastNumber, "DOC");
  const fileName = `BAST_SJ_${poTag}_${bastTag}.pdf`;
  return {
    blob: pdf.output("blob"),
    dataUrl: pdf.output("datauristring"),
    fileName,
  };
}

export async function downloadBastSjPdf(
  data: BastSjDocumentData,
  mode: "COMBINED" | "BAST_ONLY" | "SJ_ONLY" = "COMBINED",
  customFilename?: string
): Promise<{ blob: Blob; dataUrl: string; fileName: string }> {
  const result =
    mode === "BAST_ONLY"
      ? await generateBastPdfBlob(data)
      : mode === "SJ_ONLY"
        ? await generateSuratJalanPdfBlob(data)
        : await generateCombinedBastSjPdfBlob(data);

  if (typeof document !== "undefined") {
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = customFilename || result.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return result;
}
