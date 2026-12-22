"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Printer,
  ReceiptText,
  RotateCcw,
  Scale,
  ShieldAlert,
} from "lucide-react";
import InfoTip from "@/components/ui/InfoTip";
import { formatIDR as baseFormatIDR } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { exportTableToXlsx, type ExportCellValue as CsvCellValue } from "@/lib/export-excel";
import type { AccountDTO } from "@/services/accounting/coa-service";
import type {
  AccountLedger,
  BalanceSheetReport,
  DebtSummaryReport,
  IncomeStatementReport,
  ReportAccountSummary,
  ReportCompanySummary,
} from "@/services/accounting/report-service";

export type ReportTabKey =
  | "neraca"
  | "labarugi"
  | "bukubesar"
  | "hutang_piutang"
  | "pajak";

export interface ReportsViewProps {
  initialBalanceSheet: BalanceSheetReport;
  initialIncomeStatement: IncomeStatementReport;
  initialLedgers: AccountLedger[];
  initialDebtSummary: DebtSummaryReport;
  company: ReportCompanySummary;
  accounts: AccountDTO[];
  availableMonths: string[];
  taxPanelSlot?: React.ReactNode;
}

const MONTH_OPTIONS = [
  { value: "ALL", label: "Semua Periode (YTD)" },
  { value: "01", label: "Januari" },
  { value: "02", label: "Februari" },
  { value: "03", label: "Maret" },
  { value: "04", label: "April" },
  { value: "05", label: "Mei" },
  { value: "06", label: "Juni" },
  { value: "07", label: "Juli" },
  { value: "08", label: "Agustus" },
  { value: "09", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
  { value: "CUSTOM", label: "Rentang Tanggal Kustom" },
] as const;

interface PeriodQueryState {
  yearFilter: string;
  monthFilter: string;
  customStart: string;
  customEnd: string;
}

function buildReportSearchParams(
  period: PeriodQueryState,
  extra?: Record<string, string>
): URLSearchParams {
  const params = new URLSearchParams();
  if (period.monthFilter === "CUSTOM") {
    params.set("month", "CUSTOM");
    if (period.customStart) params.set("startDate", period.customStart);
    if (period.customEnd) params.set("endDate", period.customEnd);
  } else {
    if (period.yearFilter && period.yearFilter !== "ALL") {
      params.set("year", period.yearFilter);
    }
    if (period.monthFilter && period.monthFilter !== "ALL") {
      params.set("month", period.monthFilter);
    }
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      params.set(k, v);
    }
  }
  return params;
}

function buildCompanyFileTag(name: string): string {
  const cleaned = name
    .replace(/^(PT|CV|UD)\.?\s+/i, "")
    .trim()
    .split(/\s+/)[0];
  const tag = (cleaned || "Laporan").replace(/[^a-zA-Z0-9]/g, "");
  return tag || "Laporan";
}

/**
 * Interactive Financial Reports client view (Neraca, Laba Rugi, Buku Besar, Rekap Hutang & Piutang)
 * backed by `/api/reports/*` with exact decimal toggle, drill-down, CSV export, and printable layout.
 */
