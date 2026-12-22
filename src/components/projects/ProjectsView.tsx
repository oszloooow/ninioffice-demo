"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Download,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Loader2,
  Search,
  Truck,
  X,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import FloatingBulkActionBar from "@/components/ui/FloatingBulkActionBar";
import InfoTip from "@/components/ui/InfoTip";
import { formatIDR } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { downloadExcelWorkbook } from "@/lib/export-excel";
import type { CompanyProfileDTO } from "@/services/admin/company-service";
import type { MasterDataDTO } from "@/services/master/master-service";
import type {
  ProjectItemDTO,
  PurchaseOrderWithItemsDTO,
} from "@/services/projects/po-service";
import type { ProjectRecapSummaryDTO } from "@/services/projects/project-service";
import PoRecapModal from "./PoRecapModal";
import PoRecapView from "./PoRecapView";
import ProjectDossierModal from "./ProjectDossierModal";
import QuickPoModal from "./QuickPoModal";

export interface ProjectsViewProps {
  initialRecap: ProjectRecapSummaryDTO;
  initialMasterItems: MasterDataDTO[];
  clientLocationLabel: string;
  company?: CompanyProfileDTO;
}

/**
 * Main `/projects` view providing PO-centric recap (`PoRecapView`), flat item tracker,
 * bulk logistics/invoicing actions, live courier tracking, and the Single Dossier Canvas.
 */
