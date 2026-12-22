"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Download,
  Eye,
  History,
  Loader2,
  Lock,
  RotateCcw,
  Search,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import ConfirmModal from "@/components/ui/ConfirmModal";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR } from "@/lib/accounting-math";
import { exportTableToXlsx } from "@/lib/export-excel";
import type { PeriodClosingDTO } from "@/services/accounting/period-service";

export interface PeriodClosingPanelProps {
  initialPeriods?: PeriodClosingDTO[];
  defaultYear?: number;
}

const MONTH_OPTIONS = [
  { value: 1, label: "Januari" },
  { value: 2, label: "Februari" },
  { value: 3, label: "Maret" },
  { value: 4, label: "April" },
  { value: 5, label: "Mei" },
  { value: 6, label: "Juni" },
  { value: 7, label: "Juli" },
  { value: 8, label: "Agustus" },
  { value: 9, label: "September" },
  { value: 10, label: "Oktober" },
  { value: 11, label: "November" },
  { value: 12, label: "Desember" },
] as const;

/**
 * Reusable Fiscal Period Closing & Historical Snapshot Panel backed by `/api/periods`
 * and `/api/periods/[id]/reopen`, ready to mount inside `/settings` (Task 18).
 */
export default function PeriodClosingPanel({
  initialPeriods,
  defaultYear,
}: PeriodClosingPanelProps) {
  const { hasPermission, companyConfig } = useUser();
  const canClose = hasPermission("periods.close");
  const canReopen = hasPermission("periods.reopen");

  const resolvedDefaultYear = defaultYear ?? companyConfig.periodYear ?? 2026;

  const [periods, setPeriods] = useState<PeriodClosingDTO[]>(
    initialPeriods ?? []
  );
  const [loading, setLoading] = useState(!initialPeriods);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [showCloseModal, setShowCloseModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [periodType, setPeriodType] = useState<"YEARLY" | "MONTHLY">("YEARLY");
  const [periodYear, setPeriodYear] = useState<number>(resolvedDefaultYear);
  const [periodMonth, setPeriodMonth] = useState<number>(12);
  const [transferRetained, setTransferRetained] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>("");
  const [closingSubmitting, setClosingSubmitting] = useState(false);

  const [selectedSnapshot, setSelectedSnapshot] =
    useState<PeriodClosingDTO | null>(null);
  const [snapshotSearch, setSnapshotSearch] = useState("");

  const [reopenTarget, setReopenTarget] = useState<PeriodClosingDTO | null>(
    null
  );
  const [reopening, setReopening] = useState(false);

  const fetchPeriods = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/periods", { cache: "no-store" });
      const json = (await res.json()) as {
        ok?: boolean;
        periods?: PeriodClosingDTO[];
        error?: string;
      };
      if (!res.ok || !json.ok || !json.periods) {
        throw new Error(json.error || "Gagal memuat riwayat tutup buku.");
      }
      setPeriods(json.periods);
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memuat riwayat tutup buku.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialPeriods) {
      void fetchPeriods();
    }
  }, [initialPeriods, fetchPeriods]);

  async function handleExecuteClosePeriod(e: React.FormEvent) {
    e.preventDefault();
    setClosingSubmitting(true);
    setModalError(null);
    setBanner(null);
    try {
      const res = await fetch("/api/periods", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          periodType,
          periodYear,
          periodMonth: periodType === "MONTHLY" ? periodMonth : null,
          transferRetainedEarnings: transferRetained,
          notes: notes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        period?: PeriodClosingDTO;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menutup buku periode.");
      }
      setShowCloseModal(false);
      setModalError(null);
      setNotes("");
      setBanner({
        type: "success",
        text: `Periode ${json.period?.periodLabel ?? ""} berhasil ditutup dan snapshot saldo telah dibekukan.`,
      });
      await fetchPeriods();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Gagal menutup buku periode."
      );
    } finally {
      setClosingSubmitting(false);
    }
  }

  async function handleConfirmReopen() {
    if (!reopenTarget) return;
    setReopening(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/periods/${encodeURIComponent(reopenTarget.id)}/reopen`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            notes: `Pembukaan kembali periode ${reopenTarget.periodLabel}`,
          }),
        }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal membuka kembali periode.");
      }
      setReopenTarget(null);
      setBanner({
        type: "success",
        text: `Periode ${reopenTarget.periodLabel} berhasil dibuka kembali (REOPENED).`,
      });
      await fetchPeriods();
    } catch (err: unknown) {
      setReopenTarget(null);
      setBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal membuka kembali periode.",
      });
    } finally {
      setReopening(false);
    }
  }

  function handleExportSnapshot(snapshot: PeriodClosingDTO) {
    void exportTableToXlsx(
      `snapshot-${snapshot.id.toLowerCase()}.xlsx`,
      ["Kode Akun", "Nama Akun", "Kategori", "Saldo Normal", "Saldo Beku"],
      snapshot.accountSnapshots.map((a) => [
        a.accountCode,
        a.accountName,
        a.category,
        a.normalBalance,
        a.balance,
      ])
    );
  }

  const closedCount = periods.filter((p) => p.status === "CLOSED").length;

  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className="p-5 rounded-2xl bg-slate-900 text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-white/10 text-emerald-400">
              <Archive className="w-5 h-5" />
            </span>
            <h2 className="text-base font-extrabold">
              Tutup Buku Periode &amp; Arsip Historis
            </h2>
          </div>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Mengunci mutasi jurnal pada periode yang ditutup (CLOSED),
            membekukan snapshot Neraca &amp; Laba Rugi, serta memindahkan Laba
            Bersih ke Akun 3300 Laba Ditahan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canClose && (
            <Button variant="unstyled"
              type="button"
              onClick={() => {
                setPeriodType("YEARLY");
                setTransferRetained(true);
                setModalError(null);
                setShowCloseModal(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>Lakukan Tutup Buku</span>
            </Button>
          )}
        </div>
      </div>

      {banner && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-xl bg-white border border-line">
          <div className="text-[10px] font-bold uppercase text-ink-subtle">
            Total Arsip Tutup Buku
          </div>
          <div className="text-xl font-extrabold text-ink mt-1">
            {periods.length} Periode
          </div>
        </div>
        <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
          <div className="text-[10px] font-bold uppercase text-emerald-700">
            Periode Terkunci (CLOSED)
          </div>
          <div className="text-xl font-extrabold text-emerald-900 mt-1">
            {closedCount} Periode
          </div>
        </div>
        <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200">
          <div className="text-[10px] font-bold uppercase text-amber-700">
            Dibuka Kembali (REOPENED)
          </div>
          <div className="text-xl font-extrabold text-amber-900 mt-1">
            {periods.length - closedCount} Periode
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-line rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm text-ink">
              Riwayat Penutupan Buku
            </h3>
            <p className="text-xs text-ink-subtle">
              Snapshot saldo akun tersimpan permanen per periode penutupan.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memuat arsip tutup buku...</span>
          </div>
        ) : periods.length === 0 ? (
          <div className="py-12 text-center text-xs text-ink-subtle space-y-2">
            <Archive className="w-8 h-8 text-slate-300 mx-auto" />
            <p>Belum ada arsip tutup buku periode.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] border-b border-line">
                <tr>
                  <th className="py-3 px-4">Periode</th>
                  <th className="py-3 px-3">Tanggal Tutup</th>
                  <th className="py-3 px-3">Pelaksana</th>
                  <th className="py-3 px-3 text-right">Pendapatan</th>
                  <th className="py-3 px-3 text-right">Laba Bersih</th>
                  <th className="py-3 px-3 text-right">Total Aset</th>
                  <th className="py-3 px-3 text-center">Jurnal Penutup</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periods.map((c) => (
                  <tr key={c.id} className="hover:bg-canvas">
                    <td className="py-3 px-4">
                      <div className="font-bold text-ink flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                            c.periodType === "YEARLY"
                              ? "bg-blue-100 text-blue-800"
                              : "bg-purple-100 text-purple-800"
                          }`}
                        >
                          {c.periodType === "YEARLY" ? "TAHUNAN" : "BULANAN"}
                        </span>
                        <span>{c.periodLabel}</span>
                      </div>
                      {c.notes && (
                        <div className="text-[11px] text-ink-subtle italic mt-0.5">
                          {c.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-ink-muted whitespace-nowrap">
                      {c.closedAt.slice(0, 10)}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700 whitespace-nowrap">
                      {c.closedByName || c.closedBy}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-ink whitespace-nowrap">
                      {formatIDR(c.totalRevenue)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-extrabold text-emerald-700 whitespace-nowrap">
                      {formatIDR(c.netProfit)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-ink whitespace-nowrap">
                      {formatIDR(c.totalAssets)}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-[11px]">
                      {c.journalTxId || "-"}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {c.status === "CLOSED" ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>CLOSED</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px] inline-flex items-center gap-1">
                          <RotateCcw className="w-3 h-3" />
                          <span>REOPENED</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => {
                            setSnapshotSearch("");
                            setSelectedSnapshot(c);
                          }}
                          className="p-1.5 rounded-lg bg-accent-soft text-accent-strong hover:bg-blue-100 cursor-pointer"
                          title="Lihat Snapshot Saldo"
                          aria-label="Lihat Snapshot Saldo"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => handleExportSnapshot(c)}
                          className="p-1.5 rounded-lg bg-slate-100 text-ink-muted hover:bg-slate-200 cursor-pointer"
                          title="Unduh CSV Snapshot"
                          aria-label="Unduh CSV Snapshot"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </Button>
                        {c.status === "CLOSED" && canReopen && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => setReopenTarget(c)}
                            className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                            title="Buka Kembali Periode"
                            aria-label="Buka Kembali Periode"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Close Period Modal */}
      {showCloseModal && (
        <ModalShell
          title="Tutup Buku Periode Akuntansi"
          subtitle="Membekukan snapshot saldo dan mengunci transaksi pada periode terpilih"
          size="md"
          onClose={() => setShowCloseModal(false)}
        >
          <form onSubmit={handleExecuteClosePeriod} className="space-y-4 text-xs">
            {modalError && (
              <div
                role="alert"
                className="p-3 rounded-xl border bg-rose-50 border-rose-200 text-rose-800 font-semibold flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Jenis Tutup Buku
                </label>
                <select
                  value={periodType}
                  onChange={(e) => {
                    const nextType = e.target.value as "YEARLY" | "MONTHLY";
                    setPeriodType(nextType);
                    setTransferRetained(nextType === "YEARLY");
                  }}
                  className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-bold"
                >
                  <option value="YEARLY">Tahunan (YEARLY)</option>
                  <option value="MONTHLY">Bulanan (MONTHLY)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tahun Buku
                </label>
                <Input unstyled
                  type="number"
                  required
                  min={2000}
                  max={2100}
                  value={periodYear}
                  onChange={(e) => setPeriodYear(Number(e.target.value))}
                  className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-mono font-bold"
                />
              </div>
            </div>

            {periodType === "MONTHLY" && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Bulan Periode
                </label>
                <select
                  value={periodMonth}
                  onChange={(e) => setPeriodMonth(Number(e.target.value))}
                  className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-semibold"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={transferRetained}
                  onChange={(e) => setTransferRetained(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 cursor-pointer"
                />
                <div>
                  <span className="font-bold text-emerald-950 block">
                    Pindahkan Laba Bersih ke Akun 3300 (Laba Ditahan)
                  </span>
                  <span className="text-[11px] text-emerald-800 block mt-0.5">
                    Memposting jurnal penutup otomatis antara akun 3400 (Laba
                    Berjalan) dan 3300 (Laba Ditahan).
                  </span>
                </div>
              </label>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Catatan Penutupan Buku (Opsional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Tutup buku bulanan setelah rekonsiliasi bank"
                className="w-full p-3 border border-slate-300 rounded-xl bg-white"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <Button variant="unstyled"
                type="button"
                onClick={() => setShowCloseModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-ink-muted font-bold hover:bg-canvas cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                disabled={closingSubmitting}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {closingSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Konfirmasi Tutup Buku</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Snapshot Detail Modal */}
      {selectedSnapshot && (
        <ModalShell
          title={selectedSnapshot.periodLabel}
          subtitle={`Snapshot saldo akun per ${selectedSnapshot.closedAt.slice(0, 10)} (${selectedSnapshot.id})`}
          size="xl"
          onClose={() => setSelectedSnapshot(null)}
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
              <div className="p-2.5 rounded-xl bg-canvas border border-line">
                <div className="text-[10px] text-ink-subtle uppercase font-bold">
                  Pendapatan
                </div>
                <div className="font-mono font-bold text-ink mt-1">
                  {formatIDR(selectedSnapshot.totalRevenue)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-canvas border border-line">
                <div className="text-[10px] text-ink-subtle uppercase font-bold">
                  HPP
                </div>
                <div className="font-mono font-bold text-ink mt-1">
                  {formatIDR(selectedSnapshot.totalHpp)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-canvas border border-line">
                <div className="text-[10px] text-ink-subtle uppercase font-bold">
                  OPEX
                </div>
                <div className="font-mono font-bold text-ink mt-1">
                  {formatIDR(selectedSnapshot.totalOpex)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-[10px] text-emerald-700 uppercase font-bold">
                  Laba Bersih
                </div>
                <div className="font-mono font-extrabold text-emerald-800 mt-1">
                  {formatIDR(selectedSnapshot.netProfit)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-accent-soft border border-accent/30">
                <div className="text-[10px] text-accent-strong uppercase font-bold">
                  Total Aset
                </div>
                <div className="font-mono font-bold text-blue-800 mt-1">
                  {formatIDR(selectedSnapshot.totalAssets)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-accent-soft border border-accent/30">
                <div className="text-[10px] text-accent-strong uppercase font-bold">
                  Total Ekuitas
                </div>
                <div className="font-mono font-bold text-indigo-800 mt-1">
                  {formatIDR(selectedSnapshot.totalEquity)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="font-bold text-ink flex items-center gap-1.5">
                <History className="w-4 h-4 text-accent-strong" />
                <span>
                  Saldo Akun Beku ({selectedSnapshot.accountSnapshots.length}{" "}
                  Akun)
                </span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-2" />
                <Input unstyled
                  type="text"
                  value={snapshotSearch}
                  onChange={(e) => setSnapshotSearch(e.target.value)}
                  placeholder="Cari kode/nama akun..."
                  className="pl-8 pr-3 py-1 text-xs border border-slate-300 rounded-lg w-52"
                />
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto border border-line rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold text-[10px] uppercase sticky top-0 border-b border-line">
                  <tr>
                    <th className="py-2 px-3">Kode</th>
                    <th className="py-2 px-3">Nama Akun</th>
                    <th className="py-2 px-3">Kategori</th>
                    <th className="py-2 px-3 text-right">Saldo Beku</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedSnapshot.accountSnapshots
                    .filter((a) => {
                      if (!snapshotSearch.trim()) return true;
                      const q = snapshotSearch.toLowerCase();
                      return (
                        a.accountCode.toLowerCase().includes(q) ||
                        a.accountName.toLowerCase().includes(q) ||
                        a.category.toLowerCase().includes(q)
                      );
                    })
                    .map((a) => (
                      <tr key={a.accountCode} className="hover:bg-canvas">
                        <td className="py-2 px-3 font-mono font-bold text-accent-strong">
                          {a.accountCode}
                        </td>
                        <td className="py-2 px-3 font-semibold text-ink">
                          {a.accountName}
                        </td>
                        <td className="py-2 px-3 text-ink-muted text-[11px]">
                          {a.category}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-ink">
                          {formatIDR(a.balance)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Reopen Confirmation */}
      {reopenTarget && (
        <ConfirmModal
          isOpen={true}
          title="Buka Kembali Periode Tutup Buku"
          message={`Membuka kembali periode "${reopenTarget.periodLabel}" akan mencabut kunci transaksi jurnal pada periode tersebut${
            reopenTarget.journalTxId
              ? ` dan menghapus jurnal penutup ${reopenTarget.journalTxId}`
              : ""
          }. Lanjutkan?`}
          variant="warning"
          confirmLabel="Ya, Buka Kembali"
          cancelLabel="Batal"
          loading={reopening}
          onConfirm={handleConfirmReopen}
          onCancel={() => setReopenTarget(null)}
        />
      )}
    </div>
  );
}
