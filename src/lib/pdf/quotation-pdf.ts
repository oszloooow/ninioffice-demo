import { jsPDF } from "jspdf";
import {
  calculatePoTax,
  extractNilaiBarangFromContract,
  formatDocumentIDR,
} from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { toRomanMonth } from "@/lib/invoice-number";
import {
  drawPdfStampAndSignature,
  loadPdfImage,
  type LoadedPdfImage,
} from "@/lib/pdf/pdf-image-helpers";

export interface QuotationItemRow {
  no: number;
  partName: string;
  typeBrand: string;
  qty: number;
  unit: string;
  price: number;
  total: number;
  notes?: string;
}

export type QuotationPpnMode = "NONE" | "INCLUDE_12" | "ADD_12";

export interface QuotationDocumentData {
  quotationNumber: string;
  dateFormatted: string;
  clientName: string;
  clientPic?: string;
  clientAddressCity: string;
  openingGreeting: string;
  openingText: string;
  items: QuotationItemRow[];
  subtotal: number;
  ppnMode: QuotationPpnMode;
  dpp: number;
  ppn: number;
  total: number;
  closingText: string;
  companyName: string;
  directorName: string;
  directorTitle: string;
  headerUrl?: string;
  footerUrl?: string;
  stampUrl?: string;
  signatureUrl?: string;
  showStampAndSignature?: boolean;
}

function sanitizeAsset(raw: string | null | undefined, fallback: string): string {
  if (raw === "") return "";
  if (raw && isSafeAssetUrl(raw, { allowPdfDataUri: false })) {
    return raw.trim();
  }
  return fallback;
}

/**
 * Calculates Quotation DPP, PPN, and Total using Coretax 2-stage rounding (`calculatePoTax`).
 */
export function calculateQuotationTotals(
  subtotal: number,
  ppnMode: QuotationPpnMode
): { subtotal: number; dpp: number; ppn: number; total: number } {
  const cleanSubtotal = Number.isFinite(subtotal) && subtotal > 0 ? subtotal : 0;
  if (ppnMode === "NONE") {
    return { subtotal: cleanSubtotal, dpp: cleanSubtotal, ppn: 0, total: cleanSubtotal };
  }
  if (ppnMode === "INCLUDE_12") {
    const nilaiBarang = extractNilaiBarangFromContract(cleanSubtotal, true);
    const tax = calculatePoTax(nilaiBarang, true);
    return {
      subtotal: cleanSubtotal,
      dpp: tax.dpp,
      ppn: tax.ppn,
      total: cleanSubtotal,
    };
  }
  // ADD_12: 2-stage Coretax rounding on subtotal
  const tax = calculatePoTax(cleanSubtotal, true);
  return {
    subtotal: cleanSubtotal,
    dpp: tax.dpp,
    ppn: tax.ppn,
    total: tax.contractValue,
  };
}

/**
 * Standard quotation number format: e.g. 026/DEMO/PEN/X/26 or 001/DEMO/PEN/XI/2026
 */
export function formatQuotationNumber(params: {
  seq: number;
  companyCode: string;
  date: Date | string;
  yearFormat?: "2DIGIT" | "4DIGIT";
}): string {
  const d =
    typeof params.date === "string" ? new Date(params.date) : params.date;
  const year = Number.isNaN(d.getTime())
    ? new Date().getFullYear()
    : d.getFullYear();
  const yearStr =
    params.yearFormat === "2DIGIT" ? String(year).slice(-2) : String(year);
  const monthNum = Number.isNaN(d.getTime())
    ? new Date().getMonth() + 1
    : d.getMonth() + 1;
  const romanMonth = toRomanMonth(monthNum);
  const code = (params.companyCode || "DEMO").trim().toUpperCase();
  const seqStr = String(Math.max(1, Number(params.seq) || 1)).padStart(3, "0");

  return `${seqStr}/${code}/PEN/${romanMonth}/${yearStr}`;
}

/**
 * Computes next quotation sequence from existing quotation numbers.
 */
