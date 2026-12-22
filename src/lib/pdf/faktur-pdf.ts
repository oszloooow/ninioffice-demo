import { jsPDF } from "jspdf";
import {
  calculatePoTax,
  extractNilaiBarangFromContract,
  roundPrecision,
} from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { terbilangRupiah } from "@/lib/number-to-words";
import {
  drawPdfStampAndSignature,
  loadPdfImage,
} from "@/lib/pdf/pdf-image-helpers";

export interface FakturItemRow {
  no: number;
  qty: number;
  unit: string;
  name: string;
  price: number;
  total: number;
}

export interface FakturProjectSource {
  name?: string | null;
  qty?: number | string | null;
  unit?: string | null;
  poUnitPrice?: number | string | null;
  poTotalBeforeTax?: number | string | null;
  contractValue?: number | string | null;
  hasPpn?: boolean | null;
  poNumber?: string | null;
  clientName?: string | null;
}

export interface FakturCompanySource {
  name?: string | null;
  city?: string | null;
  vendorNumber?: string | null;
  directorName?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
  letterheadHeaderUrl?: string | null;
  letterheadFooterUrl?: string | null;
  stampUrl?: string | null;
  directorSignatureUrl?: string | null;
}

export interface FakturKwitansiDocumentData {
  invoiceNumber: string;
  poNumber: string;
  vendorNumber: string;
  clientName: string;
  clientAddressCity: string;
  dateFormatted: string;
  terbilang: string;
  paymentNote: string;
  directorName: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  items: FakturItemRow[];
  subtotal: number;
  dpp: number;
  ppn: number;
  total: number;
  headerUrl?: string;
  footerUrl?: string;
  stampUrl?: string;
  signatureUrl?: string;
  showStampAndSignature?: boolean;
}

const BULAN_INDO = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function sanitizeAsset(raw: string | null | undefined, fallback: string): string {
  if (raw === "") return "";
  if (raw && isSafeAssetUrl(raw, { allowPdfDataUri: false })) {
    return raw.trim();
  }
  return fallback;
}

export function formatDateIndo(
  dateStr?: string | null,
  city: string = "Cilacap"
): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  if (Number.isNaN(d.getTime())) return `${city}, -`;
  const tgl = d.getDate();
  const bln = BULAN_INDO[d.getMonth()];
  const thn = d.getFullYear();
  return `${city}, ${tgl} ${bln} ${thn}`;
}

export function cleanPoNumber(raw?: string | null): string {
  if (!raw) return "-";
  return raw.trim().replace(/\.0+$/, "");
}

