"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Ban,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  Landmark,
  Loader2,
  Package,
  Receipt,
  Save,
  Trash2,
  Truck,
  Upload,
} from "lucide-react";
import ShippingSelect from "@/components/master/ShippingSelect";
import SupplierSelect from "@/components/master/SupplierSelect";
import { useUser } from "@/components/providers/UserProvider";
import ConfirmModal from "@/components/ui/ConfirmModal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import ModalShell from "@/components/ui/ModalShell";
import {
  calculatePlatformFee,
  calculatePoTax,
  formatIDR,
  roundPrecision,
  TAX_RATES,
} from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import type { MasterDataDTO } from "@/services/master/master-service";
import type { ProjectItemDTO } from "@/services/projects/po-service";
import type {
  ProjectDetailDTO,
  ProjectDossierDocumentDTO,
} from "@/services/projects/project-service";

export interface ProjectDossierModalProps {
  isOpen: boolean;
  projectCode: string | null;
  initialItem?: ProjectItemDTO | null;
  masterItems: readonly MasterDataDTO[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onMasterItemCreated?: (item: MasterDataDTO) => void;
  onOpenParentPo?: (internalPoCode: string) => void;
}

const DOSSIER_CATEGORIES = [
  { id: "PO Klien Resmi", label: "PO Klien Resmi", icon: FileText },
  { id: "Surat Jalan / Resi", label: "Surat Jalan / Resi", icon: Truck },
  { id: "BAST / Cap Basah", label: "BAST / Cap Basah", icon: FileCheck2 },
  {
    id: "Invoice & Faktur Pajak",
    label: "Invoice & Faktur Pajak",
    icon: Receipt,
  },
  {
    id: "Nota / Bukti Beli Supplier",
    label: "Nota / Bukti Beli Supplier",
    icon: Package,
  },
  {
    id: "Bukti Transfer Bank",
    label: "Bukti Transfer Bank",
    icon: Landmark,
  },
] as const;

/**
 * Single Dossier Canvas: split-screen modal with inline-editable operational,
 * procurement, logistics (Warehouse Gatekeeper), and invoice summary on the left,
 * and a centralized 6-category digital document folder on the right.
 */
export default function ProjectDossierModal({
  isOpen,
  projectCode,
  initialItem,
  masterItems,
  onClose,
  onSaved,
  onMasterItemCreated,
  onOpenParentPo,
}: ProjectDossierModalProps) {
  const { companyConfig, hasPermission, isSuperOrDev } = useUser();
  const locationLabel = companyConfig.clientLocationLabel || "Plant";
  const canUpdate = hasPermission("projects.update");
  const canDelete = hasPermission("projects.delete");

  const suppliers = useMemo(
    () => masterItems.filter((m) => m.kind === "SUPPLIER" && m.active),
    [masterItems]
  );
  const shippingItems = useMemo(
    () => masterItems.filter((m) => m.kind === "SHIPPING" && m.active),
    [masterItems]
  );

  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<ProjectDetailDTO | null>(null);
  const [mobileTab, setMobileTab] = useState<"data" | "docs">("data");

  // Editable form state
  const [name, setName] = useState("");
  const [plant, setPlant] = useState("");
  const [mmNumber, setMmNumber] = useState("");
  const [qty, setQty] = useState(1);
  const [unit, setUnit] = useState("EA");
  const [poUnitPrice, setPoUnitPrice] = useState(0);
  const [supplierName, setSupplierName] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [buyUnitPrice, setBuyUnitPrice] = useState(0);
  const [arrivedAtOfficeDate, setArrivedAtOfficeDate] = useState("");
  const [sentToPlantDate, setSentToPlantDate] = useState("");
  const [shippingCourier, setShippingCourier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [purchaseOrigin, setPurchaseOrigin] = useState<"LOKAL" | "IMPOR">(
    "LOKAL"
  );
  const [originTrackingCode, setOriginTrackingCode] = useState("");
  const [markingCode, setMarkingCode] = useState("");
  const [shippingCost, setShippingCost] = useState(0);
  const [isFreeShipping, setIsFreeShipping] = useState(false);
  const [plantReceiveStatus, setPlantReceiveStatus] = useState("BELUM");
  const [plantReceiveDate, setPlantReceiveDate] = useState("");
  const [bastNumber, setBastNumber] = useState("");
  const [bastDate, setBastDate] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [fakturPajakNumber, setFakturPajakNumber] = useState("");
  const [workStatus, setWorkStatus] = useState("PO_BARU");
  const [initialWorkStatus, setInitialWorkStatus] = useState("PO_BARU");

  const [selectedCategory, setSelectedCategory] = useState<string>(
    DOSSIER_CATEGORIES[0].id
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmDocDelete, setConfirmDocDelete] =
    useState<ProjectDossierDocumentDTO | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function hydrateForm(proj: ProjectItemDTO) {
    setName(proj.name);
    setPlant(proj.plant || "");
    setMmNumber(proj.mmNumber || "");
    setQty(proj.qty || 1);
    setUnit(proj.unit || "EA");
    setPoUnitPrice(proj.poUnitPrice || 0);
    setSupplierName(proj.supplierName || "");
    setPurchaseDate(proj.purchaseDate || "");
    setBuyUnitPrice(proj.buyUnitPrice || 0);
    setArrivedAtOfficeDate(proj.arrivedAtOfficeDate || "");
    setSentToPlantDate(proj.sentToPlantDate || "");
    setShippingCourier(proj.shippingCourier || "");
    setTrackingNumber(proj.trackingNumber || "");
    setPurchaseOrigin(proj.purchaseOrigin === "IMPOR" ? "IMPOR" : "LOKAL");
    setOriginTrackingCode(proj.originTrackingCode || "");
    setMarkingCode(proj.markingCode || "");
    setShippingCost(proj.shippingCost || 0);
    setIsFreeShipping(proj.isFreeShipping);
    setPlantReceiveStatus(proj.plantReceiveStatus || "BELUM");
    setPlantReceiveDate(proj.plantReceiveDate || "");
    setBastNumber(proj.bastNumber || "");
    setBastDate(proj.bastDate || "");
    setInvoiceNumber(proj.invoiceNumber || "");
    setInvoiceDate(proj.invoiceDate || "");
    setFakturPajakNumber(proj.fakturPajakNumber || proj.taxInvoiceNumber || "");
    setWorkStatus(proj.operationalStatus);
    setInitialWorkStatus(proj.operationalStatus);
  }

  async function loadProjectDetail(targetCode: string) {
    setLoading(true);
    setModalError(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(targetCode)}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        project?: ProjectItemDTO;
        parentPo?: ProjectDetailDTO["parentPo"];
        siblings?: ProjectItemDTO[];
        documents?: ProjectDossierDocumentDTO[];
      };
      if (!res.ok || !json.ok || !json.project) {
        setModalError(json.error || "Gagal memuat detail proyek.");
        return;
      }
      setDetail({
        project: json.project,
        parentPo: json.parentPo ?? null,
        siblings: json.siblings ?? [],
        documents: json.documents ?? [],
      });
      hydrateForm(json.project);
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Gagal memuat detail proyek."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isOpen || !projectCode) return;
    if (initialItem && initialItem.code === projectCode) {
      hydrateForm(initialItem);
    }
    void loadProjectDetail(projectCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, projectCode]);

  const activeProj = detail?.project ?? initialItem ?? null;
  const isJasa = activeProj?.orderCategory === "JASA";
  const hasPpn = activeProj?.hasPpn ?? true;
  const isPadi = activeProj?.isPadi ?? false;

  const liveSummary = useMemo(() => {
    const nilaiBarang = roundPrecision((qty || 1) * (poUnitPrice || 0));
    const tax = calculatePoTax(nilaiBarang, hasPpn);
    const buyTotal = roundPrecision((qty || 1) * (buyUnitPrice || 0));
    const effectiveShipping = isFreeShipping ? 0 : shippingCost;
    const platformFee = calculatePlatformFee(
      nilaiBarang,
      companyConfig.platformFeeEnabled && isPadi,
      companyConfig.platformFeeRate
    );
    const pph = isJasa
      ? Math.round(nilaiBarang * TAX_RATES.PPH23_SERVICE_RATE)
      : 0;
    const grossMargin = roundPrecision(nilaiBarang - buyTotal);
    const netMargin = roundPrecision(
      nilaiBarang - buyTotal - effectiveShipping - platformFee - pph
    );

    return {
      nilaiBarang,
      dpp: tax.dpp,
      ppn: tax.ppn,
      contractValue: tax.contractValue,
      buyTotal,
      effectiveShipping,
      platformFee,
      pph,
      grossMargin,
      netMargin,
    };
  }, [
    qty,
    poUnitPrice,
    buyUnitPrice,
    shippingCost,
    isFreeShipping,
    hasPpn,
    isPadi,
    isJasa,
    companyConfig.platformFeeEnabled,
    companyConfig.platformFeeRate,
  ]);

  if (!isOpen || !projectCode) return null;

  async function handleQuickAddMaster(
    kind: "SUPPLIER" | "SHIPPING",
    itemName: string
  ): Promise<MasterDataDTO | void> {
    if (!hasPermission("master.create")) return;
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, name: itemName, active: true }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      item?: MasterDataDTO;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.item) {
      throw new Error(json.error || "Gagal menambahkan master data.");
    }
    onMasterItemCreated?.(json.item);
    return json.item;
  }

  async function handleSaveChanges() {
    if (!activeProj) return;
    setModalError(null);

    if (!name.trim()) {
      setModalError("Nama barang/jasa wajib diisi.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(activeProj.code)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            plant: plant.trim() || null,
            mmNumber: mmNumber.trim() || null,
            qty,
            unit: unit.trim() || "EA",
            poUnitPrice,
            supplierName: supplierName.trim() || null,
            purchaseDate: purchaseDate || null,
            buyUnitPrice,
            arrivedAtOfficeDate: arrivedAtOfficeDate || null,
            sentToPlantDate: sentToPlantDate || null,
            shippingCourier: shippingCourier.trim() || null,
            trackingNumber: trackingNumber.trim() || null,
            purchaseOrigin,
            originTrackingCode:
              purchaseOrigin === "IMPOR"
                ? originTrackingCode.trim() || null
                : null,
            markingCode:
              purchaseOrigin === "IMPOR" ? markingCode.trim() || null : null,
            shippingCost: isFreeShipping ? 0 : shippingCost,
            isFreeShipping,
            plantReceiveStatus,
            plantReceiveDate: plantReceiveDate || null,
            bastNumber: bastNumber.trim() || null,
            bastDate: bastDate || null,
            ...(isSuperOrDev
              ? {
                  invoiceNumber: invoiceNumber.trim() || null,
                  invoiceDate: invoiceDate || null,
                  fakturPajakNumber: fakturPajakNumber.trim() || null,
                }
              : {}),
            ...(workStatus !== initialWorkStatus ? { workStatus } : {}),
          }),
        }
      );

      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal menyimpan perubahan proyek.");
        return;
      }

      await onSaved();
      onClose();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan perubahan proyek."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeProj) return;

    if (file.size > 50 * 1024 * 1024) {
      setModalError("Ukuran berkas maksimal 50 MB.");
      return;
    }

    setUploading(true);
    setModalError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", selectedCategory);
      const uploadRes = await fetch("/api/upload", {
        method: "POST",
        body: fd,
      });
      const uploadJson = (await uploadRes.json()) as {
        ok?: boolean;
        url?: string;
        fileName?: string;
        error?: string;
      };
      if (!uploadRes.ok || !uploadJson.ok || !uploadJson.url) {
        setModalError(uploadJson.error || "Gagal mengunggah berkas.");
        return;
      }

      const res = await fetch(
        `/api/projects/${encodeURIComponent(activeProj.code)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            attachmentUpload: {
              category: selectedCategory,
              title: `${selectedCategory} - ${activeProj.code}`,
              fileName: uploadJson.fileName || file.name,
              fileUrl: uploadJson.url,
            },
          }),
        }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal mengunggah dokumen.");
        return;
      }

      await loadProjectDetail(activeProj.code);
      await onSaved();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Gagal mengunggah dokumen."
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function executeDeleteDoc(doc: ProjectDossierDocumentDTO) {
    if (!activeProj) return;
    setModalError(null);
    try {
      const payload: Record<string, unknown> = {};
      if (doc.source === "documents") {
        payload.deleteDocumentId = doc.id;
      } else if (doc.directFieldKey === "poFileUrl") {
        payload.poFileUrl = null;
        payload.poFileName = null;
      } else if (doc.directFieldKey === "sjFileUrl") {
        payload.sjFileUrl = null;
        payload.sjFileName = null;
      } else if (doc.directFieldKey === "bastFileUrl") {
        payload.bastFileUrl = null;
        payload.bastFileName = null;
      } else if (doc.directFieldKey === "invoiceFileUrl") {
        payload.invoiceFileUrl = null;
        payload.invoiceFileName = null;
      } else if (doc.directFieldKey === "fakturFileUrl") {
        payload.fakturFileUrl = null;
        payload.fakturFileName = null;
      }

      const res = await fetch(
        `/api/projects/${encodeURIComponent(activeProj.code)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      let json: { ok?: boolean; error?: string } = {};
      try {
        json = (await res.json()) as { ok?: boolean; error?: string };
      } catch {
        json = {};
      }
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal menghapus dokumen.");
        setConfirmDocDelete(null);
        return;
      }

      setConfirmDocDelete(null);
      await loadProjectDetail(activeProj.code);
      await onSaved();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Gagal menghapus dokumen."
      );
      setConfirmDocDelete(null);
    }
  }

  async function executeDeleteProject() {
    if (!activeProj) return;
    setModalError(null);
    setDeletingProject(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(activeProj.code)}`,
        { method: "DELETE" }
      );
      let json: { ok?: boolean; error?: string } = {};
      try {
        json = (await res.json()) as { ok?: boolean; error?: string };
      } catch {
        json = {};
      }
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal menghapus proyek.");
        setConfirmDeleteOpen(false);
        return;
      }
      setConfirmDeleteOpen(false);
      await onSaved();
      onClose();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Gagal menghapus proyek."
      );
      setConfirmDeleteOpen(false);
    } finally {
      setDeletingProject(false);
    }
  }

  const docs = detail?.documents ?? [];

  return (
    <>
      <ModalShell
        title={`${projectCode}${activeProj?.poNumber ? ` · PO ${activeProj.poNumber}` : ""}`}
        subtitle={`${activeProj?.clientName || ""} · ${locationLabel}: ${plant || "-"} · ${isJasa ? "JASA" : "BARANG"}`}
        size="2xl"
        onClose={() => {
          if (!saving && !deletingProject) onClose();
        }}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div>
              {canDelete && (
                <Button variant="unstyled"
                  type="button"
                  disabled={saving || deletingProject}
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="px-3.5 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Item</span>
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="unstyled"
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-xl border border-line cursor-pointer"
              >
                Tutup
              </Button>
              {canUpdate && (
                <Button variant="unstyled"
                  type="button"
                  disabled={saving}
                  onClick={handleSaveChanges}
                  className="px-5 py-2 text-xs font-bold text-white bg-accent-strong hover:bg-accent-strong-hover rounded-xl shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Simpan Perubahan</span>
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {modalError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{modalError}</span>
            </div>
          )}

          {loading && !detail ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Memuat dossier proyek...</span>
            </div>
          ) : (
            <>
              {/* Mobile Tab Switcher */}
              <div className="lg:hidden flex bg-slate-100 p-1 rounded-xl gap-1">
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setMobileTab("data")}
                  className={`flex-1 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                    mobileTab === "data"
                      ? "bg-white text-ink shadow-2xs"
                      : "text-ink-muted"
                  }`}
                >
                  Operasional &amp; Margin
                </Button>
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setMobileTab("docs")}
                  className={`flex-1 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                    mobileTab === "docs"
                      ? "bg-white text-ink shadow-2xs"
                      : "text-ink-muted"
                  }`}
                >
                  Map Berkas ({docs.length})
                </Button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* LEFT COLUMN: Operational, Procurement, Logistics, Invoice (7 Cols) */}
                <div
                  className={`lg:col-span-7 space-y-4 ${
                    mobileTab === "data" ? "block" : "hidden lg:block"
                  }`}
                >
                  {/* Status Bar & Cancel Toggle */}
                  <div className="p-3 rounded-xl bg-canvas border border-line flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-ink-muted">Status:</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                          workStatus === "DIBATALKAN"
                            ? "bg-rose-100 text-rose-800"
                            : workStatus === "SELESAI"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {workStatus}
                      </span>
                      <span className="text-[11px] text-ink-muted">
                        Kas:{" "}
                        <strong>
                          {activeProj?.disbursementStatus || "BELUM CAIR"}
                        </strong>
                      </span>
                      {activeProj?.internalPoCode && onOpenParentPo && (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => {
                            const poId = activeProj.internalPoCode!;
                            onClose();
                            onOpenParentPo(poId);
                          }}
                          className="px-2 py-0.5 rounded-lg bg-accent-soft hover:bg-blue-100 text-accent-strong border border-accent/30 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="Kembali ke Dossier PO Induk"
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>PO Induk: {activeProj.internalPoCode}</span>
                        </Button>
                      )}
                    </div>
                    {canUpdate && activeProj?.disbursementStatus !== "CAIR" && (
                      <Button variant="unstyled"
                        type="button"
                        onClick={() =>
                          setWorkStatus((prev) =>
                            prev === "DIBATALKAN" ? "PO_BARU" : "DIBATALKAN"
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                          workStatus === "DIBATALKAN"
                            ? "bg-white text-slate-700 border-slate-300"
                            : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                        }`}
                      >
                        <Ban className="w-3 h-3" />
                        <span>
                          {workStatus === "DIBATALKAN"
                            ? "Aktifkan Kembali"
                            : "Batalkan Item (Tanpa Jurnal)"}
                        </span>
                      </Button>
                    )}
                  </div>

                  {/* Section 1: Nilai Item & Margin (PPN Excluded) */}
                  <div className="p-4 rounded-xl border border-line bg-white space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                        <CreditCard className="w-4 h-4 text-accent-strong" />
                        <span>1. Nilai Item &amp; Margin (Non-PPN)</span>
                      </div>
                      <span className="text-[10px] font-semibold text-ink-muted">
                        {hasPpn ? "DPP 11/12 + PPN 12%" : "Non-PPN"}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Uraian Barang / Jasa
                        </label>
                        <Input unstyled
                          type="text"
                          disabled={!canUpdate}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          {locationLabel}
                        </label>
                        <Input unstyled
                          type="text"
                          disabled={!canUpdate}
                          value={plant}
                          onChange={(e) => setPlant(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          No. Material (MM)
                        </label>
                        <Input unstyled
                          type="text"
                          disabled={!canUpdate}
                          value={mmNumber}
                          onChange={(e) => setMmNumber(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            Qty
                          </label>
                          <Input unstyled
                            type="number"
                            min={0.01}
                            step="any"
                            disabled={!canUpdate}
                            value={qty}
                            onChange={(e) =>
                              setQty(Math.max(0.01, Number(e.target.value) || 1))
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            Satuan
                          </label>
                          <Input unstyled
                            type="text"
                            disabled={!canUpdate}
                            value={unit}
                            onChange={(e) =>
                              setUnit(e.target.value.toUpperCase())
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Harga Satuan PO (Sebelum PPN)
                        </label>
                        <CurrencyInput
                          disabled={!canUpdate}
                          value={poUnitPrice}
                          onChange={setPoUnitPrice}
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-lg bg-canvas border border-line text-xs">
                      <div>
                        <div className="text-[10px] text-ink-muted">
                          Nilai Barang
                        </div>
                        <div className="font-mono font-bold text-ink">
                          {formatIDR(liveSummary.nilaiBarang)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-ink-muted">
                          Kontrak (+PPN)
                        </div>
                        <div className="font-mono font-bold text-accent-strong">
                          {formatIDR(liveSummary.contractValue)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-ink-muted">
                          Margin Kotor
                        </div>
                        <div
                          className={`font-mono font-bold ${
                            liveSummary.grossMargin >= 0
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          {formatIDR(liveSummary.grossMargin)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-ink-muted">
                          Margin Bersih
                        </div>
                        <div
                          className={`font-mono font-extrabold ${
                            liveSummary.netMargin >= 0
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          {formatIDR(liveSummary.netMargin)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Pengadaan & Modal Beli */}
                  <div className="p-4 rounded-xl border border-line bg-white space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700 border-b border-slate-100 pb-2">
                      <Package className="w-4 h-4 text-purple-600" />
                      <span>2. Pengadaan &amp; Modal Beli Supplier</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Supplier
                        </label>
                        <SupplierSelect
                          value={supplierName}
                          onChange={setSupplierName}
                          suppliers={suppliers}
                          disabled={!canUpdate}
                          onQuickAdd={
                            hasPermission("master.create")
                              ? (n) => handleQuickAddMaster("SUPPLIER", n)
                              : undefined
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Tanggal Beli
                        </label>
                        <Input unstyled
                          type="date"
                          disabled={!canUpdate}
                          value={purchaseDate}
                          onChange={(e) => setPurchaseDate(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Harga Beli Satuan
                        </label>
                        <CurrencyInput
                          disabled={!canUpdate}
                          value={buyUnitPrice}
                          onChange={setBuyUnitPrice}
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-xl bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Total Modal Beli
                        </label>
                        <Input unstyled
                          type="text"
                          disabled
                          value={formatIDR(liveSummary.buyTotal)}
                          className="w-full px-3 py-1.5 text-xs font-mono font-bold border border-line rounded-xl bg-slate-100 text-slate-700"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Logistik & Warehouse Gatekeeper */}
                  <div className="p-4 rounded-xl border border-line bg-white space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                        <Truck className="w-4 h-4 text-cyan-600" />
                        <span>3. Logistik &amp; Pengiriman ke {locationLabel}</span>
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canUpdate}
                          checked={isFreeShipping}
                          onChange={(e) => setIsFreeShipping(e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-slate-300"
                        />
                        <span>Gratis Ongkir</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                      <div className="inline-flex bg-slate-100 p-0.5 rounded-lg gap-1">
                        <Button variant="unstyled"
                          type="button"
                          disabled={!canUpdate}
                          onClick={() => setPurchaseOrigin("LOKAL")}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                            purchaseOrigin === "LOKAL"
                              ? "bg-white text-ink shadow-2xs"
                              : "text-ink-muted"
                          }`}
                        >
                          Pengadaan Lokal
                        </Button>
                        <Button variant="unstyled"
                          type="button"
                          disabled={!canUpdate}
                          onClick={() => setPurchaseOrigin("IMPOR")}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                            purchaseOrigin === "IMPOR"
                              ? "bg-accent-strong text-white shadow-2xs"
                              : "text-ink-muted"
                          }`}
                        >
                          Pengadaan Impor
                        </Button>
                      </div>
                      {purchaseOrigin === "IMPOR" && (
                        <span className="text-[10px] font-semibold text-accent-strong bg-accent-soft border border-accent/30 px-2 py-0.5 rounded-full">
                          Wajib Origin Tracking &amp; Marking Code sebelum Kirim
                        </span>
                      )}
                    </div>

                    {purchaseOrigin === "IMPOR" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-accent-soft/60 border border-indigo-100">
                        <div>
                          <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                            Origin Tracking Code (Negara Asal) *
                          </label>
                          <Input unstyled
                            type="text"
                            disabled={!canUpdate}
                            value={originTrackingCode}
                            onChange={(e) =>
                              setOriginTrackingCode(e.target.value)
                            }
                            placeholder="Contoh: SF1234567890 / CN-TRK"
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-accent/30 rounded-lg bg-white disabled:bg-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                            Marking Code Kargo *
                          </label>
                          <Input unstyled
                            type="text"
                            disabled={!canUpdate}
                            value={markingCode}
                            onChange={(e) => setMarkingCode(e.target.value)}
                            placeholder="Contoh: MK-DEMO-01"
                            className="w-full px-2.5 py-1.5 text-xs font-mono border border-accent/30 rounded-lg bg-white disabled:bg-slate-100"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {!isJasa && (
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            Tgl Masuk Gudang Kantor *
                          </label>
                          <Input unstyled
                            type="date"
                            disabled={!canUpdate}
                            value={arrivedAtOfficeDate}
                            onChange={(e) =>
                              setArrivedAtOfficeDate(e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Tgl Kirim {locationLabel}
                        </label>
                        <Input unstyled
                          type="date"
                          disabled={!canUpdate}
                          value={sentToPlantDate}
                          onChange={(e) => setSentToPlantDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Status Terima {locationLabel}
                        </label>
                        <select
                          disabled={!canUpdate}
                          value={plantReceiveStatus}
                          onChange={(e) =>
                            setPlantReceiveStatus(e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        >
                          <option value="BELUM">BELUM</option>
                          <option value="DITERIMA">DITERIMA</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Kurir / Ekspedisi
                        </label>
                        <ShippingSelect
                          value={shippingCourier}
                          onChange={(val) => setShippingCourier(val)}
                          shippingItems={shippingItems}
                          disabled={!canUpdate}
                          onQuickAdd={
                            hasPermission("master.create")
                              ? (n) => handleQuickAddMaster("SHIPPING", n)
                              : undefined
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Nomor Resi / AWB
                        </label>
                        <Input unstyled
                          type="text"
                          disabled={!canUpdate}
                          value={trackingNumber}
                          onChange={(e) => setTrackingNumber(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-xl bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Biaya Ongkir
                        </label>
                        <CurrencyInput
                          disabled={!canUpdate || isFreeShipping}
                          value={isFreeShipping ? 0 : shippingCost}
                          onChange={setShippingCost}
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-xl bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Ringkasan Penagihan (Read-only except Superadmin, NO manual disbursement trigger) */}
                  <div className="p-4 rounded-xl border border-line bg-white space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                        <Receipt className="w-4 h-4 text-emerald-600" />
                        <span>4. Penagihan &amp; BAST (Single-Door Kas di /disbursements)</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          No. BAST
                        </label>
                        <Input unstyled
                          type="text"
                          disabled={!canUpdate}
                          value={bastNumber}
                          onChange={(e) => setBastNumber(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Tgl BAST
                        </label>
                        <Input unstyled
                          type="date"
                          disabled={!canUpdate}
                          value={bastDate}
                          onChange={(e) => setBastDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Tgl Diterima {locationLabel}
                        </label>
                        <Input unstyled
                          type="date"
                          disabled={!canUpdate}
                          value={plantReceiveDate}
                          onChange={(e) => setPlantReceiveDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          No. Invoice
                        </label>
                        <Input unstyled
                          type="text"
                          disabled={!isSuperOrDev}
                          value={invoiceNumber}
                          onChange={(e) => setInvoiceNumber(e.target.value)}
                          placeholder="Via Invoicing PO"
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Tanggal Invoice
                        </label>
                        <Input unstyled
                          type="date"
                          disabled={!isSuperOrDev}
                          value={invoiceDate}
                          onChange={(e) => setInvoiceDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          Faktur Pajak Coretax
                        </label>
                        <Input unstyled
                          type="text"
                          disabled={!isSuperOrDev}
                          value={fakturPajakNumber}
                          onChange={(e) => setFakturPajakNumber(e.target.value)}
                          placeholder="Via Invoicing PO"
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: 6-Category Digital Document Folder (5 Cols) */}
                <div
                  className={`lg:col-span-5 space-y-3 p-4 rounded-xl bg-canvas border border-line ${
                    mobileTab === "docs" ? "block" : "hidden lg:block"
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-line pb-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-ink">
                      <FolderOpen className="w-4 h-4 text-amber-600" />
                      <span>Map Berkas Digital (6 Kategori)</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-700">
                      {docs.length} Berkas
                    </span>
                  </div>

                  {canUpdate && (
                    <div className="p-3 bg-white rounded-xl border-2 border-dashed border-slate-300 space-y-2.5">
                      <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-canvas"
                      >
                        {DOSSIER_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/pdf,image/*"
                        onChange={handleUploadDocument}
                        className="hidden"
                      />
                      <Button variant="unstyled"
                        type="button"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full py-2.5 px-3 rounded-xl bg-accent-soft hover:bg-blue-100 border border-accent/30 text-accent-strong text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {uploading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Upload className="w-4 h-4" />
                        )}
                        <span>
                          {uploading
                            ? "Mengunggah..."
                            : "Unggah PDF / Gambar ke Kategori"}
                        </span>
                      </Button>
                    </div>
                  )}

                  {/* Grouped 6 categories */}
                  <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                    {DOSSIER_CATEGORIES.map((cat) => {
                      const Icon = cat.icon;
                      const catDocs = docs.filter(
                        (d) =>
                          d.category.toLowerCase() === cat.id.toLowerCase() ||
                          (cat.id === "Surat Jalan / Resi" &&
                            d.category.toLowerCase().includes("surat jalan")) ||
                          (cat.id === "BAST / Cap Basah" &&
                            d.category.toLowerCase().includes("bast")) ||
                          (cat.id === "Invoice & Faktur Pajak" &&
                            (d.category.toLowerCase().includes("invoice") ||
                              d.category.toLowerCase().includes("faktur")))
                      );
                      return (
                        <div
                          key={cat.id}
                          className="p-2.5 rounded-xl bg-white border border-line space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span className="inline-flex items-center gap-1.5">
                              <Icon className="w-3.5 h-3.5 text-ink-muted" />
                              <span>{cat.label}</span>
                            </span>
                            <span className="text-[10px] text-ink-subtle">
                              {catDocs.length}
                            </span>
                          </div>
                          {catDocs.length === 0 ? (
                            <div className="text-[10px] text-ink-subtle italic">
                              Belum ada berkas
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {catDocs.map((doc) => (
                                <div
                                  key={doc.id}
                                  className="p-2 rounded-lg bg-canvas border border-slate-100 flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold text-ink truncate">
                                      {doc.fileName}
                                    </div>
                                    <div className="text-[10px] text-ink-subtle truncate">
                                      {doc.title}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <Button variant="unstyled"
                                      type="button"
                                      onClick={() =>
                                        setPreviewDoc({
                                          url: doc.fileUrl,
                                          name: doc.fileName,
                                        })
                                      }
                                      className="p-1 text-ink-muted hover:text-accent-strong rounded hover:bg-accent-soft cursor-pointer"
                                      title="Pratinjau"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </Button>
                                    <a
                                      href={doc.fileUrl}
                                      download={doc.fileName}
                                      className="p-1 text-ink-muted hover:text-emerald-600 rounded hover:bg-emerald-50"
                                      title="Unduh"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </a>
                                    {canUpdate &&
                                      (doc.source === "documents" ||
                                        Boolean(doc.directFieldKey)) && (
                                        <Button variant="unstyled"
                                          type="button"
                                          onClick={() =>
                                            setConfirmDocDelete(doc)
                                          }
                                          className="p-1 text-ink-subtle hover:text-rose-600 rounded hover:bg-rose-50 cursor-pointer"
                                          title="Hapus berkas"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </Button>
                                      )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </ModalShell>

      {previewDoc &&
        isSafeAssetUrl(previewDoc.url, { allowPdfDataUri: true }) && (
          <ModalShell
            title={`Pratinjau: ${previewDoc.name}`}
            size="xl"
            zIndex={65}
            onClose={() => setPreviewDoc(null)}
          >
            {previewDoc.url.startsWith("data:image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewDoc.url}
                alt={previewDoc.name}
                className="max-h-[70vh] mx-auto rounded-lg object-contain"
              />
            ) : (
              <iframe
                src={previewDoc.url}
                title={previewDoc.name}
                className="w-full h-[70vh] rounded-lg border border-line"
              />
            )}
          </ModalShell>
        )}

      <ConfirmModal
        isOpen={Boolean(confirmDocDelete)}
        title="Hapus Berkas Dokumen?"
        message={`Berkas "${confirmDocDelete?.fileName || ""}" akan dihapus dari map dossier proyek ini.`}
        confirmLabel="Hapus Berkas"
        variant="danger"
        onConfirm={() => {
          if (confirmDocDelete) void executeDeleteDoc(confirmDocDelete);
        }}
        onCancel={() => setConfirmDocDelete(null)}
      />

      <ConfirmModal
        isOpen={confirmDeleteOpen}
        title={`Hapus Item Proyek ${projectCode}?`}
        message={`Item proyek ${projectCode} akan dihapus permanen jika belum memiliki jurnal, pengajuan dana, atau pencairan.`}
        confirmLabel="Hapus Proyek"
        variant="danger"
        loading={deletingProject}
        onConfirm={executeDeleteProject}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
