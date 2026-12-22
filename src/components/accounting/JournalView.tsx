"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Lock,
  PlusCircle,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import ConfirmModal from "@/components/ui/ConfirmModal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { InfoTip } from "@/components/ui/InfoTip";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR, formatRealIDR } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { exportTableToXlsx } from "@/lib/export-excel";
import type { AccountDTO } from "@/services/accounting/coa-service";
import type {
  JournalTransactionDTO,
  ListJournalsResult,
} from "@/services/accounting/journal-service";

export interface JournalProjectOption {
  code: string;
  name: string;
  poNumber: string | null;
  clientName: string;
}

export interface JournalDebtOption {
  code: string;
  type: string;
  ownerName: string;
  accountCode: string | null;
}

interface JournalViewProps {
  initialData: ListJournalsResult;
  accounts: AccountDTO[];
  projects: JournalProjectOption[];
  debtCodes: JournalDebtOption[];
  availableMonths: string[];
}

interface JournalFilterState {
  search: string;
  month: string;
  year: string;
  startDate: string;
  endDate: string;
  accountCode: string;
  projectCode: string;
  debtCode: string;
  pageSize: number;
}

const MONTH_OPTIONS = [
  { value: "01", label: "01 - Januari" },
  { value: "02", label: "02 - Februari" },
  { value: "03", label: "03 - Maret" },
  { value: "04", label: "04 - April" },
  { value: "05", label: "05 - Mei" },
  { value: "06", label: "06 - Juni" },
  { value: "07", label: "07 - Juli" },
  { value: "08", label: "08 - Agustus" },
  { value: "09", label: "09 - September" },
  { value: "10", label: "10 - Oktober" },
  { value: "11", label: "11 - November" },
  { value: "12", label: "12 - Desember" },
] as const;

const MAX_RECEIPT_FILE_BYTES = 4 * 1024 * 1024;

function buildFilterSearchParams(
  filters: JournalFilterState,
  page: number,
  overridePageSize?: number
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("pageSize", String(overridePageSize ?? filters.pageSize));
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.month !== "ALL") params.set("month", filters.month);
  if (filters.year !== "ALL") params.set("year", filters.year);
  if (filters.startDate) params.set("startDate", filters.startDate);
  if (filters.endDate) params.set("endDate", filters.endDate);
  if (filters.accountCode !== "ALL") {
    params.set("accountCode", filters.accountCode);
  }
  if (filters.projectCode !== "ALL") {
    params.set("projectCode", filters.projectCode);
  }
  if (filters.debtCode !== "ALL") params.set("debtCode", filters.debtCode);
  return params;
}

