"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  CheckSquare,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  Loader2,
  Package,
  ReceiptText,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import BastSjGeneratorPanel, {
  type GeneratorPoOption,
  type GeneratorProjectOption,
} from "@/components/documents/BastSjGeneratorPanel";
import { useUser } from "@/components/providers/UserProvider";
import ConfirmModal from "@/components/ui/ConfirmModal";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import type { CompanyProfileDTO } from "@/services/admin/company-service";
import type { GeneratedDocumentDTO } from "@/services/documents/generated-doc-service";
import type {
  ProjectItemDTO,
  PurchaseOrderWithItemsDTO,
} from "@/services/projects/po-service";

export interface PoRecapModalProps {
  isOpen: boolean;
  poData: PurchaseOrderWithItemsDTO | null;
  company?: CompanyProfileDTO;
  initialViewMode?: "DOSSIER" | "BAST_SJ";
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onOpenItemDetail?: (item: ProjectItemDTO) => void;
  onEditPo?: (poData: PurchaseOrderWithItemsDTO) => void;
}

/**
 * PO-level commercial and operational dossier modal showing PO aggregates (excluding PPN from margin),
 * child items with click-through to item dossier, and safe PO-level document management.
 */
export default function PoRecapModal({
  isOpen,
  poData,
  company,
  initialViewMode = "DOSSIER",
  onClose,
  onSaved,
  onOpenItemDetail,
  onEditPo,
}: PoRecapModalProps) {
  const { companyConfig, hasPermission } = useUser();
  const locationLabel = companyConfig.clientLocationLabel || "Plant";
  const canUpdate = hasPermission("projects.update");
  const canDelete = hasPermission("projects.delete");
  const canReadDocs = hasPermission("document_generator.read");
  const canCreateDocs = hasPermission("document_generator.create");
  const canCreateApprovals = hasPermission("approvals.create");
  const canIssueInvoice = hasPermission("invoicing.issue");
  const canExecuteDisb = hasPermission("disbursements.execute");

  const [viewMode, setViewMode] = useState<"DOSSIER" | "BAST_SJ">(
    initialViewMode
  );
  const [generatedDocs, setGeneratedDocs] = useState<GeneratedDocumentDTO[]>(
    []
  );
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [bastBanner, setBastBanner] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"data" | "docs">("data");
  const [vsoNumber, setVsoNumber] = useState("");
  const [bastNumber, setBastNumber] = useState("");
  const [bastDate, setBastDate] = useState("");
  const [notes, setNotes] = useState("");
  const [poFileUrl, setPoFileUrl] = useState("");
  const [poFileName, setPoFileName] = useState("");
  const [bastFileUrl, setBastFileUrl] = useState("");
  const [bastFileName, setBastFileName] = useState("");
  const [uploadTarget, setUploadTarget] = useState<"PO" | "BAST">("PO");
  const [saving, setSaving] = useState(false);
  const [deletingPo, setDeletingPo] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen || !poData) return;
    setModalError(null);
    setBastBanner(null);
    setViewMode(initialViewMode);
    setDocsLoaded(false);
    setVsoNumber(poData.po.vsoNumber || "");
    setBastNumber(poData.po.bastNumber || "");
    setBastDate(poData.po.bastDate || "");
    setNotes(poData.po.notes || "");
    setPoFileUrl(poData.po.poFileUrl || "");
    setPoFileName(poData.po.poFileName || "");
    setBastFileUrl(poData.po.bastFileUrl || "");
    setBastFileName(poData.po.bastFileName || "");
  }, [isOpen, poData, initialViewMode]);

  useEffect(() => {
    if (!isOpen || viewMode !== "BAST_SJ" || docsLoaded || !canReadDocs) return;
    let active = true;
    setLoadingDocs(true);
    fetch("/api/generated-documents")
      .then((res) => res.json())
      .then((json: { ok?: boolean; documents?: GeneratedDocumentDTO[] }) => {
        if (!active) return;
        if (json.ok && Array.isArray(json.documents)) {
          setGeneratedDocs(json.documents);
        }
        setDocsLoaded(true);
      })
      .catch(() => {
        if (active) setDocsLoaded(true);
      })
      .finally(() => {
        if (active) setLoadingDocs(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, viewMode, docsLoaded, canReadDocs]);

  const lockedPoOption = useMemo<GeneratorPoOption | null>(() => {
    if (!poData) return null;
    return {
      id: poData.po.id,
      poNumber: poData.po.poNumber,
      clientName: poData.po.clientName,
      poDate: poData.po.poDate ?? null,
      dueDate: poData.po.dueDate ?? null,
      contractValue: poData.aggregate.contractValue,
      bastNumber: poData.po.bastNumber ?? null,
    };
  }, [poData]);

  const poProjectOptions = useMemo<GeneratorProjectOption[]>(() => {
    if (!poData) return [];
    return poData.items.map((item) => ({
      code: item.code,
      name: item.name,
      poNumber: item.poNumber ?? poData.po.poNumber,
      internalPoCode: item.internalPoCode ?? poData.po.id,
      mmNumber: item.mmNumber ?? null,
      qty: item.qty,
      unit: item.unit,
      poUnitPrice: item.poUnitPrice,
      poTotalBeforeTax: item.poTotalBeforeTax,
      contractValue: item.contractValue,
      hasPpn: item.hasPpn,
      poDate: item.poDate ?? poData.po.poDate ?? null,
      dueDate: item.dueDate ?? poData.po.dueDate ?? null,
      clientName: item.clientName ?? poData.po.clientName,
      workStatus: item.workStatus ?? null,
      bastNumber: item.bastNumber ?? poData.po.bastNumber ?? null,
      invoiceNumber: item.invoiceNumber ?? poData.po.invoiceNumber ?? null,
    }));
  }, [poData]);

  const attachedDocs = useMemo(() => {
    if (!poData) return [];
    const list: Array<{
      key: string;
      category: string;
      name: string;
      url: string;
    }> = [];
    if (poFileUrl && isSafeAssetUrl(poFileUrl, { allowPdfDataUri: true })) {
      list.push({
        key: "po",
        category: "PO Klien Resmi",
        name: poFileName || `PO_${poData.po.poNumber}.pdf`,
        url: poFileUrl,
      });
    }
    if (
      poData.po.invoiceFileUrl &&
      isSafeAssetUrl(poData.po.invoiceFileUrl, { allowPdfDataUri: true })
    ) {
      list.push({
        key: "inv",
        category: "Invoice Penagihan",
        name: poData.po.invoiceFileName || "Invoice.pdf",
        url: poData.po.invoiceFileUrl,
      });
    }
    if (
      poData.po.taxInvoiceFileUrl &&
      isSafeAssetUrl(poData.po.taxInvoiceFileUrl, { allowPdfDataUri: true })
    ) {
      list.push({
        key: "faktur",
        category: "Faktur Pajak Coretax",
        name: poData.po.taxInvoiceFileName || "Faktur_Pajak.pdf",
        url: poData.po.taxInvoiceFileUrl,
      });
    }
    if (bastFileUrl && isSafeAssetUrl(bastFileUrl, { allowPdfDataUri: true })) {
      list.push({
        key: "bast",
        category: "BAST / Cap Basah",
        name: bastFileName || "BAST.pdf",
        url: bastFileUrl,
      });
    }
    return list;
  }, [poData, poFileUrl, poFileName, bastFileUrl, bastFileName]);

  if (!isOpen || !poData) return null;

  const { po, items, aggregate } = poData;

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      setModalError("Ukuran berkas maksimal 50 MB.");
      return;
    }
    setModalError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", uploadTarget === "PO" ? "PO_KLIEN" : "BAST");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = (await res.json()) as {
        ok?: boolean;
        url?: string;
        fileName?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.url) {
        setModalError(json.error || "Gagal mengunggah berkas.");
        return;
      }
      if (uploadTarget === "PO") {
        setPoFileUrl(json.url);
        setPoFileName(json.fileName || file.name);
      } else {
        setBastFileUrl(json.url);
        setBastFileName(json.fileName || file.name);
      }
    } catch {
      setModalError("Terjadi gangguan jaringan saat mengunggah berkas.");
    }
  }

  async function handleSave() {
    setModalError(null);
    if (
      (poFileUrl && !isSafeAssetUrl(poFileUrl, { allowPdfDataUri: true })) ||
      (bastFileUrl && !isSafeAssetUrl(bastFileUrl, { allowPdfDataUri: true }))
    ) {
      setModalError("URL berkas tidak valid atau tidak aman.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(
        `/api/purchase-orders/${encodeURIComponent(po.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            vsoNumber: vsoNumber.trim() || null,
            bastNumber: bastNumber.trim() || null,
            bastDate: bastDate || null,
            notes: notes.trim() || null,
            poFileUrl: poFileUrl.trim() || null,
            poFileName: poFileName.trim() || null,
            bastFileUrl: bastFileUrl.trim() || null,
            bastFileName: bastFileName.trim() || null,
          }),
        }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal menyimpan metadata PO.");
        return;
      }
      await onSaved();
      onClose();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Gagal menyimpan metadata PO."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePo() {
    setModalError(null);
    setDeletingPo(true);
    try {
      const res = await fetch(
        `/api/purchase-orders/${encodeURIComponent(po.id)}`,
        { method: "DELETE" }
      );
      let json: { ok?: boolean; error?: string } = {};
      try {
        json = (await res.json()) as { ok?: boolean; error?: string };
      } catch {
        json = {};
      }
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal menghapus Purchase Order.");
        setConfirmDeleteOpen(false);
        return;
      }
      setConfirmDeleteOpen(false);
      await onSaved();
      onClose();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Gagal menghapus Purchase Order."
      );
      setConfirmDeleteOpen(false);
    } finally {
      setDeletingPo(false);
    }
  }

  return (
    <>
      <ModalShell
        title={`${po.id} · PO ${po.poNumber}`}
        subtitle={`${po.clientName} · ${locationLabel}: ${po.plant || "-"} · ${items.length} Item · ${aggregate.statusLabel}`}
        size="2xl"
        onClose={() => {
          if (!saving && !deletingPo) onClose();
        }}
        footer={
          viewMode === "BAST_SJ" ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <Button variant="unstyled"
                type="button"
                onClick={() => setViewMode("DOSSIER")}
                className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Dossier PO</span>
              </Button>
              <Button variant="unstyled"
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-ink-muted hover:bg-slate-100 rounded-xl border border-line cursor-pointer"
              >
                Tutup
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2">
                {canDelete && (
                  <Button variant="unstyled"
                    type="button"
                    disabled={saving || deletingPo}
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="px-3.5 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus PO</span>
                  </Button>
                )}
                {onEditPo && aggregate.status === "PO_BARU" && canUpdate && (
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => {
                      onClose();
                      onEditPo(poData);
                    }}
                    className="px-3.5 py-2 text-xs font-bold text-accent-strong bg-accent-soft hover:bg-blue-100 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Item &amp; Harga PO</span>
                  </Button>
                )}
                {aggregate.status !== "DIBATALKAN" &&
                  !aggregate.isInvoiced &&
                  !aggregate.isCair &&
                  aggregate.boughtCount < items.length &&
                  canCreateApprovals && (
                    <Link
                      href={`/approvals?poId=${encodeURIComponent(po.id)}`}
                      onClick={onClose}
                      className="px-3.5 py-2 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl inline-flex items-center gap-1.5"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>Ajukan Pembelian PO</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  )}
                {aggregate.isReadyToInvoice &&
                  !aggregate.isInvoiced &&
                  canIssueInvoice && (
                    <Link
                      href={`/invoicing?poId=${encodeURIComponent(po.id)}`}
                      onClick={onClose}
                      className="px-3.5 py-2 text-xs font-bold text-indigo-800 bg-accent-soft hover:bg-indigo-100 border border-accent/30 rounded-xl inline-flex items-center gap-1.5"
                    >
                      <ReceiptText className="w-3.5 h-3.5" />
                      <span>Terbitkan Invoice PO</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  )}
                {aggregate.isInvoiced &&
                  !aggregate.isCair &&
                  canExecuteDisb && (
                    <Link
                      href={`/disbursements?poId=${encodeURIComponent(po.id)}`}
                      onClick={onClose}
                      className="px-3.5 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl inline-flex items-center gap-1.5"
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      <span>Cairkan Pelunasan PO</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  )}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="unstyled"
                  type="button"
                  disabled={saving}
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-bold text-ink-muted hover:bg-slate-100 rounded-xl border border-line cursor-pointer"
                >
                  Tutup
                </Button>
                {canUpdate && (
                  <Button variant="unstyled"
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="px-5 py-2 text-xs font-bold text-white bg-accent-strong hover:bg-accent-strong-hover rounded-xl shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Simpan Metadata PO</span>
                  </Button>
                )}
              </div>
            </div>
          )
        }
      >
        <div className="space-y-4">
          {canReadDocs && company && aggregate.status !== "DIBATALKAN" && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="inline-flex bg-slate-100 p-1 rounded-xl gap-1">
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setViewMode("DOSSIER")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    viewMode === "DOSSIER"
                      ? "bg-white text-ink shadow-2xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Dossier PO</span>
                </Button>
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setViewMode("BAST_SJ")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    viewMode === "BAST_SJ"
                      ? "bg-emerald-600 text-white shadow-2xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Cetak BAST &amp; Surat Jalan</span>
                </Button>
              </div>
              {bastBanner && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{bastBanner}</span>
                </div>
              )}
            </div>
          )}

          {modalError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{modalError}</span>
            </div>
          )}

          {viewMode === "BAST_SJ" && company && lockedPoOption ? (
            loadingDocs ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-ink-muted">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Memuat riwayat nomor BAST &amp; Surat Jalan...</span>
              </div>
            ) : (
              <BastSjGeneratorPanel
                company={company}
                purchaseOrders={[lockedPoOption]}
                projects={poProjectOptions}
                generatedDocuments={generatedDocs}
                canCreate={canCreateDocs}
                lockedPo={lockedPoOption}
                onSavedToHistory={(savedDoc, message) => {
                  setGeneratedDocs((prev) => [
                    savedDoc,
                    ...prev.filter((d) => d.id !== savedDoc.id),
                  ]);
                  setBastBanner(message);
                  void onSaved();
                }}
              />
            )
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
              Ringkasan &amp; Item ({items.length})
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
              Berkas PO ({attachedDocs.length})
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left 7 Cols */}
            <div
              className={`lg:col-span-7 space-y-4 ${
                mobileTab === "data" ? "block" : "hidden lg:block"
              }`}
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-xl bg-canvas border border-line">
                <div>
                  <div className="text-[10px] font-bold text-ink-subtle uppercase">
                    Nilai Barang
                  </div>
                  <div className="text-xs font-mono font-bold text-ink mt-0.5">
                    {formatIDR(aggregate.nilaiBarang)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-ink-subtle uppercase">
                    PPN 12%
                  </div>
                  <div className="text-xs font-mono font-bold text-accent-strong mt-0.5">
                    {formatIDR(aggregate.ppnAmount)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-ink-subtle uppercase">
                    Total Kontrak
                  </div>
                  <div className="text-xs font-mono font-extrabold text-ink mt-0.5">
                    {formatIDR(aggregate.contractValue)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-emerald-700 uppercase">
                    Margin Bersih
                  </div>
                  <div className="text-xs font-mono font-extrabold text-emerald-700 mt-0.5">
                    {formatIDR(aggregate.netMargin)} ({aggregate.netMarginPercent}%)
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-line bg-white">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Nomor VSO / Platform
                  </label>
                  <Input unstyled
                    type="text"
                    disabled={!canUpdate}
                    value={vsoNumber}
                    onChange={(e) => setVsoNumber(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Status Pencairan (Single-Door /disbursements)
                  </label>
                  <Input unstyled
                    type="text"
                    disabled
                    value={po.disbursementStatus}
                    className="w-full px-3 py-1.5 text-xs font-bold border border-line rounded-lg bg-slate-100 text-slate-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Nomor BAST
                  </label>
                  <Input unstyled
                    type="text"
                    disabled={!canUpdate}
                    value={bastNumber}
                    onChange={(e) => setBastNumber(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Tanggal BAST
                  </label>
                  <Input unstyled
                    type="date"
                    disabled={!canUpdate}
                    value={bastDate}
                    onChange={(e) => setBastDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Catatan PO
                  </label>
                  <textarea
                    rows={2}
                    disabled={!canUpdate}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-accent-strong" />
                  <span>Daftar Item dalam PO ({items.length})</span>
                </div>
                <div className="divide-y divide-slate-100 border border-line rounded-xl overflow-hidden bg-white">
                  {items.map((item) => (
                    <div
                      key={item.code}
                      onClick={() => {
                        if (onOpenItemDetail) {
                          onClose();
                          onOpenItemDetail(item);
                        }
                      }}
                      className="p-3 hover:bg-accent-soft/50 transition flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-xs text-accent-strong">
                            {item.code}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                            {item.statusLabel}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-ink truncate mt-0.5">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {item.qty} {item.unit} · Nilai:{" "}
                          {formatIDR(item.poTotalBeforeTax)} · Modal:{" "}
                          {formatIDR(item.buyTotal)}
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-accent-strong shrink-0">
                        Buka Dossier
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right 5 Cols: PO Documents */}
            <div
              className={`lg:col-span-5 space-y-3 p-4 rounded-xl bg-canvas border border-line ${
                mobileTab === "docs" ? "block" : "hidden lg:block"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
                  <FolderOpen className="w-4 h-4 text-amber-600" />
                  <span>Berkas Digital PO</span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                  {attachedDocs.length} Berkas
                </span>
              </div>

              {canUpdate && (
                <div className="p-3 bg-white rounded-xl border border-dashed border-slate-300 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-ink-muted">
                      Lampirkan Berkas:
                    </span>
                    <select
                      value={uploadTarget}
                      onChange={(e) =>
                        setUploadTarget(e.target.value as "PO" | "BAST")
                      }
                      className="text-xs px-2 py-1 rounded-lg border border-slate-300 bg-canvas"
                    >
                      <option value="PO">PO Klien Resmi</option>
                      <option value="BAST">BAST / Cap Basah</option>
                    </select>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-2 px-3 rounded-xl bg-accent-soft hover:bg-blue-100 border border-accent/30 text-accent-strong text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Pilih File PDF / Gambar</span>
                  </Button>
                </div>
              )}

              <div className="space-y-2">
                {attachedDocs.length === 0 ? (
                  <div className="p-5 bg-white rounded-xl border border-line text-center text-xs text-ink-subtle">
                    Belum ada berkas terlampir pada PO ini.
                  </div>
                ) : (
                  attachedDocs.map((doc) => (
                    <div
                      key={doc.key}
                      className="p-2.5 bg-white rounded-xl border border-line flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-ink-muted shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold text-ink-muted uppercase">
                            {doc.category}
                          </div>
                          <div className="text-xs font-semibold text-ink truncate">
                            {doc.name}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button variant="unstyled"
                          type="button"
                          onClick={() =>
                            setPreviewDoc({ url: doc.url, name: doc.name })
                          }
                          className="p-1.5 text-ink-muted hover:text-accent-strong rounded-lg hover:bg-accent-soft cursor-pointer"
                          title="Pratinjau"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        <a
                          href={doc.url}
                          download={doc.name}
                          className="p-1.5 text-ink-muted hover:text-emerald-600 rounded-lg hover:bg-emerald-50"
                          title="Unduh"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
            </>
          )}
        </div>
      </ModalShell>

      {previewDoc && isSafeAssetUrl(previewDoc.url, { allowPdfDataUri: true }) && (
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
        isOpen={confirmDeleteOpen}
        title={`Hapus PO ${po.poNumber}?`}
        message={`Purchase Order ${po.id} beserta item di dalamnya akan dihapus permanen jika belum memiliki jurnal, pengajuan, atau pencairan.`}
        confirmLabel="Hapus PO"
        variant="danger"
        loading={deletingPo}
        onConfirm={handleDeletePo}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