export function prepareFakturKwitansiData(params: {
  projects: FakturProjectSource[];
  companyInfo: FakturCompanySource;
  invoiceNumber: string;
  invoiceDate: string;
  clientDestinationCity?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountHolder?: string;
  stampUrl?: string;
  signatureUrl?: string;
  showStampAndSignature?: boolean;
}): FakturKwitansiDocumentData {
  const {
    projects,
    companyInfo,
    invoiceNumber,
    invoiceDate,
    clientDestinationCity,
    bankName,
    bankAccountNumber,
    bankAccountHolder,
    stampUrl,
    signatureUrl,
    showStampAndSignature,
  } = params;
  const first = projects[0];

  const poNumber = cleanPoNumber(first?.poNumber);
  const clientName = (first?.clientName || "PT. SOLUSI BANGUN INDONESIA").trim();
  const clientAddressCity = (clientDestinationCity || "Jakarta").trim();
  const dateFormatted = formatDateIndo(
    invoiceDate,
    companyInfo.city || "Cilacap"
  );
  const vendorNumber = (companyInfo.vendorNumber || "5110187").trim();
  const directorName = (
    companyInfo.directorName || "Direktur Demo"
  ).trim();

  const finalBankName = (
    bankName ||
    companyInfo.bankName ||
    "Bank Mandiri"
  ).trim();
  const finalBankAccountNumber = (
    bankAccountNumber ||
    companyInfo.bankAccountNumber ||
    "139-00-1234567-8"
  ).trim();
  const finalBankAccountHolder = (
    bankAccountHolder ||
    companyInfo.bankAccountHolder ||
    companyInfo.name ||
    "PT DEMO NINIWORKS"
  ).trim();

  let subtotal = 0;
  const items: FakturItemRow[] = projects.map((p, idx) => {
    const qty = Number(p.qty || 1);
    const unit = (p.unit || "EA").trim();
    const hasPpn = p.hasPpn !== false;
    let unitPrice = Number(p.poUnitPrice || 0);
    let itemTotal = 0;

    if (p.poTotalBeforeTax && Number(p.poTotalBeforeTax) > 0) {
      itemTotal = Number(p.poTotalBeforeTax);
      if (unitPrice <= 0 && qty > 0) unitPrice = roundPrecision(itemTotal / qty);
    } else if (qty > 0 && unitPrice > 0) {
      itemTotal = roundPrecision(qty * unitPrice);
    } else {
      itemTotal = extractNilaiBarangFromContract(
        Number(p.contractValue || 0),
        hasPpn
      );
      if (unitPrice <= 0 && qty > 0) unitPrice = roundPrecision(itemTotal / qty);
    }

    subtotal = roundPrecision(subtotal + itemTotal);
    return {
      no: idx + 1,
      qty,
      unit,
      name: (p.name || `Item ${idx + 1}`).trim(),
      price: unitPrice,
      total: itemTotal,
    };
  });

  const hasPpn = projects.some((p) => p.hasPpn !== false);
  const { dpp, ppn, contractValue: total } = calculatePoTax(subtotal, hasPpn);

  const terbilang = terbilangRupiah(total);
  const paymentNote = hasPpn
    ? "Pembayaran ini termasuk PPN 12%"
    : "Pembayaran Non-PPN";

  return {
    invoiceNumber: invoiceNumber.trim(),
    poNumber,
    vendorNumber,
    clientName,
    clientAddressCity,
    dateFormatted,
    terbilang,
    paymentNote,
    directorName,
    bankName: finalBankName,
    bankAccountNumber: finalBankAccountNumber,
    bankAccountHolder: finalBankAccountHolder,
    items,
    subtotal,
    dpp,
    ppn,
    total,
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
    signatureUrl: sanitizeAsset(
      signatureUrl !== undefined ? signatureUrl : companyInfo.directorSignatureUrl,
      "/templates/demo-ttd.svg"
    ),
    showStampAndSignature: showStampAndSignature !== false,
  };
}

/**
 * Formats Indonesian currency numbers without prefix for PDF tables (e.g. 1359750 -> "1.359.750").
 */
export function formatPdfCurrency(num: number): string {
  const n = Number(num) || 0;
  if (!Number.isFinite(n)) return "0";
  const rounded = Math.round(Math.abs(n) * 100) / 100;
  const hasCents = Math.abs(rounded - Math.round(rounded)) > 0.005;
  const formatted = rounded.toLocaleString("id-ID", {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  });
  return n < 0 ? `-${formatted}` : formatted;
}

/**
 * Generates a 2-page A4 PDF (Page 1: KWITANSI, Page 2: FAKTUR).
 */
