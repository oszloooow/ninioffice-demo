import type { DemoState } from "./demo-store";

export type LedgerAccount =
  | "kas"
  | "piutang"
  | "utang_usaha"
  | "uang_muka"
  | "modal_awal"
  | "pendapatan_proyek"
  | "pendapatan_lain"
  | "pendapatan_investasi"
  | "beban_operasi"
  | "beban_pendanaan";

export interface JournalLine {
  date: string;
  debit: LedgerAccount;
  credit: LedgerAccount;
  amount: number;
  categoryId?: string;
}

/** Jurnal dihitung dari catatan yang ada, tidak disimpan. */
export function deriveJournal(state: DemoState): JournalLine[] {
  const lines: JournalLine[] = [];
  const add = (
    date: string,
    debit: LedgerAccount,
    credit: LedgerAccount,
    amount: number,
    categoryId?: string,
  ) => {
    if (amount) lines.push({ date, debit, credit, amount, categoryId });
  };
  const expense = (categoryId?: string): LedgerAccount =>
    state.categories.find((c) => c.id === categoryId)?.section === "pendanaan"
      ? "beban_pendanaan"
      : "beban_operasi";

  for (const a of state.accounts) {
    add(a.openingDate, "kas", "modal_awal", a.openingBalance);
  }
  for (const inv of state.invoices) {
    const advance = inv.kind === "uang_muka";
    add(inv.date, "piutang", advance ? "uang_muka" : "pendapatan_proyek", inv.amount);
    for (const r of inv.recognitions) {
      add(r.date, "uang_muka", "pendapatan_proyek", r.amount);
    }
    if (inv.paidAt) add(inv.paidAt, "kas", "piutang", inv.amount);
  }
  for (const bill of state.vendorBills) {
    add(bill.date, expense(bill.categoryId), "utang_usaha", bill.amount, bill.categoryId);
    if (bill.paidAt) add(bill.paidAt, "utang_usaha", "kas", bill.amount);
  }
  for (const e of state.cashEntries) {
    // Pembayaran tagihan dan utang sudah diwakili di atas; transfer tidak masuk laporan.
    if (e.type === "transfer" || e.refType === "tagihan" || e.refType === "utang") continue;
    if (e.type === "masuk") {
      add(e.date, "kas", e.incomeKind === "investasi" ? "pendapatan_investasi" : "pendapatan_lain", e.amount);
    } else {
      add(e.date, expense(e.categoryId), "kas", e.amount, e.categoryId);
    }
  }
  return lines;
}

export interface IncomeStatement {
  pendapatanProyek: number;
  pendapatanUsahaLain: number;
  bebanOperasi: { categoryId?: string; name: string; total: number }[];
  totalBebanOperasi: number;
  labaOperasi: number;
  pendapatanInvestasi: number;
  labaSebelumPendanaanPajak: number;
  bebanPendanaan: number;
  labaSebelumPajak: number;
  pajak: number;
  labaBersih: number;
}

export interface BalanceSheet {
  asOf: string;
  kas: { accountId: string; name: string; total: number }[];
  totalKas: number;
  piutang: number;
  totalHarta: number;
  utangUsaha: number;
  uangMuka: number;
  totalKewajiban: number;
  modalAwal: number;
  /** Laba tahun-tahun sebelum tahun `asOf`. */
  labaDitahan: number;
  labaBerjalan: number;
  totalModal: number;
  totalKewajibanModal: number;
  komitmen: number;
}

export interface AgingRow {
  id: string;
  number: string;
  party: string;
  dueDate: string;
  amount: number;
  daysLate: number;
}

const total = (lines: JournalLine[]) => lines.reduce((n, l) => n + l.amount, 0);
/** Saldo akun menurut sisi kredit (pendapatan, kewajiban, modal). */
const creditBalance = (lines: JournalLine[], account: LedgerAccount) =>
  total(lines.filter((l) => l.credit === account)) -
  total(lines.filter((l) => l.debit === account));

