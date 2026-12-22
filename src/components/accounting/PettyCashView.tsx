"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Loader2,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
  Upload,
  Wallet,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import AttachmentDropzone from "@/components/ui/AttachmentDropzone";
import ConfirmModal from "@/components/ui/ConfirmModal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { InfoTip } from "@/components/ui/InfoTip";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { exportTableToXlsx } from "@/lib/export-excel";
import type { AccountDTO } from "@/services/accounting/coa-service";
import type {
  ListPettyCashResult,
  PettyCashExpenseDTO,
} from "@/services/accounting/petty-cash-service";

export interface PettyCashViewProps {
  initialData: ListPettyCashResult;
  accounts: AccountDTO[];
}

function formatMonthLabel(ym: string): string {
  if (ym === "ALL") return "Semua Periode";
  const [y, m] = ym.split("-");
  const monthNames = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const idx = Number.parseInt(m ?? "", 10) - 1;
  return `${monthNames[idx] ?? m} ${y}`;
}

/**
 * Petty Cash workspace backed by `/api/petty-cash` with live account `1111` balance summary,
 * atomic journal posting (`Debit <expenseAccount> / Kredit 1111`), safe receipt previews,
 * and RBAC-gated creation and deletion.
 */
export default function PettyCashView({
  initialData,
  accounts,
}: PettyCashViewProps) {
  const { user, hasPermission, refreshNavBadges } = useUser();
  const canCreate = hasPermission("petty_cash.create");
  const canDelete = hasPermission("petty_cash.delete");
  const canRequestTopup = hasPermission("approvals.create");

  const [data, setData] = useState<ListPettyCashResult>(initialData);
  const [activeTab, setActiveTab] = useState<"EXPENSES" | "TOPUPS">("EXPENSES");
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [topupAmount, setTopupAmount] = useState<number>(0);
  const [topupNotes, setTopupNotes] = useState("");
  const [topupBank, setTopupBank] = useState(user.bankName || "");
  const [topupAcc, setTopupAcc] = useState(user.accountNumber || "");
  const [topupHolder, setTopupHolder] = useState(
    user.accountHolder || user.name || ""
  );
  const [topupError, setTopupError] = useState<string | null>(null);
  const [submittingTopup, setSubmittingTopup] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [searchInput, setSearchInput] = useState<string>("");

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formDate, setFormDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [formAccount, setFormAccount] = useState("5150");
  const [formAmount, setFormAmount] = useState<number>(0);
  const [formDesc, setFormDesc] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formReceiptUrl, setFormReceiptUrl] = useState("");
  const [formReceiptName, setFormReceiptName] = useState("");

  const [previewDoc, setPreviewDoc] = useState<{
    url: string;
    name: string;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<PettyCashExpenseDTO | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const expenseAccounts = useMemo(() => {
    return accounts
      .filter(
        (a) =>
          !a.isHeader &&
          a.code !== "1111" &&
          a.code !== "5170" &&
          (a.code.startsWith("5") ||
            a.category === "BEBAN_OPERASIONAL" ||
            a.category === "BEBAN_PROJECT")
      )
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [accounts]);

  const fetchPettyCash = useCallback(
    async (month: string, search: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (month && month !== "ALL") params.set("month", month);
        if (search.trim()) params.set("search", search.trim());
        const res = await fetch(`/api/petty-cash?${params.toString()}`, {
          cache: "no-store",
        });
        const json = (await res.json()) as ListPettyCashResult & {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || !json.ok) {
          throw new Error(json.error || "Gagal memuat data kas kecil.");
        }
        setData({
          items: json.items,
          topups: json.topups ?? [],
          monthlyCarryOver: json.monthlyCarryOver ?? {},
          summary: json.summary,
          availableMonths: json.availableMonths,
        });
      } catch (err: unknown) {
        setBanner({
          type: "error",
          text:
            err instanceof Error
              ? err.message
              : "Gagal memuat data kas kecil.",
        });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  function handleMonthChange(nextMonth: string) {
    setSelectedMonth(nextMonth);
    void fetchPettyCash(nextMonth, searchInput);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    void fetchPettyCash(selectedMonth, searchInput);
  }

  function openCreateModal() {
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormAccount(expenseAccounts[0]?.code ?? "5150");
    setFormAmount(0);
    setFormDesc("");
    setFormNotes("");
    setFormReceiptUrl("");
    setFormReceiptName("");
    setModalError(null);
    setShowCreateModal(true);
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formDesc.trim()) {
      setModalError("Deskripsi pengeluaran kas kecil wajib diisi.");
      return;
    }
    if (!Number.isFinite(formAmount) || formAmount <= 0) {
      setModalError("Nominal pengeluaran harus lebih besar dari Rp 0.");
      return;
    }

    setSubmitting(true);
    setModalError(null);
    setBanner(null);
    try {
      const res = await fetch("/api/petty-cash", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: formDate,
          description: formDesc.trim(),
          expenseAccount: formAccount,
          amount: formAmount,
          receiptUrl: formReceiptUrl || null,
          receiptName: formReceiptName || null,
          notes: formNotes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        expense?: PettyCashExpenseDTO;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menyimpan pengeluaran kas kecil.");
      }
      setShowCreateModal(false);
      setModalError(null);
      setBanner({
        type: "success",
        text: `Pengeluaran kas kecil berhasil dicatat (${json.expense?.id ?? ""}) dan direklasifikasi otomatis ke Kredit 5170.`,
      });
      await fetchPettyCash(selectedMonth, searchInput);
    } catch (err: unknown) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan pengeluaran kas kecil."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/petty-cash/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menghapus pengeluaran kas kecil.");
      }
      setDeleteTarget(null);
      setBanner({
        type: "success",
        text: "Pengeluaran kas kecil dan jurnal terkait berhasil dihapus.",
      });
      await fetchPettyCash(selectedMonth, searchInput);
    } catch (err: unknown) {
      setDeleteTarget(null);
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menghapus pengeluaran kas kecil.",
      });
    } finally {
      setDeleting(false);
    }
  }

  function handleExportExcel() {
    void exportTableToXlsx(
      `kas-kecil-${selectedMonth.toLowerCase()}.xlsx`,
      [
        "ID",
        "Tanggal",
        "Deskripsi",
        "Kode Akun Beban",
        "Nama Akun Beban",
        "Nominal",
        "Jurnal Terkait",
        "Diinput Oleh",
        "Catatan",
      ],
      data.items.map((item) => [
        item.id,
        item.date,
        item.description,
        item.expenseAccount,
        item.expenseAccountName,
        item.amount,
        item.journalTxId || "-",
        item.createdByName || item.createdBy,
        item.notes || "",
      ])
    );
  }

  const { summary } = data;
  const activePeriodStats = useMemo(() => {
    if (selectedMonth !== "ALL" && data.monthlyCarryOver?.[selectedMonth]) {
      return data.monthlyCarryOver[selectedMonth];
    }
    return {
      month: "ALL",
      carryOver: 0,
      totalTopup: summary.totalTopups ?? 0,
      totalExpense: summary.totalExpenses ?? 0,
      endingBalance: summary.currentCarryOverBalance ?? 0,
    };
  }, [selectedMonth, data.monthlyCarryOver, summary]);

  const filteredTopups = useMemo(() => {
    const list = data.topups ?? [];
    if (selectedMonth === "ALL") return list;
    return list.filter((t) => t.date.slice(0, 7) === selectedMonth);
  }, [data.topups, selectedMonth]);

  async function handleSubmitTopup(e: React.FormEvent) {
    e.preventDefault();
    if (topupAmount <= 0) {
      setTopupError("Nominal pengajuan uang muka harus lebih besar dari Rp 0.");
      return;
    }
    setTopupError(null);
    setSubmittingTopup(true);
    try {
      const periodLabel = formatMonthLabel(selectedMonth);
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: `Uang Muka Kas Kecil - ${periodLabel}`,
          description:
            topupNotes.trim() ||
            `Pengajuan uang muka kas kecil periode ${periodLabel}`,
          category: "KAS_KECIL",
          amount: topupAmount,
          debitAccount: "5170",
          creditAccount: "1112",
          targetBankName: topupBank.trim() || undefined,
          targetAccountNumber: topupAcc.trim() || undefined,
          targetAccountHolder: topupHolder.trim() || undefined,
          date: new Date().toISOString().slice(0, 10),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setTopupError(json.error || "Gagal membuat pengajuan uang muka kas kecil.");
        return;
      }
      setShowTopupModal(false);
      setTopupAmount(0);
      setTopupNotes("");
      setBanner({
        type: "success",
        text: "Pengajuan uang muka kas kecil berhasil dikirim ke antrean Menu Pengajuan untuk disetujui.",
      });
      void refreshNavBadges();
    } catch {
      setTopupError("Terjadi kesalahan jaringan saat mengirim pengajuan.");
    } finally {
      setSubmittingTopup(false);
    }
  }

  return (
    <div className="space-y-5 pb-12">
      {/* Header Bar */}
      <div className="bg-white border border-line rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent-strong flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-base sm:text-lg font-extrabold text-ink">
                Kas Kecil (Petty Cash)
              </h1>
              <InfoTip text="Top-Up Kas Kecil dicatat melalui Pengajuan (Debit 5170 / Kredit Bank). Pengeluaran nota mereklasifikasi Debit Akun Beban Riil (5150/5160/dll) / Kredit 5170 agar beban tidak terpotong dua kali." />
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              Kontrol uang muka kas kecil (Carry-Over Bulanan) dan realisasi
              nota operasional harian.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <div className="flex items-center gap-1.5 bg-canvas border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs">
            <Calendar className="w-3.5 h-3.5 text-ink-muted" />
            <select
              value={selectedMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="bg-transparent font-bold text-ink focus:outline-hidden cursor-pointer"
              aria-label="Filter bulan kas kecil"
            >
              <option value="ALL">Semua Periode</option>
              {data.availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>

          <Button variant="unstyled"
            type="button"
            onClick={handleExportExcel}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-canvas text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-canvas text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak</span>
          </Button>

          {canRequestTopup && (
            <Button variant="unstyled"
              type="button"
              onClick={() => {
                setTopupError(null);
                setShowTopupModal(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Ajukan Top-Up Kas Kecil</span>
            </Button>
          )}

          {canCreate && (
            <Button variant="unstyled"
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Catat Pengeluaran Nota</span>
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

      {/* 4 Carry-Over KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-line shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
              Saldo Awal (Carry-Over)
            </span>
            <Calendar className="w-4 h-4 text-ink-muted" />
          </div>
          <div className="mt-2 text-xl font-mono font-extrabold text-ink">
            {formatIDR(activePeriodStats.carryOver)}
          </div>
          <div className="mt-1 text-[11px] text-ink-muted">
            Sisa bulan sebelumnya ({formatMonthLabel(selectedMonth)})
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-line shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
              Top-Up Uang Muka Disetujui
            </span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-xl font-mono font-extrabold text-emerald-700">
            {formatIDR(activePeriodStats.totalTopup)}
          </div>
          <div className="mt-1 text-[11px] text-ink-muted">
            {filteredTopups.length} pencairan kas kecil
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-line shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
              Realisasi Pengeluaran Nota
            </span>
            <Receipt className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-xl font-mono font-extrabold text-ink">
            {formatIDR(activePeriodStats.totalExpense)}
          </div>
          <div className="mt-1 text-[11px] text-ink-muted">
            {summary.expenseCount} nota pada {formatMonthLabel(selectedMonth)}
          </div>
        </div>

        <div
          className={`p-4 rounded-2xl border shadow-xs ${
            activePeriodStats.endingBalance < 0
              ? "bg-rose-50/80 border-rose-200 text-rose-950"
              : "bg-emerald-50/70 border-emerald-200 text-emerald-950"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
              Sisa Saldo Kas Kecil
            </span>
            <FileText className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-2 text-xl font-mono font-extrabold tracking-tight">
            {formatIDR(activePeriodStats.endingBalance)}
          </div>
          <div className="mt-1 text-[11px] text-ink-muted flex items-center gap-1">
            {activePeriodStats.endingBalance < 0 ? (
              <span className="text-rose-700 font-bold inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Saldo minus — ajukan top-up kas</span>
              </span>
            ) : (
              <span>Carry-Over + Top-Up - Pengeluaran</span>
            )}
          </div>
        </div>
      </div>

      {/* Sub-Tabs: Pengeluaran Nota vs Riwayat Top-Up */}
      <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit no-print">
        <Button variant="unstyled"
          type="button"
          onClick={() => setActiveTab("EXPENSES")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
            activeTab === "EXPENSES"
              ? "bg-white text-ink shadow-2xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          Pengeluaran Nota ({data.items.length})
        </Button>
        <Button variant="unstyled"
          type="button"
          onClick={() => setActiveTab("TOPUPS")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
            activeTab === "TOPUPS"
              ? "bg-white text-ink shadow-2xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          Riwayat Top-Up Uang Muka ({filteredTopups.length})
        </Button>
      </div>

      {activeTab === "TOPUPS" && (
        <div className="bg-white border border-line rounded-2xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-bold text-ink">
              Riwayat Pencairan Uang Muka Kas Kecil ({formatMonthLabel(selectedMonth)})
            </span>
            <span className="text-xs font-mono font-bold text-emerald-700">
              Total: {formatIDR(filteredTopups.reduce((s, t) => s + t.amount, 0))}
            </span>
          </div>
          {filteredTopups.length === 0 ? (
            <div className="py-12 text-center text-xs text-ink-muted">
              Belum ada pencairan Top-Up Kas Kecil yang disetujui pada periode ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-canvas border-b border-line text-[10px] font-bold uppercase text-ink-muted">
                  <tr>
                    <th className="py-2.5 px-3">Tanggal</th>
                    <th className="py-2.5 px-3">Kode</th>
                    <th className="py-2.5 px-3">Judul &amp; Keterangan</th>
                    <th className="py-2.5 px-3">Jurnal</th>
                    <th className="py-2.5 px-3 text-right">Nominal Top-Up</th>
                    <th className="py-2.5 px-3 text-center">Bukti</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTopups.map((t) => (
                    <tr key={t.id} className="hover:bg-canvas/70">
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        {t.date}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                        {t.id}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-ink">{t.title}</div>
                        {t.description && (
                          <div className="text-[11px] text-ink-muted">{t.description}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted">
                        D:{t.debitAccount} / K:{t.creditAccount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                        {formatIDR(t.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {t.transferProofUrl &&
                        isSafeAssetUrl(t.transferProofUrl, { allowPdfDataUri: true }) ? (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                url: t.transferProofUrl!,
                                name: t.transferProofName || `${t.id}.pdf`,
                              })
                            }
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-accent-strong cursor-pointer"
                            title="Lihat bukti transfer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                        ) : (
                          <span className="text-ink-subtle">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Table Container */}
      {activeTab === "EXPENSES" && (
      <div className="bg-white border border-line rounded-2xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-ink">
              Mutasi Pengeluaran Kas Kecil ({data.items.length})
            </h2>
            <p className="text-xs text-ink-subtle">
              Tertaut otomatis ke Buku Jurnal Umum (Kredit 1111)
            </p>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-2 no-print"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
              <Input unstyled
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari deskripsi / akun..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white w-52 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <Button variant="unstyled"
              type="submit"
              disabled={loading}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              {loading ? "..." : "Cari"}
            </Button>
          </form>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memuat mutasi kas kecil...</span>
          </div>
        ) : data.items.length === 0 ? (
          <div className="py-12 text-center text-xs text-ink-subtle space-y-2">
            <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
            <p>Belum ada pengeluaran kas kecil pada filter terpilih.</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {data.items.map((exp) => {
                const safeReceipt =
                  exp.receiptUrl &&
                  isSafeAssetUrl(exp.receiptUrl, { allowPdfDataUri: true })
                    ? exp.receiptUrl
                    : null;

                return (
                  <div key={exp.id} className="p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-ink-muted font-semibold">
                        {exp.date}
                      </span>
                      <span className="font-mono font-extrabold text-sm text-ink">
                        {formatIDR(exp.amount)}
                      </span>
                    </div>
                    <div className="font-bold text-ink">
                      {exp.description}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                        {exp.expenseAccount}
                      </span>
                      <span className="text-[11px] text-ink-muted truncate">
                        {exp.expenseAccountName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-50">
                      <span className="text-[10px] text-ink-subtle">
                        {exp.createdByName}
                      </span>
                      <div className="flex items-center gap-2">
                        {safeReceipt && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                url: safeReceipt,
                                name: exp.receiptName || `Nota-${exp.id}`,
                              })
                            }
                            className="px-2 py-1 rounded bg-accent-soft text-accent-strong text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Nota</span>
                          </Button>
                        )}
                        {canDelete && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => setDeleteTarget(exp)}
                            aria-label="Hapus pengeluaran"
                            className="p-1 text-ink-subtle hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-canvas border-b border-line text-ink-muted font-bold text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Tanggal</th>
                    <th className="py-2.5 px-3">Deskripsi / Keperluan</th>
                    <th className="py-2.5 px-3">Akun Beban (Debit)</th>
                    <th className="py-2.5 px-3 text-right">Nominal</th>
                    <th className="py-2.5 px-3">ID Jurnal</th>
                    <th className="py-2.5 px-3 text-center">Nota</th>
                    <th className="py-2.5 px-3">Diinput Oleh</th>
                    <th className="py-2.5 px-3 text-center no-print">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((exp) => {
                    const safeReceipt =
                      exp.receiptUrl &&
                      isSafeAssetUrl(exp.receiptUrl, { allowPdfDataUri: true })
                        ? exp.receiptUrl
                        : null;

                    return (
                      <tr key={exp.id} className="hover:bg-canvas/70">
                        <td className="py-2.5 px-3 font-mono text-ink-muted whitespace-nowrap">
                          {exp.date}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-ink">
                            {exp.description}
                          </div>
                          {exp.notes && (
                            <div className="text-[10px] text-ink-subtle italic">
                              {exp.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                            {exp.expenseAccount}
                          </span>
                          <span className="ml-1.5 text-slate-700 text-[11px]">
                            {exp.expenseAccountName}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-extrabold text-ink whitespace-nowrap">
                          {formatIDR(exp.amount)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-accent-strong whitespace-nowrap">
                          {exp.journalTxId || "-"}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {safeReceipt ? (
                            <Button variant="unstyled"
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  url: safeReceipt,
                                  name: exp.receiptName || `Nota-${exp.id}`,
                                })
                              }
                              className="p-1.5 rounded-lg bg-accent-soft border border-accent/30 text-accent-strong inline-flex items-center justify-center cursor-pointer hover:bg-blue-100"
                              title="Lihat bukti nota"
                              aria-label="Lihat bukti nota"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                          ) : (
                            <span className="text-[10px] text-slate-300 italic">
                              -
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-ink-muted text-[11px] whitespace-nowrap">
                          {exp.createdByName || exp.createdBy}
                        </td>
                        <td className="py-2.5 px-3 text-center no-print whitespace-nowrap">
                          {canDelete ? (
                            <Button variant="unstyled"
                              type="button"
                              onClick={() => setDeleteTarget(exp)}
                              className="p-1.5 rounded-lg text-ink-subtle hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Hapus pengeluaran kas kecil"
                              aria-label="Hapus pengeluaran kas kecil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          ) : (
                            <span className="text-[10px] text-slate-300">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      )}

      {/* Create Expense Modal */}
      {showCreateModal && (
        <ModalShell
          title="Catat Pengeluaran Kas Kecil"
          subtitle="Otomatis mencatat jurnal reklasifikasi Debit Akun Beban / Kredit 5170"
          size="md"
          onClose={() => setShowCreateModal(false)}
        >
          <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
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
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Tanggal Nota
                </label>
                <Input unstyled
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Nominal Pengeluaran (Rp)
                </label>
                <CurrencyInput
                  value={formAmount}
                  onChange={setFormAmount}
                  placeholder="Rp 0"
                  required
                  className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-mono font-bold text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Akun Beban (Debit)
              </label>
              <select
                value={formAccount}
                onChange={(e) => setFormAccount(e.target.value)}
                className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-semibold text-ink"
              >
                {expenseAccounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} - {acc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Deskripsi / Keperluan Belanja
              </label>
              <Input unstyled
                type="text"
                required
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                placeholder="Contoh: Beli kertas A4 2 rim dan konsumsi rapat"
                className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Catatan Tambahan (Opsional)
              </label>
              <Input unstyled
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Nama toko / vendor / keterangan tambahan"
                className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white"
              />
            </div>

            <AttachmentDropzone
              label="Lampiran Foto / PDF Nota (Opsional, Bisa Ctrl+V)"
              category="PETTY_CASH"
              valueUrl={formReceiptUrl}
              valueName={formReceiptName}
              onChange={(url, name) => {
                setFormReceiptUrl(url);
                setFormReceiptName(name);
              }}
              onError={setModalError}
              compact
              listenWindowPaste={showCreateModal}
            />

            <div className="pt-2 flex items-center justify-end gap-2">
              <Button variant="unstyled"
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-canvas cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Pengeluaran</span>
                )}
              </Button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Safe Receipt Preview Modal */}
      {previewDoc &&
        isSafeAssetUrl(previewDoc.url, { allowPdfDataUri: true }) && (
          <ModalShell
            title={`Pratinjau Nota: ${previewDoc.name}`}
            size="lg"
            onClose={() => setPreviewDoc(null)}
          >
            <div className="flex flex-col items-center justify-center min-h-[300px]">
              {previewDoc.url.startsWith("data:application/pdf") ||
              previewDoc.url.toLowerCase().endsWith(".pdf") ? (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.name}
                  className="w-full h-[65vh] rounded-xl border border-line"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewDoc.url}
                  alt={previewDoc.name}
                  className="max-h-[65vh] w-auto rounded-xl border border-line object-contain"
                />
              )}
            </div>
          </ModalShell>
        )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <ConfirmModal
          isOpen={true}
          title="Hapus Pengeluaran Kas Kecil"
          message={`Hapus pengeluaran "${deleteTarget.description}" (${formatIDR(deleteTarget.amount)})? Jurnal terkait (${deleteTarget.journalTxId || "-"}) akan ikut dihapus.`}
          variant="danger"
          confirmLabel="Hapus"
          cancelLabel="Batal"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {/* Top-Up Request Modal */}
      {showTopupModal && (
        <ModalShell
          title="Ajukan Uang Muka / Top-Up Kas Kecil"
          subtitle="Pengajuan akan masuk ke antrean Menu Pengajuan (Debit 5170 / Kredit Bank)"
          size="md"
          onClose={() => {
            if (!submittingTopup) setShowTopupModal(false);
          }}
        >
          <form onSubmit={handleSubmitTopup} className="space-y-4">
            {topupError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{topupError}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nominal Uang Muka Kas Kecil (Rp) *
              </label>
              <CurrencyInput
                value={topupAmount}
                onChange={setTopupAmount}
                className="w-full px-3 py-2 text-sm font-mono font-bold border border-slate-300 rounded-xl bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Keterangan / Keperluan
              </label>
              <textarea
                rows={2}
                value={topupNotes}
                onChange={(e) => setTopupNotes(e.target.value)}
                placeholder="Contoh: Pengisian kas operasional mingguan kantor"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Bank Tujuan
                </label>
                <Input unstyled
                  type="text"
                  value={topupBank}
                  onChange={(e) => setTopupBank(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  No. Rekening
                </label>
                <Input unstyled
                  type="text"
                  value={topupAcc}
                  onChange={(e) => setTopupAcc(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Atas Nama
                </label>
                <Input unstyled
                  type="text"
                  value={topupHolder}
                  onChange={(e) => setTopupHolder(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button variant="unstyled"
                type="button"
                disabled={submittingTopup}
                onClick={() => setShowTopupModal(false)}
                className="px-4 py-2 text-xs font-bold text-ink-muted hover:bg-slate-100 rounded-xl border border-line cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                disabled={submittingTopup}
                className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {submittingTopup && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Kirim Pengajuan Top-Up</span>
              </Button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