export default function ReportsView({
  initialBalanceSheet,
  initialIncomeStatement,
  initialLedgers,
  initialDebtSummary,
  company,
  accounts,
  availableMonths,
  taxPanelSlot,
}: ReportsViewProps) {
  const [activeTab, setActiveTab] = useState<ReportTabKey>("neraca");
  const [decimalDisplayMode, setDecimalDisplayMode] = useState<
    "ROUNDED" | "REAL"
  >("ROUNDED");
  const [showDiagnosticDetails, setShowDiagnosticDetails] = useState(false);

  const [balanceSheet, setBalanceSheet] =
    useState<BalanceSheetReport>(initialBalanceSheet);
  const [incomeStatement, setIncomeStatement] = useState<IncomeStatementReport>(
    initialIncomeStatement
  );
  const [ledgers, setLedgers] = useState<AccountLedger[]>(initialLedgers);
  const [debtSummary, setDebtSummary] =
    useState<DebtSummaryReport>(initialDebtSummary);

  const [yearFilter, setYearFilter] = useState<string>("ALL");
  const [monthFilter, setMonthFilter] = useState<string>("ALL");
  const defaultYear = String(company.periodYear || new Date().getFullYear());
  const [customStart, setCustomStart] = useState<string>(`${defaultYear}-01-01`);
  const [customEnd, setCustomEnd] = useState<string>(
    company.legacyCutoffDate || `${defaultYear}-12-31`
  );
  const [selectedLedgerAccount, setSelectedLedgerAccount] =
    useState<string>("ALL_ACTIVE");

  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const formatMoney = useCallback(
    (amount: number) =>
      baseFormatIDR(amount, { exactDecimals: decimalDisplayMode === "REAL" }),
    [decimalDisplayMode]
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    if (company.periodYear) {
      years.add(String(company.periodYear));
    }
    for (const ym of availableMonths) {
      const y = ym.slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [availableMonths, company.periodYear]);

  const nonHeaderAccounts = useMemo(
    () => accounts.filter((a) => !a.isHeader),
    [accounts]
  );

  const refreshReports = useCallback(
    async (nextPeriod: PeriodQueryState, ledgerAccount: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setErrorBanner(null);

      try {
        const baseQs = buildReportSearchParams(nextPeriod).toString();
        const glQs = buildReportSearchParams(nextPeriod, {
          accountCode: ledgerAccount || "ALL_ACTIVE",
        }).toString();

        const [bsRes, pnlRes, glRes, debtRes] = await Promise.all([
          fetch(`/api/reports/balance-sheet?${baseQs}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
          fetch(`/api/reports/income-statement?${baseQs}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
          fetch(`/api/reports/general-ledger?${glQs}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
          fetch(`/api/reports/debt-summary?${baseQs}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
        ]);

        const [bsJson, pnlJson, glJson, debtJson] = (await Promise.all([
          bsRes.json(),
          pnlRes.json(),
          glRes.json(),
          debtRes.json(),
        ])) as [
          { ok?: boolean; error?: string; report?: BalanceSheetReport },
          { ok?: boolean; error?: string; report?: IncomeStatementReport },
          {
            ok?: boolean;
            error?: string;
            ledgers?: AccountLedger[];
            ledger?: AccountLedger;
          },
          { ok?: boolean; error?: string; summary?: DebtSummaryReport },
        ];

        if (!bsRes.ok || !bsJson.ok || !bsJson.report) {
          throw new Error(bsJson.error || "Gagal memuat Neraca.");
        }
        if (!pnlRes.ok || !pnlJson.ok || !pnlJson.report) {
          throw new Error(pnlJson.error || "Gagal memuat Laba Rugi.");
        }
        if (!glRes.ok || !glJson.ok) {
          throw new Error(glJson.error || "Gagal memuat Buku Besar.");
        }
        if (!debtRes.ok || !debtJson.ok || !debtJson.summary) {
          throw new Error(
            debtJson.error || "Gagal memuat Rekap Hutang & Piutang."
          );
        }

        setBalanceSheet(bsJson.report);
        setIncomeStatement(pnlJson.report);
        setLedgers(
          glJson.ledgers ?? (glJson.ledger ? [glJson.ledger] : [])
        );
        setDebtSummary(debtJson.summary);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setErrorBanner(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memuat laporan keuangan."
        );
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
          abortRef.current = null;
        }
      }
    },
    []
  );

  const refreshGeneralLedgerOnly = useCallback(
    async (period: PeriodQueryState, ledgerAccount: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setErrorBanner(null);

      try {
        const glQs = buildReportSearchParams(period, {
          accountCode: ledgerAccount,
        }).toString();
        const res = await fetch(`/api/reports/general-ledger?${glQs}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = (await res.json()) as {
          ok?: boolean;
          error?: string;
          ledgers?: AccountLedger[];
          ledger?: AccountLedger;
        };
        if (!res.ok || !json.ok) {
          throw new Error(json.error || "Gagal memuat Buku Besar.");
        }
        setLedgers(json.ledgers ?? (json.ledger ? [json.ledger] : []));
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setErrorBanner(
          err instanceof Error ? err.message : "Gagal memuat Buku Besar."
        );
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
          abortRef.current = null;
        }
      }
    },
    []
  );

  function getCurrentPeriod(): PeriodQueryState {
    return { yearFilter, monthFilter, customStart, customEnd };
  }

  function handlePeriodChange(patch: Partial<PeriodQueryState>) {
    const next: PeriodQueryState = {
      yearFilter: patch.yearFilter ?? yearFilter,
      monthFilter: patch.monthFilter ?? monthFilter,
      customStart: patch.customStart ?? customStart,
      customEnd: patch.customEnd ?? customEnd,
    };
    setYearFilter(next.yearFilter);
    setMonthFilter(next.monthFilter);
    setCustomStart(next.customStart);
    setCustomEnd(next.customEnd);
    void refreshReports(next, selectedLedgerAccount);
  }

  function handleApplyCutoffPreset() {
    if (!company.legacyCutoffDate) return;
    handlePeriodChange({
      monthFilter: "CUSTOM",
      customStart: "",
      customEnd: company.legacyCutoffDate,
    });
  }

  function handleResetFilters() {
    handlePeriodChange({
      yearFilter: "ALL",
      monthFilter: "ALL",
      customStart: `${defaultYear}-01-01`,
      customEnd: company.legacyCutoffDate || `${defaultYear}-12-31`,
    });
  }

  function handleLedgerAccountChange(nextAccount: string) {
    setSelectedLedgerAccount(nextAccount);
    void refreshGeneralLedgerOnly(getCurrentPeriod(), nextAccount);
  }

  function handleDrillDownLedger(accountCode: string) {
    setSelectedLedgerAccount(accountCode);
    setActiveTab("bukubesar");
    void refreshGeneralLedgerOnly(getCurrentPeriod(), accountCode);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const periodLabel = useMemo(() => {
    if (monthFilter === "CUSTOM") {
      if (customStart && customEnd) {
        return `Periode ${customStart} s/d ${customEnd}`;
      }
      if (customEnd) {
        return `Cut-off s/d ${customEnd}`;
      }
      if (customStart) {
        return `Mulai ${customStart}`;
      }
      return "Rentang Tanggal Kustom";
    }
    const monthName =
      MONTH_OPTIONS.find((m) => m.value === monthFilter)?.label ||
      "Semua Periode (YTD)";
    const yearSuffix =
      yearFilter === "ALL" ? "Semua Tahun" : `Tahun ${yearFilter}`;
    return `${monthName} (${yearSuffix})`;
  }, [monthFilter, yearFilter, customStart, customEnd]);

  const signatureDateLabel = useMemo(() => {
    const cityPrefix = company.city ? `${company.city}, ` : "";
    if (monthFilter === "CUSTOM" && customEnd) {
      return `${cityPrefix}Cut-off ${customEnd}`;
    }
    const yr =
      yearFilter === "ALL"
        ? String(company.periodYear || 2026)
        : yearFilter;
    return `${cityPrefix}31 Desember ${yr}`;
  }, [company.city, company.periodYear, monthFilter, customEnd, yearFilter]);

  const piutangBarang1114 =
    balanceSheet.currentAssets.find((a) => a.account.code === "1114")
      ?.balance ?? 0;
  const piutangInvoice1115 =
    balanceSheet.currentAssets.find((a) => a.account.code === "1115")
      ?.balance ?? 0;
  const inventarisBalance =
    balanceSheet.fixedAssets.find((a) => a.account.code === "1220")?.balance ??
    balanceSheet.fixedAssets.find((a) => a.account.code === "1201")?.balance ??
    0;
  const akumPenyusutanBalance =
    balanceSheet.fixedAssets.find((a) => a.account.code === "1230")?.balance ??
    balanceSheet.fixedAssets.find((a) => a.account.code === "1202")?.balance ??
    0;

  const balanceSheetAccountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of [
      ...balanceSheet.currentAssets,
      ...balanceSheet.fixedAssets,
      ...balanceSheet.liabilities,
      ...balanceSheet.equities,
    ]) {
      map.set(r.account.code, r.balance);
    }
    return map;
  }, [balanceSheet]);

  function handleExportActiveTab() {
    const tag = buildCompanyFileTag(company.name);
    const suffix =
      monthFilter === "CUSTOM"
        ? customEnd || "CUSTOM"
        : `${yearFilter}_${monthFilter}`;

    if (activeTab === "neraca") {
      const headers = ["Kelompok", "Kode Akun", "Nama Akun", "Saldo (Rp)"];
      const rows: CsvCellValue[][] = [
        ...balanceSheet.currentAssets.map((a) => [
          "Aktiva Lancar",
          a.account.code,
          a.account.name,
          a.balance,
        ]),
        ["Subtotal Aktiva Lancar", "", "", balanceSheet.totalCurrentAssets],
        ...balanceSheet.fixedAssets.map((a) => [
          "Aktiva Tetap",
          a.account.code,
          a.account.name,
          a.balance,
        ]),
        ["Subtotal Aktiva Tetap", "", "", balanceSheet.totalFixedAssets],
        ["TOTAL AKTIVA", "", "", balanceSheet.totalAssets],
        ...balanceSheet.liabilities.map((a) => [
          "Kewajiban / Hutang",
          a.account.code,
          a.account.name,
          a.balance,
        ]),
        ["Subtotal Hutang", "", "", balanceSheet.totalLiabilities],
        ...balanceSheet.equities.map((a) => [
          "Ekuitas",
          a.account.code,
          a.account.name,
          a.balance,
        ]),
        ["Subtotal Ekuitas", "", "", balanceSheet.totalEquity],
        [
          "TOTAL HUTANG + EKUITAS",
          "",
          "",
          balanceSheet.totalLiabilitiesAndEquity,
        ],
      ];
      void exportTableToXlsx(`Neraca_${tag}_${suffix}`, headers, rows);
      return;
    }

    if (activeTab === "labarugi") {
      const headers = ["Kelompok", "Kode Akun", "Nama Akun", "Nominal (Rp)"];
      const rows: CsvCellValue[][] = [
        ...incomeStatement.revenueAccounts.map((r) => [
          "Pendapatan",
          r.account.code,
          r.account.name,
          r.balance,
        ]),
        ["Jumlah Pendapatan", "", "", incomeStatement.totalRevenue],
        ...incomeStatement.projectExpenseAccounts.map((p) => [
          "Beban Project (HPP/Kirim/PaDi)",
          p.account.code,
          p.account.name,
          p.balance,
        ]),
        [
          "Jumlah Beban Project",
          "",
          "",
          incomeStatement.totalProjectExpense,
        ],
        ["LABA KOTOR (GROSS PROFIT)", "", "", incomeStatement.grossProfit],
        ...incomeStatement.operationalExpenseAccounts.map((o) => [
          "Beban Operasional",
          o.account.code,
          o.account.name,
          o.balance,
        ]),
        [
          "Jumlah Beban Operasional",
          "",
          "",
          incomeStatement.totalOperationalExpense,
        ],
        ["LABA SEBELUM PAJAK", "", "", incomeStatement.profitBeforeTax],
        ["Beban PPh 21", "", "", incomeStatement.pph21Expense],
        [
          "LABA BERSIH SETELAH PAJAK",
          "",
          "",
          incomeStatement.netProfitAfterTax,
        ],
      ];
      void exportTableToXlsx(`Laba_Rugi_${tag}_${suffix}`, headers, rows);
      return;
    }

    if (activeTab === "bukubesar") {
      const headers = [
        "Kode Akun",
        "Nama Akun",
        "Tanggal",
        "No. Bukti",
        "Keterangan",
        "Kode Proyek / H&P",
        "Debit (Rp)",
        "Kredit (Rp)",
        "Saldo Berjalan (Rp)",
      ];
      const rows: CsvCellValue[][] = [];
      for (const ledger of ledgers) {
        for (const entry of ledger.entries) {
          rows.push([
            ledger.account.code,
            ledger.account.name,
            entry.date,
            entry.voucherNo,
            entry.description,
            entry.projectCode,
            entry.debit,
            entry.credit,
            entry.runningBalance,
          ]);
        }
      }
      void exportTableToXlsx(
        `Buku_Besar_${tag}_${selectedLedgerAccount}_${suffix}`,
        headers,
        rows
      );
      return;
    }

    if (activeTab === "hutang_piutang") {
      const headers = [
        "Kode",
        "Tipe",
        "Atas Nama",
        "Saldo Awal (Rp)",
        "Penambahan (Rp)",
        "Pembayaran (Rp)",
        "Saldo Akhir (Rp)",
        "Akun COA",
        "Jumlah Transaksi",
      ];
      const rows: CsvCellValue[][] = debtSummary.rows.map((r) => [
        r.item.code,
        r.item.type,
        r.item.ownerName,
        r.item.openingBalance,
        r.addition,
        r.payment,
        r.endingBalance,
        r.item.accountCode,
        r.txCount,
      ]);
      void exportTableToXlsx(`Rekap_Hutang_Piutang_${tag}_${suffix}`, headers, rows);
    }
  }

  const safeLogoUrl = isSafeAssetUrl(company.logoUrl)
    ? company.logoUrl
    : null;
  const safeDirectorSigUrl = isSafeAssetUrl(company.directorSignatureUrl)
    ? company.directorSignatureUrl
    : null;
  const safeStampUrl = isSafeAssetUrl(company.stampUrl)
    ? company.stampUrl
    : null;

  const ReportKop = ({ title, sub }: { title: string; sub?: string }) => (
    <div className="border-b border-line pb-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3.5">
        {safeLogoUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={safeLogoUrl}
            alt={company.name}
            className="w-12 h-12 object-contain rounded-xl border border-line p-1 bg-white"
          />
        )}
        <div>
          <div className="text-sm font-extrabold uppercase tracking-wider text-ink">
            {company.name}
          </div>
          <div className="text-xs text-ink-muted mt-0.5">
            {company.nib ? `NIB: ${company.nib}` : null}
            {company.nib && company.npwp ? " · " : null}
            {company.npwp ? `NPWP: ${company.npwp}` : null}
            {!company.nib && !company.npwp ? company.subtitle || "Sistem Akuntansi Terpadu" : null}
          </div>
        </div>
      </div>
      <div className="sm:text-right">
        <h2 className="text-lg font-extrabold text-ink uppercase">
          {title}
        </h2>
        <div className="text-xs text-ink-muted mt-0.5">{sub || periodLabel}</div>
      </div>
    </div>
  );

  const SignatureBlock = () => (
    <div className="text-right text-xs text-slate-700 self-end">
      <div>{signatureDateLabel}</div>
      {(safeDirectorSigUrl || safeStampUrl) && (
        <div className="flex items-center justify-end gap-2 my-2">
          {safeStampUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={safeStampUrl}
              alt="Stempel Perusahaan"
              className="h-12 w-auto object-contain opacity-90"
            />
          )}
          {safeDirectorSigUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={safeDirectorSigUrl}
              alt="Tanda Tangan Direktur"
              className="h-12 w-auto object-contain"
            />
          )}
        </div>
      )}
      <div className="font-bold text-ink mt-1">
        {company.directorName || "Direktur Utama"}
        {company.directorTitle ? ` — ${company.directorTitle}` : ""}
      </div>
    </div>
  );

  function renderAccountDrillButton(
    account: ReportAccountSummary,
    options?: { isAutoLr?: boolean }
  ) {
    if (options?.isAutoLr) {
      return (
        <Button variant="unstyled"
          type="button"
          onClick={() => setActiveTab("labarugi")}
          className="inline-flex items-center gap-1.5 text-left font-medium text-ink hover:text-accent-strong cursor-pointer transition"
          title="Klik untuk lihat rincian Laporan Laba Rugi"
        >
          <span>{account.name}</span>
          <span className="text-[10px] text-accent-strong font-semibold">
            (Auto L/R)
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-ink-subtle group-hover:text-accent-strong group-hover:translate-x-0.5 transition shrink-0" />
        </Button>
      );
    }

    return (
      <Button variant="unstyled"
        type="button"
        onClick={() => handleDrillDownLedger(account.code)}
        className="inline-flex items-center gap-1.5 text-left font-medium text-ink hover:text-accent-strong cursor-pointer transition"
        title={`Klik untuk lihat mutasi buku besar akun ${account.code}`}
      >
        <span>{account.name}</span>
        <ArrowRight className="w-3.5 h-3.5 text-ink-subtle group-hover:text-accent-strong group-hover:translate-x-0.5 transition shrink-0" />
      </Button>
    );
  }

  const isFilterModified =
    yearFilter !== "ALL" || monthFilter !== "ALL";

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-bold text-ink">
            Laporan Keuangan &amp; Pembukuan
          </h1>
          <InfoTip text="Laporan keuangan real-time dari buku jurnal terverifikasi PostgreSQL: Neraca seimbang otomatis, Laba Rugi, Buku Besar dengan saldo berjalan, dan Rekap Hutang & Piutang." />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl bg-slate-200/80 p-1 gap-1">
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("neraca")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === "neraca"
                  ? "bg-white text-accent-strong shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Neraca</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("labarugi")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === "labarugi"
                  ? "bg-white text-accent-strong shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Laba Rugi</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("bukubesar")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === "bukubesar"
                  ? "bg-white text-accent-strong shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Buku Besar</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("hutang_piutang")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === "hutang_piutang"
                  ? "bg-white text-accent-strong shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>Rekap Hutang &amp; Piutang</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("pajak")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === "pajak"
                  ? "bg-white text-accent-strong shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>Pajak PPN Bulanan</span>
            </Button>
          </div>

          {activeTab !== "pajak" && (
            <Button variant="unstyled"
              type="button"
              onClick={handleExportActiveTab}
              className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </Button>
          )}

          <Button variant="unstyled"
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak / PDF</span>
          </Button>
        </div>
      </div>

      {/* Period Filter Bar + Precision Toggle */}
      <div className="bg-white border border-line rounded-2xl p-4 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Calendar className="w-4 h-4 text-accent-strong" />
            <span>Periode Laporan:</span>
          </div>

          <select
            aria-label="Filter Tahun Laporan"
            value={yearFilter}
            disabled={monthFilter === "CUSTOM"}
            onChange={(e) =>
              handlePeriodChange({ yearFilter: e.target.value })
            }
            className="px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-canvas text-ink cursor-pointer disabled:opacity-50"
          >
            <option value="ALL">Semua Tahun</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                Tahun {yr}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Bulan Laporan"
            value={monthFilter}
            onChange={(e) =>
              handlePeriodChange({ monthFilter: e.target.value })
            }
            className="px-3.5 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-canvas text-ink cursor-pointer"
          >
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          {monthFilter === "CUSTOM" && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Input unstyled
                type="date"
                aria-label="Tanggal Mulai"
                value={customStart}
                onChange={(e) =>
                  handlePeriodChange({ customStart: e.target.value })
                }
                className="px-3 py-1.5 border border-slate-300 rounded-xl"
              />
              <span className="text-ink-muted font-semibold">s/d</span>
              <Input unstyled
                type="date"
                aria-label="Tanggal Selesai"
                value={customEnd}
                onChange={(e) =>
                  handlePeriodChange({ customEnd: e.target.value })
                }
                className="px-3 py-1.5 border border-slate-300 rounded-xl"
              />
            </div>
          )}

          {company.legacyCutoffDate && (
            <Button variant="unstyled"
              type="button"
              onClick={handleApplyCutoffPreset}
              className="px-3 py-1.5 rounded-xl border border-accent/30 bg-accent-soft hover:bg-indigo-100 text-indigo-800 font-bold text-[11px] cursor-pointer transition"
              title={`Lihat posisi laporan tepat pada cut-off historis ${company.legacyCutoffDate}`}
            >
              Cut-off {company.legacyCutoffDate}
            </Button>
          )}

          {isFilterModified && (
            <Button variant="unstyled"
              type="button"
              onClick={handleResetFilters}
              className="px-2.5 py-1.5 rounded-xl border border-line bg-canvas hover:bg-slate-100 text-ink-muted font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </Button>
          )}

          {loading && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-strong">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Memuat...</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start xl:self-auto">
          <div
            className="inline-flex flex-wrap items-center rounded-xl bg-slate-100 border border-line p-0.5 text-xs font-bold"
            role="group"
            aria-label="Mode Presisi Desimal Laporan Keuangan"
          >
            <Button variant="unstyled"
              type="button"
              onClick={() => setDecimalDisplayMode("ROUNDED")}
              aria-pressed={decimalDisplayMode === "ROUNDED"}
              className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                decimalDisplayMode === "ROUNDED"
                  ? "bg-white text-accent-strong shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Rounded (2 Desimal)
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => setDecimalDisplayMode("REAL")}
              aria-pressed={decimalDisplayMode === "REAL"}
              className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                decimalDisplayMode === "REAL"
                  ? "bg-white text-accent-strong shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Real Decimal
            </Button>
          </div>
        </div>
      </div>

      {errorBanner && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl px-4 py-3 text-xs flex items-center gap-2 no-print">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* TAB 1: NERACA (BALANCE SHEET) */}
      {activeTab === "neraca" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 no-print">
            <div className="bg-white border border-accent/30 rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold uppercase text-accent-strong flex items-center">
                <span>1. Modal Barang Tertahan (1114)</span>
                <InfoTip text="Modal pengadaan barang proyek berjalan yang belum diterbitkan invoice atau dicairkan." />
              </div>
              <div className="text-lg font-extrabold text-ink mt-1 font-mono">
                {formatMoney(piutangBarang1114)}
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Piutang dalam Barang pada Neraca
              </div>
            </div>

            <div className="bg-white border border-accent/30 rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold uppercase text-accent-strong flex items-center">
                <span>2. Modal Piutang Invoice (1115)</span>
                <InfoTip text="Akumulasi modal HPP proyek yang sudah ditagihkan (Invoice Terbit) dan menunggu pencairan rekening." />
              </div>
              <div className="text-lg font-extrabold text-accent-strong mt-1 font-mono">
                {formatMoney(piutangInvoice1115)}
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Estafet modal HPP siap realisasi saat cair
              </div>
            </div>

            <div className="bg-white border border-line rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold uppercase text-ink-muted flex items-center">
                <span>3. Nilai Buku Inventaris (1220 - 1230)</span>
                <InfoTip text="Harga perolehan Inventory / Aset Tetap dikurangi Akumulasi Penyusutan." />
              </div>
              <div className="text-lg font-extrabold text-ink mt-1 font-mono">
                {formatMoney(inventarisBalance + akumPenyusutanBalance)}
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Perolehan: {formatMoney(inventarisBalance)} · Penyusutan:{" "}
                {formatMoney(akumPenyusutanBalance)}
              </div>
            </div>
          </div>

          <div className="bg-white border border-line rounded-2xl p-5 sm:p-8 shadow-xs print-panel">
            <ReportKop title="Laporan Neraca" />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* LEFT: AKTIVA */}
              <div className="border border-line rounded-xl overflow-hidden flex flex-col justify-between">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-white uppercase">
                        <th className="py-2.5 px-3.5 text-left font-bold w-20">
                          Kode
                        </th>
                        <th className="py-2.5 px-3.5 text-left font-bold">
                          Aktiva
                        </th>
                        <th className="py-2.5 px-3.5 text-right font-bold">
                          Nominal
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr className="bg-slate-100 font-bold text-ink">
                        <td className="py-2 px-3.5 font-mono">1100</td>
                        <td className="py-2 px-3.5 uppercase" colSpan={2}>
                          Aktiva Lancar
                        </td>
                      </tr>
                      {balanceSheet.currentAssets.map(
                        ({ account, balance }) => (
                          <tr
                            key={account.code}
                            className="hover:bg-canvas group"
                          >
                            <td className="py-2.5 px-3.5 font-mono text-ink-muted">
                              {account.code}
                            </td>
                            <td className="py-2.5 px-3.5 text-ink">
                              {renderAccountDrillButton(account)}
                            </td>
                            <td
                              className={`py-2.5 px-3.5 text-right font-mono font-semibold whitespace-nowrap ${
                                balance < 0
                                  ? "text-rose-600"
                                  : "text-ink"
                              }`}
                            >
                              {formatMoney(balance)}
                            </td>
                          </tr>
                        )
                      )}
                      <tr className="bg-accent-soft/70 font-bold text-ink border-y border-accent/30">
                        <td colSpan={2} className="py-2.5 px-3.5 uppercase">
                          JUMLAH AKTIVA LANCAR
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono text-blue-800 whitespace-nowrap">
                          {formatMoney(balanceSheet.totalCurrentAssets)}
                        </td>
                      </tr>

                      <tr className="bg-slate-100 font-bold text-ink">
                        <td className="py-2 px-3.5 font-mono">1200</td>
                        <td className="py-2 px-3.5 uppercase" colSpan={2}>
                          Aktiva Tetap
                        </td>
                      </tr>
                      {balanceSheet.fixedAssets.map(({ account, balance }) => (
                        <tr
                          key={account.code}
                          className="hover:bg-canvas group"
                        >
                          <td className="py-2.5 px-3.5 font-mono text-ink-muted">
                            {account.code}
                          </td>
                          <td className="py-2.5 px-3.5 text-ink">
                            {renderAccountDrillButton(account)}
                          </td>
                          <td
                            className={`py-2.5 px-3.5 text-right font-mono font-semibold whitespace-nowrap ${
                              balance < 0 ? "text-rose-600" : "text-ink"
                            }`}
                          >
                            {formatMoney(balance)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-accent-soft/70 font-bold text-ink border-t border-accent/30">
                        <td colSpan={2} className="py-2.5 px-3.5 uppercase">
                          JUMLAH AKTIVA TETAP
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono text-blue-800 whitespace-nowrap">
                          {formatMoney(balanceSheet.totalFixedAssets)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="bg-slate-900 text-white p-4 flex items-center justify-between text-xs font-extrabold">
                  <span>TOTAL AKTIVA</span>
                  <span className="text-emerald-300 text-sm font-mono">
                    {formatMoney(balanceSheet.totalAssets)}
                  </span>
                </div>
              </div>

              {/* RIGHT: PASIVA */}
              <div className="border border-line rounded-xl overflow-hidden flex flex-col justify-between">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-white uppercase">
                        <th className="py-2.5 px-3.5 text-left font-bold w-20">
                          Kode
                        </th>
                        <th className="py-2.5 px-3.5 text-left font-bold">
                          Hutang &amp; Ekuitas
                        </th>
                        <th className="py-2.5 px-3.5 text-right font-bold">
                          Nominal
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr className="bg-slate-100 font-bold text-ink">
                        <td className="py-2 px-3.5 font-mono">2000</td>
                        <td className="py-2 px-3.5 uppercase" colSpan={2}>
                          Hutang
                        </td>
                      </tr>
                      {balanceSheet.liabilities.map(({ account, balance }) => (
                        <tr
                          key={account.code}
                          className="hover:bg-canvas group"
                        >
                          <td className="py-2.5 px-3.5 font-mono text-ink-muted">
                            {account.code}
                          </td>
                          <td className="py-2.5 px-3.5 text-ink">
                            {renderAccountDrillButton(account)}
                          </td>
                          <td
                            className={`py-2.5 px-3.5 text-right font-mono font-semibold whitespace-nowrap ${
                              balance < 0 ? "text-rose-600" : "text-ink"
                            }`}
                          >
                            {formatMoney(balance)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-accent-soft/70 font-bold text-ink border-y border-accent/30">
                        <td colSpan={2} className="py-2.5 px-3.5 uppercase">
                          JUMLAH HUTANG
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono text-blue-800 whitespace-nowrap">
                          {formatMoney(balanceSheet.totalLiabilities)}
                        </td>
                      </tr>

                      <tr className="bg-slate-100 font-bold text-ink">
                        <td className="py-2 px-3.5 font-mono">3000</td>
                        <td className="py-2 px-3.5 uppercase" colSpan={2}>
                          Ekuitas
                        </td>
                      </tr>
                      {balanceSheet.equities.map(({ account, balance }) => (
                        <tr
                          key={account.code}
                          className="hover:bg-canvas group"
                        >
                          <td className="py-2.5 px-3.5 font-mono text-ink-muted">
                            {account.code}
                          </td>
                          <td className="py-2.5 px-3.5 text-ink">
                            {renderAccountDrillButton(account, {
                              isAutoLr: account.code === "3400",
                            })}
                          </td>
                          <td
                            className={`py-2.5 px-3.5 text-right font-mono font-semibold whitespace-nowrap ${
                              balance < 0 ? "text-rose-600" : "text-ink"
                            }`}
                          >
                            {formatMoney(balance)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-accent-soft/70 font-bold text-ink border-t border-accent/30">
                        <td colSpan={2} className="py-2.5 px-3.5 uppercase">
                          JUMLAH EKUITAS
                        </td>
                        <td
                          className={`py-2.5 px-3.5 text-right font-mono whitespace-nowrap ${
                            balanceSheet.totalEquity < 0
                              ? "text-rose-600"
                              : "text-blue-800"
                          }`}
                        >
                          {formatMoney(balanceSheet.totalEquity)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="bg-slate-900 text-white p-4 flex items-center justify-between text-xs font-extrabold">
                  <span>TOTAL HUTANG + EKUITAS</span>
                  <span className="text-emerald-300 text-sm font-mono">
                    {formatMoney(balanceSheet.totalLiabilitiesAndEquity)}
                  </span>
                </div>
              </div>
            </div>

            {/* Diagnostic Balance Badge & Signature Block */}
            <div className="mt-6 pt-5 border-t border-line space-y-3">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border text-xs font-extrabold ${
                      balanceSheet.isBalanced
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-rose-50 border-rose-300 text-rose-800"
                    }`}
                  >
                    {balanceSheet.isBalanced ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>
                      STATUS NERACA:{" "}
                      {balanceSheet.isBalanced
                        ? "BALANCE (SEIMBANG 100%)"
                        : `TIDAK SEIMBANG · SELISIH ${formatMoney(Math.abs(balanceSheet.diagnostic.diff))}`}
                    </span>
                  </div>

                  <Button variant="unstyled"
                    type="button"
                    onClick={() =>
                      setShowDiagnosticDetails(!showDiagnosticDetails)
                    }
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-canvas text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs no-print"
                  >
                    <Calculator className="w-3.5 h-3.5 text-accent-strong" />
                    <span>
                      {showDiagnosticDetails
                        ? "Tutup Diagnostic Tracker"
                        : balanceSheet.isBalanced
                          ? "Cek Pembuktian Persamaan Akuntansi"
                          : "Tracking Penyebab Selisih Neraca"}
                    </span>
                    {showDiagnosticDetails ? (
                      <ChevronUp className="w-3.5 h-3.5 text-ink-subtle" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-ink-subtle" />
                    )}
                  </Button>
                </div>

                <SignatureBlock />
              </div>

              {(showDiagnosticDetails || !balanceSheet.isBalanced) && (
                <div
                  className={`p-4 sm:p-5 rounded-2xl border text-xs space-y-4 ${
                    balanceSheet.isBalanced
                      ? "bg-canvas border-line"
                      : "bg-rose-50/50 border-rose-200"
                  }`}
                >
                  <div className="flex items-center justify-between border-b pb-3 border-line">
                    <div className="flex items-center gap-2">
                      <ShieldAlert
                        className={`w-4 h-4 ${
                          balanceSheet.isBalanced
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      />
                      <span className="font-extrabold uppercase text-ink">
                        Audit Diagnostik Persamaan Akuntansi &amp; Selisih
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-ink-muted">
                      Rumus: Aset = Kewajiban + Ekuitas
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl bg-white border border-line shadow-2xs">
                      <div className="text-[10px] uppercase font-bold text-ink-muted">
                        Total Aktiva (Aset)
                      </div>
                      <div className="text-sm font-extrabold text-blue-900 mt-1 font-mono">
                        {formatMoney(balanceSheet.totalAssets)}
                      </div>
                      <div className="text-[10px] text-ink-subtle mt-0.5">
                        Lancar: {formatMoney(balanceSheet.totalCurrentAssets)} ·
                        Tetap: {formatMoney(balanceSheet.totalFixedAssets)}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-line shadow-2xs">
                      <div className="text-[10px] uppercase font-bold text-ink-muted">
                        Total Kewajiban (Hutang)
                      </div>
                      <div className="text-sm font-extrabold text-amber-900 mt-1 font-mono">
                        {formatMoney(balanceSheet.totalLiabilities)}
                      </div>
                      <div className="text-[10px] text-ink-subtle mt-0.5">
                        Hutang usaha, supplier &amp; pihak ketiga
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-line shadow-2xs">
                      <div className="text-[10px] uppercase font-bold text-ink-muted">
                        Total Ekuitas (Termasuk Laba)
                      </div>
                      <div className="text-sm font-extrabold text-indigo-900 mt-1 font-mono">
                        {formatMoney(balanceSheet.totalEquity)}
                      </div>
                      <div className="text-[10px] text-ink-subtle mt-0.5">
                        Modal:{" "}
                        {formatMoney(
                          balanceSheet.diagnostic.reconciliation
                            .totalEquityBeforeProfit
                        )}{" "}
                        · Laba:{" "}
                        {formatMoney(
                          balanceSheet.diagnostic.reconciliation.netProfit
                        )}
                      </div>
                    </div>

                    <div
                      className={`p-3 rounded-xl border shadow-2xs ${
                        balanceSheet.isBalanced
                          ? "bg-emerald-50/70 border-emerald-200"
                          : "bg-rose-100/70 border-rose-300"
                      }`}
                    >
                      <div className="text-[10px] uppercase font-bold text-ink-muted">
                        Selisih (Aset - Pasiva)
                      </div>
                      <div
                        className={`text-sm font-extrabold mt-1 font-mono ${
                          balanceSheet.isBalanced
                            ? "text-emerald-700"
                            : "text-rose-700"
                        }`}
                      >
                        {formatMoney(Math.abs(balanceSheet.diagnostic.diff))}
                      </div>
                      <div className="text-[10px] text-ink-muted mt-0.5 font-semibold">
                        {balanceSheet.isBalanced
                          ? "Klop Sempurna (0,00)"
                          : balanceSheet.diagnostic.diff > 0
                            ? "Aset Lebih Besar dari Pasiva"
                            : "Pasiva Lebih Besar dari Aset"}
                      </div>
                    </div>
                  </div>

                  {balanceSheet.diagnostic.unbalancedTransactions.length >
                    0 && (
                    <div className="space-y-2 pt-2 border-t border-line">
                      <div className="font-extrabold text-rose-900 text-xs flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                        <span>
                          Ditemukan{" "}
                          {
                            balanceSheet.diagnostic.unbalancedTransactions
                              .length
                          }{" "}
                          Transaksi Jurnal Timpang (Debit != Kredit):
                        </span>
                      </div>
                      <div className="max-h-48 overflow-y-auto border border-rose-200 rounded-xl bg-white">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-rose-50 text-rose-950 font-bold sticky top-0">
                            <tr>
                              <th className="py-2 px-3">ID / Bukti</th>
                              <th className="py-2 px-3">Tanggal</th>
                              <th className="py-2 px-3">Keterangan</th>
                              <th className="py-2 px-3 text-right">Debit</th>
                              <th className="py-2 px-3 text-right">Kredit</th>
                              <th className="py-2 px-3 text-right text-rose-700">
                                Selisih
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-rose-100">
                            {balanceSheet.diagnostic.unbalancedTransactions.map(
                              (tx) => (
                                <tr key={tx.id}>
                                  <td className="py-2 px-3 font-mono font-bold text-ink">
                                    {tx.voucherNo || tx.id}
                                  </td>
                                  <td className="py-2 px-3 text-ink-muted whitespace-nowrap">
                                    {tx.date}
                                  </td>
                                  <td className="py-2 px-3 text-ink">
                                    {tx.description}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono">
                                    {formatMoney(tx.debit)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono">
                                    {formatMoney(tx.credit)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-extrabold text-rose-700">
                                    {formatMoney(tx.diff)}
                                  </td>
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {balanceSheet.diagnostic.unmappedAccounts.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
                      <div className="font-extrabold text-xs flex items-center gap-1.5 text-amber-900">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        <span>
                          Kode Akun Transaksi Belum Terdaftar di Bagan Akun:
                        </span>
                      </div>
                      <div className="font-mono text-xs text-amber-900">
                        {balanceSheet.diagnostic.unmappedAccounts.join(", ")}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LABA RUGI (INCOME STATEMENT) */}
      {activeTab === "labarugi" && (
        <div className="bg-white border border-line rounded-2xl p-5 sm:p-8 shadow-xs max-w-4xl mx-auto print-panel">
          <ReportKop title="Laporan Laba Rugi" />

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white uppercase">
                  <th className="py-2.5 px-3.5 text-left font-bold w-24">
                    Kode
                  </th>
                  <th className="py-2.5 px-3.5 text-left font-bold">
                    Nama Akun
                  </th>
                  <th className="py-2.5 px-3.5 text-right font-bold">
                    Nominal
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-slate-100 font-bold text-ink">
                  <td className="py-2 px-3.5 font-mono">4000</td>
                  <td className="py-2 px-3.5 uppercase" colSpan={2}>
                    Pendapatan
                  </td>
                </tr>
                {incomeStatement.revenueAccounts.map(({ account, balance }) => (
                  <tr key={account.code} className="hover:bg-canvas group">
                    <td className="py-2.5 px-3.5 font-mono text-ink-muted">
                      {account.code}
                    </td>
                    <td className="py-2.5 px-3.5 text-ink">
                      {renderAccountDrillButton(account)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-ink whitespace-nowrap">
                      {formatMoney(balance)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-accent-soft/70 font-bold text-ink border-y border-accent/30">
                  <td colSpan={2} className="py-2.5 px-3.5">
                    Jumlah Pendapatan
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono text-blue-800 whitespace-nowrap">
                    {formatMoney(incomeStatement.totalRevenue)}
                  </td>
                </tr>

                <tr className="bg-slate-100 font-bold text-ink">
                  <td className="py-2 px-3.5 font-mono">5000</td>
                  <td className="py-2 px-3.5 uppercase" colSpan={2}>
                    Beban Project (HPP, Biaya Kirim, PADI)
                  </td>
                </tr>
                {incomeStatement.projectExpenseAccounts.map(
                  ({ account, balance }) => (
                    <tr key={account.code} className="hover:bg-canvas group">
                      <td className="py-2.5 px-3.5 font-mono text-ink-muted">
                        {account.code}
                      </td>
                      <td className="py-2.5 px-3.5 text-ink">
                        {renderAccountDrillButton(account)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-ink whitespace-nowrap">
                        {formatMoney(balance)}
                      </td>
                    </tr>
                  )
                )}
                <tr className="bg-canvas font-bold text-ink border-t border-line">
                  <td colSpan={2} className="py-2.5 px-3.5">
                    Jumlah Beban untuk Project
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono whitespace-nowrap">
                    {formatMoney(incomeStatement.totalProjectExpense)}
                  </td>
                </tr>

                <tr className="bg-amber-50/80 font-extrabold text-ink border-y border-amber-200">
                  <td colSpan={2} className="py-3 px-3.5 uppercase">
                    Laba Kotor (Gross Profit)
                  </td>
                  <td
                    className={`py-3 px-3.5 text-right font-mono whitespace-nowrap ${
                      incomeStatement.grossProfit < 0
                        ? "text-rose-600"
                        : "text-emerald-700"
                    }`}
                  >
                    {formatMoney(incomeStatement.grossProfit)}
                  </td>
                </tr>

                <tr className="bg-slate-100 font-bold text-ink">
                  <td className="py-2 px-3.5 font-mono">51xx</td>
                  <td className="py-2 px-3.5 uppercase" colSpan={2}>
                    Beban Operasional
                  </td>
                </tr>
                {incomeStatement.operationalExpenseAccounts.map(
                  ({ account, balance }) => (
                    <tr key={account.code} className="hover:bg-canvas group">
                      <td className="py-2.5 px-3.5 font-mono text-ink-muted">
                        {account.code}
                      </td>
                      <td className="py-2.5 px-3.5 text-ink">
                        {renderAccountDrillButton(account)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-ink whitespace-nowrap">
                        {formatMoney(balance)}
                      </td>
                    </tr>
                  )
                )}
                <tr className="bg-canvas font-bold text-ink border-t border-line">
                  <td colSpan={2} className="py-2.5 px-3.5">
                    Jumlah Beban Operasional
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono whitespace-nowrap">
                    {formatMoney(incomeStatement.totalOperationalExpense)}
                  </td>
                </tr>

                <tr className="bg-accent-soft font-extrabold text-ink border-t border-accent/30">
                  <td colSpan={2} className="py-3 px-3.5 uppercase">
                    LABA SEBELUM PAJAK
                  </td>
                  <td
                    className={`py-3 px-3.5 text-right font-mono whitespace-nowrap ${
                      incomeStatement.profitBeforeTax < 0
                        ? "text-rose-600"
                        : "text-emerald-700"
                    }`}
                  >
                    {formatMoney(incomeStatement.profitBeforeTax)}
                  </td>
                </tr>
                <tr className="hover:bg-canvas">
                  <td className="py-2.5 px-3.5 font-mono text-ink-subtle">-</td>
                  <td className="py-2.5 px-3.5 text-slate-700">
                    Beban PPh 21
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-slate-700 whitespace-nowrap">
                    {formatMoney(incomeStatement.pph21Expense)}
                  </td>
                </tr>
                <tr className="bg-slate-900 text-white font-extrabold text-sm">
                  <td colSpan={2} className="py-3.5 px-3.5 uppercase">
                    LABA SETELAH PAJAK (LABA BERSIH)
                  </td>
                  <td
                    className={`py-3.5 px-3.5 text-right font-mono whitespace-nowrap ${
                      incomeStatement.netProfitAfterTax < 0
                        ? "text-rose-300"
                        : "text-emerald-300"
                    }`}
                  >
                    {formatMoney(incomeStatement.netProfitAfterTax)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex justify-end">
            <SignatureBlock />
          </div>
        </div>
      )}

      {/* TAB 3: BUKU BESAR (GENERAL LEDGER) */}
      {activeTab === "bukubesar" && (
        <div className="space-y-4">
          <div className="bg-white border border-line rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-bold text-ink">
                Filter Akun Buku Besar
              </h3>
              <InfoTip text="Pilih akun tertentu atau tampilkan seluruh akun yang memiliki mutasi jurnal pada periode terpilih dengan saldo berjalan kronologis." />
            </div>
            <select
              aria-label="Pilih Akun Buku Besar"
              value={selectedLedgerAccount}
              onChange={(e) => handleLedgerAccountChange(e.target.value)}
              className="px-3.5 py-2 text-base sm:text-xs border border-slate-300 rounded-xl bg-white font-semibold"
            >
              <option value="ALL_ACTIVE">Semua Akun Bermutasi</option>
              <option value="ALL">
                Seluruh Akun ({nonHeaderAccounts.length} Akun)
              </option>
              {nonHeaderAccounts.map((acc) => (
                <option key={acc.code} value={acc.code}>
                  {acc.code} — {acc.name}
                </option>
              ))}
            </select>
          </div>

          {ledgers.length === 0 ? (
            <div className="bg-white border border-line rounded-2xl p-10 text-center text-xs text-ink-muted">
              Tidak ada mutasi akun pada filter periode yang dipilih.
            </div>
          ) : (
            ledgers.map((ledger) => (
              <div
                key={ledger.account.code}
                className="bg-white border border-line rounded-2xl overflow-hidden shadow-xs print-panel"
              >
                <div className="bg-slate-900 text-white px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="px-2.5 py-0.5 rounded bg-accent-strong font-mono text-xs font-extrabold">
                      {ledger.account.code}
                    </span>
                    <span className="font-bold text-xs sm:text-sm">
                      {ledger.account.name}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                    <span className="text-slate-300">
                      Saldo Awal:{" "}
                      <span className="font-mono text-white">
                        {formatMoney(ledger.openingBalance)}
                      </span>
                    </span>
                    <span>
                      Saldo Akhir:{" "}
                      <span className="text-emerald-300 font-mono ml-1">
                        {formatMoney(ledger.closingBalance)}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-canvas text-ink-muted uppercase border-b border-line">
                        <th className="py-2.5 px-3.5 text-left font-bold w-24">
                          Tanggal
                        </th>
                        <th className="py-2.5 px-3.5 text-left font-bold w-28">
                          No. Bukti
                        </th>
                        <th className="py-2.5 px-3.5 text-left font-bold">
                          Keterangan
                        </th>
                        <th className="py-2.5 px-3.5 text-center font-bold w-24">
                          Kode
                        </th>
                        <th className="py-2.5 px-3.5 text-right font-bold w-32">
                          Debit
                        </th>
                        <th className="py-2.5 px-3.5 text-right font-bold w-32">
                          Kredit
                        </th>
                        <th className="py-2.5 px-3.5 text-right font-bold w-36">
                          Saldo
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ledger.entries.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-5 text-center text-ink-subtle"
                          >
                            Tidak ada mutasi pada periode ini
                          </td>
                        </tr>
                      ) : (
                        ledger.entries.map((entry, idx) => (
                          <tr
                            key={`${entry.txId}-${idx}`}
                            className="hover:bg-canvas"
                          >
                            <td className="py-2.5 px-3.5 font-mono text-ink-muted whitespace-nowrap">
                              {entry.date}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono text-ink-muted whitespace-nowrap">
                              {entry.voucherNo}
                            </td>
                            <td className="py-2.5 px-3.5 font-medium text-ink">
                              {entry.description}
                            </td>
                            <td className="py-2.5 px-3.5 text-center font-mono font-bold text-accent-strong">
                              {entry.projectCode}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono text-ink whitespace-nowrap">
                              {entry.debit > 0 ? formatMoney(entry.debit) : "-"}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono text-ink whitespace-nowrap">
                              {entry.credit > 0
                                ? formatMoney(entry.credit)
                                : "-"}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono font-bold text-ink whitespace-nowrap">
                              {formatMoney(entry.runningBalance)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-bold text-ink border-t border-line">
                        <td
                          colSpan={4}
                          className="py-2.5 px-3.5 text-right uppercase"
                        >
                          Total Mutasi {ledger.account.code} (
                          {ledger.entries.length} entri)
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono whitespace-nowrap">
                          {formatMoney(ledger.totalDebit)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono whitespace-nowrap">
                          {formatMoney(ledger.totalCredit)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono text-blue-800 whitespace-nowrap">
                          {formatMoney(ledger.closingBalance)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: REKAP HUTANG & PIUTANG */}
      {activeTab === "hutang_piutang" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 no-print">
            <div className="p-4 rounded-2xl bg-white border border-line shadow-xs">
              <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider block mb-1">
                Total Sisa Hutang
              </span>
              <span className="text-xl font-extrabold text-rose-600 font-mono">
                {formatMoney(debtSummary.totalHutang)}
              </span>
              <p className="text-[10px] text-ink-subtle mt-1">
                Kewajiban berjalan kepada pihak ketiga / rekanan
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-line shadow-xs">
              <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider block mb-1">
                Total Sisa Piutang
              </span>
              <span className="text-xl font-extrabold text-emerald-600 font-mono">
                {formatMoney(debtSummary.totalPiutang)}
              </span>
              <p className="text-[10px] text-ink-subtle mt-1">
                Hak tagih berjalan kepada klien / pihak ketiga
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-line shadow-xs">
              <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider block mb-1">
                Total Rekening Terdaftar
              </span>
              <span className="text-xl font-extrabold text-ink">
                {debtSummary.totalAccounts} Rekening
              </span>
              <p className="text-[10px] text-ink-subtle mt-1">
                Kode buku bantu (U001, U002, P001, dll)
              </p>
            </div>
          </div>

          <div className="bg-white border border-line rounded-2xl p-5 sm:p-6 shadow-xs space-y-5 print-panel">
            <ReportKop title="Rekapitulasi Hutang & Piutang" />

            {debtSummary.accountReconciliation.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {debtSummary.accountReconciliation.map((rec) => {
                  const ledgerBal =
                    balanceSheetAccountMap.get(rec.accountCode) ?? null;
                  const isPurePiutang =
                    rec.piutangEndingBalance !== 0 &&
                    rec.hutangEndingBalance === 0;
                  const isMixed =
                    rec.piutangEndingBalance !== 0 &&
                    rec.hutangEndingBalance !== 0;

                  const accMeta = accounts.find(
                    (a) => a.code === rec.accountCode
                  );
                  const isCreditAccount =
                    rec.accountCode.startsWith("2") ||
                    rec.accountCode.startsWith("3") ||
                    rec.accountCode.startsWith("4") ||
                    (!rec.accountCode.startsWith("1") &&
                      !rec.accountCode.startsWith("5") &&
                      accMeta?.normalBalance === "CREDIT");

                  const expectedBalance = isPurePiutang
                    ? rec.piutangEndingBalance
                    : isMixed
                      ? isCreditAccount
                        ? rec.netDebtBalance
                        : -rec.netDebtBalance
                      : rec.hutangEndingBalance;

                  const matchesCoa =
                    ledgerBal !== null &&
                    Math.abs(expectedBalance - ledgerBal) < 0.01;

                  return (
                    <div
                      key={rec.accountCode}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold ${
                        matchesCoa
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-canvas border-line text-slate-700"
                      }`}
                    >
                      {matchesCoa && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span>
                        Akun COA {rec.accountCode}:{" "}
                        {isMixed ? (
                          <span className="font-mono">
                            Hutang {formatMoney(rec.hutangEndingBalance)} |
                            Piutang {formatMoney(rec.piutangEndingBalance)}{" "}
                            (Net: {formatMoney(expectedBalance)})
                          </span>
                        ) : (
                          <span className="font-mono">
                            {isPurePiutang ? "Piutang " : "Hutang "}
                            {formatMoney(expectedBalance)}
                          </span>
                        )}
                      </span>
                      {ledgerBal !== null && (
                        <span className="text-[11px] font-normal text-ink-muted">
                          (Neraca: {formatMoney(ledgerBal)})
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white uppercase text-[11px]">
                    <th className="py-3 px-4 text-left font-bold">Kode</th>
                    <th className="py-3 px-4 text-left font-bold">Tipe</th>
                    <th className="py-3 px-4 text-left font-bold">Atas Nama</th>
                    <th className="py-3 px-4 text-right font-bold">
                      Saldo Awal
                    </th>
                    <th className="py-3 px-4 text-right font-bold">
                      Penambahan
                    </th>
                    <th className="py-3 px-4 text-right font-bold">
                      Pembayaran
                    </th>
                    <th className="py-3 px-4 text-right font-bold">
                      Saldo Akhir
                    </th>
                    <th className="py-3 px-4 text-center font-bold">
                      Akun COA
                    </th>
                    <th className="py-3 px-4 text-center font-bold">Mutasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {debtSummary.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-8 text-center text-ink-subtle"
                      >
                        Belum ada data master kode Hutang &amp; Piutang.
                      </td>
                    </tr>
                  ) : (
                    debtSummary.rows.map(
                      ({
                        item,
                        addition,
                        payment,
                        endingBalance,
                        txCount,
                      }) => (
                        <tr
                          key={item.code}
                          className="hover:bg-canvas transition"
                        >
                          <td className="py-3 px-4 font-mono font-bold text-ink">
                            {item.code}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                item.type === "PIUTANG"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}
                            >
                              {item.type}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-ink">
                            <div>{item.ownerName}</div>
                            {item.notes && (
                              <div className="text-[11px] font-normal text-ink-subtle">
                                {item.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-ink-muted whitespace-nowrap">
                            {formatMoney(item.openingBalance)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-700 whitespace-nowrap">
                            {formatMoney(addition)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-emerald-700 whitespace-nowrap">
                            {formatMoney(payment)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold text-ink whitespace-nowrap">
                            {formatMoney(endingBalance)}
                          </td>
                          <td className="py-3 px-4 text-center font-mono">
                            {item.accountCode ? (
                              <Button variant="unstyled"
                                type="button"
                                onClick={() =>
                                  handleDrillDownLedger(item.accountCode)
                                }
                                className="px-2 py-0.5 rounded bg-accent-soft hover:bg-blue-100 text-accent-strong font-bold cursor-pointer transition"
                                title={`Lihat Buku Besar akun ${item.accountCode}`}
                              >
                                {item.accountCode}
                              </Button>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="py-3 px-4 text-center font-mono text-ink-muted">
                            {txCount} tx
                          </td>
                        </tr>
                      )
                    )
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex justify-end">
              <SignatureBlock />
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: EXTENSION SLOT FOR TASK 10 MONTHLY PPN TAX */}
      {activeTab === "pajak" && (
        <div>
          {taxPanelSlot || (
            <div className="bg-white border border-line rounded-2xl p-8 text-center space-y-2 shadow-xs">
              <div className="w-11 h-11 rounded-2xl bg-accent-soft text-accent-strong flex items-center justify-center mx-auto">
                <ReceiptText className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-extrabold text-ink">
                Kalkulator PPN Masa &amp; Tutup Buku Periode
              </h3>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                Slot tab ini siap untuk integrasi modul Kewajiban PPN Bulanan
                (Coretax 11/12 DPP &amp; 12% PPN), Input NTPN, dan Tutup Buku
                Periode pada tahap berikutnya.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