export default function JournalView({
  initialData,
  accounts,
  projects,
  debtCodes,
  availableMonths,
}: JournalViewProps) {
  const router = useRouter();
  const { hasPermission } = useUser();

  const canCreate = hasPermission("journal.create");
  const canUpdate = hasPermission("journal.update");
  const canDelete = hasPermission("journal.delete");

  const [ledger, setLedger] = useState<ListJournalsResult>(initialData);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [filters, setFilters] = useState<JournalFilterState>({
    search: "",
    month: "ALL",
    year: "ALL",
    startDate: "",
    endDate: "",
    accountCode: "ALL",
    projectCode: "ALL",
    debtCode: "ALL",
    pageSize: initialData.pageSize || 50,
  });

  const [searchInput, setSearchInput] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<JournalTransactionDTO | null>(
    null
  );
  const [formDate, setFormDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [formVoucherNo, setFormVoucherNo] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formDebitAccount, setFormDebitAccount] = useState("1114");
  const [formCreditAccount, setFormCreditAccount] = useState("1111");
  const [formAmount, setFormAmount] = useState(0);
  const [formProjectCode, setFormProjectCode] = useState("");
  const [formCustomProjectCode, setFormCustomProjectCode] = useState("");
  const [formDebtCode, setFormDebtCode] = useState("");
  const [formReceiptUrl, setFormReceiptUrl] = useState("");
  const [formReceiptName, setFormReceiptName] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] =
    useState<JournalTransactionDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{
    url: string;
    name: string;
  } | null>(null);

  const postableAccounts = useMemo(
    () => accounts.filter((a) => !a.isHeader),
    [accounts]
  );

  const accountNameMap = useMemo(
    () => new Map(accounts.map((a) => [a.code, a.name])),
    [accounts]
  );

  const projectCodeSet = useMemo(
    () => new Set(projects.map((p) => p.code)),
    [projects]
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const ym of availableMonths) {
      const y = ym.slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    }
    const currentYear = String(new Date().getFullYear());
    years.add(currentYear);
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [availableMonths]);

  const fetchJournals = useCallback(
    async (nextFilters: JournalFilterState, targetPage: number) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      try {
        const qs = buildFilterSearchParams(nextFilters, targetPage).toString();
        const res = await fetch(`/api/journal?${qs}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = (await res.json()) as {
          ok?: boolean;
          error?: string;
          items?: JournalTransactionDTO[];
          total?: number;
          totalAmount?: number;
          page?: number;
          pageSize?: number;
        };
        if (!res.ok || !json.ok) {
          setBanner({
            type: "error",
            text: json.error || "Gagal memuat data buku jurnal.",
          });
          return;
        }
        setLedger({
          items: json.items ?? [],
          total: json.total ?? 0,
          totalAmount: json.totalAmount ?? 0,
          page: json.page ?? targetPage,
          pageSize: json.pageSize ?? nextFilters.pageSize,
        });
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setBanner({
          type: "error",
          text: "Terjadi kesalahan jaringan saat memuat data jurnal.",
        });
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed === filtersRef.current.search) return;
      const next = { ...filtersRef.current, search: trimmed };
      setFilters(next);
      void fetchJournals(next, 1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, fetchJournals]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  function updateFilter<K extends keyof JournalFilterState>(
    key: K,
    value: JournalFilterState[K]
  ) {
    const next = { ...filters, [key]: value };
    setFilters(next);
    void fetchJournals(next, 1);
  }

  function resetAllFilters() {
    setSearchInput("");
    const next: JournalFilterState = {
      search: "",
      month: "ALL",
      year: "ALL",
      startDate: "",
      endDate: "",
      accountCode: "ALL",
      projectCode: "ALL",
      debtCode: "ALL",
      pageSize: filters.pageSize,
    };
    setFilters(next);
    void fetchJournals(next, 1);
  }

  const hasActiveFilters =
    filters.search !== "" ||
    filters.month !== "ALL" ||
    filters.year !== "ALL" ||
    filters.startDate !== "" ||
    filters.endDate !== "" ||
    filters.accountCode !== "ALL" ||
    filters.projectCode !== "ALL" ||
    filters.debtCode !== "ALL";

  const totalPages = Math.max(
    1,
    Math.ceil(ledger.total / Math.max(1, ledger.pageSize))
  );

  function openCreateModal() {
    const defaultDebit =
      postableAccounts.find((a) => a.code === "5150")?.code ||
      postableAccounts[0]?.code ||
      "";
    const defaultCredit =
      postableAccounts.find((a) => a.code === "1111")?.code ||
      postableAccounts[1]?.code ||
      postableAccounts[0]?.code ||
      "";

    setEditingTx(null);
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormVoucherNo("");
    setFormDescription("");
    setFormDebitAccount(defaultDebit);
    setFormCreditAccount(defaultCredit);
    setFormAmount(0);
    setFormProjectCode("");
    setFormCustomProjectCode("");
    setFormDebtCode("");
    setFormReceiptUrl("");
    setFormReceiptName("");
    setFormNotes("");
    setModalError(null);
    setModalOpen(true);
  }

  function openEditModal(tx: JournalTransactionDTO) {
    setEditingTx(tx);
    setFormDate(tx.date);
    setFormVoucherNo(tx.voucherNo);
    setFormDescription(tx.description);
    setFormDebitAccount(tx.debitAccount);
    setFormCreditAccount(tx.creditAccount);
    setFormAmount(tx.amount || tx.debit);

    if (!tx.projectCode) {
      setFormProjectCode("");
      setFormCustomProjectCode("");
    } else if (projectCodeSet.has(tx.projectCode)) {
      setFormProjectCode(tx.projectCode);
      setFormCustomProjectCode("");
    } else {
      setFormProjectCode("__CUSTOM__");
      setFormCustomProjectCode(tx.projectCode);
    }

    setFormDebtCode(tx.debtCode || "");
    setFormReceiptUrl(tx.receiptUrl || "");
    setFormReceiptName(tx.receiptName || "");
    setFormNotes(tx.notes || "");
    setModalError(null);
    setModalOpen(true);
  }

  async function handleReceiptFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      setModalError("Ukuran file lampiran maksimal 50 MB.");
      return;
    }

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", "JOURNAL_RECEIPT");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = (await res.json()) as {
        ok?: boolean;
        url?: string;
        fileName?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.url) {
        setModalError(json.error || "Gagal mengunggah lampiran jurnal.");
        return;
      }
      setModalError(null);
      setFormReceiptUrl(json.url);
      setFormReceiptName(json.fileName || file.name);
    } catch {
      setModalError("Gagal mengunggah file lampiran.");
    }
  }

  async function handleSaveJournal(e: React.FormEvent) {
    e.preventDefault();
    setModalError(null);

    if (!formDescription.trim()) {
      setModalError("Keterangan transaksi wajib diisi.");
      return;
    }
    if (formDebitAccount === formCreditAccount) {
      setModalError("Akun Debit dan Akun Kredit tidak boleh sama.");
      return;
    }
    if (!Number.isFinite(formAmount) || formAmount <= 0) {
      setModalError("Nominal transaksi harus lebih besar dari Rp 0.");
      return;
    }
    if (
      formReceiptUrl.trim() &&
      !isSafeAssetUrl(formReceiptUrl.trim(), { allowPdfDataUri: true })
    ) {
      setModalError(
        "URL lampiran tidak valid atau tidak aman. Gunakan path '/', http(s), atau data URI gambar/PDF."
      );
      return;
    }

    const resolvedProjectCode =
      formProjectCode === "__CUSTOM__"
        ? formCustomProjectCode.trim()
        : formProjectCode.trim();

    setSubmitting(true);
    try {
      const payload = {
        date: formDate,
        voucherNo: formVoucherNo.trim() || undefined,
        description: formDescription.trim(),
        debitAccount: formDebitAccount,
        creditAccount: formCreditAccount,
        amount: formAmount,
        projectCode: resolvedProjectCode || null,
        debtCode: formDebtCode.trim() || null,
        receiptUrl: formReceiptUrl.trim() || null,
        receiptName: formReceiptName.trim() || null,
        notes: formNotes.trim() || null,
      };

      const url = editingTx
        ? `/api/journal/${encodeURIComponent(editingTx.id)}`
        : "/api/journal";

      const res = await fetch(url, {
        method: editingTx ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal menyimpan transaksi jurnal.");
        return;
      }

      setModalOpen(false);
      await fetchJournals(filters, editingTx ? ledger.page : 1);
      router.refresh();
      setBanner({
        type: "success",
        text: editingTx
          ? `Jurnal ${editingTx.voucherNo} berhasil diperbarui.`
          : "Transaksi jurnal baru berhasil diposting.",
      });
    } catch {
      setModalError("Terjadi kesalahan jaringan saat menyimpan jurnal.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/journal/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setBanner({
          type: "error",
          text: json.error || "Gagal menghapus transaksi jurnal.",
        });
        setDeleteTarget(null);
        return;
      }

      const nextPage =
        ledger.items.length <= 1 && ledger.page > 1
          ? ledger.page - 1
          : ledger.page;
      await fetchJournals(filters, nextPage);
      router.refresh();
      setBanner({
        type: "success",
        text: `Transaksi ${deleteTarget.voucherNo} berhasil dihapus.`,
      });
      setDeleteTarget(null);
    } catch {
      setBanner({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menghapus jurnal.",
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const allItems: JournalTransactionDTO[] = [];
      let currentPage = 1;
      let totalExpected = ledger.total;

      while (true) {
        const qs = buildFilterSearchParams(
          filters,
          currentPage,
          1000
        ).toString();
        const res = await fetch(`/api/journal?${qs}`, { cache: "no-store" });
        const json = (await res.json()) as {
          ok?: boolean;
          items?: JournalTransactionDTO[];
          total?: number;
        };
        if (!res.ok || !json.ok || !json.items) {
          throw new Error("Gagal mengambil data ekspor jurnal.");
        }
        allItems.push(...json.items);
        totalExpected = json.total ?? allItems.length;
        if (json.items.length < 1000 || allItems.length >= totalExpected) {
          break;
        }
        currentPage += 1;
      }

      const headers = [
        "Tanggal",
        "No Voucher",
        "Keterangan",
        "Akun Debit",
        "Nama Akun Debit",
        "Akun Kredit",
        "Nama Akun Kredit",
        "Nominal",
        "Kode Project",
        "Kode Hutang/Piutang",
        "Status",
        "Dibuat Oleh",
      ];

      const rows = allItems.map((tx) => [
        tx.date,
        tx.voucherNo,
        tx.description,
        tx.debitAccount,
        accountNameMap.get(tx.debitAccount) ?? "",
        tx.creditAccount,
        accountNameMap.get(tx.creditAccount) ?? "",
        tx.amount,
        tx.projectCode ?? "",
        tx.debtCode ?? "",
        tx.status,
        tx.createdByName || tx.createdBy,
      ]);

      await exportTableToXlsx(
        `Jurnal_Umum_${new Date().toISOString().slice(0, 10)}.xlsx`,
        headers,
        rows,
        "Buku Jurnal Umum"
      );
    } catch {
      setBanner({
        type: "error",
        text: "Gagal mengekspor CSV buku jurnal umum.",
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-accent-strong" />
            <h1 className="text-xl sm:text-2xl font-bold text-ink">
              Buku Jurnal Umum
            </h1>
            <InfoTip text="Buku Jurnal Umum double-entry terhubung langsung dengan COA, periode tutup buku, dan laporan keuangan." />
          </div>
          <p className="text-xs sm:text-sm text-ink-muted mt-1">
            Pencatatan transaksi akuntansi double-entry dengan filter server-side
            dan penguncian periode tutup buku otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button variant="unstyled"
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || ledger.total === 0}
            className="px-3.5 py-2 rounded-xl bg-success hover:bg-success text-white font-semibold text-xs inline-flex items-center gap-2 shadow-2xs cursor-pointer transition disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>Export Excel</span>
          </Button>

          {canCreate && (
            <Button variant="unstyled"
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-semibold text-xs inline-flex items-center gap-2 shadow-2xs cursor-pointer transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Input Jurnal Baru</span>
            </Button>
          )}
        </div>
      </div>

      {banner && (
        <div
          role="alert"
          className={`rounded-xl px-4 py-3 border text-xs flex items-center justify-between gap-3 ${
            banner.type === "success"
              ? "bg-success-soft border-success/30 text-success"
              : "bg-danger-soft border-danger/30 text-danger"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-success" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-danger" />
            )}
            <span className="font-medium">{banner.text}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded hover:bg-ink/5 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block">
            Total Transaksi Cocok
          </span>
          <span className="text-xl font-extrabold text-ink mt-1 block font-mono">
            {ledger.total.toLocaleString("id-ID")} baris
          </span>
        </div>

        <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block">
            Akumulasi Nominal Filter
          </span>
          <span
            className="text-xl font-extrabold text-accent-strong mt-1 block font-mono"
            title={formatRealIDR(ledger.totalAmount)}
          >
            {formatIDR(ledger.totalAmount)}
          </span>
        </div>

        <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block">
            Status Keseimbangan
          </span>
          <div className="flex items-center gap-2 mt-1">
            <ArrowLeftRight className="w-4 h-4 text-success" />
            <span className="text-sm font-bold text-success">
              BALANCE (Debit = Kredit)
            </span>
          </div>
        </div>
      </div>

      {/* Server Filter Controls */}
      <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-2.5" />
            <Input unstyled
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari keterangan, no. voucher, akun, kode project/H&P..."
              className="pl-8 pr-8 py-1.5 text-xs border border-line-strong rounded-xl w-full focus:outline-hidden focus:ring-1 focus:ring-accent"
            />
            {searchInput && (
              <Button variant="unstyled"
                type="button"
                onClick={() => setSearchInput("")}
                className="absolute right-2.5 top-2 text-ink-subtle hover:text-ink-muted cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>

          <select
            value={filters.year}
            onChange={(e) => updateFilter("year", e.target.value)}
            aria-label="Filter tahun"
            className="px-3 py-1.5 text-xs border border-line-strong rounded-xl bg-surface"
          >
            <option value="ALL">Semua Tahun</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Tahun: {y}
              </option>
            ))}
          </select>

          <select
            value={filters.month}
            onChange={(e) => updateFilter("month", e.target.value)}
            aria-label="Filter bulan"
            className="px-3 py-1.5 text-xs border border-line-strong rounded-xl bg-surface"
          >
            <option value="ALL">Semua Bulan</option>
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                Bulan: {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-center">
          <select
            value={filters.accountCode}
            onChange={(e) => updateFilter("accountCode", e.target.value)}
            aria-label="Filter akun COA"
            className="px-3 py-1.5 text-xs border border-line-strong rounded-xl bg-surface"
          >
            <option value="ALL">Semua Akun COA</option>
            {postableAccounts.map((a) => (
              <option key={a.code} value={a.code}>
                {a.code} — {a.name}
              </option>
            ))}
          </select>

          <select
            value={filters.projectCode}
            onChange={(e) => updateFilter("projectCode", e.target.value)}
            aria-label="Filter kode project"
            className="px-3 py-1.5 text-xs border border-line-strong rounded-xl bg-surface"
          >
            <option value="ALL">Semua Kode Project</option>
            {projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>

          <select
            value={filters.debtCode}
            onChange={(e) => updateFilter("debtCode", e.target.value)}
            aria-label="Filter kode hutang piutang"
            className="px-3 py-1.5 text-xs border border-line-strong rounded-xl bg-surface"
          >
            <option value="ALL">Semua Kode H&amp;P</option>
            {debtCodes.map((d) => (
              <option key={d.code} value={d.code}>
                {d.code} — {d.ownerName}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
            <Input unstyled
              type="date"
              value={filters.startDate}
              onChange={(e) => updateFilter("startDate", e.target.value)}
              aria-label="Tanggal mulai"
              title="Tanggal Mulai"
              className="px-2 py-1.5 text-xs border border-line-strong rounded-xl w-full"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Input unstyled
              type="date"
              value={filters.endDate}
              onChange={(e) => updateFilter("endDate", e.target.value)}
              aria-label="Tanggal akhir"
              title="Tanggal Akhir"
              className="px-2 py-1.5 text-xs border border-line-strong rounded-xl w-full"
            />
            {hasActiveFilters && (
              <Button variant="unstyled"
                type="button"
                onClick={resetAllFilters}
                className="px-2.5 py-1.5 rounded-xl bg-soft hover:bg-soft text-ink-muted font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                title="Reset semua filter"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Ledger Data Table + Mobile Cards */}
      <div className="bg-surface border border-line rounded-2xl shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-line bg-canvas/60 flex items-center justify-between text-xs">
          <span className="font-bold text-ink">
            Menampilkan {ledger.items.length} dari {ledger.total} transaksi
          </span>
          {loading && (
            <span className="inline-flex items-center gap-1.5 text-accent-strong font-semibold">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Memuat data...
            </span>
          )}
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-line">
          {ledger.items.length === 0 ? (
            <div className="py-10 text-center text-ink-subtle text-xs">
              Tidak ada transaksi jurnal yang cocok.
            </div>
          ) : (
            ledger.items.map((tx) => {
              const safeReceipt =
                tx.receiptUrl &&
                isSafeAssetUrl(tx.receiptUrl, { allowPdfDataUri: true });
              return (
                <div key={tx.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-ink-muted">
                        {tx.date}
                      </span>
                      <span className="block font-mono text-[10px] text-ink-subtle">
                        {tx.voucherNo}
                      </span>
                    </div>
                    <span
                      className="font-mono font-extrabold text-sm text-ink"
                      title={formatRealIDR(tx.amount)}
                    >
                      {formatIDR(tx.amount)}
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-ink leading-snug">
                    {tx.description}
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-[11px] bg-canvas p-2.5 rounded-xl border border-line">
                    <div>
                      <span className="text-ink-subtle block text-[10px]">
                        Debit
                      </span>
                      <span className="font-mono font-bold text-ink">
                        {tx.debitAccount}
                      </span>
                      <span className="text-[10px] text-ink-muted block truncate">
                        {accountNameMap.get(tx.debitAccount) ?? ""}
                      </span>
                    </div>
                    <div>
                      <span className="text-ink-subtle block text-[10px]">
                        Kredit
                      </span>
                      <span className="font-mono font-bold text-ink">
                        {tx.creditAccount}
                      </span>
                      <span className="text-[10px] text-ink-muted block truncate">
                        {accountNameMap.get(tx.creditAccount) ?? ""}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tx.projectCode && (
                        <span className="px-2 py-0.5 rounded bg-accent-soft text-accent-strong font-mono font-bold text-[10px]">
                          {tx.projectCode}
                        </span>
                      )}
                      {tx.debtCode && (
                        <span className="px-2 py-0.5 rounded bg-info-soft text-info font-mono font-bold text-[10px]">
                          {tx.debtCode}
                        </span>
                      )}
                      {safeReceipt && (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              url: tx.receiptUrl!,
                              name: tx.receiptName || "Lampiran Bukti",
                            })
                          }
                          className="px-2 py-0.5 rounded bg-soft hover:bg-accent-soft text-accent-strong text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Bukti</span>
                        </Button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {canUpdate && (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => openEditModal(tx)}
                          className="px-2.5 py-1 text-ink-muted hover:text-accent-strong rounded-lg bg-soft text-xs font-semibold cursor-pointer"
                        >
                          Edit
                        </Button>
                      )}
                      {canDelete && (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => setDeleteTarget(tx)}
                          className="px-2.5 py-1 text-danger hover:text-danger rounded-lg bg-danger-soft text-xs font-semibold cursor-pointer"
                        >
                          Hapus
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-canvas shadow-2xs">
              <tr className="bg-canvas text-ink-muted uppercase border-b border-line">
                <th className="py-2.5 px-3 text-left font-bold">Tanggal</th>
                <th className="py-2.5 px-3 text-left font-bold">Voucher</th>
                <th className="py-2.5 px-3 text-left font-bold">Keterangan</th>
                <th className="py-2.5 px-3 text-left font-bold">Debit</th>
                <th className="py-2.5 px-3 text-left font-bold">Kredit</th>
                <th className="py-2.5 px-3 text-right font-bold">Nominal</th>
                <th className="py-2.5 px-3 text-center font-bold">Kode</th>
                <th className="py-2.5 px-3 text-right font-bold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ledger.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 text-center text-ink-subtle italic"
                  >
                    Tidak ada transaksi jurnal yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                ledger.items.map((tx) => {
                  const safeReceipt =
                    tx.receiptUrl &&
                    isSafeAssetUrl(tx.receiptUrl, { allowPdfDataUri: true });
                  return (
                    <tr key={tx.id} className="hover:bg-canvas/80">
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-ink-muted">
                        {tx.date}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-ink-muted">
                        {tx.voucherNo}
                      </td>
                      <td className="py-2.5 px-3 text-ink font-medium max-w-md">
                        <div>{tx.description}</div>
                        {tx.notes && (
                          <div className="text-[11px] text-ink-subtle mt-0.5">
                            {tx.notes}
                          </div>
                        )}
                        {safeReceipt && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                url: tx.receiptUrl!,
                                name: tx.receiptName || "Lampiran Bukti",
                              })
                            }
                            className="mt-1 px-2 py-0.5 rounded bg-accent-soft hover:bg-info-soft text-accent-strong text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>{tx.receiptName || "Lihat Bukti"}</span>
                          </Button>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-mono font-bold text-ink">
                          {tx.debitAccount}
                        </span>
                        <span className="text-[10px] text-ink-subtle block">
                          {accountNameMap.get(tx.debitAccount) ?? ""}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-mono font-bold text-ink">
                          {tx.creditAccount}
                        </span>
                        <span className="text-[10px] text-ink-subtle block">
                          {accountNameMap.get(tx.creditAccount) ?? ""}
                        </span>
                      </td>
                      <td
                        className="py-2.5 px-3 text-right font-mono font-semibold text-ink whitespace-nowrap"
                        title={formatRealIDR(tx.amount)}
                      >
                        {formatIDR(tx.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1">
                          {tx.projectCode && (
                            <span className="px-2 py-0.5 rounded bg-accent-soft text-accent-strong font-mono font-bold text-[10px]">
                              {tx.projectCode}
                            </span>
                          )}
                          {tx.debtCode && (
                            <span className="px-2 py-0.5 rounded bg-info-soft text-info font-mono font-bold text-[10px]">
                              {tx.debtCode}
                            </span>
                          )}
                          {!tx.projectCode && !tx.debtCode && (
                            <span className="text-ink-subtle">-</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {canUpdate || canDelete ? (
                          <div className="inline-flex items-center gap-1">
                            {canUpdate && (
                              <Button variant="unstyled"
                                type="button"
                                onClick={() => openEditModal(tx)}
                                className="p-1.5 text-ink-subtle hover:text-accent-strong rounded-lg hover:bg-accent-soft cursor-pointer transition"
                                title="Edit Jurnal"
                                aria-label={`Edit jurnal ${tx.voucherNo}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            {canDelete && (
                              <Button variant="unstyled"
                                type="button"
                                onClick={() => setDeleteTarget(tx)}
                                className="p-1.5 text-ink-subtle hover:text-danger rounded-lg hover:bg-danger-soft cursor-pointer transition"
                                title="Hapus Jurnal"
                                aria-label={`Hapus jurnal ${tx.voucherNo}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] text-ink-subtle"
                            title="Memerlukan izin journal.update / journal.delete"
                          >
                            <Lock className="w-3 h-3" />
                            Terkunci
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-line bg-canvas/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-ink-muted">
            <span>Baris per halaman:</span>
            <select
              value={filters.pageSize}
              onChange={(e) => updateFilter("pageSize", Number(e.target.value))}
              className="px-2 py-1 border border-line-strong rounded-lg bg-surface text-xs"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="unstyled"
              type="button"
              disabled={loading || ledger.page <= 1}
              onClick={() => fetchJournals(filters, ledger.page - 1)}
              className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-canvas text-ink-muted font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Sebelumnya</span>
            </Button>
            <span className="font-mono font-semibold text-ink-muted px-2">
              Halaman {ledger.page} / {totalPages}
            </span>
            <Button variant="unstyled"
              type="button"
              disabled={loading || ledger.page >= totalPages}
              onClick={() => fetchJournals(filters, ledger.page + 1)}
              className="px-3 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-canvas text-ink-muted font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <span>Berikutnya</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Add / Edit Journal Modal */}
      {modalOpen && (
        <ModalShell
          title={
            editingTx
              ? `Edit Transaksi Jurnal — ${editingTx.voucherNo}`
              : "Input Transaksi Jurnal Baru"
          }
          subtitle="Entri double-entry tervalidasi terhadap Chart of Accounts dan periode tutup buku."
          onClose={() => !submitting && setModalOpen(false)}
          size="lg"
          footer={
            <>
              <Button variant="unstyled"
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={submitting}
                className="px-4 py-2 border border-line-strong rounded-xl text-xs font-semibold text-ink-muted hover:bg-canvas cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                form="journal-entry-form"
                disabled={submitting}
                className="px-5 py-2 bg-accent-strong hover:bg-accent-strong-hover text-white font-bold text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {editingTx ? "Simpan Perubahan" : "Posting Jurnal"}
                </span>
              </Button>
            </>
          }
        >
          <form
            id="journal-entry-form"
            onSubmit={handleSaveJournal}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs"
          >
            {modalError && (
              <div className="sm:col-span-2 bg-danger-soft border border-danger/30 text-danger rounded-xl px-3.5 py-2.5 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-danger" />
                <span>{modalError}</span>
              </div>
            )}

            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Tanggal Transaksi
              </label>
              <Input unstyled
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full px-3 py-2 border border-line-strong rounded-xl"
              />
            </div>

            <div>
              <label className="block font-bold text-ink-muted mb-1">
                No. Voucher (Opsional)
              </label>
              <Input unstyled
                type="text"
                value={formVoucherNo}
                onChange={(e) => setFormVoucherNo(e.target.value)}
                placeholder="Otomatis JV-YYYYMMDD-XXXX jika kosong"
                className="w-full px-3 py-2 border border-line-strong rounded-xl font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-ink-muted mb-1">
                Keterangan Transaksi
              </label>
              <Input unstyled
                type="text"
                required
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Pembelian barang PO / Biaya kirim / Gaji / Operasional"
                className="w-full px-3 py-2 border border-line-strong rounded-xl"
              />
            </div>

            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Akun Debit
              </label>
              <select
                value={formDebitAccount}
                onChange={(e) => setFormDebitAccount(e.target.value)}
                className="w-full px-3 py-2 border border-line-strong rounded-xl bg-surface"
              >
                {postableAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Akun Kredit
              </label>
              <select
                value={formCreditAccount}
                onChange={(e) => setFormCreditAccount(e.target.value)}
                className="w-full px-3 py-2 border border-line-strong rounded-xl bg-surface"
              >
                {postableAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Nominal (Rp)
              </label>
              <CurrencyInput
                required
                value={formAmount}
                onChange={setFormAmount}
                placeholder="0"
                className="w-full px-3 py-2 border border-line-strong rounded-xl font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Kode Hutang / Piutang (Opsional)
              </label>
              <select
                value={formDebtCode}
                onChange={(e) => setFormDebtCode(e.target.value)}
                className="w-full px-3 py-2 border border-line-strong rounded-xl bg-surface"
              >
                <option value="">— Tidak Ada —</option>
                {debtCodes.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code} — {d.ownerName} ({d.type})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Kode Project (Opsional)
                </label>
                <select
                  value={formProjectCode}
                  onChange={(e) => setFormProjectCode(e.target.value)}
                  className="w-full px-3 py-2 border border-line-strong rounded-xl bg-surface"
                >
                  <option value="">— Umum / Non-Project —</option>
                  {projects.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.code} — {p.name}
                      {p.poNumber ? ` (PO ${p.poNumber})` : ""}
                    </option>
                  ))}
                  <option value="__CUSTOM__">
                    Input Kode Kustom (PAJAK, CLOSING, dll.)
                  </option>
                </select>
              </div>

              {formProjectCode === "__CUSTOM__" && (
                <div>
                  <label className="block font-bold text-ink-muted mb-1">
                    Kode Project Kustom
                  </label>
                  <Input unstyled
                    type="text"
                    value={formCustomProjectCode}
                    onChange={(e) =>
                      setFormCustomProjectCode(e.target.value.toUpperCase())
                    }
                    placeholder="Contoh: PAJAK atau OPERASIONAL"
                    className="w-full px-3 py-2 border border-line-strong rounded-xl font-mono"
                  />
                </div>
              )}
            </div>

            <div className="sm:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block font-bold text-ink-muted">
                  Lampiran Bukti / Nota (Opsional)
                </label>
                <label className="px-2.5 py-1 rounded-lg bg-soft hover:bg-soft text-ink-muted font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah Gambar / PDF</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                    onChange={handleReceiptFileChange}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input unstyled
                  type="text"
                  value={formReceiptUrl}
                  onChange={(e) => setFormReceiptUrl(e.target.value)}
                  placeholder="URL /uploads/... atau https://..."
                  className="w-full px-3 py-2 border border-line-strong rounded-xl font-mono text-[11px]"
                />
                <Input unstyled
                  type="text"
                  value={formReceiptName}
                  onChange={(e) => setFormReceiptName(e.target.value)}
                  placeholder="Nama lampiran (mis. nota-pembelian.pdf)"
                  className="w-full px-3 py-2 border border-line-strong rounded-xl"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-ink-muted mb-1">
                Catatan Tambahan (Opsional)
              </label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Catatan internal akuntansi..."
                className="w-full px-3 py-2 border border-line-strong rounded-xl"
              />
            </div>
          </form>
        </ModalShell>
      )}

      {/* Delete Confirmation Modal */}
      {canDelete && (
        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          title="Hapus Transaksi Jurnal"
          message={
            deleteTarget
              ? `Apakah Anda yakin ingin menghapus transaksi ${deleteTarget.voucherNo} ("${deleteTarget.description}") senilai ${formatIDR(deleteTarget.amount)}? Transaksi pada periode yang telah ditutup buku tidak dapat dihapus.`
              : ""
          }
          variant="danger"
          confirmLabel="Hapus Jurnal"
          cancelLabel="Batal"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => !deleting && setDeleteTarget(null)}
        />
      )}

      {/* Safe Receipt Preview Modal */}
      {previewDoc &&
        isSafeAssetUrl(previewDoc.url, { allowPdfDataUri: true }) && (
          <ModalShell
            title={previewDoc.name}
            subtitle="Pratinjau lampiran bukti transaksi jurnal"
            onClose={() => setPreviewDoc(null)}
            size="lg"
            footer={
              <a
                href={previewDoc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka di Tab Baru</span>
              </a>
            }
          >
            {previewDoc.url.startsWith("data:application/pdf") ||
            previewDoc.url.toLowerCase().endsWith(".pdf") ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs text-ink-muted">
                  <FileText className="w-4 h-4 text-accent-strong" />
                  <span>{previewDoc.name}</span>
                </div>
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.name}
                  className="w-full h-[60vh] rounded-xl border border-line"
                />
              </div>
            ) : (
              <div className="flex items-center justify-center bg-canvas rounded-xl p-4 border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewDoc.url}
                  alt={previewDoc.name}
                  className="max-h-[65vh] w-auto object-contain rounded-lg"
                />
              </div>
            )}
          </ModalShell>
        )}
    </div>
  );
}
