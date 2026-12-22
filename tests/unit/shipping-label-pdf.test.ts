import { describe, it, expect } from "vitest";
import {
  buildContentBlocks,
  buildRecipientLines,
  computeLabelLayout,
  createDefaultShippingLabelSettings,
  createEmptyShippingLabelCard,
  expandLabelsByCopies,
  formatItemLine,
  formatSenderHeader,
  generateShippingLabelPdf,
} from "@/lib/pdf/shipping-label-pdf";

describe("shipping-label-pdf", () => {
  it("computes 1x3 A4 grid layout cleanly without overflow", () => {
    const settings = createDefaultShippingLabelSettings("PT. Mitra Handal Core", "+62-822-4148-4381");
    settings.paperPreset = "A4";
    settings.layoutMode = "GRID";
    settings.cols = 1;
    settings.rows = 3;
    settings.marginMm = 8;
    settings.gapMm = 5;

    const layout = computeLabelLayout(settings, 4);
    expect(layout.pageWidthMm).toBe(210);
    expect(layout.pageHeightMm).toBe(297);
    expect(layout.perPage).toBe(3);
    expect(layout.totalPages).toBe(2);
    expect(layout.pages[0]).toHaveLength(3);
    expect(layout.pages[1]).toHaveLength(1);
    expect(layout.labelWidthMm).toBeCloseTo(194, 2);
    expect(layout.labelHeightMm).toBeCloseTo((297 - 16 - 10) / 3, 2);
  });

  it("packs exact mm labels onto A4 pages automatically", () => {
    const settings = createDefaultShippingLabelSettings();
    settings.paperPreset = "A4";
    settings.layoutMode = "EXACT_MM";
    settings.labelWidthMm = 90;
    settings.labelHeightMm = 60;
    settings.marginMm = 10;
    settings.gapMm = 5;

    // usableW = 190 -> floor((190 + 5) / 95) = 2 cols
    // usableH = 277 -> floor((277 + 5) / 65) = 4 rows
    const layout = computeLabelLayout(settings, 9);
    expect(layout.cols).toBe(2);
    expect(layout.rows).toBe(4);
    expect(layout.perPage).toBe(8);
    expect(layout.totalPages).toBe(2);
  });

  it("supports thermal 100x150 and landscape orientation", () => {
    const settings = createDefaultShippingLabelSettings();
    settings.paperPreset = "THERMAL_100x150";
    settings.orientation = "landscape";
    settings.cols = 1;
    settings.rows = 1;

    const layout = computeLabelLayout(settings, 2);
    expect(layout.pageWidthMm).toBe(150);
    expect(layout.pageHeightMm).toBe(100);
    expect(layout.totalPages).toBe(2);
  });

  it("expands labels by copy count", () => {
    const a = { ...createEmptyShippingLabelCard(), id: "A", copies: 2 };
    const b = { ...createEmptyShippingLabelCard(), id: "B", copies: 3 };
    const expanded = expandLabelsByCopies([a, b]);
    expect(expanded.map((c) => c.id)).toEqual(["A", "A", "B", "B", "B"]);
  });

  it("formats sender, recipient, multi-PO partial items, and custom text", () => {
    const settings = createDefaultShippingLabelSettings("PT. Mitra Handal Core", "+62-822-4148-4381");
    const card = createEmptyShippingLabelCard();
    card.contentMode = "MIXED";
    card.recipientPic = "Yth. Bapak Eneng Suparman";
    card.recipientPhone = "+62-857-7826-2399";
    card.recipientCompany = "PT. Solusi Bangun Indonesia (Warehouse)";
    card.recipientAddress = "Jl. Raya Narogong KM. 7 Kembang Kuning";
    card.poGroups = [
      {
        poNumber: "7230015196",
        items: [
          { mmNumber: "305000228575", name: "RELAY;MODULE", qty: 3, selected: true },
          { mmNumber: "305000999999", name: "SKIPPED ITEM", qty: 1, selected: false },
        ],
      },
      {
        poNumber: "7230015142",
        items: [
          { mmNumber: "305000233745", name: "IGBT AGDR-71C", qty: 2, selected: true },
        ],
      },
    ];
    card.customText = "Dokumen Registrasi & Pakta Integritas";

    expect(formatSenderHeader(card, settings)).toBe(
      "PT. Mitra Handal Core (+62-822-4148-4381)"
    );
    expect(buildRecipientLines(card)).toHaveLength(4);
    expect(formatItemLine(card.poGroups[0].items[0], true)).toBe(
      "305000228575 RELAY;MODULE x3"
    );

    const blocks = buildContentBlocks(card, true);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].header).toBe("PO NO 7230015196");
    expect(blocks[0].lines).toEqual(["305000228575 RELAY;MODULE x3"]);
    expect(blocks[1].header).toBe("PO NO 7230015142");
    expect(blocks[2].lines).toEqual(["Dokumen Registrasi & Pakta Integritas"]);
  });

  it("generates a valid multi-page jsPDF document", () => {
    const settings = createDefaultShippingLabelSettings("PT. Mitra Handal Core", "+62-822-4148-4381");
    settings.paperPreset = "A4";
    settings.cols = 1;
    settings.rows = 3;

    const c1 = {
      ...createEmptyShippingLabelCard(),
      copies: 2,
      contentMode: "PO" as const,
      recipientPic: "Yth. Bapak Warsani",
      recipientPhone: "+62-812-4678-4398",
      recipientCompany: "PT. Solusi Bangun Indonesia",
      recipientAddress: "Jl. Glondonggede Kerek KM. 3, Tuban",
      poGroups: [
        {
          poNumber: "7230014898",
          items: [
            { mmNumber: "305000211810", name: "PULSE VALVE CA45T010-301", qty: 1, selected: true },
          ],
        },
      ],
    };
    const c2 = {
      ...createEmptyShippingLabelCard(),
      copies: 2,
      contentMode: "CUSTOM" as const,
      recipientPic: "Tim Unit SRM SIG",
      recipientCompany: "Gedung Utama Semen Gresik",
      recipientAddress: "Jalan Veteran, Sidomoro, Gresik 61122",
      recipientUp: "Husnul Khilal",
      customText: "Dokumen Registrasi & Pakta Integritas",
    };

    const doc = generateShippingLabelPdf([c1, c2], settings);
    expect(doc.getNumberOfPages()).toBe(2);
    const out = doc.output("arraybuffer");
    expect(out.byteLength).toBeGreaterThan(1000);
  });
});
