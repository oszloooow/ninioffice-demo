import { jsPDF } from "jspdf";

export type LabelPaperPreset =
  | "A4"
  | "A5"
  | "THERMAL_100x150"
  | "THERMAL_100x100"
  | "CUSTOM";

export type LabelLayoutMode = "GRID" | "EXACT_MM";

export type ShippingLabelContentMode = "PO" | "CUSTOM" | "MIXED";

export interface ShippingLabelItem {
  projectCode?: string;
  mmNumber?: string;
  name: string;
  qty: number;
  unit?: string;
  maxQty?: number;
  selected: boolean;
}

export interface ShippingLabelPoGroup {
  poNumber: string;
  items: ShippingLabelItem[];
}

export interface ShippingLabelCard {
  id: string;
  copies: number;
  contentMode: ShippingLabelContentMode;
  senderOverride?: boolean;
  senderName?: string;
  senderPhone?: string;
  recipientPic: string;
  recipientPhone: string;
  recipientCompany: string;
  recipientPlant?: string;
  recipientAddress: string;
  recipientUp?: string;
  poGroups: ShippingLabelPoGroup[];
  customText: string;
}

export interface ShippingLabelSettings {
  paperPreset: LabelPaperPreset;
  orientation: "portrait" | "landscape";
  customPaperWidthMm: number;
  customPaperHeightMm: number;
  layoutMode: LabelLayoutMode;
  cols: number;
  rows: number;
  labelWidthMm: number;
  labelHeightMm: number;
  marginMm: number;
  gapMm: number;
  fontScale: number;
  showCutLines: boolean;
  showQty: boolean;
  showSenderPhone: boolean;
  defaultSenderName: string;
  defaultSenderPhone: string;
}

export interface PaperSizeMm {
  widthMm: number;
  heightMm: number;
  label: string;
}

export const LABEL_PAPER_PRESETS: Record<LabelPaperPreset, PaperSizeMm> = {
  A4: { widthMm: 210, heightMm: 297, label: "A4 (210 x 297 mm)" },
  A5: { widthMm: 148, heightMm: 210, label: "A5 (148 x 210 mm)" },
  THERMAL_100x150: {
    widthMm: 100,
    heightMm: 150,
    label: "Thermal 100 x 150 mm",
  },
  THERMAL_100x100: {
    widthMm: 100,
    heightMm: 100,
    label: "Thermal 100 x 100 mm",
  },
  CUSTOM: { widthMm: 210, heightMm: 297, label: "Kertas Custom (mm)" },
};