export async function generateFakturKwitansiPdfBlob(
  data: FakturKwitansiDocumentData
): Promise<{ blob: Blob; dataUrl: string; fileName: string }> {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = 210;
  const pageHeight = 297;

  const targetHeaderUrl = sanitizeAsset(
    data.headerUrl,
    "/templates/demo-kop-header.svg"
  );
  const targetFooterUrl = sanitizeAsset(
    data.footerUrl,
    "/templates/demo-kop-footer.svg"
  );
  const showSig = data.showStampAndSignature !== false;
  const targetStampUrl = sanitizeAsset(data.stampUrl, "/templates/demo-stamp.svg");
  const targetSigUrl = sanitizeAsset(
    data.signatureUrl,
    "/templates/demo-ttd.svg"
  );

  const [headerImg, footerImg, stampImg, sigImg] = await Promise.all([
    targetHeaderUrl ? loadPdfImage(targetHeaderUrl) : Promise.resolve(null),
    targetFooterUrl ? loadPdfImage(targetFooterUrl) : Promise.resolve(null),
    showSig && targetStampUrl
      ? loadPdfImage(targetStampUrl, { stripWhiteBg: true })
      : Promise.resolve(null),
    showSig && targetSigUrl
      ? loadPdfImage(targetSigUrl, { stripWhiteBg: true })
      : Promise.resolve(null),
  ]);

  const drawHeaderFooter = () => {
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

  /* PAGE 1: KWITANSI */
  drawHeaderFooter();

  let y = 38;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(14);
  pdf.text("K W I T A N S I", pageWidth / 2, y, { align: "center" });

  y += 7;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.text(`No : ${data.invoiceNumber || "-"}`, 20, y);
  pdf.text(`No. Vendor :  ${data.vendorNumber}`, pageWidth - 20, y, {
    align: "right",
  });

  y += 11;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text("Sudah terima dari", 20, y);
  pdf.text(":", 58, y);
  pdf.setFont("helvetica", "bold");
  pdf.text(data.clientName, 63, y);

  y += 9;
  pdf.setFont("helvetica", "normal");
  pdf.text("Uang sejumlah", 20, y);
  pdf.text(":", 58, y);
  pdf.setFont("helvetica", "bold");
  const splitTerbilang = pdf.splitTextToSize(data.terbilang, 125);
  pdf.text(splitTerbilang, 63, y);
  y += (splitTerbilang.length - 1) * 5;

  y += 9;
  pdf.setFont("helvetica", "normal");
  pdf.text("Untuk pembayaran", 20, y);
  pdf.text(":", 58, y);
  pdf.text(`1. Sesuai PO.  ${data.poNumber}`, 63, y);

  if (data.paymentNote) {
    y += 5;
    pdf.text(data.paymentNote, 63, y);
  }

  y += 5;
  pdf.setFont("helvetica", "italic");
  pdf.setFontSize(8.5);
  pdf.setTextColor(60, 60, 60);
  pdf.text(
    `Pembayaran ditransfer ke ${data.bankName} No. Rek: ${data.bankAccountNumber} a.n ${data.bankAccountHolder}`,
    63,
    y
  );
  pdf.setTextColor(0, 0, 0);

  y = Math.max(y + 16, 115);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.text("Jumlah", 20, y);
  pdf.text(":", 58, y);
  pdf.setFontSize(11);
  pdf.text(`Rp ${formatPdfCurrency(data.total)}`, 63, y);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(data.dateFormatted, pageWidth - 25, y, { align: "right" });

  const sigY = y + 40;
  if (showSig) {
    drawPdfStampAndSignature(pdf, {
      centerX: pageWidth - 45,
      topY: y + 10,
      stampImg,
      sigImg,
      stampSizeMm: 21,
      sigMaxWMm: 28,
      sigMaxHMm: 21,
    });
  }
  pdf.setFont("helvetica", "bold");
  pdf.text(`( ${data.directorName} )`, pageWidth - 25, sigY, {
    align: "right",
  });

  /* PAGE 2: FAKTUR */
  pdf.addPage();
  drawHeaderFooter();

  y = 35;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text("Kepada Yth,", 20, y);
  pdf.setFont("helvetica", "bold");
  pdf.text(data.clientName, 20, y + 5);
  pdf.setFont("helvetica", "normal");
  pdf.text("Di -", 20, y + 10);
  pdf.text(data.clientAddressCity, 28, y + 15);

  pdf.text(data.dateFormatted, pageWidth - 20, y, { align: "right" });

  y += 24;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(14);
  pdf.text("F A K T U R", pageWidth / 2, y, { align: "center" });

  y += 7;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.text(`No : ${data.invoiceNumber || "-"}`, 20, y);
  pdf.text(`PO : ${data.poNumber}`, pageWidth - 20, y, { align: "right" });

  y += 5;
  const colX = {
    no: 20,
    qty: 29,
    name: 50,
    price: 135,
    total: 165,
    end: pageWidth - 20,
  };

  pdf.setLineWidth(0.3);
  pdf.line(colX.no, y, colX.end, y);
  y += 4.5;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.text("No.", colX.no + 1, y);
  pdf.text("Banyaknya", colX.qty + 1, y);
  pdf.text("Nama Barang", colX.name + 1, y);
  pdf.text("H a r g a", colX.price + 14, y, { align: "right" });
  pdf.text("J u m l a h", colX.end - 2, y, { align: "right" });

  y += 2;
  pdf.line(colX.no, y, colX.end, y);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);

  data.items.forEach((it) => {
    y += 5;
    const splitName = pdf.splitTextToSize(it.name, 82);
    const rowHeight = Math.max(5, splitName.length * 4.2);

    pdf.text(`${it.no}.`, colX.no + 1, y);
    pdf.text(`${it.qty} ${it.unit}`, colX.qty + 1, y);
    pdf.text(splitName, colX.name + 1, y);
    pdf.text(formatPdfCurrency(it.price), colX.price + 14, y, {
      align: "right",
    });
    pdf.text(formatPdfCurrency(it.total), colX.end - 2, y, { align: "right" });

    y += rowHeight - 4;
  });

  y += 4;
  pdf.line(colX.no, y, colX.end, y);

  y += 5;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);

  if (data.ppn && data.ppn > 0) {
    pdf.text("DPP", colX.name + 15, y);
    pdf.text("11/12", colX.name + 30, y);
    pdf.text(formatPdfCurrency(data.dpp), colX.end - 2, y, { align: "right" });

    y += 5;
    pdf.text("PPN", colX.name + 15, y);
    pdf.text("12%", colX.name + 30, y);
    pdf.text(formatPdfCurrency(data.ppn), colX.end - 2, y, { align: "right" });

    y += 2;
    pdf.line(colX.name + 15, y, colX.end, y);
    y += 5;
  }

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9.5);
  pdf.text("Jumlah Rp.", colX.price + 14, y, { align: "right" });
  pdf.text(formatPdfCurrency(data.total), colX.end - 2, y, { align: "right" });

  y += 2;
  pdf.line(colX.name + 15, y, colX.end, y);

  y = Math.max(y + 16, 175);
  pdf.setTextColor(0, 0, 0);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);

  pdf.text("Diterima,", 35, y);
  pdf.text("Hormat kami,", pageWidth - 55, y);

  const fakturSigY = y + 40;
  if (showSig) {
    drawPdfStampAndSignature(pdf, {
      centerX: pageWidth - 45,
      topY: y + 9,
      stampImg,
      sigImg,
      stampSizeMm: 21,
      sigMaxWMm: 28,
      sigMaxHMm: 21,
    });
  }
  pdf.text("( ..................................... )", 25, fakturSigY);
  pdf.text(`( ${data.directorName} )`, pageWidth - 65, fakturSigY);

  const cleanPoForName = (data.poNumber || "PO").replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `Faktur_Kwitansi_${cleanPoForName}.pdf`;
  const blob = pdf.output("blob");
  const dataUrl = pdf.output("datauristring");

  return { blob, dataUrl, fileName };
}

export const generateFakturKwitansiPdf = generateFakturKwitansiPdfBlob;

export async function downloadFakturKwitansiPdf(
  data: FakturKwitansiDocumentData,
  customFilename?: string
): Promise<void> {
  const { blob, fileName } = await generateFakturKwitansiPdfBlob(data);
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = customFilename || fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
