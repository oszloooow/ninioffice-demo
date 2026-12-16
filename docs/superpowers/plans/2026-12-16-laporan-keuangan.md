# Laporan Keuangan NiniOffice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Laba Rugi, Neraca, Piutang & Utang berbasis akrual di demo NiniOffice, dengan susunan yang mengacu pada PSAK 118.

**Architecture:** Satu fungsi murni `deriveJournal(state)` mengubah catatan yang ada menjadi baris jurnal yang tidak disimpan. Semua laporan dihitung dari jurnal itu. Store menambah utang pemasok, invoice uang muka, dan pengakuan pendapatan.

**Tech Stack:** Next.js (static export), React, TypeScript, Tailwind v4, UI kit `@/ui/niniworks`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-laporan-keuangan-design.md`

## Global Constraints

- Teks tampilan Bahasa Indonesia, santai, tanpa em dash. Staf tidak melihat "debit", "kredit", "jurnal", atau kode akun.
- Nominal berupa integer rupiah, diformat `formatRupiah`, kelas `tabular-nums`.
- Tidak ada nama orang atau data klien nyata. Pemasok contoh: "Pemasok Material".
- Tombol: tinggi 44px, label satu baris, aksi per baris memakai `ActionGroup`. Tanpa `truncate` di sel tabel.
- Layout mengikuti lebar wadah (`@container`), bersih di 320 sampai 2560px di Chromium dan WebKit.
- Hanya komponen UI kit. `src/ui/niniworks/` tidak diubah.
- Tidak boleh push ke `main` atau deploy tanpa konfirmasi pemilik.
- Sebelum menulis kode Next.js, ikuti `AGENTS.md` (baca panduan di `node_modules/next/dist/docs/`).

## Review Focus

1. Demo dibuka bulan atau tahun setelah data contoh: periode bawaan harus bulan terakhir yang ada datanya, bukan laporan kosong.
2. Bayar tagihan pemasok dua kali atau saldo kurang: ditolak dengan pesan, saldo tidak berubah.
3. Tab browser masih menyimpan data versi lama (`_v1`): diabaikan, halaman tidak error.
4. Rekening dinonaktifkan padahal masih bersaldo: tetap muncul di neraca.
5. Akui pendapatan bertahap melebihi sisa, bertanggal sebelum invoice, atau di masa depan: ditolak.

---

### Task 1: Data dan jurnal otomatis

**Files:**
- Modify: `src/lib/demo-store.ts`
- Create: `src/lib/accounting.ts`
- Test: `tests/accounting.test.ts`

**Interfaces:**
- Produces di `demo-store.ts`:
  - `CashAccount` tambah `openingBalance: number; openingDate: string`
  - `CostCategory` tambah `section: "operasi" | "pendanaan"`
  - `Invoice` tambah `kind: "pekerjaan" | "uang_muka"; recognitions: { date: string; amount: number }[]`
  - `interface VendorBill { id; number; date; dueDate; vendorName; categoryId: string; projectId?: string; description; amount: number; status: "belum_lunas" | "lunas"; paidAccountId?; paidAt? }`, `DemoState.vendorBills: VendorBill[]`
  - `CashEntry.refType` tambah `"utang"`; `CashEntry.incomeKind?: "usaha_lain" | "investasi"`
  - `DEMO_STORAGE_KEY = "ninioffice_demo_state_v2"`, `export function todayIso(): string`
- Produces di `accounting.ts`:
  - `type LedgerAccount = "kas" | "piutang" | "utang_usaha" | "uang_muka" | "modal_awal" | "pendapatan_proyek" | "pendapatan_lain" | "pendapatan_investasi" | "beban_operasi" | "beban_pendanaan"`
  - `interface JournalLine { date: string; debit: LedgerAccount; credit: LedgerAccount; amount: number; categoryId?: string }`
  - `deriveJournal(state: DemoState): JournalLine[]`

Data contoh: `openingDate` semua rekening `"2026-10-31"`; `openingBalance` acc-ops 151_750_000, acc-proj 66_000_000, acc-petty 8_150_000, acc-old 0. `inv-004` dan `inv-002` `kind: "uang_muka"`; `inv-004.recognitions = [{ date: "2026-11-30", amount: 33_600_000 }]`. Tagihan `vb-001`: nomor `TGH-2612-001`, tanggal 2026-12-11, jatuh tempo 2026-12-25, `cat-material`, `prj-001`, 18_000_000, belum lunas.

Aturan jurnal: tabel "Sumber angka" di spec. Entri kas `refType` `"tagihan"`, `"utang"`, dan `"transfer"` dilewati (sudah diwakili invoice/tagihan, atau tidak masuk laporan). Modal awal satu baris per rekening bertanggal `openingDate`, termasuk rekening nonaktif. Kas keluar tanpa kategori masuk `beban_operasi`.

- [ ] **Step 1: Test gagal** di `tests/accounting.test.ts`

```ts
const s = createInitialState();
const sum = (p: (l: JournalLine) => boolean) => deriveJournal(s).filter(p).reduce((n, l) => n + l.amount, 0);

