"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  FileCheck2,
  FolderOpen,
  Loader2,
  X,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { formatIDR } from "@/lib/accounting-math";
import {
  evaluateInvoiceAging,
  evaluatePoDueStatus,
  getJakartaTodayIso,
} from "@/lib/date-aging";
import type { MasterDataDTO } from "@/services/master/master-service";
import type {
  ProjectItemDTO,
  PurchaseOrderWithItemsDTO,
} from "@/services/projects/po-service";
import type {
  PoAggregateStatusKey,
  PreInvoiceStage,
} from "@/services/projects/status-service";
import QuickShipModal from "./QuickShipModal";

export interface PoRecapViewProps {
  purchaseOrders: readonly PurchaseOrderWithItemsDTO[];
  masterItems?: readonly MasterDataDTO[];
  search: string;
  plantFilter: string;
  statusFilter: string;
  categoryFilter: string;
  onStatusFilterChange: (nextStatus: string) => void;
  onOpenPoDetail: (poData: PurchaseOrderWithItemsDTO) => void;
  onOpenBastSj?: (poData: PurchaseOrderWithItemsDTO) => void;
  onOpenItemDetail: (item: ProjectItemDTO) => void;
  onEditPo?: (poData: PurchaseOrderWithItemsDTO) => void;
  onMasterItemCreated?: (item: MasterDataDTO) => void;
  onRefresh: () => Promise<void> | void;
}

const ITEM_STAGE_OPTIONS: ReadonlyArray<{
  stage: PreInvoiceStage;
  label: string;
  activeClass: string;
}> = [
  {
    stage: "PO_BARU",
    label: "Belum",
    activeClass: "bg-slate-800 text-white shadow-2xs",
  },
  {
    stage: "SUDAH_DIBELI",
    label: "Sudah Beli",
    activeClass: "bg-accent-strong text-white shadow-2xs",
  },
  {
    stage: "KIRIM_PLANT",
    label: "Kirim",
    activeClass: "bg-emerald-600 text-white shadow-2xs",
  },
  {
    stage: "DIBATALKAN",
    label: "Batal",
    activeClass: "bg-rose-600 text-white shadow-2xs",
  },
];

const PO_BADGE_CLASSES: Record<PoAggregateStatusKey, string> = {
  PO_BARU: "bg-slate-100 text-slate-700 border border-line",
  SEBAGIAN_BELI: "bg-amber-100 text-amber-800 border border-amber-200",
  SIAP_INVOICE: "bg-cyan-100 text-cyan-800 border border-cyan-200",
  SUDAH_INVOICE: "bg-indigo-100 text-indigo-800 border border-accent/30",
  SELESAI: "bg-emerald-100 text-emerald-800 border border-emerald-200",
  DIBATALKAN: "bg-rose-100 text-rose-800 border border-rose-200",
};

/**
 * PO-centric expandable recap table and mobile card list with operational status pills
 * and inline item pre-invoice stage actions (guarded by Warehouse Logistics Gatekeeper).
 */
