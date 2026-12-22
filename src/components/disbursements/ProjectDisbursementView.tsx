"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Banknote,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Eye,
  FileCheck2,
  HelpCircle,
  History,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import AttachmentDropzone from "@/components/ui/AttachmentDropzone";
import ConfirmModal from "@/components/ui/ConfirmModal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR, roundPrecision } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { evaluateInvoiceAging, getJakartaTodayIso } from "@/lib/date-aging";
import { findExactCombination } from "@/lib/disbursement-selection";
import type {
  DisbursementPoQueueDTO,
  DisbursementRecordDTO,
  ListDisbursementsResult,
} from "@/services/disbursements/disbursement-service";

export interface ProjectDisbursementViewProps {
  initialData: ListDisbursementsResult;
}

/**
 * Single-Door PO-Level Batch Disbursement workspace ("Pencairan Project") with
 * invoice sub-filtering, Auto-Cocokkan solver, collapsible selection bar,
 * 6-point transparency drilldown modal, and permission-gated cancellation.
 */
export default function ProjectDisbursementView({
  initialData,
}: ProjectDisbursementViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission, refreshNavBadges } = useUser();
  const canExecute = hasPermission("disbursements.execute");
  const canDelete = hasPermission("disbursements.delete");

  const [data, setData] = useState<ListDisbursementsResult>(initialData);
  const [activeTab, setActiveTab] = useState<"NEW" | "HISTORY">("NEW");

  // Form state
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bankAccount, setBankAccount] = useState(() => {
    const preferred = initialData.bankAccounts.find((b) => b.code === "1112");
    return preferred?.code || initialData.bankAccounts[0]?.code || "1112";
  });
  const [totalReceived, setTotalReceived] = useState<number>(0);
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [transferProofUrl, setTransferProofUrl] = useState("");
  const [transferProofName, setTransferProofName] = useState("");

  // PO Selection & filters
  const [selectedPoIds, setSelectedPoIds] = useState<string[]>([]);
  const [expandedPoIds, setExpandedPoIds] = useState<string[]>([]);
  const [showFloatingList, setShowFloatingList] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<
    "ALL" | "BARANG" | "JASA"
  >("ALL");
  const [invoicePresenceFilter, setInvoicePresenceFilter] = useState<
    "ALL" | "HAS_INVOICE" | "NO_INVOICE"
  >("ALL");

  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [deleteRecord, setDeleteRecord] =
    useState<DisbursementRecordDTO | null>(null);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [viewDetailRecord, setViewDetailRecord] =
    useState<DisbursementRecordDTO | null>(null);

  useEffect(() => {
    const poIdParam = searchParams.get("poId");
    if (!poIdParam) return;
    const needle = poIdParam.trim().toLowerCase();
    const target = data.queue.find(
      (g) =>
        g.po.id.toLowerCase() === needle ||
        g.po.poNumber.toLowerCase() === needle
    );
    if (target) {
      setActiveTab("NEW");
      setSelectedPoIds((prev) =>
        prev.includes(target.po.id) ? prev : [...prev, target.po.id]
      );
      setSearch(target.po.poNumber || target.po.id);
      router.replace("/disbursements", { scroll: false });
    }
  }, [searchParams, data.queue, router]);

  const [agingFilter, setAgingFilter] = useState<"ALL" | "GTE_15" | "GT_30">(
    "ALL"
  );
  const todayIso = useMemo(() => getJakartaTodayIso(), []);

  const agingCounts = useMemo(() => {
    let gte15 = 0;
    let gt30 = 0;
    for (const g of data.queue) {
      const aging = evaluateInvoiceAging(
        g.po.invoiceDate,
        g.hasInvoice,
        false,
        todayIso
      );
      if (aging.level === "WATCH_15_30" || aging.level === "OVERDUE_30") {
        gte15 += 1;
      }
      if (aging.level === "OVERDUE_30") {
        gt30 += 1;
      }
    }
    return { gte15, gt30 };
  }, [data.queue, todayIso]);

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.queue.filter((g) => {
      if (categoryFilter !== "ALL" && g.po.orderCategory !== categoryFilter) {
        return false;
      }
      if (invoicePresenceFilter === "HAS_INVOICE" && !g.hasInvoice) {
        return false;
      }
      if (invoicePresenceFilter === "NO_INVOICE" && g.hasInvoice) {
        return false;
      }
      if (agingFilter !== "ALL") {
        const aging = evaluateInvoiceAging(
          g.po.invoiceDate,
          g.hasInvoice,
          false,
          todayIso
        );
        if (
          agingFilter === "GTE_15" &&
          aging.level !== "WATCH_15_30" &&
          aging.level !== "OVERDUE_30"
        ) {
          return false;
        }
        if (agingFilter === "GT_30" && aging.level !== "OVERDUE_30") {
          return false;
        }
      }
      if (!q) return true;
      const hay = [
        g.po.id,
        g.po.poNumber,
        g.po.vsoNumber ?? "",
        g.po.invoiceNumber ?? "",
        g.po.clientName,
        g.po.plant,
        ...g.items.map((it) => `${it.code} ${it.name}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    data.queue,
    search,
    categoryFilter,
    invoicePresenceFilter,
    agingFilter,
    todayIso,
  ]);

  const selectedQueueRows = useMemo(() => {
    const idSet = new Set(selectedPoIds);
    return data.queue.filter((g) => idSet.has(g.po.id));
  }, [data.queue, selectedPoIds]);

  const {
    totalSelectedGrossContract,
    totalSelectedPlatformFee,
    totalSelectedPph,
    totalSelectedNetCair,
  } = useMemo(() => {
    let gross = 0;
    let fee = 0;
    let pph = 0;
    let net = 0;
    for (const g of selectedQueueRows) {
      gross = roundPrecision(gross + g.breakdown.totalKontrak);
      fee = roundPrecision(fee + g.breakdown.platformFee);
      pph = roundPrecision(pph + g.breakdown.pphAmount);
      net = roundPrecision(net + g.breakdown.netCair);
    }
    return {
      totalSelectedGrossContract: gross,
      totalSelectedPlatformFee: fee,
      totalSelectedPph: pph,
      totalSelectedNetCair: net,
    };
  }, [selectedQueueRows]);

  const selisih = roundPrecision(totalReceived - totalSelectedNetCair);
  const isMatch = totalReceived > 0 && Math.abs(selisih) < 1;

  const hasInvoiceCount = useMemo(
    () => data.queue.filter((g) => g.hasInvoice).length,
    [data.queue]
  );
  const noInvoiceCount = data.queue.length - hasInvoiceCount;

  async function refreshAll() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/disbursements", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal memuat ulang data pencairan.");
      }
      setData({
        queue: json.queue ?? [],
        disbursements: json.disbursements ?? [],
        bankAccounts: json.bankAccounts ?? data.bankAccounts,
        masterBanks: json.masterBanks ?? data.masterBanks,
        totals: json.totals ?? data.totals,
        companyProfile: json.companyProfile ?? data.companyProfile,
      });
      void refreshNavBadges();
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "Gagal memuat data pencairan."
      );
    } finally {
      setRefreshing(false);
    }
  }

  function toggleSelectPo(poId: string) {
    setSelectedPoIds((prev) =>
      prev.includes(poId) ? prev.filter((id) => id !== poId) : [...prev, poId]
    );
  }

  function toggleExpandPo(poId: string, e: React.MouseEvent) {
    e.stopPropagation();
    setExpandedPoIds((prev) =>
      prev.includes(poId) ? prev.filter((id) => id !== poId) : [...prev, poId]
    );
  }

  function toggleSelectAll() {
    const filteredIds = filteredQueue.map((g) => g.po.id);
    const allSelected =
      filteredIds.length > 0 &&
      filteredIds.every((id) => selectedPoIds.includes(id));

    if (allSelected) {
      setSelectedPoIds((prev) =>
        prev.filter((id) => !filteredIds.includes(id))
      );
    } else {
      setSelectedPoIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  }

  function handleAutoMatch() {
    if (totalReceived <= 0 || data.queue.length === 0) return;

    const exactPo = data.queue.find(
      (g) => Math.abs(g.breakdown.netCair - totalReceived) < 1
    );
    if (exactPo) {
      setSelectedPoIds([exactPo.po.id]);
      return;
    }

    const candidates = data.queue.map((g) => ({
      id: g.po.id,
      amount: g.breakdown.netCair,
    }));
    const match = findExactCombination(candidates, totalReceived);
    if (match && match.length > 0) {
      setSelectedPoIds(match.map((m) => m.id));
      return;
    }

    let running = 0;
    const picked: string[] = [];
    for (const g of data.queue) {
      if (running + g.breakdown.netCair <= totalReceived + 1) {
        running += g.breakdown.netCair;
        picked.push(g.po.id);
      }
      if (Math.abs(running - totalReceived) < 1) break;
    }
    if (picked.length > 0) {
      setSelectedPoIds(picked);
    }
  }

  async function handleSubmit() {
    setFormError(null);
    setSuccessNotice(null);

    if (selectedQueueRows.length === 0) {
      setFormError("Pilih setidaknya 1 Purchase Order untuk dicairkan.");
      return;
    }
    if (!isSafeAssetUrl(transferProofUrl, { allowPdfDataUri: true })) {
      setFormError("URL bukti transfer tidak aman.");
      return;
    }

    setSubmitting(true);
    try {
      const items = selectedQueueRows.map((g: DisbursementPoQueueDTO) => ({
        poId: g.po.id,
        allocatedAmount: g.breakdown.netCair,
        platformFee: g.breakdown.platformFee,
        pphAmount: g.breakdown.pphAmount,
        grossBilledAmount: g.breakdown.totalKontrak,
        invoiceNumber: g.po.invoiceNumber,
      }));

      const res = await fetch("/api/disbursements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          bankAccount,
          totalReceived:
            totalReceived > 0 ? totalReceived : totalSelectedNetCair,
          referenceNumber: referenceNumber.trim() || null,
          notes: notes.trim() || null,
          transferProofUrl: transferProofUrl || null,
          transferProofName: transferProofName || null,
          items,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal memproses pencairan PO.");
      }

      const targetBankName =
        data.bankAccounts.find((b) => b.code === bankAccount)?.name ||
        bankAccount;

      setSelectedPoIds([]);
      setShowFloatingList(false);
      setTotalReceived(0);
      setReferenceNumber("");
      setNotes("");
      setTransferProofUrl("");
      setTransferProofName("");
      setSuccessNotice(
        `Pencairan ${items.length} PO senilai ${formatIDR(
          json.disbursement?.totalReceived ?? totalSelectedNetCair
        )} berhasil diproses ke ${targetBankName}.`
      );
      await refreshAll();
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "Gagal memproses pencairan."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function executeDeleteDisbursement() {
    if (!deleteRecord) return;
    setDeleting(true);
    setDeleteModalError(null);
    try {
      const res = await fetch(
        `/api/disbursements/${encodeURIComponent(deleteRecord.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal membatalkan pencairan.");
      }
      setDeleteRecord(null);
      setSuccessNotice(
        `Pencairan ${deleteRecord.id} dibatalkan dan PO terkait dikembalikan ke BELUM CAIR.`
      );
      await refreshAll();
    } catch (err: unknown) {
      setDeleteModalError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat membatalkan pencairan."
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5 pb-20">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-line rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-1 flex items-center justify-between">
            <span>PO Menunggu Pencairan</span>
            <span className="w-2 h-2 rounded-full bg-amber-500" />
          </div>
          <div className="text-xl font-extrabold text-amber-700 font-mono">
            {formatIDR(data.totals.totalUnpaidNominal)}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            {data.totals.unpaidPoCount} PO siap dicairkan
          </div>
        </div>

        <div className="bg-white border border-line rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-1 flex items-center justify-between">
            <span>Total Dana Project Dicairkan</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
          </div>
          <div className="text-xl font-extrabold text-emerald-700 font-mono">
            {formatIDR(data.totals.totalCairNominal)}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            {data.totals.disbursementCount} batch pencairan bank tercatat
          </div>
        </div>

        <div className="bg-white border border-line rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-1 flex items-center justify-between">
            <span>Net Masuk Bank Dipilih</span>
            <span className="w-2 h-2 rounded-full bg-blue-500" />
          </div>
          <div className="text-xl font-extrabold text-accent-strong font-mono">
            {formatIDR(totalSelectedNetCair)}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            {selectedQueueRows.length} PO dipilih (Bruto:{" "}
            {formatIDR(totalSelectedGrossContract)})
          </div>
        </div>
      </div>

      {/* Main Panel */}
      <div className="bg-white border border-line rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div className="flex flex-wrap gap-1 sm:gap-2">
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("NEW")}
              className={`flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer ${
                activeTab === "NEW"
                  ? "bg-accent-strong text-white shadow-xs"
                  : "text-ink-muted hover:bg-slate-100"
              }`}
            >
              <Banknote className="w-4 h-4 shrink-0" />
              <span>Pencairan Dana Masuk Baru</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  activeTab === "NEW"
                    ? "bg-white/20 text-white"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {data.queue.length} PO
              </span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("HISTORY")}
              className={`flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer ${
                activeTab === "HISTORY"
                  ? "bg-accent-strong text-white shadow-xs"
                  : "text-ink-muted hover:bg-slate-100"
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span>Riwayat Pencairan Project</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  activeTab === "HISTORY"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {data.disbursements.length}
              </span>
            </Button>
          </div>

          <Button variant="unstyled"
            type="button"
            onClick={refreshAll}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>
        </div>

        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {successNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successNotice}</span>
          </div>
        )}

        {activeTab === "NEW" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* LEFT: Bank Transfer Form */}
            <div className="lg:col-span-5 space-y-4 bg-canvas p-4 sm:p-5 rounded-2xl border border-line">
              <div className="flex items-center gap-2 pb-2 border-b border-line">
                <Banknote className="w-4 h-4 text-accent-strong" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                  Data Bukti Transfer Bank
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Tanggal Masuk Bank
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 absolute left-3 top-2.5 text-ink-subtle pointer-events-none" />
                    <Input unstyled
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full h-10 pl-9 pr-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Rekening Penerima
                  </label>
                  <select
                    value={bankAccount}
                    onChange={(e) => setBankAccount(e.target.value)}
                    className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
                  >
                    {data.bankAccounts.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.code} - {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-700">
                    Total Dana Masuk Bank (Rp)
                  </label>
                  {totalReceived > 0 && data.queue.length > 0 && (
                    <Button variant="unstyled"
                      type="button"
                      onClick={handleAutoMatch}
                      className="text-[11px] text-accent-strong font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Auto-Cocokkan</span>
                    </Button>
                  )}
                </div>
                <CurrencyInput
                  value={totalReceived}
                  onChange={setTotalReceived}
                  placeholder="Ketik total dana yang cair di rekening"
                  className="w-full h-11 px-3 text-base font-bold text-blue-900 border border-blue-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Nomor Referensi Transfer / Rekening Koran
                </label>
                <Input unstyled
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="Contoh: SCB-94529 atau Ref Xendit"
                  className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
                />
              </div>

              <AttachmentDropzone
                label="Upload Bukti Transfer Bank (Bisa Ctrl+V Screenshot WA)"
                category="DISBURSEMENT"
                valueUrl={transferProofUrl}
                valueName={transferProofName}
                onChange={(url, name) => {
                  setTransferProofUrl(url);
                  setTransferProofName(name);
                }}
                onError={setFormError}
                listenWindowPaste={activeTab === "NEW"}
              />

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Catatan Rekonsiliasi (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Keterangan tambahan untuk audit akuntansi..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
                />
              </div>

              {/* Reconciliation Summary */}
              <div
                className={`p-4 rounded-xl border transition ${
                  isMatch
                    ? "bg-emerald-50/70 border-emerald-200"
                    : selisih !== 0 && totalReceived > 0
                      ? "bg-amber-50/70 border-amber-200"
                      : "bg-slate-100 border-line"
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-ink-muted">
                    Kontrak Bruto ({selectedQueueRows.length} PO):
                  </span>
                  <span className="font-semibold text-ink font-mono">
                    {formatIDR(totalSelectedGrossContract)}
                  </span>
                </div>
                {(totalSelectedPlatformFee > 0 || totalSelectedPph > 0) && (
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span
                      className="text-ink-muted inline-flex items-center gap-1 cursor-help"
                      title={`${data.companyProfile.platformFeeLabel} (${(data.companyProfile.platformFeeRate * 100).toFixed(2)}%) + PPh`}
                    >
                      <span>
                        Potongan ({data.companyProfile.platformFeeLabel} + PPh):
                      </span>
                      <HelpCircle className="w-3 h-3 text-ink-subtle" />
                    </span>
                    <span className="font-bold text-rose-600 font-mono">
                      -{formatIDR(totalSelectedPlatformFee + totalSelectedPph)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-ink-muted">Estimasi Net Bank:</span>
                  <span className="font-bold text-ink font-mono">
                    {formatIDR(totalSelectedNetCair)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-ink-muted">Total Bank Masuk:</span>
                  <span className="font-bold text-blue-900 font-mono">
                    {formatIDR(totalReceived)}
                  </span>
                </div>
                <div className="pt-2 border-t border-line/80 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    Status Selisih:
                  </span>
                  {totalReceived === 0 ? (
                    <span className="text-xs text-ink-muted font-medium">
                      Masukkan total bank
                    </span>
                  ) : isMatch ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Cocok (Balance Rp 0)</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>
                        Selisih: {formatIDR(Math.abs(selisih))} (
                        {selisih > 0 ? "Kurang Pilih" : "Lebih Pilih"})
                      </span>
                    </span>
                  )}
                </div>
              </div>

              <Button variant="unstyled"
                type="button"
                disabled={
                  !canExecute || submitting || selectedQueueRows.length === 0
                }
                onClick={handleSubmit}
                className="w-full h-11 bg-accent-strong hover:bg-accent-strong-hover disabled:bg-slate-300 text-white font-bold rounded-xl shadow-xs transition flex items-center justify-center gap-2 text-sm cursor-pointer disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  Proses Pencairan ({selectedQueueRows.length} PO · Net{" "}
                  {formatIDR(totalSelectedNetCair)})
                </span>
              </Button>
            </div>

            {/* RIGHT: PO Selection Queue */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink">
                    Daftar PO Menunggu Pencairan
                  </span>
                  <span className="text-xs font-semibold px-2 py-0.5 bg-slate-100 text-slate-700 rounded-full">
                    {filteredQueue.length} PO
                  </span>
                </div>

                {/* Category & Invoice Sub-Filters */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                    {(["ALL", "BARANG", "JASA"] as const).map((cat) => (
                      <Button variant="unstyled"
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-2 py-0.5 rounded-md font-semibold transition cursor-pointer ${
                          categoryFilter === cat
                            ? "bg-slate-800 text-white shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {cat === "ALL"
                          ? "Semua"
                          : cat === "BARANG"
                            ? "Barang"
                            : "Jasa"}
                      </Button>
                    ))}
                  </div>

                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setInvoicePresenceFilter("ALL")}
                      className={`px-2 py-0.5 rounded-md font-semibold transition cursor-pointer ${
                        invoicePresenceFilter === "ALL"
                          ? "bg-slate-800 text-white shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      Semua ({data.queue.length})
                    </Button>
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setInvoicePresenceFilter("HAS_INVOICE")}
                      className={`px-2 py-0.5 rounded-md font-semibold transition cursor-pointer ${
                        invoicePresenceFilter === "HAS_INVOICE"
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      Ada Invoice ({hasInvoiceCount})
                    </Button>
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setInvoicePresenceFilter("NO_INVOICE")}
                      className={`px-2 py-0.5 rounded-md font-semibold transition cursor-pointer ${
                        invoicePresenceFilter === "NO_INVOICE"
                          ? "bg-amber-600 text-white shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      Belum Ada Invoice ({noInvoiceCount})
                    </Button>
                  </div>

                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 gap-0.5">
                    <Button variant="unstyled"
                      type="button"
                      onClick={() =>
                        setAgingFilter((prev) =>
                          prev === "GTE_15" ? "ALL" : "GTE_15"
                        )
                      }
                      className={`px-2 py-0.5 rounded-md font-semibold transition inline-flex items-center gap-1 cursor-pointer ${
                        agingFilter === "GTE_15"
                          ? "bg-amber-600 text-white shadow-xs"
                          : "text-amber-800 hover:bg-amber-100"
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>Tagihan &gt;= 15 Hari ({agingCounts.gte15})</span>
                    </Button>
                    <Button variant="unstyled"
                      type="button"
                      onClick={() =>
                        setAgingFilter((prev) =>
                          prev === "GT_30" ? "ALL" : "GT_30"
                        )
                      }
                      className={`px-2 py-0.5 rounded-md font-semibold transition inline-flex items-center gap-1 cursor-pointer ${
                        agingFilter === "GT_30"
                          ? "bg-rose-600 text-white shadow-xs"
                          : "text-rose-800 hover:bg-rose-100"
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>&gt; 30 Hari ({agingCounts.gt30})</span>
                    </Button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-ink-subtle pointer-events-none" />
                  <Input unstyled
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nomor invoice, PO, kode item, atau nama barang..."
                    className="w-full h-9 pl-9 pr-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
                  />
                </div>
                <Button variant="unstyled"
                  type="button"
                  onClick={toggleSelectAll}
                  className="px-3 h-9 text-xs font-semibold bg-white border border-slate-300 hover:bg-canvas text-slate-700 rounded-xl shrink-0 cursor-pointer"
                >
                  {filteredQueue.length > 0 &&
                  filteredQueue.every((g) => selectedPoIds.includes(g.po.id))
                    ? "Batal Pilih"
                    : "Pilih Semua"}
                </Button>
              </div>

              {/* Scrollable PO Cards */}
              <div className="border border-line rounded-xl overflow-hidden max-h-[540px] overflow-y-auto divide-y divide-slate-100">
                {filteredQueue.length === 0 ? (
                  <div className="p-8 text-center text-ink-subtle">
                    <p className="text-sm font-medium">
                      Tidak ada PO yang menunggu pencairan.
                    </p>
                  </div>
                ) : (
                  filteredQueue.map((group) => {
                    const isSelected = selectedPoIds.includes(group.po.id);
                    const isExpanded = expandedPoIds.includes(group.po.id);

                    return (
                      <div
                        key={group.po.id}
                        onClick={() => toggleSelectPo(group.po.id)}
                        className={`p-3.5 transition cursor-pointer select-none ${
                          isSelected
                            ? "bg-accent-soft/70 hover:bg-accent-soft"
                            : "bg-white hover:bg-canvas"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="mt-1 w-4 h-4 text-accent-strong rounded border-slate-300 pointer-events-none"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md font-bold bg-blue-100 text-blue-800">
                                {group.po.id}
                              </span>
                              <span className="font-bold text-xs text-ink font-mono">
                                PO: {group.po.poNumber}
                              </span>
                              {group.hasInvoice && group.po.invoiceNumber ? (
                                <>
                                  <span className="text-[10px] px-2 py-0.5 rounded-md font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1 font-mono">
                                    <FileCheck2 className="w-3 h-3" />
                                    <span>Inv: {group.po.invoiceNumber}</span>
                                  </span>
                                  {(() => {
                                    const aging = evaluateInvoiceAging(
                                      group.po.invoiceDate,
                                      group.hasInvoice,
                                      false,
                                      todayIso
                                    );
                                    if (
                                      aging.level !== "WATCH_15_30" &&
                                      aging.level !== "OVERDUE_30"
                                    ) {
                                      return null;
                                    }
                                    return (
                                      <span
                                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold inline-flex items-center gap-1 ${
                                          aging.level === "OVERDUE_30"
                                            ? "bg-rose-100 text-rose-800 border border-rose-200"
                                            : "bg-amber-100 text-amber-800 border border-amber-200"
                                        }`}
                                      >
                                        <Clock className="w-2.5 h-2.5" />
                                        <span>{aging.label}</span>
                                      </span>
                                    );
                                  })()}
                                </>
                              ) : (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-slate-100 text-ink-muted">
                                  Belum Ada Invoice
                                </span>
                              )}
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold uppercase ${
                                  group.po.orderCategory === "JASA"
                                    ? "bg-purple-100 text-purple-800"
                                    : "bg-blue-100 text-blue-800"
                                }`}
                              >
                                {group.po.orderCategory}
                              </span>
                              {group.po.plant && (
                                <span className="text-[10px] text-ink-muted font-medium">
                                  · {group.po.plant}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 mt-1">
                              <span className="text-xs text-slate-700 font-medium truncate">
                                {group.po.clientName}
                              </span>
                              <Button variant="unstyled"
                                type="button"
                                onClick={(e) => toggleExpandPo(group.po.id, e)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-strong hover:text-blue-800 hover:underline shrink-0 cursor-pointer"
                              >
                                <span>{group.items.length} item</span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </Button>
                            </div>

                            {isExpanded && (
                              <div className="mt-2.5 pt-2 border-t border-line/80 space-y-1 bg-canvas/80 p-2.5 rounded-lg text-xs">
                                {group.items.map((it) => (
                                  <div
                                    key={it.code}
                                    className="flex items-center justify-between text-[11px] text-slate-700 py-0.5"
                                  >
                                    <div className="flex items-center gap-1.5 truncate">
                                      <span className="font-mono font-bold text-accent-strong">
                                        {it.code}
                                      </span>
                                      <span className="truncate">{it.name}</span>
                                    </div>
                                    <span className="font-semibold font-mono shrink-0 ml-2">
                                      {formatIDR(it.contractValue)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-[10px] uppercase font-bold text-ink-muted block">
                              Net Masuk Bank
                            </span>
                            <span className="text-sm font-extrabold text-accent-strong block font-mono">
                              {formatIDR(group.breakdown.netCair)}
                            </span>
                            <span className="text-[10px] text-ink-subtle block mt-0.5 font-mono">
                              Bruto: {formatIDR(group.breakdown.totalKontrak)}
                            </span>
                            {(group.breakdown.platformFee > 0 ||
                              group.breakdown.pphAmount > 0) && (
                              <span className="text-[10px] text-rose-500 block font-mono">
                                Pot: -
                                {formatIDR(
                                  group.breakdown.platformFee +
                                    group.breakdown.pphAmount
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        ) : (
          /* HISTORY TAB */
          <div className="border border-line rounded-xl overflow-hidden divide-y divide-slate-100">
            {data.disbursements.length === 0 ? (
              <div className="p-8 text-center text-ink-subtle">
                <p className="text-sm font-medium">
                  Belum ada riwayat pencairan project.
                </p>
              </div>
            ) : (
              data.disbursements.map((d) => (
                <div
                  key={d.id}
                  className="p-4 hover:bg-canvas flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-xs text-blue-900 font-mono">
                        {d.id}
                      </span>
                      <span className="text-[11px] text-ink-muted font-medium">
                        {d.date} · {d.bankAccountName || d.bankAccount}
                      </span>
                      {d.referenceNumber && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          Ref: {d.referenceNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">
                      {d.drilldown.poNumbers.length} PO (
                      {d.paidProjects.length} item):{" "}
                      <span className="font-semibold text-ink">
                        {d.drilldown.poNumbers.join(", ") || "-"}
                      </span>
                    </p>
                    {d.notes && (
                      <p className="text-[11px] text-ink-muted italic">
                        Catatan: {d.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <span className="text-[10px] uppercase font-bold text-ink-subtle block">
                        Total Diterima
                      </span>
                      <span className="text-sm font-black text-emerald-700 font-mono">
                        {formatIDR(d.totalReceived)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => setViewDetailRecord(d)}
                        className="p-2 text-accent-strong bg-accent-soft hover:bg-blue-100 rounded-lg transition cursor-pointer"
                        title="Lihat 6-Poin Rincian Detail Pencairan"
                        aria-label="Lihat Rincian Detail Pencairan"
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                      {d.transferProofUrl &&
                        isSafeAssetUrl(d.transferProofUrl, {
                          allowPdfDataUri: true,
                        }) && (
                          <a
                            href={d.transferProofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="p-2 text-accent-strong hover:bg-accent-soft rounded-lg transition"
                            title="Lihat Bukti Transfer"
                            aria-label="Lihat Bukti Transfer"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                      {canDelete && (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => {
                            setDeleteModalError(null);
                            setDeleteRecord(d);
                          }}
                          className="p-2 text-ink-subtle hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                          title="Batalkan Pencairan"
                          aria-label="Batalkan Pencairan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Collapsible Floating Selection Bar */}
      {activeTab === "NEW" && selectedQueueRows.length > 0 && (
        <>
          {showFloatingList && (
            <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-slate-700 w-[95vw] max-w-lg p-3.5 max-h-72 overflow-hidden flex flex-col">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-blue-400">
                    Daftar PO Terpilih
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold">
                    {selectedQueueRows.length} PO
                  </span>
                </div>
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setShowFloatingList(false)}
                  className="text-ink-subtle hover:text-white text-xs font-semibold px-2 py-0.5 rounded-md hover:bg-slate-800 cursor-pointer"
                >
                  Tutup
                </Button>
              </div>
              <div className="overflow-y-auto divide-y divide-slate-800/60 pr-1 space-y-1">
                {selectedQueueRows.map((g) => (
                  <div
                    key={g.po.id}
                    className="py-1.5 px-2 rounded-lg hover:bg-slate-800/80 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-black text-blue-400 shrink-0">
                        {g.po.poNumber}
                      </span>
                      <span className="text-slate-200 truncate font-medium">
                        {g.po.clientName} ({formatIDR(g.breakdown.netCair)})
                      </span>
                    </div>
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => toggleSelectPo(g.po.id)}
                      className="text-ink-subtle hover:text-rose-400 p-1 rounded-md hover:bg-slate-700 transition shrink-0 cursor-pointer"
                      title="Hapus dari pilihan"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white px-4 py-2.5 rounded-2xl shadow-2xl flex flex-wrap sm:flex-nowrap items-center gap-3 max-w-[95vw] border border-slate-700">
            <div className="flex items-center gap-2 pr-3 border-r border-slate-700">
              <span className="w-6 h-6 rounded-full bg-blue-500 text-white font-black text-xs flex items-center justify-center">
                {selectedQueueRows.length}
              </span>
              <span className="text-xs font-semibold text-slate-200 whitespace-nowrap">
                PO Dipilih ·{" "}
                <strong className="font-mono text-emerald-400">
                  {formatIDR(totalSelectedNetCair)}
                </strong>
              </span>
              <Button variant="unstyled"
                type="button"
                onClick={() => setShowFloatingList((v) => !v)}
                className="ml-1 px-2 py-1 text-[11px] font-bold rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 hover:text-white inline-flex items-center gap-1 transition cursor-pointer"
              >
                <span>{showFloatingList ? "Tutup" : "Lihat"}</span>
                {showFloatingList ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </Button>
            </div>

            <Button variant="unstyled"
              type="button"
              disabled={!canExecute || submitting}
              onClick={handleSubmit}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-600 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Cairkan Sekarang</span>
            </Button>

            <Button variant="unstyled"
              type="button"
              onClick={() => {
                setSelectedPoIds([]);
                setShowFloatingList(false);
              }}
              className="p-1.5 text-ink-subtle hover:text-white rounded-lg transition cursor-pointer"
              title="Batal Pilih"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </>
      )}

      {/* 6-Point Drilldown Transparency Modal */}
      {viewDetailRecord && (
        <ModalShell
          title={`Detail Pencairan: ${viewDetailRecord.id}`}
          subtitle={`Tanggal: ${viewDetailRecord.date} · Rekening Tujuan: ${viewDetailRecord.bankAccountName || viewDetailRecord.bankAccount}`}
          onClose={() => setViewDetailRecord(null)}
          size="xl"
          footer={
            <div className="flex items-center justify-between w-full">
              <div className="text-xs text-ink-muted">
                Dicatat oleh{" "}
                <strong>
                  {viewDetailRecord.createdByName || viewDetailRecord.createdBy}
                </strong>
              </div>
              <Button variant="unstyled"
                type="button"
                onClick={() => setViewDetailRecord(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-ink text-xs font-bold transition cursor-pointer"
              >
                Tutup
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            {/* 6-Point Breakdown Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-canvas border border-line rounded-xl p-3">
                <span className="text-[10px] font-bold text-ink-muted uppercase block">
                  2. Penagihan Bruto
                </span>
                <span className="text-sm font-mono font-extrabold text-ink block mt-0.5">
                  {formatIDR(viewDetailRecord.drilldown.totalGrossBilled)}
                </span>
              </div>

              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                <span className="text-[10px] font-bold text-rose-700 uppercase block">
                  3. Fee {data.companyProfile.platformFeeLabel}
                </span>
                <span className="text-sm font-mono font-extrabold text-rose-700 block mt-0.5">
                  -{formatIDR(viewDetailRecord.drilldown.totalPlatformFee)}
                </span>
              </div>

              <div className="bg-accent-soft border border-accent/30 rounded-xl p-3">
                <span className="text-[10px] font-bold text-accent-strong uppercase block">
                  4. Titipan PPN 12%
                </span>
                <span className="text-sm font-mono font-extrabold text-blue-800 block mt-0.5">
                  {formatIDR(viewDetailRecord.drilldown.totalPpn)}
                </span>
                {viewDetailRecord.drilldown.totalPph > 0 && (
                  <span className="text-[10px] font-mono text-rose-600 block mt-0.5">
                    PPh: -{formatIDR(viewDetailRecord.drilldown.totalPph)}
                  </span>
                )}
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <span className="text-[10px] font-bold text-emerald-800 uppercase block">
                  5. Transfer Bersih Bank
                </span>
                <span className="text-sm font-mono font-extrabold text-emerald-700 block mt-0.5">
                  {formatIDR(viewDetailRecord.drilldown.totalNetReceived)}
                </span>
              </div>

              <div className="bg-canvas border border-line rounded-xl p-3 flex flex-col justify-between col-span-2 sm:col-span-1">
                <span className="text-[10px] font-bold text-ink-muted uppercase block">
                  6. Rekening &amp; Bukti
                </span>
                <span className="text-xs font-bold text-ink block mt-0.5 truncate">
                  {viewDetailRecord.bankAccountName}
                </span>
                {viewDetailRecord.transferProofUrl &&
                isSafeAssetUrl(viewDetailRecord.transferProofUrl, {
                  allowPdfDataUri: true,
                }) ? (
                  <a
                    href={viewDetailRecord.transferProofUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-accent-strong hover:underline mt-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Pratinjau Bukti</span>
                  </a>
                ) : (
                  <span className="text-[10px] text-ink-subtle italic mt-1">
                    Ref: {viewDetailRecord.referenceNumber || "-"}
                  </span>
                )}
              </div>
            </div>

            {viewDetailRecord.notes && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <strong>Catatan:</strong> {viewDetailRecord.notes}
              </div>
            )}

            {/* Point 1: PO & Line Items */}
            <div>
              <div className="text-xs font-bold text-ink mb-2">
                1. Daftar PO &amp; Item Proyek Dicairkan (
                {viewDetailRecord.paidProjects.length} Item)
              </div>
              <div className="border border-line rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-canvas border-b border-line text-ink-muted font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Kode / Item</th>
                      <th className="py-2.5 px-3">PO / Invoice</th>
                      <th className="py-2.5 px-3">Klien</th>
                      <th className="py-2.5 px-3 text-right">Tagihan Bruto</th>
                      <th className="py-2.5 px-3 text-right">Alokasi Bersih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {viewDetailRecord.paidProjects.map((p, idx) => (
                      <tr key={idx} className="hover:bg-canvas">
                        <td className="py-2 px-3">
                          <span className="font-mono font-bold text-accent-strong">
                            {p.projectCode}
                          </span>
                          <span className="block text-ink-muted truncate max-w-xs">
                            {p.itemName || "-"}
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-mono text-ink">
                            {p.poNumber || "-"}
                          </span>
                          {p.invoiceNumber && (
                            <span className="block text-[10px] text-accent-strong font-semibold font-mono">
                              Inv: {p.invoiceNumber}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-ink-muted">
                          {p.clientName || "-"}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold">
                          {formatIDR(p.billedAmount)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                          {formatIDR(p.paidAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Delete Confirmation Modal with modal-local error */}
      {deleteRecord && (
        <ConfirmModal
          isOpen={true}
          title="Batalkan Pencairan Project"
          message={
            deleteModalError
              ? `${deleteModalError}\n\nID Pencairan: ${deleteRecord.id}`
              : `Apakah Anda yakin ingin membatalkan pencairan ${deleteRecord.id} senilai ${formatIDR(deleteRecord.totalReceived)}? Jurnal DISB-* terkait akan dihapus dan PO/proyek dikembalikan ke BELUM CAIR.`
          }
          confirmLabel="Ya, Batalkan Pencairan"
          variant="danger"
          loading={deleting}
          onConfirm={executeDeleteDisbursement}
          onCancel={() => {
            if (!deleting) {
              setDeleteRecord(null);
              setDeleteModalError(null);
            }
          }}
        />
      )}
    </div>
  );
}