it("saldo rekening sama dengan saldo awal ditambah mutasi", () => {
  for (const a of s.accounts) {
    const move = s.cashEntries.reduce((n, e) => {
      if (e.type === "transfer") return n + (e.toAccountId === a.id ? e.amount : 0) - (e.accountId === a.id ? e.amount : 0);
      return e.accountId === a.id ? n + (e.type === "masuk" ? e.amount : -e.amount) : n;
    }, 0);
    expect(a.openingBalance + move).toBe(a.balance);
  }
});
it("menurunkan jurnal dari data contoh", () => {
  expect(sum(l => l.credit === "modal_awal")).toBe(225_900_000);
  expect(sum(l => l.credit === "pendapatan_proyek")).toBe(165_600_000);
  expect(sum(l => l.debit === "beban_operasi")).toBe(85_650_000);
  expect(sum(l => l.debit === "kas") - sum(l => l.credit === "kas")).toBe(290_250_000);
});
```

- [ ] **Step 2:** `npm test` gagal karena `deriveJournal` belum ada.
- [ ] **Step 3:** Tambah tipe dan data contoh, `addAccount` mengisi `openingBalance` = saldo dan `openingDate` = `todayIso()`, `createInvoice` menerima `kind` (bawaan `"pekerjaan"`), `addCategory` menerima `section` (bawaan `"operasi"`). Tulis `deriveJournal`.
- [ ] **Step 4:** `npm test && npx tsc --noEmit` lolos.
- [ ] **Step 5:** `git add src/lib tests && git commit -m "feat: jurnal otomatis dan data akrual"`

### Task 2: Perhitungan laporan

**Files:**
- Modify: `src/lib/accounting.ts`
- Test: `tests/accounting.test.ts`

**Interfaces:**
- Consumes: `deriveJournal`, `JournalLine`
- Produces:
  - `incomeStatement(state, from: string, to: string): IncomeStatement` dengan field `pendapatanProyek, pendapatanUsahaLain, bebanOperasi: { categoryId?: string; name: string; total: number }[], totalBebanOperasi, labaOperasi, pendapatanInvestasi, labaSebelumPendanaanPajak, bebanPendanaan, labaSebelumPajak, pajak, labaBersih`
  - `balanceSheet(state, asOf: string): BalanceSheet` dengan field `asOf, kas: { accountId: string; name: string; total: number }[], totalKas, piutang, totalHarta, utangUsaha, uangMuka, totalKewajiban, modalAwal, labaBerjalan, totalModal, totalKewajibanModal, komitmen`
  - `aging(state, kind: "piutang" | "utang", asOf: string): { rows: AgingRow[]; current: number; late1to30: number; lateOver30: number }`, `AgingRow = { id, number, party, dueDate, amount, daysLate }`
  - `latestPeriod(state, today: string): string` mengembalikan `"YYYY-MM"` terakhir yang punya baris jurnal dan tidak melebihi `today`

`pajak` selalu 0. `komitmen` = total pengajuan berstatus `disetujui`. `labaBerjalan` = akumulasi laba sejak awal sampai `asOf`. Piutang/utang per `asOf`: bertanggal `<= asOf` dan belum dibayar atau dibayar setelah `asOf`.

- [ ] **Step 1: Test gagal**

```ts
const nov = incomeStatement(s, "2026-11-01", "2026-11-30");
const des = incomeStatement(s, "2026-12-01", "2026-12-31");
expect([nov.pendapatanProyek, nov.totalBebanOperasi, nov.labaBersih]).toEqual([81_600_000, 32_000_000, 49_600_000]);
expect([des.pendapatanProyek, des.totalBebanOperasi, des.labaBersih]).toEqual([84_000_000, 53_650_000, 30_350_000]);

