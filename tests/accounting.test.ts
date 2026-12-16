import { describe, expect, it } from "vitest";
import { createInitialState } from "@/lib/demo-store";
import {
  aging,
  balanceSheet,
  deriveJournal,
  incomeStatement,
  latestPeriod,
  type JournalLine,
} from "@/lib/accounting";

const s = createInitialState();
const sum = (p: (l: JournalLine) => boolean) =>
  deriveJournal(s).filter(p).reduce((n, l) => n + l.amount, 0);

describe("data contoh dan jurnal otomatis", () => {
  it("saldo rekening sama dengan saldo awal ditambah mutasi", () => {
    for (const a of s.accounts) {
      const move = s.cashEntries.reduce((n, e) => {
        if (e.type === "transfer")
          return n + (e.toAccountId === a.id ? e.amount : 0) - (e.accountId === a.id ? e.amount : 0);
        return e.accountId === a.id ? n + (e.type === "masuk" ? e.amount : -e.amount) : n;
      }, 0);
      expect(a.openingBalance + move).toBe(a.balance);
    }
  });

  it("menurunkan jurnal dari data contoh", () => {
    expect(sum((l) => l.credit === "modal_awal")).toBe(225_900_000);
    expect(sum((l) => l.credit === "pendapatan_proyek")).toBe(165_600_000);
    expect(sum((l) => l.debit === "beban_operasi")).toBe(85_650_000);
    expect(sum((l) => l.debit === "kas") - sum((l) => l.credit === "kas")).toBe(290_250_000);
  });
});

describe("perhitungan laporan", () => {
  it("laba rugi per bulan", () => {
    const nov = incomeStatement(s, "2026-11-01", "2026-11-30");
    const des = incomeStatement(s, "2026-12-01", "2026-12-31");
    expect([nov.pendapatanProyek, nov.totalBebanOperasi, nov.labaBersih]).toEqual([81_600_000, 32_000_000, 49_600_000]);
    expect([des.pendapatanProyek, des.totalBebanOperasi, des.labaBersih]).toEqual([84_000_000, 53_650_000, 30_350_000]);
  });

  it("neraca seimbang", () => {
    const a = balanceSheet(s, "2026-11-30");
    const b = balanceSheet(s, "2026-12-16");
    expect([a.totalKas, a.piutang, a.utangUsaha, a.uangMuka, a.labaBerjalan, a.totalHarta]).toEqual([325_900_000, 0, 0, 50_400_000, 49_600_000, 325_900_000]);
    expect([b.totalKas, b.piutang, b.utangUsaha, b.uangMuka, b.labaBerjalan, b.totalHarta]).toEqual([290_250_000, 138_000_000, 18_000_000, 104_400_000, 79_950_000, 428_250_000]);
    expect(a.totalHarta).toBe(a.totalKewajibanModal);
    expect(b.totalHarta).toBe(b.totalKewajibanModal);
    expect(b.komitmen).toBe(11_000_000);
  });

  it("umur piutang dan periode bawaan", () => {
    const late = aging(s, "piutang", "2027-01-20");
    expect([late.current, late.late1to30, late.lateOver30]).toEqual([0, 78_000_000, 60_000_000]);
    expect(latestPeriod(s, "2027-06-01")).toBe("2026-12");
  });

  it("beban pendanaan tidak mengurangi laba operasi", () => {
    const x = createInitialState();
    x.categories = x.categories.map((c) => (c.id === "cat-kantor" ? { ...c, section: "pendanaan" } : c));
    const des = incomeStatement(x, "2026-12-01", "2026-12-31");
    expect(des.bebanPendanaan).toBe(8_750_000);
    expect(des.labaOperasi).toBe(39_100_000);
    expect(des.labaBersih).toBe(30_350_000);
  });

  it("rekening bersaldo yang dinonaktifkan tetap dihitung", () => {
    const x = createInitialState();
    x.accounts = x.accounts.map((a) => ({ ...a, isActive: false }));
    expect(balanceSheet(x, "2026-12-16").totalKas).toBe(290_250_000);
  });
});
