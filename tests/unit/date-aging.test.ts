import { describe, expect, it } from "vitest";
import {
  evaluateInvoiceAging,
  evaluatePoDueStatus,
  getJakartaTodayIso,
} from "@/lib/date-aging";

describe("Task 11: Asia/Jakarta Due-Date & Invoice-Aging Helpers", () => {
  it("computes calendar YYYY-MM-DD in Asia/Jakarta (UTC+7) without UTC midnight shift", () => {
    // 2026-11-25 16:30 UTC = 2026-11-25 23:30 WIB (still Nov 25 in Jakarta)
    expect(getJakartaTodayIso(new Date("2026-11-25T16:30:00.000Z"))).toBe(
      "2026-11-25"
    );
    // 2026-11-25 17:30 UTC = 2026-11-26 00:30 WIB (already Nov 26 in Jakarta)
    expect(getJakartaTodayIso(new Date("2026-11-25T17:30:00.000Z"))).toBe(
      "2026-11-26"
    );
  });

  it("evaluates PO due dates (H-3..H-0 DUE_SOON amber, <0 OVERDUE red, >3 SAFE, shipped/cancelled NONE)", () => {
    expect(evaluatePoDueStatus("2026-11-23", "PO_BARU", "2026-11-25")).toEqual({
      level: "OVERDUE",
      daysUntilDue: -2,
      label: "Telat 2 hr",
    });
    expect(
      evaluatePoDueStatus("2026-11-25", "SUDAH_DIBELI", "2026-11-25")
    ).toEqual({
      level: "DUE_SOON",
      daysUntilDue: 0,
      label: "Hari Ini",
    });
    expect(evaluatePoDueStatus("2026-11-28", "PO_BARU", "2026-11-25")).toEqual({
      level: "DUE_SOON",
      daysUntilDue: 3,
      label: "H-3 Kirim",
    });
    expect(evaluatePoDueStatus("2026-12-05", "PO_BARU", "2026-11-25")).toEqual({
      level: "SAFE",
      daysUntilDue: 10,
      label: "H-10",
    });
    expect(
      evaluatePoDueStatus("2026-11-20", "KIRIM_PLANT", "2026-11-25").level
    ).toBe("NONE");
    expect(
      evaluatePoDueStatus("2026-11-20", "DIBATALKAN", "2026-11-25").level
    ).toBe("NONE");
  });

  it("evaluates unpaid invoice aging (<15 FRESH, 15..30 WATCH_15_30 amber, >30 OVERDUE_30 red, paid NONE)", () => {
    expect(
      evaluateInvoiceAging("2026-11-15", true, false, "2026-11-25")
    ).toEqual({
      level: "FRESH",
      ageDays: 10,
      label: "Umur 10 hr",
    });
    expect(
      evaluateInvoiceAging("2026-11-10", true, false, "2026-11-25")
    ).toEqual({
      level: "WATCH_15_30",
      ageDays: 15,
      label: "Umur 15 hr",
    });
    expect(
      evaluateInvoiceAging("2026-10-20", true, false, "2026-11-25")
    ).toEqual({
      level: "OVERDUE_30",
      ageDays: 36,
      label: "Umur 36 hr",
    });
    expect(
      evaluateInvoiceAging("2026-10-20", true, true, "2026-11-25").level
    ).toBe("NONE");
  });
});