const a = balanceSheet(s, "2026-11-30");
const b = balanceSheet(s, "2026-12-16");
expect([a.totalKas, a.piutang, a.utangUsaha, a.uangMuka, a.labaBerjalan, a.totalHarta]).toEqual([325_900_000, 0, 0, 50_400_000, 49_600_000, 325_900_000]);
expect([b.totalKas, b.piutang, b.utangUsaha, b.uangMuka, b.labaBerjalan, b.totalHarta]).toEqual([290_250_000, 138_000_000, 18_000_000, 104_400_000, 79_950_000, 428_250_000]);
expect(a.totalHarta).toBe(a.totalKewajibanModal);
expect(b.totalHarta).toBe(b.totalKewajibanModal);
expect(b.komitmen).toBe(11_000_000);

const late = aging(s, "piutang", "2027-01-20");
expect([late.current, late.late1to30, late.lateOver30]).toEqual([0, 78_000_000, 60_000_000]);
expect(latestPeriod(s, "2027-06-01")).toBe("2026-12");
```

Tambah test: kategori `section: "pendanaan"` mengurangi `labaBersih` tetapi tidak `labaOperasi`; rekening bersaldo yang dinonaktifkan tidak mengubah `totalKas`.

- [ ] **Step 2:** `npm test` gagal.
- [ ] **Step 3:** Implementasi empat fungsi. `balanceSheet.kas` dihitung per rekening dari `openingBalance` dan `cashEntries` sampai `asOf`.
- [ ] **Step 4:** `npm test && npx tsc --noEmit` lolos.
- [ ] **Step 5:** `git commit -am "feat: hitungan laba rugi, neraca, dan umur piutang utang"`

### Task 3: Aksi utang dan uang muka

**Files:**
- Modify: `src/lib/demo-store.ts`, `src/lib/demo-context.tsx`, `src/lib/rbac.ts`
- Test: `tests/accounting.test.ts`, `tests/rbac.test.ts`

**Interfaces:**
- Produces (semua juga diekspos `useDemoStore()` mengembalikan `{ ok, error? }`):
  - `createVendorBill(state, { vendorName, categoryId, projectId?, description, date, dueDate, amount }): MutationResult` (izin `kas:mutate`)
  - `payVendorBill(state, id: string, accountId: string): MutationResult` (izin `kas:mutate`), membuat entri kas `keluar`, `refType: "utang"`, membawa `categoryId` dan `projectId`
  - `recognizeRevenue(state, invoiceId: string, { date, amount }): MutationResult` (izin `tagihan:create`)
  - `recordCashEntry` dan context menerima `incomeKind?`; `createInvoice` menerima `kind?`; `addCategory` menerima `section?`
  - `OfficeAction` tambah `"keuangan:view"` untuk `owner` dan `admin_keuangan`

- [ ] **Step 1: Test gagal.** Nama dan isi:
  - "bayar utang tidak menambah beban": bayar `vb-001` dari `acc-ops`; saldo turun 18_000_000, `utangUsaha` 0, `labaBerjalan` tetap 79_950_000, neraca seimbang.
  - "bayar dua kali atau saldo kurang ditolak": `error` terisi dan `state` identik.
  - "DP baru jadi pendapatan setelah diakui": buat invoice `kind: "uang_muka"`, pendapatan tidak berubah; `recognizeRevenue` sebagian, pendapatan naik sebesar itu.
  - "pengakuan ditolak": nominal melebihi sisa (`inv-004` sisa 50_400_000, coba 50_400_001), tanggal sebelum invoice, tanggal setelah `todayIso()`, invoice `pekerjaan`.
  - "transfer tidak mengubah laporan".
  - rbac: `keuangan:view` hanya `owner` dan `admin_keuangan`.
  - "data v1 diabaikan": `DEMO_STORAGE_KEY === "ninioffice_demo_state_v2"`.
- [ ] **Step 2:** `npm test` gagal.
- [ ] **Step 3:** Implementasi. Validasi tagihan: nama pemasok dan keterangan wajib, nominal > 0, `date <= todayIso()`, `dueDate >= date`. Tiap aksi menambah `addActivity`.
- [ ] **Step 4:** `npm test && npx tsc --noEmit` lolos.
- [ ] **Step 5:** `git commit -am "feat: utang pemasok dan pengakuan uang muka"`

### Task 4: Menu Laporan empat tab

**Files:**
- Modify: `src/app/laporan/page.tsx`, `src/app/globals.css`, `e2e/ui.spec.ts`
- Create: `src/components/laporan/arus-kas.tsx` (isi halaman sekarang), `laba-rugi.tsx`, `neraca.tsx`, `piutang-utang.tsx`, `statement-row.tsx`

**Interfaces:**
- Consumes: fungsi Task 2, `can(role, "laporan:view" | "keuangan:view")`, `Tabs`
- Produces: `StatementRow({ label, value, compare?, level?: "item" | "subtotal" | "total" })`; di HP kolom pembanding turun di bawah nilai, bukan tabel lebar.

Isi: tab `Arus Kas`, `Laba Rugi`, `Neraca`, `Piutang & Utang`. Judul neraca "Laporan Posisi Keuangan (Neraca)". Susunan Laba Rugi persis blok di spec, baris nol tetap tampil. Pilihan periode: bulan atau tahun berjalan, bawaan `latestPeriod`. Pembanding: bulan sebelumnya (mode tahun: tahun sebelumnya, rentang sama). Neraca: input tanggal, bawaan `todayIso()`, pembanding akhir bulan sebelumnya, `Badge` "Seimbang", catatan "Dana yang sudah disetujui, belum cair". Keterangan Arus Kas: "Berbasis uang yang benar-benar masuk dan keluar. Angkanya bisa beda dengan Laba Rugi." Kaki Laba Rugi dan Neraca: "Contoh demo, mengacu pada PSAK 118. Belum laporan resmi." Tanpa izin `laporan:view`: `EmptyState` "Peran ini tidak bisa melihat laporan". Cetak: `[role="tablist"]` disembunyikan di `@media print`.

- [ ] **Step 1: Test gagal** di `e2e/ui.spec.ts`: per tab, loop `VIEWPORTS` + `expectCleanLayout`; dengan jam beku `2026-12-16T09:00+07:00`, tab Neraca memuat "Rp 428.250.000"; Project Manager hanya melihat tab Arus Kas; Staf Operasional melihat pesan tidak bisa.
- [ ] **Step 2:** `npm run test:ui -- -g laporan` gagal.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** `npm run test:ui -- -g "laporan|Neraca"` lolos di dua mesin (screenshot diperbarui di Task 6).
- [ ] **Step 5:** `git add src e2e && git commit -m "feat: tab laba rugi, neraca, piutang utang"`

### Task 5: Layar utang pemasok, DP, dan pilihan jenis

**Files:**
- Modify: `src/app/tagihan/page.tsx`, `src/app/kas/page.tsx`, `src/app/master/page.tsx`, `e2e/ui.spec.ts`
- Create: `src/components/tagihan/utang-pemasok.tsx`, `src/components/tagihan/akui-pendapatan.tsx`

**Interfaces:**
- Consumes: aksi Task 3
- Produces: tab `Tagihan Klien` dan `Utang Pemasok` di `/tagihan`

Isi: tombol "Catat Utang" (modal) dan aksi "Bayar" (pilih rekening). Form Buat Invoice: pilihan "Jenis": "Pekerjaan" atau "Uang Muka (DP)". Baris invoice DP: `Badge` "DP", aksi "Akui Pendapatan" berisi sisa, nominal (bawaan sisa), tanggal (bawaan hari ini). Form kas masuk: "Jenis pendapatan": "Usaha lain" atau "Bunga dan investasi". Master kategori: "Kelompok laporan": "Operasi" atau "Pendanaan". Tombol disembunyikan bila peran tidak berizin.

- [ ] **Step 1: Test gagal** di `e2e/ui.spec.ts`: tambah modal "Catat Utang", "Bayar", "Akui Pendapatan" ke daftar `DIALOGS`; tes alur: catat utang 1.000.000, muncul di daftar, bayar, status "Lunas".
- [ ] **Step 2:** `npm run test:ui -- -g "Utang|Akui|Bayar"` gagal.
- [ ] **Step 3:** Implementasi dengan `Modal`, `DataTable`, `ActionGroup`, pola yang sama dengan halaman Tagihan sekarang.
- [ ] **Step 4:** Perintah yang sama lolos.
- [ ] **Step 5:** `git add src e2e && git commit -m "feat: layar utang pemasok dan akui pendapatan"`

### Task 6: Verifikasi menyeluruh

**Files:**
- Modify: `e2e/ui.spec.ts-snapshots/`

- [ ] **Step 1:** `npm test && npx tsc --noEmit && npm run build` lolos.
- [ ] **Step 2:** `npm run test:ui:update`, lalu lihat screenshot `/laporan/` dan `/tagihan/` di lebar 390 dan 1280.
- [ ] **Step 3:** `npm run test:ui` lolos dua kali berturut-turut.
- [ ] **Step 4:** Cetak pratinjau Neraca dan Laba Rugi (`page.emulateMedia({ media: "print" })`): tanpa tab, tombol, dan footer brand.
- [ ] **Step 5:** `git add -A e2e && git commit -m "test: screenshot laporan keuangan"`. Minta konfirmasi sebelum push dan deploy.
