import { describe, expect, it } from "vitest";
import {
  createInitialState,
  createInvoice,
  createVendorBill,
  DEMO_STORAGE_KEY,
  getProjectCost,
  getProjectRealization,
  payVendorBill,
  recognizeRevenue,
  todayIso,
  transferCash,
} from "@/lib/demo-store";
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

describe("aksi utang dan uang muka", () => {
  const FAR = "2099-12-31";

  it("bayar utang tidak menambah beban", () => {
    const res = payVendorBill(createInitialState(), "vb-001", "acc-ops");
    expect(res.error).toBeUndefined();
    expect(res.state.accounts[0].balance).toBe(167_000_000);
    const b = balanceSheet(res.state, FAR);
    expect([b.utangUsaha, b.labaDitahan + b.labaBerjalan]).toEqual([0, 79_950_000]);
    expect(b.totalHarta).toBe(b.totalKewajibanModal);
  });

  it("bayar dua kali atau saldo kurang ditolak", () => {
    const paid = payVendorBill(createInitialState(), "vb-001", "acc-ops").state;
    const again = payVendorBill(paid, "vb-001", "acc-ops");
    expect(again.error).toBeTruthy();
    expect(again.state).toBe(paid);
    const x = createInitialState();
    const poor = payVendorBill(x, "vb-001", "acc-petty"); // saldo 12,75 juta
    expect(poor.error).toBeTruthy();
    expect(poor.state).toBe(x);
  });

  it("catat utang menambah utang dan beban, dengan validasi", () => {
    const input = { vendorName: "Pemasok Material", categoryId: "cat-material", description: "Baut", date: todayIso(), dueDate: todayIso(), amount: 1_000_000 };
    const res = createVendorBill(createInitialState(), input);
    expect(res.state.vendorBills).toHaveLength(2);
    expect(balanceSheet(res.state, FAR).utangUsaha).toBe(19_000_000);
    for (const bad of [{ vendorName: " " }, { description: "" }, { amount: 0 }, { date: "2099-01-01" }, { dueDate: "2000-01-01" }]) {
      expect(createVendorBill(createInitialState(), { ...input, ...bad }).error).toBeTruthy();
    }
    expect(createVendorBill({ ...createInitialState(), role: "project_manager" }, input).error).toBeTruthy();
  });

  it("DP baru jadi pendapatan setelah diakui", () => {
    const made = createInvoice(createInitialState(), { clientId: "cli-graha", projectId: "prj-002", title: "DP", dueDate: FAR, kind: "uang_muka", items: [{ description: "DP", qty: 1, unitPrice: 10_000_000 }] }).state;
    const revenue = (st: typeof made) => incomeStatement(st, "0000-01-01", FAR).pendapatanProyek;
    expect(revenue(made)).toBe(165_600_000);
    const res = recognizeRevenue(made, made.invoices[0].id, { date: todayIso(), amount: 4_000_000 });
    expect(res.error).toBeUndefined();
    expect(revenue(res.state)).toBe(169_600_000);
  });

  it("pengakuan ditolak", () => {
    const x = createInitialState();
    const cases: [string, string, number][] = [
      ["inv-004", todayIso(), 50_400_001],
      ["inv-004", "2026-11-11", 1_000],
      ["inv-004", "2099-01-01", 1_000],
      ["inv-004", todayIso(), 0],
      ["inv-001", todayIso(), 1_000],
    ];
    for (const [id, date, amount] of cases) {
      const res = recognizeRevenue(x, id, { date, amount });
      expect(res.error, `${id} ${date} ${amount}`).toBeTruthy();
      expect(res.state).toBe(x);
    }
  });

  it("transfer tidak mengubah laporan", () => {
    const x = createInitialState();
    const y = transferCash(x, { fromAccountId: "acc-ops", toAccountId: "acc-petty", amount: 5_000_000, description: "isi" }).state;
    expect(balanceSheet(y, FAR).totalHarta).toBe(balanceSheet(x, FAR).totalHarta);
    expect(incomeStatement(y, "0000-01-01", FAR)).toEqual(incomeStatement(x, "0000-01-01", FAR));
  });

  it("data v1 diabaikan", () => {
    expect(DEMO_STORAGE_KEY).toBe("ninioffice_demo_state_v2");
  });
});

describe("temuan kecil", () => {
  const bill = { vendorName: "Pemasok Material", categoryId: "cat-material", description: "Baut", amount: 1_000_000 };

  it("nomor tagihan pemasok mengikuti bulan tagihan", () => {
    const res = createVendorBill(createInitialState(), { ...bill, date: "2026-11-05", dueDate: "2026-11-20" });
    expect(res.state.vendorBills[0].number).toBe("TGH-2611-002");
  });

  it("biaya proyek memuat utang yang belum dibayar, tanpa dobel setelah dibayar", () => {
    const x = createInitialState();
    expect(getProjectCost(x, "prj-001")).toBe(getProjectRealization(x, "prj-001") + 18_000_000);
    const paid = payVendorBill(x, "vb-001", "acc-ops").state;
    expect(getProjectCost(paid, "prj-001")).toBe(getProjectCost(x, "prj-001"));
  });

  it("laba tahun lalu dipisah dari laba tahun berjalan", () => {
    const b = balanceSheet(createInitialState(), "2027-03-01");
    expect([b.labaDitahan, b.labaBerjalan]).toEqual([79_950_000, 0]);
    expect(b.totalHarta).toBe(b.totalKewajibanModal);
    const a = balanceSheet(createInitialState(), "2026-12-16");
    expect([a.labaDitahan, a.labaBerjalan]).toEqual([0, 79_950_000]);
  });
});