export default function PoRecapView({
  purchaseOrders,
  masterItems = [],
  search,
  plantFilter,
  statusFilter,
  categoryFilter,
  onStatusFilterChange,
  onOpenPoDetail,
  onOpenBastSj,
  onOpenItemDetail,
  onEditPo,
  onMasterItemCreated,
  onRefresh,
}: PoRecapViewProps) {
  const { companyConfig, hasPermission } = useUser();
  const locationLabel = companyConfig.clientLocationLabel || "Plant";
  const canUpdate = hasPermission("projects.update");
  const canReadDocs = hasPermission("document_generator.read");

  const [expandedPoIds, setExpandedPoIds] = useState<string[]>([]);
  const [updatingItemCode, setUpdatingItemCode] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [quickShipTarget, setQuickShipTarget] = useState<{
    item: ProjectItemDTO;
    siblings: ProjectItemDTO[];
  } | null>(null);
  const [sortField, setSortField] = useState<
    "code" | "client" | "itemCount" | "contract" | "margin" | "status"
  >("code");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const todayIso = useMemo(() => getJakartaTodayIso(), []);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, plantFilter, statusFilter, categoryFilter, sortField, sortDir]);

  function toggleSort(field: typeof sortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  }

  function toggleExpand(poId: string, e: React.MouseEvent) {
    e.stopPropagation();
    setExpandedPoIds((prev) =>
      prev.includes(poId) ? prev.filter((id) => id !== poId) : [...prev, poId]
    );
  }

  async function handleChangeItemStage(
    row: PurchaseOrderWithItemsDTO,
    item: ProjectItemDTO,
    nextStage: PreInvoiceStage,
    e: React.MouseEvent
  ) {
    e.stopPropagation();
    if (!canUpdate) return;
    setInlineError(null);

    if (nextStage === "KIRIM_PLANT" && row.po.orderCategory !== "JASA") {
      const isImport = item.purchaseOrigin === "IMPOR";
      const missingLogistics =
        !item.arrivedAtOfficeDate ||
        (isImport
          ? !item.originTrackingCode?.trim() || !item.markingCode?.trim()
          : !item.shippingCourier?.trim() || !item.trackingNumber?.trim());

      if (missingLogistics) {
        const siblings = row.items.filter(
          (s) =>
            s.code !== item.code &&
            (s.operationalStatus === "PO_BARU" ||
              s.operationalStatus === "SUDAH_DIBELI")
        );
        setQuickShipTarget({ item, siblings });
        return;
      }
    }

    setUpdatingItemCode(item.code);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(item.code)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ workStatus: nextStage }),
        }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setInlineError(
          json.error || `Gagal memperbarui status item ${item.code}.`
        );
        return;
      }
      await onRefresh();
    } catch (err: unknown) {
      setInlineError(
        err instanceof Error
          ? err.message
          : `Gagal memperbarui status item ${item.code}.`
      );
    } finally {
      setUpdatingItemCode(null);
    }
  }

  const baseMatched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchaseOrders.filter(({ po, items }) => {
      if (
        plantFilter !== "ALL" &&
        po.plant.trim().toLowerCase() !== plantFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (categoryFilter === "MULTI_ITEM" && items.length <= 1) return false;
      if (categoryFilter === "BARANG" && po.orderCategory !== "BARANG")
        return false;
      if (categoryFilter === "JASA" && po.orderCategory !== "JASA")
        return false;
      if (
        (categoryFilter === "SBI" || categoryFilter === "NON_SBI") &&
        !items.some((it) => it.clientType === categoryFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        po.id.toLowerCase().includes(q) ||
        po.poNumber.toLowerCase().includes(q) ||
        (po.vsoNumber ?? "").toLowerCase().includes(q) ||
        (po.invoiceNumber ?? "").toLowerCase().includes(q) ||
        po.clientName.toLowerCase().includes(q) ||
        po.plant.toLowerCase().includes(q) ||
        items.some(
          (it) =>
            it.code.toLowerCase().includes(q) ||
            it.name.toLowerCase().includes(q) ||
            (it.mmNumber ?? "").toLowerCase().includes(q)
        )
      );
    });
  }, [purchaseOrders, search, plantFilter, categoryFilter]);

  const rowAlerts = useMemo(() => {
    const map = new Map<
      string,
      {
        due: ReturnType<typeof evaluatePoDueStatus>;
        aging: ReturnType<typeof evaluateInvoiceAging>;
        needsAttention: boolean;
      }
    >();
    for (const row of baseMatched) {
      const due = evaluatePoDueStatus(
        row.po.dueDate,
        row.aggregate.status,
        todayIso
      );
      const aging = evaluateInvoiceAging(
        row.po.invoiceDate,
        row.aggregate.isInvoiced,
        row.aggregate.isCair,
        todayIso
      );
      const needsAttention =
        due.level === "OVERDUE" ||
        due.level === "DUE_SOON" ||
        aging.level === "WATCH_15_30" ||
        aging.level === "OVERDUE_30";
      map.set(row.po.id, { due, aging, needsAttention });
    }
    return map;
  }, [baseMatched, todayIso]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: baseMatched.length,
      PERLU_PERHATIAN: 0,
      PO_BARU: 0,
      SEBAGIAN_BELI: 0,
      SIAP_INVOICE: 0,
      SUDAH_INVOICE: 0,
      SELESAI: 0,
      DIBATALKAN: 0,
    };
    for (const row of baseMatched) {
      counts[row.aggregate.status] = (counts[row.aggregate.status] ?? 0) + 1;
      if (rowAlerts.get(row.po.id)?.needsAttention) {
        counts.PERLU_PERHATIAN += 1;
      }
    }
    return counts;
  }, [baseMatched, rowAlerts]);

  const filteredRows = useMemo(() => {
    return baseMatched
      .filter(({ po, aggregate, items }) => {
        if (statusFilter === "ALL") return true;
        if (statusFilter === "PERLU_PERHATIAN") {
          return Boolean(rowAlerts.get(po.id)?.needsAttention);
        }
        if (statusFilter === "SUDAH_DIBELI") {
          return aggregate.status === "SEBAGIAN_BELI";
        }
        if (statusFilter === "KIRIM_PLANT") {
          return aggregate.status === "SIAP_INVOICE";
        }
        if (statusFilter === "INVOICE_TERBIT") {
          return aggregate.status === "SUDAH_INVOICE";
        }
        if (statusFilter === "CAIR") {
          return aggregate.isCair;
        }
        if (statusFilter === "BELUM_CAIR") {
          return !aggregate.isCair && !aggregate.isCancelled;
        }
        return (
          aggregate.status === statusFilter ||
          items.some((it) => it.operationalStatus === statusFilter)
        );
      })
      .sort((a, b) => {
        const dir = sortDir === "asc" ? 1 : -1;
        if (sortField === "code") {
          return (
            a.po.id.localeCompare(b.po.id, undefined, {
              numeric: true,
              sensitivity: "base",
            }) * dir
          );
        }
        if (sortField === "client") {
          return (
            `${a.po.clientName} ${a.po.plant}`.localeCompare(
              `${b.po.clientName} ${b.po.plant}`
            ) * dir
          );
        }
        if (sortField === "itemCount") {
          return (a.items.length - b.items.length) * dir;
        }
        if (sortField === "contract") {
          return (a.aggregate.contractValue - b.aggregate.contractValue) * dir;
        }
        if (sortField === "margin") {
          return (a.aggregate.netMargin - b.aggregate.netMargin) * dir;
        }
        const order: Record<PoAggregateStatusKey, number> = {
          PO_BARU: 1,
          SEBAGIAN_BELI: 2,
          SIAP_INVOICE: 3,
          SUDAH_INVOICE: 4,
          SELESAI: 5,
          DIBATALKAN: 6,
        };
        return (order[a.aggregate.status] - order[b.aggregate.status]) * dir;
      });
  }, [baseMatched, rowAlerts, statusFilter, sortField, sortDir]);

  const totalItems = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const paginatedRows = useMemo(
    () => filteredRows.slice(startIndex, endIndex),
    [filteredRows, startIndex, endIndex]
  );

  const statusPills = [
    { key: "ALL", label: "Semua PO", count: statusCounts.ALL },
    {
      key: "PERLU_PERHATIAN",
      label: "Perlu Perhatian",
      count: statusCounts.PERLU_PERHATIAN,
      alertStyle: true,
    },
    { key: "PO_BARU", label: "PO Baru", count: statusCounts.PO_BARU },
    {
      key: "SEBAGIAN_BELI",
      label: "Sudah / Sebagian Beli",
      count: statusCounts.SEBAGIAN_BELI,
    },
    {
      key: "SIAP_INVOICE",
      label: "Siap Invoicing",
      count: statusCounts.SIAP_INVOICE,
    },
    {
      key: "SUDAH_INVOICE",
      label: "Invoice Terbit",
      count: statusCounts.SUDAH_INVOICE,
    },
    { key: "SELESAI", label: "Selesai (Cair)", count: statusCounts.SELESAI },
    { key: "DIBATALKAN", label: "Dibatalkan", count: statusCounts.DIBATALKAN },
  ];

  return (
    <div className="bg-white border border-line rounded-2xl shadow-xs overflow-hidden">
      {inlineError && (
        <div className="mx-4 mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{inlineError}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setInlineError(null)}
            className="p-1 rounded hover:bg-rose-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Status Filter Pills */}
      <div className="px-4 py-3 bg-canvas/80 border-b border-line flex flex-wrap items-center gap-2">
        {statusPills.map((pill) => {
          const isActive = statusFilter === pill.key;
          const isAlertPill = "alertStyle" in pill && pill.alertStyle;
          return (
            <Button variant="unstyled"
              key={pill.key}
              type="button"
              onClick={() => onStatusFilterChange(pill.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 cursor-pointer ${
                isActive
                  ? isAlertPill
                    ? "bg-amber-600 text-white border-amber-600"
                    : "bg-slate-900 text-white border-slate-900"
                  : isAlertPill && (pill.count ?? 0) > 0
                    ? "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                    : "bg-white text-slate-700 border-line hover:bg-slate-100"
              }`}
            >
              {isAlertPill && <AlertTriangle className="w-3.5 h-3.5" />}
              <span>{pill.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                  isActive
                    ? "bg-white/20 text-white"
                    : isAlertPill && (pill.count ?? 0) > 0
                      ? "bg-amber-200/80 text-amber-900"
                      : "bg-slate-100 text-slate-700"
                }`}
              >
                {pill.count ?? 0}
              </span>
            </Button>
          );
        })}
      </div>

      {/* Mobile View */}
      <div className="md:hidden divide-y divide-slate-100">
        {paginatedRows.length === 0 ? (
          <div className="py-10 text-center text-ink-subtle text-xs">
            Tidak ada Purchase Order yang sesuai filter.
          </div>
        ) : (
          paginatedRows.map((row) => {
            const { po, items, aggregate } = row;
            const alert = rowAlerts.get(po.id);
            return (
              <div
                key={po.id}
                onClick={() => onOpenPoDetail(row)}
                className="p-4 bg-white hover:bg-canvas transition cursor-pointer space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-xs text-accent-strong bg-accent-soft px-1.5 py-0.5 rounded border border-accent/30">
                        {po.id}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {po.orderCategory}
                      </span>
                      <span className="text-[10px] text-ink-muted">
                        {items.length} Item
                      </span>
                    </div>
                    <div className="font-mono font-extrabold text-sm text-ink mt-1">
                      PO: {po.poNumber}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {po.clientName} · {locationLabel}:{" "}
                      <strong>{po.plant || "-"}</strong>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${PO_BADGE_CLASSES[aggregate.status]}`}
                    >
                      {aggregate.statusLabel}
                    </span>
                    {alert &&
                      (alert.due.level === "OVERDUE" ||
                        alert.due.level === "DUE_SOON") && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                            alert.due.level === "OVERDUE"
                              ? "bg-rose-100 text-rose-800 border border-rose-200"
                              : "bg-amber-100 text-amber-800 border border-amber-200"
                          }`}
                        >
                          <Clock className="w-2.5 h-2.5" />
                          {alert.due.label}
                        </span>
                      )}
                    {alert &&
                      (alert.aging.level === "WATCH_15_30" ||
                        alert.aging.level === "OVERDUE_30") && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                            alert.aging.level === "OVERDUE_30"
                              ? "bg-rose-100 text-rose-800 border border-rose-200"
                              : "bg-amber-100 text-amber-800 border border-amber-200"
                          }`}
                        >
                          <AlertTriangle className="w-2.5 h-2.5" />
                          {alert.aging.label}
                        </span>
                      )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-ink-subtle font-sans block">
                      Nilai Barang (Non-PPN)
                    </span>
                    <span className="font-bold text-ink">
                      {formatIDR(aggregate.nilaiBarang)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-ink-subtle font-sans block">
                      Est. Margin Bersih
                    </span>
                    <span
                      className={`font-bold ${
                        aggregate.netMargin >= 0
                          ? "text-emerald-700"
                          : "text-rose-700"
                      }`}
                    >
                      {formatIDR(aggregate.netMargin)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-canvas text-ink-muted font-bold border-b border-line uppercase tracking-wider text-[11px] select-none">
            <tr>
              <th className="py-3 px-3 w-10 text-center" />
              <th
                onClick={() => toggleSort("code")}
                className="py-3 px-3 cursor-pointer hover:bg-slate-100"
              >
                <span className="inline-flex items-center gap-1">
                  <span>Kode &amp; PO Klien</span>
                  {sortField === "code" ? (
                    sortDir === "asc" ? (
                      <ArrowUp className="w-3 h-3 text-accent-strong" />
                    ) : (
                      <ArrowDown className="w-3 h-3 text-accent-strong" />
                    )
                  ) : (
                    <ArrowUpDown className="w-3 h-3 opacity-40" />
                  )}
                </span>
              </th>
              <th
                onClick={() => toggleSort("client")}
                className="py-3 px-3 cursor-pointer hover:bg-slate-100"
              >
                <span className="inline-flex items-center gap-1">
                  <span>Klien &amp; {locationLabel}</span>
                  {sortField === "client" ? (
                    sortDir === "asc" ? (
                      <ArrowUp className="w-3 h-3 text-accent-strong" />
                    ) : (
                      <ArrowDown className="w-3 h-3 text-accent-strong" />
                    )
                  ) : (
                    <ArrowUpDown className="w-3 h-3 opacity-40" />
                  )}
                </span>
              </th>
              <th
                onClick={() => toggleSort("itemCount")}
                className="py-3 px-3 text-center cursor-pointer hover:bg-slate-100"
              >
                Item
              </th>
              <th
                onClick={() => toggleSort("contract")}
                className="py-3 px-3 text-right cursor-pointer hover:bg-slate-100"
              >
                Nilai Kontrak (+PPN)
              </th>
              <th
                onClick={() => toggleSort("margin")}
                className="py-3 px-3 text-right cursor-pointer hover:bg-slate-100"
              >
                Margin Bersih (Non-PPN)
              </th>
              <th
                onClick={() => toggleSort("status")}
                className="py-3 px-3 text-center cursor-pointer hover:bg-slate-100"
              >
                Status
              </th>
              <th className="py-3 px-3 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginatedRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-ink-subtle">
                  Tidak ada Purchase Order yang sesuai filter.
                </td>
              </tr>
            ) : (
              paginatedRows.map((row) => {
                const { po, items, aggregate } = row;
                const isExpanded = expandedPoIds.includes(po.id);
                const alert = rowAlerts.get(po.id);
                return (
                  <React.Fragment key={po.id}>
                    <tr
                      onClick={() => onOpenPoDetail(row)}
                      className="hover:bg-accent-soft/40 cursor-pointer transition"
                    >
                      <td
                        className="py-3 px-3 text-center"
                        onClick={(e) => toggleExpand(po.id, e)}
                      >
                        <Button variant="unstyled"
                          type="button"
                          className="p-1 rounded-lg hover:bg-slate-200 text-ink-muted cursor-pointer"
                          title={
                            isExpanded ? "Tutup rincian item" : "Lihat item PO"
                          }
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </Button>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-accent-strong bg-accent-soft px-1.5 py-0.5 rounded border border-accent/30 text-[11px]">
                            {po.id}
                          </span>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                              po.orderCategory === "JASA"
                                ? "bg-purple-100 text-purple-800"
                                : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {po.orderCategory}
                          </span>
                        </div>
                        <div className="font-mono font-extrabold text-ink mt-0.5">
                          {po.poNumber}
                        </div>
                        {po.vsoNumber && (
                          <div className="text-[10px] font-mono text-ink-subtle">
                            {po.vsoNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-ink truncate max-w-[220px]">
                          {po.clientName}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {locationLabel}: <strong>{po.plant || "-"}</strong>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-ink font-bold text-[11px]">
                          {items.length}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        <div className="font-extrabold text-ink">
                          {formatIDR(aggregate.contractValue)}
                        </div>
                        <div className="text-[10px] text-ink-muted">
                          Barang: {formatIDR(aggregate.nilaiBarang)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        <div
                          className={`font-extrabold ${
                            aggregate.netMargin >= 0
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          {formatIDR(aggregate.netMargin)}
                        </div>
                        <div className="text-[10px] text-ink-muted">
                          Modal: {formatIDR(aggregate.buyTotal)} (
                          {aggregate.netMarginPercent}%)
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-block ${PO_BADGE_CLASSES[aggregate.status]}`}
                        >
                          {aggregate.statusLabel}
                        </span>
                        <div className="text-[10px] text-ink-subtle mt-0.5">
                          {aggregate.statusSubLabel}
                        </div>
                        {alert &&
                          (alert.due.level === "OVERDUE" ||
                            alert.due.level === "DUE_SOON") && (
                            <div className="mt-1">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                                  alert.due.level === "OVERDUE"
                                    ? "bg-rose-100 text-rose-800 border border-rose-200"
                                    : "bg-amber-100 text-amber-800 border border-amber-200"
                                }`}
                              >
                                <Clock className="w-2.5 h-2.5" />
                                {alert.due.label}
                              </span>
                            </div>
                          )}
                        {alert &&
                          (alert.aging.level === "WATCH_15_30" ||
                            alert.aging.level === "OVERDUE_30") && (
                            <div className="mt-1">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                                  alert.aging.level === "OVERDUE_30"
                                    ? "bg-rose-100 text-rose-800 border border-rose-200"
                                    : "bg-amber-100 text-amber-800 border border-amber-200"
                                }`}
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                {alert.aging.label}
                              </span>
                            </div>
                          )}
                      </td>
                      <td
                        className="py-3 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => onOpenPoDetail(row)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-accent-strong cursor-pointer"
                            title="Buka Dossier PO"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          {onOpenBastSj &&
                            canReadDocs &&
                            aggregate.status !== "DIBATALKAN" && (
                              <Button variant="unstyled"
                                type="button"
                                onClick={() => onOpenBastSj(row)}
                                className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                                title="Cetak BAST & Surat Jalan"
                              >
                                <FileCheck2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          {onEditPo &&
                            aggregate.status === "PO_BARU" &&
                            canUpdate && (
                              <Button variant="unstyled"
                                type="button"
                                onClick={() => onEditPo(row)}
                                className="p-1.5 rounded-lg bg-accent-soft hover:bg-blue-100 text-accent-strong cursor-pointer"
                                title="Edit PO"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-canvas/70">
                        <td colSpan={8} className="px-6 py-3">
                          <div className="border border-line rounded-xl bg-white divide-y divide-slate-100 overflow-hidden">
                            {items.map((item) => (
                              <div
                                key={item.code}
                                onClick={() => onOpenItemDetail(item)}
                                className="p-2.5 px-3.5 hover:bg-accent-soft/40 flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-bold text-xs text-ink">
                                      {item.code}
                                    </span>
                                    <span className="text-xs font-semibold text-slate-700 truncate max-w-[320px]">
                                      {item.name}
                                    </span>
                                    <span className="text-[11px] text-ink-muted">
                                      ({item.qty} {item.unit})
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-ink-muted mt-0.5">
                                    Nilai: {formatIDR(item.poTotalBeforeTax)} ·
                                    Modal: {formatIDR(item.buyTotal)} ·{" "}
                                    {item.arrivedAtOfficeDate
                                      ? `Gudang: ${item.arrivedAtOfficeDate}`
                                      : "Belum masuk gudang"}
                                  </div>
                                </div>

                                <div
                                  className="flex items-center gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {canUpdate &&
                                    !aggregate.isInvoiced &&
                                    !aggregate.isCair &&
                                    ITEM_STAGE_OPTIONS.map((opt) => {
                                      const isStageActive =
                                        item.operationalStatus === opt.stage;
                                      const isUpdating =
                                        updatingItemCode === item.code;
                                      return (
                                        <Button variant="unstyled"
                                          key={opt.stage}
                                          type="button"
                                          disabled={isUpdating}
                                          onClick={(e) =>
                                            void handleChangeItemStage(
                                              row,
                                              item,
                                              opt.stage,
                                              e
                                            )
                                          }
                                          className={`px-2 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer disabled:opacity-50 ${
                                            isStageActive
                                              ? opt.activeClass
                                              : "bg-slate-100 text-ink-muted hover:bg-slate-200"
                                          }`}
                                        >
                                          {isUpdating ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : (
                                            opt.label
                                          )}
                                        </Button>
                                      );
                                    })}
                                  <Button variant="unstyled"
                                    type="button"
                                    onClick={() => onOpenItemDetail(item)}
                                    className="p-1.5 rounded-lg bg-accent-soft hover:bg-blue-100 text-accent-strong cursor-pointer ml-1"
                                    title="Buka Dossier Item"
                                  >
                                    <FolderOpen className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="px-4 py-3 border-t border-line bg-white flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-ink-muted">
          <span>
            Menampilkan{" "}
            <strong>
              {totalItems === 0 ? 0 : startIndex + 1}-{endIndex}
            </strong>{" "}
            dari <strong>{totalItems}</strong> PO
          </span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="px-2 py-1 border border-slate-300 rounded-lg bg-white text-xs"
          >
            {[10, 15, 25, 50].map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="unstyled"
            type="button"
            disabled={safeCurrentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1 rounded-lg border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
          >
            Sebelumnya
          </Button>
          <span className="px-2 font-bold">
            {safeCurrentPage} / {totalPages}
          </span>
          <Button variant="unstyled"
            type="button"
            disabled={safeCurrentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1 rounded-lg border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
          >
            Selanjutnya
          </Button>
        </div>
      </div>

      <QuickShipModal
        isOpen={Boolean(quickShipTarget)}
        item={quickShipTarget?.item ?? null}
        siblingUnshippedItems={quickShipTarget?.siblings ?? []}
        masterItems={masterItems}
        locationLabel={locationLabel}
        onClose={() => setQuickShipTarget(null)}
        onSaved={onRefresh}
        onMasterItemCreated={onMasterItemCreated}
      />
    </div>
  );
}
