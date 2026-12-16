import { describe, expect, it } from "vitest";
import { createInitialState } from "@/lib/demo-store";
import { deriveJournal, type JournalLine } from "@/lib/accounting";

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