export function incomeStatement(state: DemoState, from: string, to: string): IncomeStatement {
  const lines = deriveJournal(state).filter((l) => l.date >= from && l.date <= to);
  const pendapatanProyek = creditBalance(lines, "pendapatan_proyek");
  const pendapatanUsahaLain = creditBalance(lines, "pendapatan_lain");
  const pendapatanInvestasi = creditBalance(lines, "pendapatan_investasi");

  const byCategory = new Map<string | undefined, number>();
  for (const l of lines) {
    if (l.debit !== "beban_operasi") continue;
    byCategory.set(l.categoryId, (byCategory.get(l.categoryId) ?? 0) + l.amount);
  }
  const bebanOperasi = [...byCategory]
    .map(([categoryId, amount]) => ({
      categoryId,
      name: state.categories.find((c) => c.id === categoryId)?.name ?? "Tanpa kategori",
      total: amount,
    }))
    .sort((a, b) => b.total - a.total);
  const totalBebanOperasi = bebanOperasi.reduce((n, b) => n + b.total, 0);
  const bebanPendanaan = total(lines.filter((l) => l.debit === "beban_pendanaan"));

  const labaOperasi = pendapatanProyek + pendapatanUsahaLain - totalBebanOperasi;
  const labaSebelumPendanaanPajak = labaOperasi + pendapatanInvestasi;
  const labaSebelumPajak = labaSebelumPendanaanPajak - bebanPendanaan;
  const pajak = 0;

  return {
    pendapatanProyek,
    pendapatanUsahaLain,
    bebanOperasi,
    totalBebanOperasi,
    labaOperasi,
    pendapatanInvestasi,
    labaSebelumPendanaanPajak,
    bebanPendanaan,
    labaSebelumPajak,
    pajak,
    labaBersih: labaSebelumPajak - pajak,
  };
}

export function balanceSheet(state: DemoState, asOf: string): BalanceSheet {
  const lines = deriveJournal(state).filter((l) => l.date <= asOf);

  const kas = state.accounts.map((a) => {
    let amount = a.openingDate <= asOf ? a.openingBalance : 0;
    for (const e of state.cashEntries) {
      if (e.date > asOf) continue;
      if (e.type === "transfer") {
        if (e.accountId === a.id) amount -= e.amount;
        if (e.toAccountId === a.id) amount += e.amount;
      } else if (e.accountId === a.id) {
        amount += e.type === "masuk" ? e.amount : -e.amount;
      }
    }
    return { accountId: a.id, name: a.name, total: amount };
  });

  const totalKas = kas.reduce((n, k) => n + k.total, 0);
  const piutang = 0 - creditBalance(lines, "piutang");
  const utangUsaha = creditBalance(lines, "utang_usaha");
  const uangMuka = creditBalance(lines, "uang_muka");
  const modalAwal = creditBalance(lines, "modal_awal");
  const yearStart = `${asOf.slice(0, 4)}-01-01`;
  const labaBerjalan = incomeStatement(state, yearStart, asOf).labaBersih;
  const labaDitahan = incomeStatement(state, "0000-01-01", asOf).labaBersih - labaBerjalan;
  const totalModal = modalAwal + labaDitahan + labaBerjalan;

  return {
    asOf,
    kas: kas.filter((k) => k.total !== 0),
    totalKas,
    piutang,
    totalHarta: totalKas + piutang,
    utangUsaha,
    uangMuka,
    totalKewajiban: utangUsaha + uangMuka,
    modalAwal,
    labaDitahan,
    labaBerjalan,
    totalModal,
    totalKewajibanModal: utangUsaha + uangMuka + totalModal,
    komitmen: state.requests
      .filter((r) => r.status === "disetujui")
      .reduce((n, r) => n + r.amount, 0),
  };
}

export function aging(
  state: DemoState,
  kind: "piutang" | "utang",
  asOf: string,
): { rows: AgingRow[]; current: number; late1to30: number; lateOver30: number } {
  const source =
    kind === "piutang"
      ? state.invoices.map((i) => ({
          ...i,
          party: state.clients.find((c) => c.id === i.clientId)?.name ?? "Klien",
        }))
      : state.vendorBills.map((b) => ({ ...b, party: b.vendorName }));

  const rows = source
    .filter((d) => d.date <= asOf && !(d.paidAt && d.paidAt <= asOf))
    .map((d) => ({
      id: d.id,
      number: d.number,
      party: d.party,
      dueDate: d.dueDate,
      amount: d.amount,
      daysLate: Math.max(0, Math.round((Date.parse(asOf) - Date.parse(d.dueDate)) / 86_400_000)),
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const sumWhere = (p: (r: AgingRow) => boolean) =>
    rows.filter(p).reduce((n, r) => n + r.amount, 0);

  return {
    rows,
    current: sumWhere((r) => r.daysLate === 0),
    late1to30: sumWhere((r) => r.daysLate >= 1 && r.daysLate <= 30),
    lateOver30: sumWhere((r) => r.daysLate > 30),
  };
}

/** Bulan terakhir yang punya catatan, tidak melewati hari ini. */
export function latestPeriod(state: DemoState, today: string): string {
  const dates = deriveJournal(state)
    .filter((l) => l.credit !== "modal_awal" && l.date <= today)
    .map((l) => l.date);
  return (dates.sort().at(-1) ?? today).slice(0, 7);
}
