import { describe, expect, it } from "vitest";
import { endOfMonth, previousMonth } from "@/components/laporan/period";

describe("periode laporan", () => {
  it("menghitung akhir bulan dan bulan sebelumnya", () => {
    expect(endOfMonth("2028-02")).toBe("2028-02-29");
    expect(endOfMonth("2026-12")).toBe("2026-12-31");
    expect(previousMonth("2027-01")).toBe("2026-12");
  });
});
