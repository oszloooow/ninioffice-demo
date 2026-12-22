import { describe, expect, it } from "vitest";
import { parsePastedPoRows } from "@/lib/po-excel-paste";

describe("Task 10: QuickPoModal Excel/Sheets Paste Parser", () => {
  it("parses 4-column (Nama | Qty | Satuan | Harga) and skips optional header rows", () => {
    const raw = [
      "Nama Barang\tQty\tSatuan\tHarga Satuan",
      "Valve DN50 Stainless\t2\tEA\t1.250.000,50",
      "Gasket Spiral Wound\t10\tPCS\tRp 75.000",
    ].join("\n");

    const rows = parsePastedPoRows(raw);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      mmNumber: "",
      name: "Valve DN50 Stainless",
      qty: 2,
      unit: "EA",
      poUnitPrice: 1250000.5,
      valid: true,
    });
    expect(rows[1]).toMatchObject({
      name: "Gasket Spiral Wound",
      qty: 10,
      unit: "PCS",
      poUnitPrice: 75000,
      valid: true,
    });
  });

  it("parses 5-column (No MM | Nama | Qty | Satuan | Harga) and 3-column (Nama | Qty | Harga)", () => {
    const fiveCol = "MM-9012\tBearing SKF 6205\t4\tSET\t1250000.50";
    const r5 = parsePastedPoRows(fiveCol);
    expect(r5).toHaveLength(1);
    expect(r5[0]).toMatchObject({
      mmNumber: "MM-9012",
      name: "Bearing SKF 6205",
      qty: 4,
      unit: "SET",
      poUnitPrice: 1250000.5,
      valid: true,
    });

    const threeCol = "Seal Kit Hydraulic;3;450.000";
    const r3 = parsePastedPoRows(threeCol);
    expect(r3).toHaveLength(1);
    expect(r3[0]).toMatchObject({
      mmNumber: "",
      name: "Seal Kit Hydraulic",
      qty: 3,
      unit: "EA",
      poUnitPrice: 450000,
      valid: true,
    });
  });

  it("flags malformed rows without NaN or crashing", () => {
    const raw = "Baris Rusak Tanpa Harga\tABC\tEA\tXYZ\nPompa Air\t1\tUNIT\t500000";
    const rows = parsePastedPoRows(raw);
    expect(rows).toHaveLength(2);
    expect(rows[0].valid).toBe(false);
    expect(Number.isNaN(rows[0].qty)).toBe(false);
    expect(Number.isNaN(rows[0].poUnitPrice)).toBe(false);
    expect(rows[0].reason).toBeTruthy();
    expect(rows[1].valid).toBe(true);
  });

  it("preserves leading-zero 3-digit fractional quantities like 0.125 and 0,250", () => {
    const raw = "Kawat Las\t0.125\tKG\t85.000\nBaut M8\t0,250\tBOX\t120.000";
    const rows = parsePastedPoRows(raw);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ qty: 0.125, poUnitPrice: 85000, valid: true });
    expect(rows[1]).toMatchObject({ qty: 0.25, poUnitPrice: 120000, valid: true });
  });
});