export function getNextQuotationSequence(
  existingNumbers: Array<string | null | undefined> = []
): number {
  let maxSeq = 0;
  for (const raw of existingNumbers) {
    if (!raw) continue;
    const clean = raw.trim();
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
  return maxSeq + 1;
}

/**
 * Generates an A4 vector Quotation PDF via jsPDF.
 */
export async function generateQuotationPdf(
  data: QuotationDocumentData
): Promise<Blob> {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 15;
  const contentWidth = pageWidth - marginX * 2;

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

  const [headerImg, footerImg, stampImg, sigImg]: (LoadedPdfImage | null)[] =
    await Promise.all([
      targetHeaderUrl ? loadPdfImage(targetHeaderUrl) : Promise.resolve(null),
      targetFooterUrl ? loadPdfImage(targetFooterUrl) : Promise.resolve(null),
      showSig && targetStampUrl
        ? loadPdfImage(targetStampUrl, { stripWhiteBg: true })
        : Promise.resolve(null),
      showSig && targetSigUrl
        ? loadPdfImage(targetSigUrl, { stripWhiteBg: true })
        : Promise.resolve(null),
    ]);
  const headerBase64 = headerImg?.dataUrl || null;

  const renderHeader = () => {
    if (headerImg) {
      doc.addImage(headerImg.dataUrl, headerImg.format, 0, 0, pageWidth, 28);
    } else {
      doc.setFillColor(16, 36, 58);
      doc.rect(0, 0, pageWidth, 18, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(255, 255, 255);
      doc.text(data.companyName || "PT DEMO NINIWORKS", marginX, 11);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(200, 215, 230);
      doc.text("SURAT PENAWARAN HARGA (QUOTATION)", pageWidth - marginX, 11, {
        align: "right",
      });
      doc.setTextColor(0, 0, 0);
    }
  };

  const renderFooter = () => {
    if (footerImg) {
      doc.addImage(
        footerImg.dataUrl,
        footerImg.format,
        0,
        pageHeight - 16,
        pageWidth,
        16
      );
    } else {
      doc.setDrawColor(200, 205, 215);
      doc.setLineWidth(0.3);
      doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7.5);
      doc.setTextColor(120, 130, 140);
      doc.text(
        `${data.companyName || "PT DEMO NINIWORKS"} - Dokumen Penawaran Resmi`,
        marginX,
        pageHeight - 8
      );
      doc.setTextColor(0, 0, 0);
    }
  };

  renderHeader();
  renderFooter();

  let curY = headerBase64 ? 33 : 26;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  doc.text(`No : ${data.quotationNumber}`, marginX, curY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(data.dateFormatted, pageWidth - marginX, curY, { align: "right" });

  curY += 7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text("Kepada Yth,", marginX, curY);
  curY += 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(data.clientName || "PT. SOLUSI BANGUN INDONESIA", marginX, curY);
  curY += 5;

  if (data.clientPic && data.clientPic.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(data.clientPic.trim(), marginX, curY);
    curY += 4.5;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(data.clientAddressCity || "Di Tempat", marginX, curY);
  curY += 7;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(data.openingGreeting || "Dengan Hormat,", marginX, curY);
  curY += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const openingLines = doc.splitTextToSize(
    data.openingText ||
      "Berikut penawaran harga untuk part/kebutuhan yang diminta sebagai berikut :",
    contentWidth
  );
  doc.text(openingLines, marginX, curY);
  curY += openingLines.length * 4.5 + 3;

  const colW = {
    no: 8,
    name: 46,
    type: 36,
    qty: 18,
    price: 24,
    total: 26,
    notes: 22,
  };

  const drawTableHeader = (y: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, y, contentWidth, 7, "F");
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.rect(marginX, y, contentWidth, 7, "S");

    let colX = marginX;
    const cols = [
      colW.no,
      colW.name,
      colW.type,
      colW.qty,
      colW.price,
      colW.total,
      colW.notes,
    ];
    for (let i = 0; i < cols.length - 1; i++) {
      colX += cols[i];
      doc.line(colX, y, colX, y + 7);
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);

    let tx = marginX;
    doc.text("No", tx + colW.no / 2, y + 4.5, { align: "center" });
    tx += colW.no;
    doc.text("NAMA PART / BARANG", tx + 2, y + 4.5);
    tx += colW.name;
    doc.text("MERK & TIPE", tx + 2, y + 4.5);
    tx += colW.type;
    doc.text("QTY", tx + colW.qty / 2, y + 4.5, { align: "center" });
    tx += colW.qty;
    doc.text("HARGA", tx + colW.price - 2, y + 4.5, { align: "right" });
    tx += colW.price;
    doc.text("TOTAL", tx + colW.total - 2, y + 4.5, { align: "right" });
    tx += colW.total;
    doc.text("KETERANGAN", tx + colW.notes / 2, y + 4.5, { align: "center" });
  };

  drawTableHeader(curY);
  curY += 7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);

  for (let idx = 0; idx < data.items.length; idx++) {
    const item = data.items[idx];

    if (curY > 235) {
      doc.addPage();
      renderHeader();
      renderFooter();
      curY = headerBase64 ? 33 : 24;
      drawTableHeader(curY);
      curY += 7;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
    }

    const nameLines = doc.splitTextToSize(item.partName || "-", colW.name - 3);
    const typeLines = doc.splitTextToSize(item.typeBrand || "-", colW.type - 3);
    const noteLines = doc.splitTextToSize(item.notes || "-", colW.notes - 3);

    const maxLineCount = Math.max(
      nameLines.length,
      typeLines.length,
      noteLines.length,
      1
    );
    const rowH = Math.max(6.5, maxLineCount * 3.8 + 2.5);

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, curY, contentWidth, rowH);

    let colX = marginX;
    const cols = [
      colW.no,
      colW.name,
      colW.type,
      colW.qty,
      colW.price,
      colW.total,
      colW.notes,
    ];
    for (let i = 0; i < cols.length - 1; i++) {
      colX += cols[i];
      doc.line(colX, curY, colX, curY + rowH);
    }

    let tx = marginX;
    doc.text(String(item.no || idx + 1), tx + colW.no / 2, curY + 4, {
      align: "center",
    });
    tx += colW.no;
    doc.text(nameLines, tx + 1.5, curY + 3.8);
    tx += colW.name;
    doc.text(typeLines, tx + 1.5, curY + 3.8);
    tx += colW.type;
    const qtyText = `${item.qty} ${item.unit || "ea"}`.trim();
    doc.text(qtyText, tx + colW.qty / 2, curY + 4, { align: "center" });
    tx += colW.qty;
    doc.text(formatDocumentIDR(item.price), tx + colW.price - 1.5, curY + 4, {
      align: "right",
    });
    tx += colW.price;
    doc.text(formatDocumentIDR(item.total), tx + colW.total - 1.5, curY + 4, {
      align: "right",
    });
    tx += colW.total;
    doc.text(noteLines, tx + 1.5, curY + 3.8);

    curY += rowH;
  }

  const summaryLabelWidth =
    colW.no + colW.name + colW.type + colW.qty + colW.price;

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.setFillColor(248, 250, 252);
  doc.rect(marginX, curY, contentWidth, 6, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(
    data.ppnMode !== "NONE" ? "Jumlah Subtotal" : "Jumlah",
    marginX + summaryLabelWidth - 3,
    curY + 4.2,
    { align: "right" }
  );
  doc.text(
    formatDocumentIDR(data.subtotal),
    marginX + summaryLabelWidth + colW.total - 1.5,
    curY + 4.2,
    { align: "right" }
  );
  curY += 6;

  if (data.ppnMode !== "NONE" && data.ppn > 0) {
    doc.setFillColor(248, 250, 252);
    doc.rect(marginX, curY, contentWidth, 5.5, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    const ppnLabel =
      data.ppnMode === "INCLUDE_12"
        ? "PPN 12% (Termasuk)"
        : "PPN 12% (Ditambahkan)";
    doc.text(ppnLabel, marginX + summaryLabelWidth - 3, curY + 3.8, {
      align: "right",
    });
    doc.text(
      formatDocumentIDR(data.ppn),
      marginX + summaryLabelWidth + colW.total - 1.5,
      curY + 3.8,
      { align: "right" }
    );
    curY += 5.5;

    if (data.ppnMode === "ADD_12") {
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, curY, contentWidth, 6.5, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text("Total Penawaran", marginX + summaryLabelWidth - 3, curY + 4.5, {
        align: "right",
      });
      doc.text(
        formatDocumentIDR(data.total),
        marginX + summaryLabelWidth + colW.total - 1.5,
        curY + 4.5,
        { align: "right" }
      );
      curY += 6.5;
    }
  }

  curY += 6;

  if (curY > 215) {
    doc.addPage();
    renderHeader();
    renderFooter();
    curY = headerBase64 ? 33 : 24;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const closingLines = doc.splitTextToSize(
    data.closingText ||
      "Demikian penawaran dari kami, atas kerjasamanya kami ucapkan terimakasih.",
    contentWidth
  );
  doc.text(closingLines, marginX, curY);
  curY += closingLines.length * 4.5 + 4;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(data.companyName || "PT DEMO NINIWORKS", marginX, curY);
  const sigTopY = curY + 1.5;
  curY += 20;

  if (showSig) {
    drawPdfStampAndSignature(doc, {
      centerX: marginX + 20,
      topY: sigTopY,
      stampImg,
      sigImg,
      stampSizeMm: 18,
      sigMaxWMm: 26,
      sigMaxHMm: 18,
    });
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(`( ${data.directorName || "Direktur Demo"} )`, marginX, curY);
  curY += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(data.directorTitle || "Direktur", marginX + 4, curY);

  return doc.output("blob");
}

export async function downloadQuotationPdf(
  data: QuotationDocumentData,
  filename?: string
): Promise<void> {
  const blob = await generateQuotationPdf(data);
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = (data.quotationNumber || "Penawaran")
    .replace(/[/\\?%*:|"<>]/g, "_")
    .trim();
  a.download = filename || `Penawaran_${safeName}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