export interface LabelSlot {
  cardIndex: number;
  pageIndex: number;
  col: number;
  row: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface ComputedLabelLayout {
  pageWidthMm: number;
  pageHeightMm: number;
  cols: number;
  rows: number;
  labelWidthMm: number;
  labelHeightMm: number;
  perPage: number;
  totalPages: number;
  slots: LabelSlot[];
  pages: LabelSlot[][];
}

export function createDefaultShippingLabelSettings(
  senderName = "",
  senderPhone = ""
): ShippingLabelSettings {
  return {
    paperPreset: "A4",
    orientation: "portrait",
    customPaperWidthMm: 210,
    customPaperHeightMm: 297,
    layoutMode: "GRID",
    cols: 1,
    rows: 3,
    labelWidthMm: 190,
    labelHeightMm: 88,
    marginMm: 8,
    gapMm: 5,
    fontScale: 1,
    showCutLines: true,
    showQty: true,
    showSenderPhone: true,
    defaultSenderName: senderName,
    defaultSenderPhone: senderPhone,
  };
}

export function createEmptyShippingLabelCard(): ShippingLabelCard {
  return {
    id: `LBL-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    copies: 1,
    contentMode: "PO",
    senderOverride: false,
    senderName: "",
    senderPhone: "",
    recipientPic: "",
    recipientPhone: "",
    recipientCompany: "",
    recipientPlant: "",
    recipientAddress: "",
    recipientUp: "",
    poGroups: [],
    customText: "",
  };
}

export function resolvePaperSizeMm(settings: ShippingLabelSettings): {
  widthMm: number;
  heightMm: number;
} {
  let w = 210;
  let h = 297;
  if (settings.paperPreset === "CUSTOM") {
    w = clampNum(settings.customPaperWidthMm, 40, 600, 210);
    h = clampNum(settings.customPaperHeightMm, 40, 600, 297);
  } else {
    const preset = LABEL_PAPER_PRESETS[settings.paperPreset];
    w = preset.widthMm;
    h = preset.heightMm;
  }

  // Untuk kertas landscape, pastikan lebar >= tinggi
  if (settings.orientation === "landscape" && w < h) {
    return { widthMm: h, heightMm: w };
  }
  if (settings.orientation === "portrait" && w > h) {
    return { widthMm: h, heightMm: w };
  }
  return { widthMm: w, heightMm: h };
}

function clampNum(value: number, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function expandLabelsByCopies(
  labels: ShippingLabelCard[]
): ShippingLabelCard[] {
  const out: ShippingLabelCard[] = [];
  for (const label of labels) {
    const count = Math.round(clampNum(label.copies, 1, 50, 1));
    for (let i = 0; i < count; i++) {
      out.push(label);
    }
  }
  return out;
}

/**
 * Menghitung posisi tiap kotak label dalam satuan mm secara deterministik.
 * Digunakan bersama oleh preview HTML dan generator PDF (single source of truth).
 */
export function computeLabelLayout(
  settings: ShippingLabelSettings,
  totalCards: number
): ComputedLabelLayout {
  const { widthMm: pageWidthMm, heightMm: pageHeightMm } =
    resolvePaperSizeMm(settings);
  const marginMm = clampNum(settings.marginMm, 0, 40, 8);
  const gapMm = clampNum(settings.gapMm, 0, 25, 5);

  const usableW = Math.max(20, pageWidthMm - marginMm * 2);
  const usableH = Math.max(20, pageHeightMm - marginMm * 2);

  let cols = 1;
  let rows = 1;
  let labelWidthMm = usableW;
  let labelHeightMm = usableH;

  if (settings.layoutMode === "EXACT_MM") {
    labelWidthMm = clampNum(settings.labelWidthMm, 30, usableW, usableW);
    labelHeightMm = clampNum(settings.labelHeightMm, 25, usableH, Math.min(88, usableH));
    cols = Math.max(1, Math.floor((usableW + gapMm) / (labelWidthMm + gapMm)));
    rows = Math.max(1, Math.floor((usableH + gapMm) / (labelHeightMm + gapMm)));
  } else {
    cols = Math.round(clampNum(settings.cols, 1, 6, 1));
    rows = Math.round(clampNum(settings.rows, 1, 10, 3));
    labelWidthMm = (usableW - gapMm * (cols - 1)) / cols;
    labelHeightMm = (usableH - gapMm * (rows - 1)) / rows;
  }

  const perPage = Math.max(1, cols * rows);
  const safeTotal = Math.max(0, totalCards);
  const totalPages = Math.max(1, Math.ceil(safeTotal / perPage));

  const gridTotalW = cols * labelWidthMm + (cols - 1) * gapMm;
  const startX =
    settings.layoutMode === "EXACT_MM"
      ? marginMm + Math.max(0, (usableW - gridTotalW) / 2)
      : marginMm;

  const slots: LabelSlot[] = [];
  const pages: LabelSlot[][] = Array.from({ length: totalPages }, () => []);

  for (let i = 0; i < safeTotal; i++) {
    const pageIndex = Math.floor(i / perPage);
    const indexInPage = i % perPage;
    const row = Math.floor(indexInPage / cols);
    const col = indexInPage % cols;
    const slot: LabelSlot = {
      cardIndex: i,
      pageIndex,
      col,
      row,
      xMm: startX + col * (labelWidthMm + gapMm),
      yMm: marginMm + row * (labelHeightMm + gapMm),
      widthMm: labelWidthMm,
      heightMm: labelHeightMm,
    };
    slots.push(slot);
    pages[pageIndex].push(slot);
  }

  return {
    pageWidthMm,
    pageHeightMm,
    cols,
    rows,
    labelWidthMm,
    labelHeightMm,
    perPage,
    totalPages,
    slots,
    pages,
  };
}

export function formatSenderHeader(
  card: ShippingLabelCard,
  settings: ShippingLabelSettings
): string {
  const name = (
    card.senderOverride ? card.senderName : settings.defaultSenderName
  )?.trim();
  const phone = (
    card.senderOverride ? card.senderPhone : settings.defaultSenderPhone
  )?.trim();

  if (!name && !phone) return "-";
  if (settings.showSenderPhone && phone) {
    return `${name || "-"} (${phone})`;
  }
  return name || phone || "-";
}

export function formatItemLine(
  item: ShippingLabelItem,
  showQty: boolean
): string {
  const mm = (item.mmNumber || "").trim();
  const name = (item.name || "").trim();
  const base = mm && name ? `${mm} ${name}` : mm || name || "-";
  if (!showQty) return base;
  const qty = Number(item.qty);
  if (!Number.isFinite(qty) || qty <= 0) return base;
  return `${base} x${qty}`;
}

export function buildContentBlocks(
  card: ShippingLabelCard,
  showQty: boolean
): Array<{ header?: string; lines: string[] }> {
  const blocks: Array<{ header?: string; lines: string[] }> = [];

  if (card.contentMode === "PO" || card.contentMode === "MIXED") {
    for (const group of card.poGroups || []) {
      const selectedItems = (group.items || []).filter((it) => it.selected);
      const poNo = (group.poNumber || "").trim();
      if (!poNo && selectedItems.length === 0) continue;
      blocks.push({
        header: poNo ? `PO NO ${poNo.replace(/^PO\s*(NO\.?)?\s*/i, "")}` : undefined,
        lines: selectedItems.map((it) => formatItemLine(it, showQty)),
      });
    }
  }

  if (card.contentMode === "CUSTOM" || card.contentMode === "MIXED") {
    const customLines = (card.customText || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (customLines.length > 0) {
      blocks.push({ lines: customLines });
    }
  }

  return blocks;
}

export function buildRecipientLines(card: ShippingLabelCard): string[] {
  const lines: string[] = [];
  if (card.recipientPic?.trim()) lines.push(card.recipientPic.trim());
  if (card.recipientPhone?.trim()) lines.push(card.recipientPhone.trim());
  if (card.recipientCompany?.trim()) lines.push(card.recipientCompany.trim());
  if (card.recipientPlant?.trim()) lines.push(card.recipientPlant.trim());
  if (card.recipientAddress?.trim()) {
    card.recipientAddress
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((l) => lines.push(l));
  }
  return lines;
}

function drawLabelCard(
  doc: jsPDF,
  card: ShippingLabelCard,
  slot: LabelSlot,
  settings: ShippingLabelSettings
) {
  const { xMm: x, yMm: y, widthMm: w, heightMm: h } = slot;

  // Hitung faktor skala font agar otomatis menyesuaikan kotak kecil/besar
  const sizeFactor = clampNum(Math.min(w / 180, h / 82), 0.52, 1.25, 1);
  const userScale = clampNum(settings.fontScale, 0.7, 1.4, 1);
  const scale = sizeFactor * userScale;

  const padX = Math.max(2.2, Math.min(4.5, w * 0.025));
  const padY = Math.max(1.8, Math.min(3.5, h * 0.04));
  const innerW = Math.max(10, w - padX * 2);

  // Garis potong opsional di luar kotak (jika ada gap)
  if (settings.showCutLines && settings.gapMm >= 2) {
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.18);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.rect(x - settings.gapMm / 2, y - settings.gapMm / 2, w + settings.gapMm, h + settings.gapMm);
    doc.setLineDashPattern([], 0);
  }

  // Bingkai utama kotak label (solid hitam bersih seperti contoh PDF)
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.32);
  doc.rect(x, y, w, h);

  doc.setFont("times", "normal");
  const basePt = clampNum(10.5 * scale, 5.8, 13.5, 9.5);
  const lineH = basePt * 0.42;

  // 1. Bagian Pengirim
  const senderText = formatSenderHeader(card, settings);
  doc.setFontSize(basePt);
  const senderWrapped = doc.splitTextToSize(senderText, innerW) as string[];
  const senderH = Math.max(
    lineH * 2 + padY * 1.8,
    (1 + senderWrapped.length) * lineH + padY * 1.7
  );
  const maxSenderH = h * 0.24;
  const finalSenderH = Math.min(senderH, maxSenderH);

  doc.setTextColor(15, 23, 42);
  let cursorY = y + padY + basePt * 0.34;
  doc.setFont("times", "normal");
  doc.text("Pengirim :", x + padX, cursorY);
  cursorY += lineH;
  doc.setFont("times", "normal");
  senderWrapped.slice(0, 2).forEach((ln) => {
    if (cursorY <= y + finalSenderH - 0.8) {
      doc.text(ln, x + padX, cursorY);
      cursorY += lineH;
    }
  });

  // Garis pemisah Pengirim | Penerima
  const div1Y = y + finalSenderH;
  doc.setLineWidth(0.22);
  doc.line(x, div1Y, x + w, div1Y);

  // 2. Bagian Penerima
  const recLinesRaw = buildRecipientLines(card);
  const upLine = card.recipientUp?.trim() ? `U/p : ${card.recipientUp.trim()}` : "";
  const recWrapped: string[] = [];
  for (const rLine of recLinesRaw) {
    const parts = doc.splitTextToSize(rLine, innerW) as string[];
    recWrapped.push(...parts);
  }
  const recTotalLines = 1 + recWrapped.length + (upLine ? 1.4 : 0);
  const desiredRecH = recTotalLines * lineH + padY * 1.9;
  const remainingAfterSender = h - finalSenderH;
  const maxRecH = remainingAfterSender * 0.56;
  const minRecH = Math.min(remainingAfterSender * 0.36, 18);
  const finalRecH = Math.max(minRecH, Math.min(desiredRecH, maxRecH));

  let recFontPt = basePt;
  let recLineH = lineH;
  if (desiredRecH > finalRecH && recTotalLines > 0) {
    const shrink = clampNum(finalRecH / desiredRecH, 0.72, 1, 1);
    recFontPt = Math.max(5.5, basePt * shrink);
    recLineH = recFontPt * 0.4;
  }

  doc.setFontSize(recFontPt);
  let rY = div1Y + padY + recFontPt * 0.34;
  doc.text("Penerima :", x + padX, rY);
  rY += recLineH;
  for (const ln of recWrapped) {
    if (rY > div1Y + finalRecH - padY * 0.5 - (upLine ? recLineH * 1.2 : 0)) {
      break;
    }
    doc.text(ln, x + padX, rY);
    rY += recLineH;
  }
  if (upLine) {
    const upY = Math.min(div1Y + finalRecH - padY * 0.7, rY + recLineH * 0.45);
    doc.text(upLine, x + padX, upY);
  }

  // Garis pemisah Penerima | Isi Paket (PO / Custom)
  const div2Y = div1Y + finalRecH;
  doc.line(x, div2Y, x + w, div2Y);

  // 3. Bagian Isi Paket (PO & Item / Custom)
  const blocks = buildContentBlocks(card, settings.showQty);
  const contentBoxH = Math.max(10, y + h - div2Y);
  const contentCenterX = x + w / 2;

  const contentEntries: Array<{ text: string; isHeader?: boolean; isGap?: boolean }> = [];
  blocks.forEach((b, bIdx) => {
    if (bIdx > 0) contentEntries.push({ text: "", isGap: true });
    if (b.header) contentEntries.push({ text: b.header, isHeader: true });
    for (const ln of b.lines) {
      contentEntries.push({ text: ln });
    }
  });

  if (contentEntries.length === 0) {
    doc.setFontSize(Math.max(6, basePt * 0.85));
    doc.setTextColor(148, 163, 184);
    doc.text("-", contentCenterX, div2Y + contentBoxH / 2, { align: "center" });
    doc.setTextColor(15, 23, 42);
    return;
  }

  // Hitung font terbaik agar seluruh PO & item muat rapi di tengah kotak bawah
  let cFontPt = basePt;
  let wrappedEntries: Array<{ text: string; isHeader?: boolean; isGap?: boolean }> = [];
  const availContentH = Math.max(6, contentBoxH - padY * 1.6);

  for (let attempt = 0; attempt < 10; attempt++) {
    doc.setFontSize(cFontPt);
    const nextWrapped: Array<{ text: string; isHeader?: boolean; isGap?: boolean }> = [];
    for (const entry of contentEntries) {
      if (entry.isGap) {
        nextWrapped.push(entry);
        continue;
      }
      const lines = doc.splitTextToSize(entry.text, innerW) as string[];
      lines.forEach((ln) =>
        nextWrapped.push({ text: ln, isHeader: entry.isHeader })
      );
    }
    const cLineH = cFontPt * 0.42;
    const neededH = nextWrapped.reduce(
      (sum, e) => sum + (e.isGap ? cLineH * 0.55 : cLineH),
      0
    );
    wrappedEntries = nextWrapped;
    if (neededH <= availContentH || cFontPt <= 5.2) break;
    cFontPt = Math.max(5.2, cFontPt - 0.6);
  }

  const cLineH = cFontPt * 0.42;
  const maxLines = Math.max(1, Math.floor(availContentH / cLineH));
  const totalBlockH = wrappedEntries.reduce(
    (sum, e) => sum + (e.isGap ? cLineH * 0.55 : cLineH),
    0
  );
  let cY =
    div2Y +
    Math.max(padY + cFontPt * 0.34, (contentBoxH - totalBlockH) / 2 + cFontPt * 0.34);

  doc.setFontSize(cFontPt);
  let printed = 0;
  for (const entry of wrappedEntries) {
    if (entry.isGap) {
      cY += cLineH * 0.55;
      continue;
    }
    if (cY > y + h - padY * 0.5 || printed >= maxLines + 2) break;
    doc.setFont("times", entry.isHeader ? "bold" : "normal");
    doc.text(entry.text, contentCenterX, cY, { align: "center" });
    cY += cLineH;
    printed++;
  }
}

export function generateShippingLabelPdf(
  labels: ShippingLabelCard[],
  settings: ShippingLabelSettings
): jsPDF {
  const expanded = expandLabelsByCopies(labels);
  const layout = computeLabelLayout(settings, expanded.length);
  const orientation =
    layout.pageWidthMm > layout.pageHeightMm ? "landscape" : "portrait";

  const doc = new jsPDF({
    orientation,
    unit: "mm",
    format: [layout.pageWidthMm, layout.pageHeightMm],
    compress: true,
  });

  layout.pages.forEach((pageSlots, pageIdx) => {
    if (pageIdx > 0) doc.addPage([layout.pageWidthMm, layout.pageHeightMm], orientation);
    for (const slot of pageSlots) {
      const card = expanded[slot.cardIndex];
      if (!card) continue;
      drawLabelCard(doc, card, slot, settings);
    }
  });

  return doc;
}

export function downloadShippingLabelPdf(
  labels: ShippingLabelCard[],
  settings: ShippingLabelSettings,
  customFilename?: string
): void {
  const doc = generateShippingLabelPdf(labels, settings);
  const datePart = new Date().toISOString().slice(0, 10);
  const filename =
    customFilename || `Label_Alamat_Paket_${settings.paperPreset}_${datePart}.pdf`;
  doc.save(filename);
}