export default function ProjectsView({
  initialRecap,
  initialMasterItems,
  clientLocationLabel,
  company,
}: ProjectsViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { companyConfig, hasPermission, refreshNavBadges } = useUser();
  const locationLabel =
    companyConfig.clientLocationLabel || clientLocationLabel || "Plant";

  const canCreate = hasPermission("projects.create");
  const canUpdate = hasPermission("projects.update");

  const [recap, setRecap] = useState<ProjectRecapSummaryDTO>(initialRecap);
  const [masterItems, setMasterItems] =
    useState<MasterDataDTO[]>(initialMasterItems);
  const [subTab, setSubTab] = useState<"tracker" | "tracking">("tracker");
  const [trackerMode, setTrackerMode] = useState<"PO" | "ITEM">("PO");

  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [plantFilter, setPlantFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedItemCodes, setSelectedItemCodes] = useState<string[]>([]);
  const [viewError, setViewError] = useState<string | null>(null);

  const [showQuickPoModal, setShowQuickPoModal] = useState(false);
  const [editingPoData, setEditingPoData] =
    useState<PurchaseOrderWithItemsDTO | null>(null);
  const [activePoModalData, setActivePoModalData] =
    useState<PurchaseOrderWithItemsDTO | null>(null);
  const [activePoModalMode, setActivePoModalMode] = useState<
    "DOSSIER" | "BAST_SJ"
  >("DOSSIER");
  const [exportingExcel, setExportingExcel] = useState(false);
  const [dossierProject, setDossierProject] = useState<ProjectItemDTO | null>(
    null
  );

  const [trackingCourier, setTrackingCourier] = useState("");
  const [trackingResi, setTrackingResi] = useState("");

  useEffect(() => {
    const statusParam = searchParams.get("status");
    const poIdParam = searchParams.get("poId");
    const itemParam = searchParams.get("item");

    if (statusParam) {
      const normalized = statusParam.trim().toUpperCase();
      if (normalized === "PENGADAAN") {
        setStatusFilter("SUDAH_DIBELI");
      } else if (normalized === "SIAP_TAGIH") {
        setStatusFilter("KIRIM_PLANT");
      } else if (normalized === "MENUNGGU_CAIR") {
        setStatusFilter("INVOICE_TERBIT");
      } else {
        setStatusFilter(normalized);
      }
    }

    if (poIdParam) {
      const targetPo = recap.pos.find(
        (entry) =>
          entry.po.id.toLowerCase() === poIdParam.trim().toLowerCase() ||
          entry.po.poNumber.toLowerCase() === poIdParam.trim().toLowerCase()
      );
      if (targetPo) {
        setActivePoModalMode("DOSSIER");
        setActivePoModalData(targetPo);
        const nextParams = new URLSearchParams(searchParams.toString());
        nextParams.delete("poId");
        const nextQs = nextParams.toString();
        router.replace(nextQs ? `/projects?${nextQs}` : "/projects", {
          scroll: false,
        });
      }
    } else if (itemParam) {
      for (const entry of recap.pos) {
        const found = entry.items.find(
          (it) => it.code.toLowerCase() === itemParam.trim().toLowerCase()
        );
        if (found) {
          setDossierProject(found);
          const nextParams = new URLSearchParams(searchParams.toString());
          nextParams.delete("item");
          const nextQs = nextParams.toString();
          router.replace(nextQs ? `/projects?${nextQs}` : "/projects", {
            scroll: false,
          });
          break;
        }
      }
    }
  }, [searchParams, recap.pos, router]);

  async function refreshRecap() {
    setViewError(null);
    try {
      const res = await fetch("/api/reports/project-recap", {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        pos?: ProjectRecapSummaryDTO["pos"];
        totals?: ProjectRecapSummaryDTO["totals"];
      };
      if (!res.ok || !json.ok || !json.pos || !json.totals) {
        setViewError(json.error || "Gagal memuat ulang rekap PO.");
        return;
      }
      setRecap({ pos: json.pos, totals: json.totals });
      void refreshNavBadges();
    } catch (err: unknown) {
      setViewError(
        err instanceof Error ? err.message : "Gagal memuat ulang rekap PO."
      );
    }
  }

  const purchaseOrdersList: PurchaseOrderWithItemsDTO[] = useMemo(
    () =>
      recap.pos.map((row) => ({
        po: row.po,
        items: row.items,
        aggregate: row.aggregate,
      })),
    [recap.pos]
  );

  const allItems: ProjectItemDTO[] = useMemo(
    () => recap.pos.flatMap((row) => row.items),
    [recap.pos]
  );

  const maxProjectNumber = useMemo(() => {
    let maxNum = 0;
    for (const item of allItems) {
      const m = item.code.match(/^A(\d+)$/i);
      if (m) {
        const n = parseInt(m[1]!, 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return maxNum;
  }, [allItems]);

  const availablePlants = useMemo(() => {
    const set = new Set<string>();
    for (const m of masterItems) {
      if (m.kind === "PLANT" && m.active && m.name.trim()) {
        set.add(m.name.trim());
      }
    }
    for (const row of recap.pos) {
      if (row.po.plant.trim()) set.add(row.po.plant.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
  }, [masterItems, recap.pos]);

  const courierList = useMemo(
    () =>
      masterItems
        .filter((m) => m.kind === "SHIPPING" && m.active)
        .sort((a, b) => a.name.localeCompare(b.name, "id")),
    [masterItems]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (
        plantFilter !== "ALL" &&
        (item.plant || "").trim().toLowerCase() !==
          plantFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (categoryFilter === "MULTI_ITEM" && item.poItemTotal <= 1) return false;
      if (categoryFilter === "BARANG" && item.orderCategory !== "BARANG")
        return false;
      if (categoryFilter === "JASA" && item.orderCategory !== "JASA")
        return false;
      if (
        (categoryFilter === "SBI" || categoryFilter === "NON_SBI") &&
        item.clientType !== categoryFilter
      ) {
        return false;
      }
      if (statusFilter !== "ALL") {
        if (statusFilter === "SEBAGIAN_BELI") {
          if (item.operationalStatus !== "SUDAH_DIBELI") return false;
        } else if (statusFilter === "SIAP_INVOICE") {
          if (item.operationalStatus !== "KIRIM_PLANT") return false;
        } else if (statusFilter === "SUDAH_INVOICE") {
          if (item.operationalStatus !== "INVOICE_TERBIT") return false;
        } else if (item.operationalStatus !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return `${item.code} ${item.poNumber || ""} ${item.name} ${item.plant || ""} ${item.mmNumber || ""} ${item.supplierName || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [allItems, plantFilter, categoryFilter, statusFilter, search]);

  const [itemPage, setItemPage] = useState(1);
  const itemPageSize = 15;
  const itemTotalPages = Math.max(
    1,
    Math.ceil(filteredItems.length / itemPageSize)
  );
  const safeItemPage = Math.min(Math.max(1, itemPage), itemTotalPages);
  const paginatedItems = useMemo(() => {
    const start = (safeItemPage - 1) * itemPageSize;
    return filteredItems.slice(start, start + itemPageSize);
  }, [filteredItems, safeItemPage]);

  async function handleBulkUpdate(updates: Record<string, unknown>) {
    const res = await fetch("/api/projects/bulk", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectCodes: selectedItemCodes,
        updates,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      throw new Error(json.error || "Gagal memperbarui proyek secara massal.");
    }
    await refreshRecap();
  }

  async function handleExportExcel() {
    if (exportingExcel) return;
    setExportingExcel(true);
    try {
      const headers = [
        "Kode PO",
        "Nomor PO",
        "Kategori",
        "Klien",
        locationLabel,
        "Jumlah Item",
        "Nilai Barang (Non-PPN)",
        "DPP (11/12)",
        "PPN 12%",
        "Total Kontrak",
        "Modal Beli",
        "Ongkir",
        "Platform Fee",
        "Margin Kotor",
        "Margin Bersih",
        "Status",
      ];
      const rows = recap.pos.map((r) => [
        r.po.id,
        r.po.poNumber,
        r.po.orderCategory,
        r.po.clientName,
        r.po.plant,
        r.itemCount,
        r.nilaiBarang,
        r.dppAmount,
        r.ppnAmount,
        r.contractValue,
        r.buyTotal,
        r.shippingCost,
        r.platformFee,
        r.grossMargin,
        r.netMargin,
        r.aggregate.statusLabel,
      ]);
      await downloadExcelWorkbook(
        `Rekap_PO_${new Date().toISOString().slice(0, 10)}.xlsx`,
        {
          sheetName: "Rekap PO",
          title: `Rekap Purchase Order - ${company?.name || companyConfig.name || "ERP Portal"}`,
          headers,
          rows,
        }
      );
    } catch (err: unknown) {
      setViewError(
        err instanceof Error ? err.message : "Gagal mengekspor file Excel."
      );
    } finally {
      setExportingExcel(false);
    }
  }

  function handleOpenTracking(courierName: string, resi: string) {
    const clean = resi.trim();
    if (!clean) return;
    const matched = courierList.find(
      (c) => c.name.toLowerCase() === courierName.trim().toLowerCase()
    );
    const rawUrl = matched?.trackingUrl || "";
    const candidate = rawUrl.includes("{resi}")
      ? rawUrl.replace("{resi}", encodeURIComponent(clean))
      : rawUrl || `https://cekresi.com/?noresi=${encodeURIComponent(clean)}`;
    if (
      isSafeAssetUrl(candidate) &&
      !candidate.toLowerCase().startsWith("data:")
    ) {
      window.open(candidate, "_blank", "noopener,noreferrer");
    }
  }

  const pendingInvoiceTotal = useMemo(
    () =>
      recap.pos
        .filter((r) => r.aggregate.status === "SUDAH_INVOICE")
        .reduce((s, r) => s + r.contractValue, 0),
    [recap.pos]
  );

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-bold text-ink">
            Rekap PO &amp; Project Tracker
          </h1>
          <InfoTip text="1 Purchase Order memuat 1 atau banyak baris item. Nilai kontrak dihitung di level PO tanpa penghitungan ganda." />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-200/80 p-1 gap-1">
            <Button variant="unstyled"
              type="button"
              onClick={() => setSubTab("tracker")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === "tracker"
                  ? "bg-white text-accent-strong shadow-2xs"
                  : "text-ink-muted"
              }`}
            >
              Rekap PO &amp; Item
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => setSubTab("tracking")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                subTab === "tracking"
                  ? "bg-white text-accent-strong shadow-2xs"
                  : "text-ink-muted"
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Tracking Resi</span>
            </Button>
          </div>

          <Button variant="unstyled"
            type="button"
            disabled={exportingExcel}
            onClick={handleExportExcel}
            className="px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {exportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Export Excel</span>
          </Button>

          {canCreate && (
            <Button variant="unstyled"
              type="button"
              onClick={() => {
                setEditingPoData(null);
                setShowQuickPoModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Input PO Baru</span>
            </Button>
          )}
        </div>
      </div>

      {viewError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{viewError}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setViewError(null)}
            className="p-1 rounded hover:bg-rose-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {subTab === "tracker" && (
        <>
          {/* 4-Card PO-Level KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-line rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-ink-subtle uppercase">
                Total Kontrak PO ({recap.totals.totalPos} PO)
              </div>
              <div className="text-lg font-extrabold text-ink font-mono mt-1 truncate">
                {formatIDR(recap.totals.totalContractValue)}
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                {recap.totals.totalItems} total item aktif
              </div>
            </div>

            <div className="bg-white border border-line rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-ink-subtle uppercase">
                Nilai Barang (Non-PPN)
              </div>
              <div className="text-lg font-extrabold text-accent-strong font-mono mt-1 truncate">
                {formatIDR(recap.totals.totalNilaiBarang)}
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                PPN 12%: {formatIDR(recap.totals.totalPpn)}
              </div>
            </div>

            <div className="bg-white border border-line rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-ink-subtle uppercase">
                Tagihan Invoice Berjalan
              </div>
              <div className="text-lg font-extrabold text-accent-strong font-mono mt-1 truncate">
                {formatIDR(pendingInvoiceTotal)}
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                {recap.totals.statusCounts.SUDAH_INVOICE ?? 0} PO menunggu cair
              </div>
            </div>

            <div className="bg-white border border-line rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-ink-subtle uppercase">
                Est. Margin Bersih (Non-PPN)
              </div>
              <div className="text-lg font-extrabold text-emerald-600 font-mono mt-1 truncate">
                {formatIDR(recap.totals.totalNetMargin)}
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                Margin Kotor: {formatIDR(recap.totals.totalGrossMargin)} (
                {recap.totals.netMarginPercent}%)
              </div>
            </div>
          </div>

          {/* Filter & Mode Toggle Bar */}
          <div className="bg-white border border-line rounded-2xl p-3 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-line">
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setTrackerMode("PO")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                    trackerMode === "PO"
                      ? "bg-white text-accent-strong shadow-2xs"
                      : "text-ink-muted"
                  }`}
                >
                  <span>Daftar PO</span>
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 text-blue-800">
                    {recap.pos.length}
                  </span>
                </Button>
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setTrackerMode("ITEM")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                    trackerMode === "ITEM"
                      ? "bg-white text-accent-strong shadow-2xs"
                      : "text-ink-muted"
                  }`}
                >
                  <span>Daftar Item</span>
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200 text-slate-700">
                    {allItems.length}
                  </span>
                </Button>
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white font-semibold text-slate-700"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="SBI">Klien SBI</option>
                <option value="NON_SBI">Non-SBI / Direct</option>
                <option value="MULTI_ITEM">Multi-Item (1 PO)</option>
                <option value="BARANG">Order Barang</option>
                <option value="JASA">Order Jasa</option>
              </select>

              <select
                value={plantFilter}
                onChange={(e) => setPlantFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white font-semibold text-slate-700"
              >
                <option value="ALL">Semua {locationLabel}</option>
                {availablePlants.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white font-semibold text-slate-700"
              >
                <option value="ALL">Semua Status</option>
                <option value="PO_BARU">PO Baru (Belum Beli)</option>
                <option value="SEBAGIAN_BELI">Sudah / Sebagian Beli</option>
                <option value="SIAP_INVOICE">Kirim {locationLabel} / Siap Invoice</option>
                <option value="SUDAH_INVOICE">Invoice Terbit</option>
                <option value="SELESAI">Selesai (Cair)</option>
                <option value="DIBATALKAN">Dibatalkan</option>
              </select>
            </div>

            <div className="relative w-full xl:w-64">
              <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-2.5" />
              <Input unstyled
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode A.., nomor PO, barang..."
                className="w-full pl-9 pr-8 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              />
              {search && (
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-2.5 text-ink-subtle hover:text-ink-muted cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </div>

          {trackerMode === "PO" ? (
            <PoRecapView
              purchaseOrders={purchaseOrdersList}
              masterItems={masterItems}
              search={search}
              plantFilter={plantFilter}
              statusFilter={statusFilter}
              categoryFilter={categoryFilter}
              onStatusFilterChange={setStatusFilter}
              onOpenPoDetail={(poData) => {
                setActivePoModalMode("DOSSIER");
                setActivePoModalData(poData);
              }}
              onOpenBastSj={(poData) => {
                setActivePoModalMode("BAST_SJ");
                setActivePoModalData(poData);
              }}
              onOpenItemDetail={(item) => setDossierProject(item)}
              onEditPo={(poData) => {
                setEditingPoData(poData);
                setShowQuickPoModal(true);
              }}
              onMasterItemCreated={(item) =>
                setMasterItems((prev) => [...prev, item])
              }
              onRefresh={refreshRecap}
            />
          ) : (
            <div className="bg-white border border-line rounded-2xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-canvas text-ink-muted font-bold border-b border-line uppercase text-[11px]">
                    <tr>
                      <th className="py-3 px-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={
                            paginatedItems.length > 0 &&
                            paginatedItems.every((i) =>
                              selectedItemCodes.includes(i.code)
                            )
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedItemCodes((prev) =>
                                Array.from(
                                  new Set([
                                    ...prev,
                                    ...paginatedItems.map((i) => i.code),
                                  ])
                                )
                              );
                            } else {
                              const rem = new Set(
                                paginatedItems.map((i) => i.code)
                              );
                              setSelectedItemCodes((prev) =>
                                prev.filter((c) => !rem.has(c))
                              );
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                        />
                      </th>
                      <th className="py-3 px-3">Kode &amp; PO</th>
                      <th className="py-3 px-3">Barang &amp; {locationLabel}</th>
                      <th className="py-3 px-3 text-right">
                        Nilai Barang / Kontrak
                      </th>
                      <th className="py-3 px-3 text-right">
                        Modal &amp; Margin
                      </th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="py-3 px-3 text-center">Dossier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-ink-subtle"
                        >
                          Tidak ada item proyek yang sesuai filter.
                        </td>
                      </tr>
                    ) : (
                      paginatedItems.map((item) => (
                        <tr
                          key={item.code}
                          onClick={() => setDossierProject(item)}
                          className="hover:bg-accent-soft/40 cursor-pointer"
                        >
                          <td
                            className="py-3 px-3 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={selectedItemCodes.includes(item.code)}
                              onChange={() =>
                                setSelectedItemCodes((prev) =>
                                  prev.includes(item.code)
                                    ? prev.filter((c) => c !== item.code)
                                    : [...prev, item.code]
                                )
                              }
                              className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                            />
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-mono font-bold text-ink">
                              {item.code}
                            </div>
                            <div className="text-[11px] font-mono text-ink-muted">
                              {item.poNumber || "-"}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-ink truncate max-w-[280px]">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {item.plant || "-"} · {item.qty} {item.unit}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono">
                            <div className="font-bold text-ink">
                              {formatIDR(item.poTotalBeforeTax)}
                            </div>
                            <div className="text-[10px] text-ink-muted">
                              Kontrak: {formatIDR(item.contractValue)}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono">
                            <div
                              className={`font-bold ${
                                item.netMargin >= 0
                                  ? "text-emerald-700"
                                  : "text-rose-700"
                              }`}
                            >
                              {formatIDR(item.netMargin)}
                            </div>
                            <div className="text-[10px] text-ink-muted">
                              Modal: {formatIDR(item.buyTotal)}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                              {item.statusLabel}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <Button variant="unstyled"
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDossierProject(item);
                              }}
                              className="p-1.5 rounded-lg bg-accent-soft hover:bg-blue-100 text-accent-strong cursor-pointer"
                              title="Buka Single Dossier Canvas"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-line flex items-center justify-between text-xs">
                <span className="text-ink-muted">
                  Menampilkan {paginatedItems.length} dari {filteredItems.length}{" "}
                  item
                </span>
                <div className="flex items-center gap-1.5">
                  <Button variant="unstyled"
                    type="button"
                    disabled={safeItemPage <= 1}
                    onClick={() => setItemPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-slate-300 disabled:opacity-40 cursor-pointer"
                  >
                    Sebelumnya
                  </Button>
                  <span className="px-2 font-bold">
                    {safeItemPage} / {itemTotalPages}
                  </span>
                  <Button variant="unstyled"
                    type="button"
                    disabled={safeItemPage >= itemTotalPages}
                    onClick={() =>
                      setItemPage((p) => Math.min(itemTotalPages, p + 1))
                    }
                    className="px-3 py-1 rounded-lg border border-slate-300 disabled:opacity-40 cursor-pointer"
                  >
                    Selanjutnya
                  </Button>
                </div>
              </div>
            </div>
          )}

          {canUpdate && (
            <FloatingBulkActionBar
              selectedCodes={selectedItemCodes}
              projects={allItems.map((i) => ({ code: i.code, name: i.name }))}
              shippingCouriers={courierList.map((c) => c.name)}
              onToggleCode={(c) =>
                setSelectedItemCodes((prev) =>
                  prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
                )
              }
              onClear={() => setSelectedItemCodes([])}
              onBulkUpdate={handleBulkUpdate}
              onOpenBatchDisbursement={() => router.push("/disbursements")}
            />
          )}
        </>
      )}

      {subTab === "tracking" && (
        <div className="space-y-4">
          <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-blue-300">
              Cek Resi Pengiriman Ekspedisi
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <select
                value={trackingCourier || courierList[0]?.name || ""}
                onChange={(e) => setTrackingCourier(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl bg-white text-ink font-semibold"
              >
                {courierList.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Input unstyled
                type="text"
                value={trackingResi}
                onChange={(e) => setTrackingResi(e.target.value)}
                placeholder="Masukkan Nomor Resi / AWB..."
                className="flex-1 px-3 py-2 text-xs font-mono rounded-xl bg-white text-ink"
              />
              <Button variant="unstyled"
                type="button"
                onClick={() =>
                  handleOpenTracking(
                    trackingCourier || courierList[0]?.name || "",
                    trackingResi
                  )
                }
                className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Lacak Resi</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          <div className="bg-white border border-line rounded-2xl overflow-hidden shadow-xs">
            <table className="w-full text-xs text-left">
              <thead className="bg-canvas border-b border-line text-ink-muted font-bold uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-3">Kode</th>
                  <th className="py-3 px-3">Barang</th>
                  <th className="py-3 px-3">{locationLabel}</th>
                  <th className="py-3 px-3">Kurir &amp; Resi</th>
                  <th className="py-3 px-3">Tgl Kirim</th>
                  <th className="py-3 px-3 text-center">Lacak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allItems
                  .filter((it) => Boolean(it.trackingNumber || it.sentToPlantDate))
                  .map((it) => (
                    <tr key={it.code} className="hover:bg-canvas">
                      <td className="py-2.5 px-3 font-mono font-bold text-ink">
                        {it.code}
                      </td>
                      <td className="py-2.5 px-3 truncate max-w-[240px]">
                        {it.name}
                      </td>
                      <td className="py-2.5 px-3">{it.plant || "-"}</td>
                      <td className="py-2.5 px-3 font-mono">
                        {it.shippingCourier || "-"} ·{" "}
                        <strong>{it.trackingNumber || "-"}</strong>
                      </td>
                      <td className="py-2.5 px-3">
                        {it.sentToPlantDate || "-"}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {it.trackingNumber && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() =>
                              handleOpenTracking(
                                it.shippingCourier || "",
                                it.trackingNumber || ""
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-accent-soft hover:bg-blue-100 text-accent-strong font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>Lacak</span>
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <QuickPoModal
        isOpen={showQuickPoModal}
        onClose={() => {
          setShowQuickPoModal(false);
          setEditingPoData(null);
        }}
        editPoData={editingPoData}
        existingPos={purchaseOrdersList}
        masterItems={masterItems}
        maxProjectNumber={maxProjectNumber}
        onSaved={refreshRecap}
        onMasterItemCreated={(item) =>
          setMasterItems((prev) => [...prev, item])
        }
      />

      <PoRecapModal
        isOpen={Boolean(activePoModalData)}
        poData={activePoModalData}
        company={company}
        initialViewMode={activePoModalMode}
        onClose={() => {
          setActivePoModalData(null);
          setActivePoModalMode("DOSSIER");
        }}
        onSaved={refreshRecap}
        onOpenItemDetail={(item) => setDossierProject(item)}
        onEditPo={(poData) => {
          setEditingPoData(poData);
          setShowQuickPoModal(true);
        }}
      />

      <ProjectDossierModal
        isOpen={Boolean(dossierProject)}
        projectCode={dossierProject?.code ?? null}
        initialItem={dossierProject}
        masterItems={masterItems}
        onClose={() => setDossierProject(null)}
        onSaved={refreshRecap}
        onMasterItemCreated={(item) =>
          setMasterItems((prev) => [...prev, item])
        }
        onOpenParentPo={(poId) => {
          const parent = recap.pos.find((entry) => entry.po.id === poId);
          if (parent) {
            setActivePoModalMode("DOSSIER");
            setActivePoModalData(parent);
          }
        }}
      />
    </div>
  );
}
