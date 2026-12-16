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
