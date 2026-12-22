"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  Loader2,
  Lock,
  ReceiptText,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { InfoTip } from "@/components/ui/InfoTip";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR } from "@/lib/accounting-math";
import { exportTableToXlsx } from "@/lib/export-excel";
import type { AccountDTO } from "@/services/accounting/coa-service";
import type {
  MonthlyTaxSummaryResult,
  MonthlyTaxSummaryRow,
} from "@/services/accounting/tax-service";

export interface TaxCalculatorPanelProps {
  initialSummary: MonthlyTaxSummaryResult;
  accounts: AccountDTO[];
}

/**
 * Monthly PPN Tax Calculator & NTPN Settlement panel mounted inside ReportsView's `taxPanelSlot`.
 * Groups PPN Keluaran by `invoiceDate` month with PO Sudah Cair vs Belum Cair split,
 * preserves historical `LUNAS` months verbatim, and posts deterministic `Debit 2400 / Kredit Bank`
 * settlement journals (never double-debiting `5180`).
 */
export default function TaxCalculatorPanel({
  initialSummary,
  accounts,
}: TaxCalculatorPanelProps) {
  const { hasPermission } = useUser();
  const canUpdateTax = hasPermission("tax.update");

  const [summary, setSummary] =
    useState<MonthlyTaxSummaryResult>(initialSummary);
  const [selectedYear, setSelectedYear] = useState<number>(initialSummary.year);
  const [loading, setLoading] = useState(false);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [editingRow, setEditingRow] = useState<MonthlyTaxSummaryRow | null>(
    null
  );
  const [modalError, setModalError] = useState<string | null>(null);
  const [pajakMasukanInput, setPajakMasukanInput] = useState<number>(0);
  const [statusInput, setStatusInput] = useState<"PENDING" | "LUNAS">(
    "PENDING"
  );
  const [ntpnInput, setNtpnInput] = useState<string>("");
  const [paidDateInput, setPaidDateInput] = useState<string>("");
  const [bankAccountInput, setBankAccountInput] = useState<string>("1112");
  const [recordPaymentJournal, setRecordPaymentJournal] =
    useState<boolean>(false);
  const [adjustPajakMasukanJournal, setAdjustPajakMasukanJournal] =
    useState<boolean>(false);
  const [saving, setSaving] = useState(false);

  const bankAccounts = useMemo(() => {
    return accounts
      .filter(
        (a) =>
          !a.isHeader &&
          a.code.startsWith("111") &&
          a.code !== "1114" &&
          a.code !== "1115" &&
          a.code !== "1116"
      )
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [accounts]);

  const yearOptions = useMemo(() => {
    const base = initialSummary.year || 2026;
    const set = new Set([base - 1, base, base + 1]);
    return Array.from(set).sort((a, b) => b - a);
  }, [initialSummary.year]);

  const loadYearSummary = useCallback(async (year: number) => {
    setLoading(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/reports/tax-summary?year=${year}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        ok?: boolean;
        summary?: MonthlyTaxSummaryResult;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.summary) {
        throw new Error(json.error || "Gagal memuat kalkulator pajak bulanan.");
      }
      setSummary(json.summary);
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memuat kalkulator pajak bulanan.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  function handleYearChange(year: number) {
    setSelectedYear(year);
    void loadYearSummary(year);
  }

  function openEditModal(row: MonthlyTaxSummaryRow) {
    setEditingRow(row);
    setModalError(null);
    setPajakMasukanInput(row.pajakMasukan);
    setStatusInput(row.status);
    setNtpnInput(row.ntpn || "");
    setPaidDateInput(row.paidDate || new Date().toISOString().slice(0, 10));
    setBankAccountInput(bankAccounts[1]?.code || bankAccounts[0]?.code || "1112");
    setRecordPaymentJournal(false);
    setAdjustPajakMasukanJournal(false);
  }

  async function handleSaveTax(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRow) return;

    setSaving(true);
    setModalError(null);
    setBanner(null);
    try {
      const nextStatus: "PENDING" | "LUNAS" = recordPaymentJournal
        ? "LUNAS"
        : ntpnInput.trim().length > 0 && statusInput === "PENDING"
          ? "LUNAS"
          : statusInput;

      const res = await fetch(
        `/api/tax/${encodeURIComponent(editingRow.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            year: editingRow.year,
            month: editingRow.month,
            pajakMasukan: Math.max(0, pajakMasukanInput),
            status: nextStatus,
            ntpn: ntpnInput.trim() || null,
            paidDate: paidDateInput || null,
            recordPaymentJournal,
            adjustPajakMasukanJournal:
              recordPaymentJournal && adjustPajakMasukanJournal,
            bankAccountCode: bankAccountInput,
          }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menyimpan data pajak masa.");
      }
      setEditingRow(null);
      setModalError(null);
      setBanner({
        type: "success",
        text: `Data PPN masa ${editingRow.monthLabel} berhasil diperbarui.`,
      });
      await loadYearSummary(selectedYear);
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Gagal menyimpan data pajak masa."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleExportCsv() {
    void exportTableToXlsx(
      `kalkulator-ppn-${summary.year}.xlsx`,
      [
        "ID",
        "Masa Pajak",
        "Jumlah Faktur",
        "DPP (11/12)",
        "PPN Keluaran",
        "PPN Sudah Cair",
        "PPN Belum Cair",
        "Pajak Masukan",
        "PPN Wajib Bayar",
        "Status",
        "NTPN",
        "Tanggal Bayar",
      ],
      summary.months.map((row) => [
        row.id,
        row.monthLabel,
        row.invoiceCount,
        row.omset,
        row.ppnKeluaranTotal,
        row.ppnSudahCair,
        row.ppnBelumCair,
        row.pajakMasukan,
        row.ppnWajibBayar,
        row.status,
        row.ntpn || "",
        row.paidDate || "",
      ])
    );
  }

  const previewPayable = editingRow
    ? editingRow.isHistoricalLocked
      ? editingRow.ppnWajibBayar
      : Math.max(0, editingRow.ppnKeluaranTotal - (pajakMasukanInput || 0))
    : 0;

  return (
    <div className="bg-white border border-line rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent-soft text-accent-strong flex items-center justify-center shrink-0">
            <ReceiptText className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm sm:text-base font-extrabold text-ink">
                Kalkulator Kewajiban PPN Bulanan &amp; Kode NTPN
              </h2>
              <InfoTip text="Perhitungan PPN murni per masa pajak berdasarkan tanggal Faktur Pajak / Invoice (invoiceDate), memisahkan PO Sudah Cair vs Belum Cair, dan menjaga bulan LUNAS historis tetap utuh." />
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              PPN Murni Wajib Bayar = PPN Keluaran Bulan Ini - Pajak Masukan.
              Pelunasan ke kas negara mendebit Akun 2400 (Hutang Pajak PPN).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 no-print">
          <div className="flex items-center gap-1.5 bg-canvas border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs">
            <Calendar className="w-3.5 h-3.5 text-ink-muted" />
            <select
              value={selectedYear}
              onChange={(e) => handleYearChange(Number(e.target.value))}
              className="bg-transparent font-bold text-ink focus:outline-hidden cursor-pointer"
              aria-label="Pilih tahun pajak"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  Tahun {y}
                </option>
              ))}
            </select>
          </div>

          <Button variant="unstyled"
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-canvas text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </Button>
        </div>
      </div>

      {banner && (
        <div
          role="alert"
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-canvas border border-line">
          <div className="text-[10px] font-bold uppercase text-ink-muted">
            Total DPP / Omset ({summary.year})
          </div>
          <div className="text-base font-mono font-extrabold text-ink mt-1">
            {formatIDR(summary.totals.omset)}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-accent-soft/70 border border-accent/30">
          <div className="text-[10px] font-bold uppercase text-blue-800">
            Total PPN Keluaran
          </div>
          <div className="text-base font-mono font-extrabold text-blue-950 mt-1">
            {formatIDR(summary.totals.ppnKeluaranTotal)}
          </div>
          <div className="text-[10px] text-accent-strong mt-0.5">
            Cair: {formatIDR(summary.totals.ppnSudahCair)} | Belum:{" "}
            {formatIDR(summary.totals.ppnBelumCair)}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
          <div className="text-[10px] font-bold uppercase text-emerald-800">
            Total Pajak Masukan
          </div>
          <div className="text-base font-mono font-extrabold text-emerald-900 mt-1">
            {formatIDR(summary.totals.pajakMasukan)}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
          <div className="text-[10px] font-bold uppercase text-amber-800">
            Total PPN Wajib Bayar
          </div>
          <div className="text-base font-mono font-extrabold text-amber-950 mt-1">
            {formatIDR(summary.totals.ppnWajibBayar)}
          </div>
          <div className="text-[10px] text-amber-800 mt-0.5">
            {summary.totals.paidCount} Lunas / {summary.totals.pendingCount}{" "}
            Belum Lunas
          </div>
        </div>
      </div>

      {/* Monthly Table */}
      <div className="overflow-x-auto border border-line rounded-xl">
        {loading ? (
          <div className="py-12 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Menghitung kewajiban PPN bulanan...</span>
          </div>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 uppercase font-bold text-[10px]">
                <th className="py-2.5 px-3 text-left">Masa Pajak</th>
                <th className="py-2.5 px-3 text-right">DPP (11/12)</th>
                <th className="py-2.5 px-3 text-right">PPN Keluaran</th>
                <th className="py-2.5 px-3 text-right">
                  Rincian (Cair / Belum)
                </th>
                <th className="py-2.5 px-3 text-right">Pajak Masukan</th>
                <th className="py-2.5 px-3 text-right">PPN Wajib Bayar</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-left">Tgl Setor &amp; NTPN</th>
                <th className="py-2.5 px-3 text-center no-print">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {summary.months.map((row) => (
                <tr key={row.id} className="hover:bg-canvas">
                  <td className="py-2.5 px-3 font-sans font-bold text-ink">
                    <div className="flex items-center gap-1.5">
                      <span>{row.monthLabel}</span>
                      {row.isHistoricalLocked && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-ink-muted text-[9px] font-semibold"
                          title="Masa pajak historis terkunci (LUNAS)"
                        >
                          <Lock className="w-2.5 h-2.5" />
                          <span>Historis</span>
                        </span>
                      )}
                    </div>
                    {row.invoiceCount > 0 && (
                      <div className="text-[10px] font-normal text-ink-muted">
                        {row.invoiceCount} Faktur / Invoice
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700">
                    {formatIDR(row.omset)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-ink">
                    {formatIDR(row.ppnKeluaranTotal)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[10px] font-sans">
                    {row.invoiceCount > 0 ? (
                      <div className="space-y-0.5">
                        <div className="text-emerald-700 font-semibold">
                          Cair:{" "}
                          <span className="font-mono">
                            {formatIDR(row.ppnSudahCair)}
                          </span>
                        </div>
                        <div className="text-amber-700 font-semibold">
                          Belum:{" "}
                          <span className="font-mono">
                            {formatIDR(row.ppnBelumCair)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <span className="text-ink-subtle">-</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right text-emerald-700 font-semibold">
                    {row.pajakMasukan > 0
                      ? `(${formatIDR(row.pajakMasukan)})`
                      : formatIDR(0)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-accent-strong">
                    {formatIDR(row.ppnWajibBayar)}
                  </td>
                  <td className="py-2.5 px-3 text-center font-sans">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        row.status === "LUNAS"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {row.status === "LUNAS" ? "LUNAS" : "PENDING"}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-ink">
                    {row.ntpn || row.paidDate ? (
                      <div>
                        <div className="text-[11px] font-bold">
                          {row.ntpn || "-"}
                        </div>
                        <div className="text-[10px] font-sans text-ink-muted">
                          {row.paidDate || "-"}
                          {row.paymentJournalId && (
                            <span className="ml-1 text-accent-strong font-mono">
                              ({row.paymentJournalId})
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-ink-subtle font-sans italic text-[11px]">
                        Belum disetor
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center no-print">
                    {canUpdateTax ? (
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => openEditModal(row)}
                        className="p-1.5 rounded-lg bg-accent-soft hover:bg-blue-100 text-accent-strong inline-flex items-center justify-center cursor-pointer"
                        title="Atur Pajak Masukan / Catat Setoran NTPN"
                        aria-label="Atur Pajak Masukan / Catat Setoran NTPN"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </Button>
                    ) : (
                      <span className="text-slate-300">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Edit Modal */}
      {editingRow && (
        <ModalShell
          title="Kalkulator PPN Masa & Setoran NTPN"
          subtitle={`Periode ${editingRow.monthLabel}`}
          size="md"
          onClose={() => setEditingRow(null)}
        >
          <form onSubmit={handleSaveTax} className="space-y-4 text-xs">
            {modalError && (
              <div
                role="alert"
                className="p-3 rounded-xl border bg-rose-50 border-rose-200 text-rose-800 font-semibold flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}
            <div className="bg-canvas rounded-2xl p-4 border border-line space-y-2">
              <div className="flex justify-between">
                <span className="text-ink-muted font-semibold">
                  DPP PPN (11/12):
                </span>
                <span className="font-mono font-bold text-ink">
                  {formatIDR(editingRow.omset)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted font-semibold">
                  PPN Keluaran (12%):
                </span>
                <span className="font-mono font-bold text-ink">
                  {formatIDR(editingRow.ppnKeluaranTotal)}
                </span>
              </div>
              {editingRow.invoiceCount > 0 && (
                <div className="flex justify-between text-[11px] pt-1 border-t border-line/70">
                  <span className="text-emerald-700 font-semibold">
                    PO Sudah Cair: {formatIDR(editingRow.ppnSudahCair)}
                  </span>
                  <span className="text-amber-700 font-semibold">
                    PO Belum Cair: {formatIDR(editingRow.ppnBelumCair)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-line">
                <span className="font-bold text-ink">
                  PPN Murni Wajib Bayar:
                </span>
                <span className="font-mono font-extrabold text-accent-strong">
                  {formatIDR(previewPayable)}
                </span>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Pajak Masukan (Pengurang PPN)
              </label>
              <CurrencyInput
                value={pajakMasukanInput}
                onChange={setPajakMasukanInput}
                placeholder="Rp 0"
                disabled={editingRow.isHistoricalLocked}
                className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-mono font-bold disabled:bg-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Status Masa Pajak
                </label>
                <select
                  value={statusInput}
                  onChange={(e) =>
                    setStatusInput(e.target.value as "PENDING" | "LUNAS")
                  }
                  className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-bold"
                >
                  <option value="PENDING">PENDING (Belum Lunas)</option>
                  <option value="LUNAS">LUNAS</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tanggal Setor / Bayar
                </label>
                <Input unstyled
                  type="date"
                  value={paidDateInput}
                  onChange={(e) => setPaidDateInput(e.target.value)}
                  className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Nomor Transaksi Penerimaan Negara (NTPN)
              </label>
              <Input unstyled
                type="text"
                value={ntpnInput}
                onChange={(e) => setNtpnInput(e.target.value.toUpperCase())}
                placeholder="Contoh: A463574IL2G4R4LI"
                className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-mono uppercase tracking-wider"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-accent-soft/70 border border-accent/30 space-y-2.5">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordPaymentJournal}
                  onChange={(e) => setRecordPaymentJournal(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 cursor-pointer"
                />
                <div>
                  <span className="font-bold text-blue-950 block">
                    Posting Jurnal Pelunasan PPN Otomatis (Anti Double-PPN)
                  </span>
                  <span className="text-[11px] text-blue-800 block mt-0.5">
                    Mencatat{" "}
                    <code>Debit 2400 (Hutang Pajak PPN) / Kredit Bank</code>{" "}
                    sebesar <b>{formatIDR(previewPayable)}</b> tanpa mendebit
                    akun 5180 dua kali.
                  </span>
                </div>
              </label>

              {recordPaymentJournal && (
                <div className="pl-6 space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-blue-900 mb-1">
                      Rekening Pembayar (Kredit)
                    </label>
                    <select
                      value={bankAccountInput}
                      onChange={(e) => setBankAccountInput(e.target.value)}
                      className="w-full h-9 px-3 border border-blue-300 rounded-lg bg-white font-semibold"
                    >
                      {bankAccounts.map((acc) => (
                        <option key={acc.code} value={acc.code}>
                          {acc.code} - {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {pajakMasukanInput > 0 && (
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={adjustPajakMasukanJournal}
                        onChange={(e) =>
                          setAdjustPajakMasukanJournal(e.target.checked)
                        }
                        className="mt-0.5 rounded border-slate-300 cursor-pointer"
                      />
                      <span className="text-[11px] text-blue-900">
                        Sesuaikan Kredit Pajak Masukan (
                        <code>Debit 2400 / Kredit 5180</code> sebesar{" "}
                        {formatIDR(pajakMasukanInput)})
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <Button variant="unstyled"
                type="button"
                onClick={() => setEditingRow(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-ink-muted font-bold hover:bg-canvas cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Data Pajak</span>
                )}
              </Button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
