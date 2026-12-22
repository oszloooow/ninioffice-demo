"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  FileSpreadsheet,
  FolderKanban,
  Loader2,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { formatIDR } from "@/lib/accounting-math";
import type { DashboardSummaryDTO } from "@/services/dashboard/dashboard-service";

export interface DashboardViewProps {
  initialSummary: DashboardSummaryDTO;
  availableYears?: string[];
}

const MONTH_OPTIONS = [
  { value: "ALL", label: "Semua Bulan" },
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
] as const;

export default function DashboardView({
  initialSummary,
  availableYears = [],
}: DashboardViewProps) {
  const { hasPermission, companyConfig } = useUser();

  const [summary, setSummary] = useState<DashboardSummaryDTO>(initialSummary);
  const [selectedYear, setSelectedYear] = useState<string>("ALL");
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canViewFinance = hasPermission("reports.read");
  const canReadProjects = hasPermission("projects.read");
  const canUpdateProjects = hasPermission("projects.update");
  const canCreateApprovals = hasPermission("approvals.create");
  const [showShippingDetails, setShowShippingDetails] = useState(false);
  const [markingFreeCode, setMarkingFreeCode] = useState<string | null>(null);

  async function handleMarkFreeShipping(projectCodes: string[]) {
    if (!canUpdateProjects || projectCodes.length === 0) return;
    setErrorMsg(null);
    setMarkingFreeCode(projectCodes.length === 1 ? projectCodes[0] : "BULK");
    try {
      for (const code of projectCodes) {
        const res = await fetch(
          `/api/projects/${encodeURIComponent(code)}/free-shipping`,
          {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ isFreeShipping: true }),
          }
        );
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            j.error || `Gagal menandai gratis ongkir untuk ${code}.`
          );
        }
      }
      await fetchSummary(selectedYear, selectedMonth);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal menandai gratis ongkir."
      );
    } finally {
      setMarkingFreeCode(null);
    }
  }
  const canReadApprovals = hasPermission("approvals.read");
  const canReadInvoicing = hasPermission("invoicing.read");
  const canReadDisbursements = hasPermission("disbursements.read");
  const canReadReports = hasPermission("reports.read");

  const locationLabel = companyConfig.clientLocationLabel || "Plant";
  const platformFeeLabel = companyConfig.platformFeeLabel || "PaDi UMKM";

  const yearOptions = useMemo(() => {
    const set = new Set<string>(availableYears);
    if (companyConfig.periodYear) {
      set.add(String(companyConfig.periodYear));
    }
    if (initialSummary.year && /^\d{4}$/.test(initialSummary.year)) {
      set.add(initialSummary.year);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [availableYears, companyConfig.periodYear, initialSummary.year]);

  const fetchSummary = useCallback(async (yearVal: string, monthVal: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (yearVal && yearVal !== "ALL") params.set("year", yearVal);
      if (monthVal && monthVal !== "ALL") params.set("month", monthVal);
      const qs = params.toString();
      const res = await fetch(`/api/dashboard${qs ? `?${qs}` : ""}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        ok?: boolean;
        summary?: DashboardSummaryDTO;
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.summary) {
        setErrorMsg(
          json.error?.message || "Gagal memuat ringkasan dashboard."
        );
        return;
      }
      setSummary(json.summary);
    } catch {
      setErrorMsg("Terjadi gangguan jaringan saat memuat data dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleYearChange = (nextYear: string) => {
    setSelectedYear(nextYear);
    void fetchSummary(nextYear, selectedMonth);
  };

  const handleMonthChange = (nextMonth: string) => {
    setSelectedMonth(nextMonth);
    void fetchSummary(selectedYear, nextMonth);
  };

  const totalPiutangModal =
    summary.financial.totalReceivables1114 +
    summary.financial.totalReceivables1115;

  const quickNavCards = useMemo(() => {
    const cards = [
      {
        href: "/projects",
        visible: canReadProjects,
        title: "Rekap PO",
        subtitle: `${summary.operations.activePoCount} PO Aktif`,
        icon: FolderKanban,
        boxClass:
          "border-accent/30/70 bg-accent-soft/50 hover:bg-info-soft/60 text-info",
        iconClass: "text-accent-strong",
        subClass: "text-accent-strong/80",
      },
      {
        href: "/approvals",
        visible: canReadApprovals,
        title: "Pengajuan Dana",
        subtitle: `${summary.operations.pendingApprovalCount} Menunggu`,
        icon: CheckSquare,
        boxClass:
          "border-warning/70 bg-warning-soft/50 hover:bg-warning-soft/60 text-warning",
        iconClass: "text-warning",
        subClass: "text-warning/80",
      },
      {
        href: "/invoicing",
        visible: canReadInvoicing,
        title: "Invoicing PO",
        subtitle: `${summary.operations.siapTagihCount} Siap Tagih`,
        icon: ReceiptText,
        boxClass:
          "border-accent/30/70 bg-accent-soft/50 hover:bg-info-soft/60 text-info",
        iconClass: "text-accent-strong",
        subClass: "text-accent-strong/80",
      },
      {
        href: "/disbursements",
        visible: canReadDisbursements,
        title: "Pencairan Project",
        subtitle: `${summary.operations.menungguCairCount} Menunggu Cair`,
        icon: Banknote,
        boxClass:
          "border-success/70 bg-success-soft/50 hover:bg-success-soft/60 text-success",
        iconClass: "text-success",
        subClass: "text-success/80",
      },
      {
        href: "/reports",
        visible: canReadReports,
        title: "Laporan Keuangan",
        subtitle: summary.financial.isBalanced ? "Neraca Balance" : "Cek Selisih",
        icon: FileSpreadsheet,
        boxClass:
          "border-line/80 bg-canvas/70 hover:bg-soft/80 text-ink",
        iconClass: "text-ink-muted",
        subClass: "text-ink-muted",
      },
    ];
    return cards.filter((c) => c.visible);
  }, [
    canReadProjects,
    canReadApprovals,
    canReadInvoicing,
    canReadDisbursements,
    canReadReports,
    summary.operations.activePoCount,
    summary.operations.pendingApprovalCount,
    summary.operations.siapTagihCount,
    summary.operations.menungguCairCount,
    summary.financial.isBalanced,
  ]);

  const statusBuckets = [
    {
      key: "PO_BARU",
      badge: "PO Baru",
      label: "Belum Dibeli",
      count: summary.operations.poBaruCount,
      badgeClass: "bg-soft text-ink",
      href: canReadProjects ? "/projects?status=PO_BARU" : "#",
    },
    {
      key: "SUDAH_DIBELI",
      badge: "Pengadaan",
      label: "Sudah / Sebagian Beli",
      count: summary.operations.sudahDibeliCount,
      badgeClass: "bg-info-soft text-info",
      href: canReadProjects ? "/projects?status=PENGADAAN" : "#",
    },
    {
      key: "KIRIM_PLANT",
      badge: "Siap Tagih",
      label: `Kirim ${locationLabel}`,
      count: summary.operations.kirimPlantCount,
      badgeClass: "bg-warning-soft text-warning",
      href: canReadInvoicing
        ? "/invoicing"
        : canReadProjects
          ? "/projects?status=SIAP_TAGIH"
          : "#",
    },
    {
      key: "MENUNGGU_CAIR",
      badge: "Tagihan",
      label: "Menunggu Cair",
      count: summary.operations.menungguCairCount,
      badgeClass: "bg-info-soft text-info",
      href: canReadDisbursements
        ? "/disbursements"
        : canReadProjects
          ? "/projects?status=MENUNGGU_CAIR"
          : "#",
    },
    {
      key: "SELESAI",
      badge: "Selesai",
      label: "Lunas (Cair)",
      count: summary.operations.selesaiCount,
      badgeClass: "bg-success-soft text-success",
      href: canReadProjects ? "/projects?status=SELESAI" : "#",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Period Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-ink">
              {canViewFinance
                ? "Dashboard Eksekutif & Keuangan"
                : "Dashboard Operasional & Proyek"}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-soft/80 text-ink-muted text-[11px] font-bold">
              {summary.periodLabel}
            </span>
          </div>
          <p className="text-xs text-ink-muted mt-0.5">
            {companyConfig.name} — Ringkasan teragregasi server (PO-level,
            non-double-counting).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-surface border border-line rounded-xl px-2.5 py-1.5 shadow-2xs">
            <Calendar className="w-3.5 h-3.5 text-ink-muted" />
            <select
              aria-label="Filter Tahun"
              value={selectedYear}
              onChange={(e) => handleYearChange(e.target.value)}
              disabled={loading}
              className="text-xs font-semibold text-ink-muted bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="ALL">Semua Tahun</option>
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  Tahun {yr}
                </option>
              ))}
            </select>
            <span className="text-ink-subtle">|</span>
            <select
              aria-label="Filter Bulan"
              value={selectedMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              disabled={loading}
              className="text-xs font-semibold text-ink-muted bg-transparent focus:outline-none cursor-pointer"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <Button variant="unstyled"
            type="button"
            onClick={() => void fetchSummary(selectedYear, selectedMonth)}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-surface border border-line hover:bg-canvas text-ink-muted font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer transition disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
            />
            <span>Segarkan</span>
          </Button>

          {canReadApprovals && summary.operations.pendingApprovalCount > 0 && (
            <Link
              href="/approvals"
              className="px-3.5 py-2 rounded-xl bg-warning hover:bg-warning text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {summary.operations.pendingApprovalCount} Pengajuan Menunggu
              </span>
            </Link>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-danger shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Unbilled Shipping Alert Banner (R2) */}
      {summary.pendingShipping &&
        summary.pendingShipping.total > 0 &&
        (canCreateApprovals || canUpdateProjects) && (
          <div className="rounded-2xl border border-warning/30 bg-warning-soft/80 p-4 shadow-xs space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-warning-soft text-warning flex items-center justify-center shrink-0 mt-0.5">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xs font-extrabold text-warning">
                      Antrean Ongkir Belum Diajukan
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-warning-soft/80 text-warning text-[10px] font-bold">
                      {summary.pendingShipping.total} Item Menunggu
                    </span>
                  </div>
                  <p className="text-[11px] text-warning/90 mt-0.5">
                    Barang sudah tercatat masuk logistik/pengiriman, tetapi
                    belum ada pencatatan ongkir ke Finance. Ajukan secara
                    lumpsum (gabungan) atau tandai gratis ongkir.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canCreateApprovals &&
                  summary.pendingShipping.impor.length > 0 && (
                    <Link
                      href={`/approvals?newShipping=IMPOR&codes=${encodeURIComponent(
                        summary.pendingShipping.impor
                          .map((i) => i.code)
                          .join(",")
                      )}`}
                      className="px-3 min-h-10 py-1.5 rounded-control bg-accent-strong hover:bg-accent-strong-hover text-on-accent font-bold text-xs inline-flex items-center gap-1.5 transition"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>
                        Ajukan Ongkir Impor (
                        {summary.pendingShipping.impor.length} Item)
                      </span>
                    </Link>
                  )}
                {canCreateApprovals &&
                  summary.pendingShipping.lokal.length > 0 && (
                    <Link
                      href={`/approvals?newShipping=LOKAL&codes=${encodeURIComponent(
                        summary.pendingShipping.lokal
                          .map((i) => i.code)
                          .join(",")
                      )}`}
                      className="px-3 py-1.5 rounded-xl bg-warning hover:bg-warning text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs transition"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>
                        Ajukan Ongkir Lokal (
                        {summary.pendingShipping.lokal.length} Item)
                      </span>
                    </Link>
                  )}
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setShowShippingDetails((prev) => !prev)}
                  className="px-3 py-1.5 rounded-xl bg-surface hover:bg-warning-soft/70 text-warning border border-warning/30 font-bold text-xs inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <span>{showShippingDetails ? "Sembunyikan" : "Lihat Item"}</span>
                  {showShippingDetails ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </Button>
              </div>
            </div>

            {showShippingDetails && (
              <div className="bg-surface rounded-xl border border-warning/80 divide-y divide-line max-h-60 overflow-y-auto">
                {[
                  ...summary.pendingShipping.impor,
                  ...summary.pendingShipping.lokal,
                ].map((item) => (
                  <div
                    key={item.code}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          href={`/projects?item=${encodeURIComponent(item.code)}`}
                          className="font-mono font-bold text-accent-strong hover:underline"
                        >
                          {item.code}
                        </Link>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            item.purchaseOrigin === "IMPOR"
                              ? "bg-info-soft text-info"
                              : "bg-soft text-ink-muted"
                          }`}
                        >
                          {item.purchaseOrigin}
                        </span>
                        <span className="font-semibold text-ink truncate">
                          {item.name}
                        </span>
                      </div>
                      <div className="text-[10px] text-ink-muted mt-0.5">
                        PO: {item.poNumber || "-"} · {item.clientName} (
                        {item.plant})
                        {item.shippingCourier
                          ? ` · ${item.shippingCourier}`
                          : ""}
                        {item.trackingNumber ? ` (${item.trackingNumber})` : ""}
                      </div>
                    </div>

                    {canUpdateProjects && (
                      <Button variant="unstyled"
                        type="button"
                        disabled={markingFreeCode !== null}
                        onClick={() => handleMarkFreeShipping([item.code])}
                        className="px-2.5 py-1 rounded-lg bg-soft hover:bg-success-soft text-ink-muted hover:text-success text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {markingFreeCode === item.code ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        <span>Gratis Ongkir</span>
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      {/* Quick Navigation Bar */}
      {quickNavCards.length > 0 && (
        <div className="bg-surface border border-line/80 rounded-2xl p-3 shadow-xs">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-ink-subtle">
              Navigasi Cepat ({companyConfig.name})
            </span>
            <span className="text-[10px] text-ink-subtle">
              Pintasan modul sesuai hak akses
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
            {quickNavCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.href}
                  href={card.href}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border font-bold transition ${card.boxClass}`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${card.iconClass}`} />
                  <div className="min-w-0">
                    <div className="truncate">{card.title}</div>
                    <div
                      className={`text-[10px] font-normal truncate ${card.subClass}`}
                    >
                      {card.subtitle}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Executive KPI Cards (RBAC Adaptive) */}
      {canViewFinance ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Card 1: Total Kas & Bank */}
          <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted uppercase">
              <span>Total Kas &amp; Bank</span>
              <Wallet className="w-4 h-4 text-accent-strong" />
            </div>
            <div className="text-xl font-extrabold text-ink mt-2 font-mono">
              {formatIDR(summary.financial.totalCashAndBank)}
            </div>
            <div className="text-[11px] text-ink-muted mt-1 flex items-center justify-between gap-2">
              <span className="truncate">
                Aktiva: {formatIDR(summary.financial.totalAssets)}
              </span>
              <span
                className={`font-bold shrink-0 flex items-center gap-1 ${
                  summary.financial.isBalanced
                    ? "text-success"
                    : "text-danger"
                }`}
              >
                <ShieldCheck className="w-3 h-3" />
                {summary.financial.isBalanced ? "BALANCE" : "SELISIH"}
              </span>
            </div>
          </div>

          {/* Card 2: Pendapatan */}
          <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted uppercase">
              <span>Pendapatan (4100)</span>
              <TrendingUp className="w-4 h-4 text-accent-strong" />
            </div>
            <div className="text-xl font-extrabold text-ink mt-2 font-mono">
              {formatIDR(summary.financial.totalRevenue)}
            </div>
            <div className="text-[11px] text-ink-muted mt-1">
              Laba Kotor:{" "}
              <strong className="text-ink-muted font-mono">
                {formatIDR(summary.financial.grossProfit)}
              </strong>
            </div>
          </div>

          {/* Card 3: Laba Bersih */}
          <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted uppercase">
              <span>Laba Bersih (3400)</span>
              <TrendingDown className="w-4 h-4 text-success" />
            </div>
            <div
              className={`text-xl font-extrabold mt-2 font-mono ${
                summary.financial.netProfitAfterTax >= 0
                  ? "text-success"
                  : "text-danger"
              }`}
            >
              {formatIDR(summary.financial.netProfitAfterTax)}
            </div>
            <div className="text-[11px] text-ink-muted mt-1">
              Beban Ops:{" "}
              <span className="font-mono">
                {formatIDR(summary.financial.totalOperationalExpense)}
              </span>
            </div>
          </div>

          {/* Card 4: Modal 1114/1115 & Piutang PO */}
          <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted uppercase">
              <span>Modal 1114 / 1115</span>
              <Activity className="w-4 h-4 text-info" />
            </div>
            <div className="text-xl font-extrabold text-ink mt-2 font-mono">
              {formatIDR(totalPiutangModal)}
            </div>
            <div className="text-[11px] text-ink-muted mt-1 flex items-center justify-between gap-2">
              <span className="truncate">
                1114: {formatIDR(summary.financial.totalReceivables1114)}
              </span>
              <span className="truncate font-semibold text-accent-strong">
                1115: {formatIDR(summary.financial.totalReceivables1115)}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted uppercase">
              <span>Total PO Aktif</span>
              <FolderKanban className="w-4 h-4 text-accent-strong" />
            </div>
            <div className="text-2xl font-black text-ink mt-2">
              {summary.operations.activePoCount}{" "}
              <span className="text-xs font-semibold text-ink-muted">PO</span>
            </div>
            <div className="text-[11px] text-ink-muted mt-1">
              {summary.operations.selesaiCount} Selesai ·{" "}
              {summary.operations.cancelledPoCount} Dibatalkan
            </div>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted uppercase">
              <span>Pengadaan &amp; Logistik</span>
              <Truck className="w-4 h-4 text-warning" />
            </div>
            <div className="text-2xl font-black text-warning mt-2">
              {summary.operations.poBaruCount +
                summary.operations.sudahDibeliCount +
                summary.operations.kirimPlantCount}{" "}
              <span className="text-xs font-semibold text-ink-muted">PO</span>
            </div>
            <div className="text-[11px] text-ink-muted mt-1">
              PO Baru, Dibeli, dan Kirim {locationLabel}
            </div>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted uppercase">
              <span>Penagihan &amp; Pencairan</span>
              <ReceiptText className="w-4 h-4 text-accent-strong" />
            </div>
            <div className="text-2xl font-black text-accent-strong mt-2">
              {summary.operations.siapTagihCount +
                summary.operations.menungguCairCount}{" "}
              <span className="text-xs font-semibold text-ink-muted">PO</span>
            </div>
            <div className="text-[11px] text-ink-muted mt-1">
              {summary.operations.siapTagihCount} Siap Tagih ·{" "}
              {summary.operations.menungguCairCount} Menunggu Cair
            </div>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted uppercase">
              <span>Pengajuan Menunggu</span>
              <Clock className="w-4 h-4 text-danger" />
            </div>
            <div className="text-2xl font-black text-danger mt-2">
              {summary.operations.pendingApprovalCount}{" "}
              <span className="text-xs font-semibold text-ink-muted">
                Tiket
              </span>
            </div>
            <div className="text-[11px] text-ink-muted mt-1">
              Memerlukan verifikasi &amp; persetujuan
            </div>
          </div>
        </div>
      )}

      {/* PO-Level Operational Status Strip */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              Ringkasan Status Operasional PO ({summary.operations.activePoCount}{" "}
              PO Aktif)
            </h2>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Agregasi berbasis PO (anti-double-counting multi-item). PO
              dibatalkan dipisahkan dari antrean aktif.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-success-soft text-success font-bold border border-success/70">
              {summary.operations.selesaiCount} Lunas (Cair)
            </span>
            {summary.operations.cancelledPoCount > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-soft text-ink-muted font-semibold border border-line">
                {summary.operations.cancelledPoCount} Dibatalkan
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {statusBuckets.map((bucket) => (
            <Link
              key={bucket.key}
              href={bucket.href}
              className="p-3 rounded-xl border border-line hover:border-info bg-canvas/60 hover:bg-accent-soft/40 text-left transition"
            >
              <div className="flex items-center justify-between">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${bucket.badgeClass}`}
                >
                  {bucket.badge}
                </span>
                <span className="text-base font-extrabold text-ink font-mono">
                  {bucket.count}
                </span>
              </div>
              <div className="text-[11px] font-semibold text-ink-muted mt-1.5 truncate">
                {bucket.label}
              </div>
            </Link>
          ))}
        </div>

        {/* PO-Level Financial Value Summary (for Finance/Exec roles) */}
        {canViewFinance && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-line">
            <div className="rounded-xl bg-canvas border border-line/70 p-3">
              <div className="text-[10px] font-bold uppercase text-ink-muted">
                Nilai Kontrak PO Aktif
              </div>
              <div className="text-sm font-extrabold text-ink font-mono mt-1">
                {formatIDR(summary.operations.totalActiveContractValue)}
              </div>
            </div>
            <div className="rounded-xl bg-accent-soft/60 border border-accent/30/60 p-3">
              <div className="text-[10px] font-bold uppercase text-accent-strong">
                Piutang PO Belum Cair
              </div>
              <div className="text-sm font-extrabold text-info font-mono mt-1">
                {formatIDR(summary.operations.totalUndisbursedValue)}
              </div>
            </div>
            <div className="rounded-xl bg-success-soft/60 border border-success/60 p-3">
              <div className="text-[10px] font-bold uppercase text-success">
                Estimasi Net Margin (Non-PPN, incl. {platformFeeLabel})
              </div>
              <div
                className={`text-sm font-extrabold font-mono mt-1 ${
                  summary.operations.estimatedNetMargin >= 0
                    ? "text-success"
                    : "text-danger"
                }`}
              >
                {formatIDR(summary.operations.estimatedNetMargin)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cash Breakdown (Finance only) */}
      {canViewFinance && summary.financial.cashBreakdown.length > 0 && (
        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              Rincian Saldo Kas &amp; Bank (COA 1111 - 1113)
            </h2>
            {canReadReports && (
              <Link
                href="/reports"
                className="text-xs font-semibold text-accent-strong hover:text-info flex items-center gap-1"
              >
                <span>Buka Neraca</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {summary.financial.cashBreakdown.map((acc) => (
              <div
                key={acc.code}
                className="rounded-xl border border-line/80 bg-canvas/60 p-3 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-accent-strong">
                    {acc.code}
                  </span>
                </div>
                <div className="text-xs font-semibold text-ink-muted truncate mt-1">
                  {acc.name}
                </div>
                <div className="text-sm font-extrabold text-ink font-mono mt-1.5">
                  {formatIDR(acc.balance)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Compact Top-5 Operational & Financial Queues */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Panel 1: Due Soon POs */}
        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-ink">
              PO Mendekati Jatuh Tempo
            </h3>
            {canReadProjects && (
              <Link
                href="/projects"
                className="text-xs font-semibold text-accent-strong hover:text-info flex items-center gap-0.5"
              >
                <span>Semua</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {summary.dueSoonPos.length === 0 ? (
            <div className="p-5 text-center bg-success-soft/60 border border-success/70 rounded-xl my-auto">
              <CheckCircle2 className="w-6 h-6 text-success mx-auto mb-1.5" />
              <div className="text-xs font-bold text-success">
                Tidak Ada PO Jatuh Tempo
              </div>
              <div className="text-[11px] text-success mt-0.5">
                Semua PO aktif berjatuh tempo telah diselesaikan.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {summary.dueSoonPos.map((po) => (
                <div
                  key={po.poId}
                  className="p-3 rounded-xl border border-line/80 bg-canvas/60 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-xs font-bold text-ink">
                        {po.poNumber}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          po.isOverdue
                            ? "bg-danger-soft text-danger"
                            : "bg-warning-soft text-warning"
                        }`}
                      >
                        {po.isOverdue ? "Lewat Tempo" : po.dueDate}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-ink-muted truncate mt-0.5">
                      {po.clientName}
                    </div>
                    <div className="text-[10px] text-ink-muted mt-0.5">
                      {locationLabel}: {po.plant} · {po.itemCount} Item ·{" "}
                      {po.statusLabel}
                    </div>
                  </div>
                  {canViewFinance && (
                    <div className="text-right shrink-0">
                      <div className="text-xs font-extrabold text-ink font-mono">
                        {formatIDR(po.contractValue)}
                      </div>
                      <div className="text-[10px] text-ink-subtle">
                        {po.dueDate}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Panel 2: Recent Pending Approvals */}
        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Antrean Pengajuan Dana
              </h3>
              {canViewFinance && summary.operations.pendingApprovalCount > 0 && (
                <p className="text-[11px] text-warning font-semibold font-mono">
                  Total Pending:{" "}
                  {formatIDR(summary.operations.pendingApprovalAmount)}
                </p>
              )}
            </div>
            {canReadApprovals && (
              <Link
                href="/approvals"
                className="text-xs font-semibold text-accent-strong hover:text-info flex items-center gap-0.5"
              >
                <span>Buka</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {summary.recentApprovals.length === 0 ? (
            <div className="p-5 text-center bg-success-soft/60 border border-success/70 rounded-xl my-auto">
              <CheckCircle2 className="w-6 h-6 text-success mx-auto mb-1.5" />
              <div className="text-xs font-bold text-success">
                Tidak Ada Antrean Pending
              </div>
              <div className="text-[11px] text-success mt-0.5">
                Semua pengajuan dana telah diproses.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {summary.recentApprovals.map((apr) => (
                <div
                  key={apr.id}
                  className="p-3 rounded-xl border border-warning/70 bg-warning-soft/40 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-warning">
                        {apr.id}
                      </span>
                      <span className="text-[10px] text-ink-muted">
                        {apr.date}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-ink truncate mt-0.5">
                      {apr.title}
                    </div>
                    <div className="text-[10px] text-ink-muted mt-0.5 truncate">
                      {apr.requestedByName}
                      {apr.projectCode ? ` · ${apr.projectCode}` : ""}
                    </div>
                  </div>
                  {(canViewFinance || canReadApprovals) && (
                    <div className="text-xs font-extrabold text-warning font-mono shrink-0">
                      {formatIDR(apr.amount)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Panel 3: Recent Disbursements */}
        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-ink">
              Pencairan Terbaru
            </h3>
            {canReadDisbursements && (
              <Link
                href="/disbursements"
                className="text-xs font-semibold text-accent-strong hover:text-info flex items-center gap-0.5"
              >
                <span>Buka</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {!canViewFinance && !canReadDisbursements ? (
            <div className="p-5 text-center bg-canvas border border-line rounded-xl my-auto">
              <div className="text-xs font-semibold text-ink-muted">
                Ringkasan pencairan hanya tampil untuk peran dengan akses
                keuangan atau pencairan.
              </div>
            </div>
          ) : summary.recentDisbursements.length === 0 ? (
            <div className="p-5 text-center bg-canvas border border-line rounded-xl my-auto">
              <div className="text-xs font-semibold text-ink-muted">
                Belum ada catatan pencairan.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {summary.recentDisbursements.map((disb) => (
                <div
                  key={disb.id}
                  className="p-3 rounded-xl border border-success/70 bg-success-soft/40 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-success">
                        {disb.id}
                      </span>
                      <span className="text-[10px] text-ink-muted">
                        {disb.date}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-ink truncate mt-0.5">
                      {disb.bankAccountName} ({disb.bankAccount})
                    </div>
                    <div className="text-[10px] text-ink-muted mt-0.5">
                      {disb.projectCount} Item Proyek · {disb.createdByName}
                    </div>
                  </div>
                  <div className="text-xs font-extrabold text-success font-mono shrink-0">
                    {formatIDR(disb.totalReceived)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
