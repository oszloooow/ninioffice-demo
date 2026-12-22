"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  FileCheck2,
  Loader2,
  ReceiptText,
  RefreshCw,
  Search,
  Upload,
  X,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import FakturKwitansiPreview from "@/components/documents/FakturKwitansiPreview";
import SignatureStampControl from "@/components/documents/SignatureStampControl";
import AttachmentDropzone from "@/components/ui/AttachmentDropzone";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { evaluateInvoiceAging, getJakartaTodayIso } from "@/lib/date-aging";
import { exportTableToXlsx } from "@/lib/export-excel";
import {
  DEFAULT_INVOICE_FORMAT,
  formatInvoiceNumber,
} from "@/lib/invoice-number";
import {
  downloadFakturKwitansiPdf,
  generateFakturKwitansiPdfBlob,
  prepareFakturKwitansiData,
} from "@/lib/pdf/faktur-pdf";
import { resolveClientShortCode } from "@/lib/pdf/bast-sj-pdf";
import type {
  InvoicingPoGroupDTO,
  ListInvoicingQueueResult,
} from "@/services/invoicing/invoicing-service";

export interface InvoicingViewProps {
  initialData: ListInvoicingQueueResult;
}

/**
 * PO-level Invoicing & Coretax Faktur Pajak workspace with Ready-to-Invoice and
 * Already-Invoiced tabs, atomic 1-door PO invoice modal, and CSV export.
 */
export default function InvoicingView({ initialData }: InvoicingViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission, refreshNavBadges } = useUser();
  const canIssue = hasPermission("invoicing.issue");

  const [data, setData] = useState<ListInvoicingQueueResult>(initialData);
  const [activeTab, setActiveTab] = useState<"READY_TO_INVOICE" | "INVOICED">(
    "READY_TO_INVOICE"
  );
  const [showUnshippedInReadyTab, setShowUnshippedInReadyTab] = useState(false);
  const [search, setSearch] = useState("");
  const [plantFilter, setPlantFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState<
    "ALL" | "BARANG" | "JASA"
  >("ALL");
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  // Modal state
  const [selectedGroup, setSelectedGroup] =
    useState<InvoicingPoGroupDTO | null>(null);
  const [invoiceNumberInput, setInvoiceNumberInput] = useState("");
  const [invoiceDateInput, setInvoiceDateInput] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [taxInvoiceNumberInput, setTaxInvoiceNumberInput] = useState("");
  const [taxInvoiceDateInput, setTaxInvoiceDateInput] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [invoiceFileUrl, setInvoiceFileUrl] = useState("");
  const [invoiceFileName, setInvoiceFileName] = useState("");
  const [taxInvoiceFileUrl, setTaxInvoiceFileUrl] = useState("");
  const [taxInvoiceFileName, setTaxInvoiceFileName] = useState("");
  const [modalViewMode, setModalViewMode] = useState<"FORM" | "PREVIEW">("FORM");
  const [invoiceNumberCustomized, setInvoiceNumberCustomized] = useState(false);
  const [showStampAndSignature, setShowStampAndSignature] = useState(true);
  const [stampUrlInput, setStampUrlInput] = useState(
    initialData.company?.stampUrl || ""
  );
  const [signatureUrlInput, setSignatureUrlInput] = useState(
    initialData.company?.directorSignatureUrl || ""
  );
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [agingFilter, setAgingFilter] = useState<"ALL" | "GTE_15" | "GT_30">(
    "ALL"
  );

  const todayIso = useMemo(() => getJakartaTodayIso(), []);

  const readyList = useMemo(() => {
    return showUnshippedInReadyTab
      ? [...data.readyToInvoice, ...data.unshippedPreInvoice]
      : data.readyToInvoice;
  }, [
    data.readyToInvoice,
    data.unshippedPreInvoice,
    showUnshippedInReadyTab,
  ]);

  const activeList =
    activeTab === "READY_TO_INVOICE" ? readyList : data.alreadyInvoiced;

  const agingCounts = useMemo(() => {
    let gte15 = 0;
    let gt30 = 0;
    for (const g of data.alreadyInvoiced) {
      const aging = evaluateInvoiceAging(
        g.po.invoiceDate,
        Boolean(g.po.invoiceNumber),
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
  }, [data.alreadyInvoiced, todayIso]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeList.filter((g) => {
      if (
        plantFilter !== "ALL" &&
        g.po.plant.trim().toLowerCase() !== plantFilter.toLowerCase()
      ) {
        return false;
      }
      if (categoryFilter !== "ALL" && g.po.orderCategory !== categoryFilter) {
        return false;
      }
      if (activeTab === "INVOICED" && agingFilter !== "ALL") {
        const aging = evaluateInvoiceAging(
          g.po.invoiceDate,
          Boolean(g.po.invoiceNumber),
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
        g.po.clientName,
        g.po.plant,
        g.po.invoiceNumber ?? "",
        g.po.taxInvoiceNumber ?? "",
        ...g.items.map((it) => `${it.code} ${it.name}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    activeList,
    activeTab,
    agingFilter,
    todayIso,
    search,
    plantFilter,
    categoryFilter,
  ]);

  async function refreshQueue() {
    setRefreshing(true);
    setPageError(null);
    try {
      const res = await fetch("/api/invoicing", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal memuat ulang antrean invoicing.");
      }
      setData({
        readyToInvoice: json.readyToInvoice ?? [],
        unshippedPreInvoice: json.unshippedPreInvoice ?? [],
        alreadyInvoiced: json.alreadyInvoiced ?? [],
        plants: json.plants ?? [],
        totals: json.totals ?? data.totals,
        companyProfile: json.companyProfile ?? data.companyProfile,
        company: json.company ?? data.company,
        nextInvoiceSequence:
          typeof json.nextInvoiceSequence === "number"
            ? json.nextInvoiceSequence
            : data.nextInvoiceSequence,
      });
    } catch (err: unknown) {
      setPageError(
        err instanceof Error
          ? err.message
          : "Gagal memuat ulang data invoicing."
      );
    } finally {
      setRefreshing(false);
    }
  }

  const buildSuggestedInvoiceNumber = useCallback(
    (group: InvoicingPoGroupDTO, dateStr: string) => {
      const ptCode = (
        data.company?.name
          ?.replace(/^(PT|CV|UD)\.?\s+/i, "")
          .split(/\s+/)
          .map((w) => w[0])
          .join("") || "INV"
      ).toUpperCase();
      const clientCode = resolveClientShortCode(group.po.clientName || "CLIENT");
      return formatInvoiceNumber(
        data.company?.invoiceNumberFormat || DEFAULT_INVOICE_FORMAT,
        {
          seq: data.nextInvoiceSequence || 1,
          ptCode,
          clientCode,
          date: dateStr,
        }
      );
    },
    [data.company, data.nextInvoiceSequence]
  );

  const handleOpenModal = useCallback(
    (group: InvoicingPoGroupDTO) => {
      setSelectedGroup(group);
      setModalViewMode("FORM");
      const today = getJakartaTodayIso();
      const targetDate = group.po.invoiceDate ?? today;

      const existingInv = group.po.invoiceNumber ?? "";
      const hasExistingInv = existingInv.trim().length > 0;
      const suggestedInv = hasExistingInv
        ? existingInv
        : buildSuggestedInvoiceNumber(group, targetDate);

      setInvoiceNumberCustomized(hasExistingInv);
      setInvoiceNumberInput(suggestedInv);
      setInvoiceDateInput(targetDate);
      setTaxInvoiceNumberInput(group.po.taxInvoiceNumber ?? "");
      setTaxInvoiceDateInput(
        group.po.taxInvoiceDate ?? group.po.invoiceDate ?? today
      );
      setInvoiceFileUrl(group.po.invoiceFileUrl ?? "");
      setInvoiceFileName(group.po.invoiceFileName ?? "");
      setTaxInvoiceFileUrl(group.po.taxInvoiceFileUrl ?? "");
      setTaxInvoiceFileName(group.po.taxInvoiceFileName ?? "");
      setModalError(null);
    },
    [buildSuggestedInvoiceNumber]
  );

  const previewDocumentData = useMemo(() => {
    if (!selectedGroup || !data.company) return null;
    const activeItems = selectedGroup.items.filter(
      (it) => it.operationalStatus !== "DIBATALKAN"
    );
    return prepareFakturKwitansiData({
      projects: (activeItems.length > 0 ? activeItems : selectedGroup.items).map(
        (it) => ({
          name: it.name,
          qty: it.qty,
          unit: it.unit,
          poUnitPrice: it.poUnitPrice,
          poTotalBeforeTax: it.poTotalBeforeTax,
          contractValue: it.contractValue,
          hasPpn: it.hasPpn,
          poNumber: selectedGroup.po.poNumber,
          clientName: selectedGroup.po.clientName,
        })
      ),
      companyInfo: data.company,
      invoiceNumber: invoiceNumberInput.trim() || "DRAFT/INV",
      invoiceDate: invoiceDateInput || new Date().toISOString().slice(0, 10),
      clientDestinationCity: selectedGroup.po.plant || "Jakarta",
      stampUrl: stampUrlInput,
      signatureUrl: signatureUrlInput,
      showStampAndSignature,
    });
  }, [
    selectedGroup,
    data.company,
    invoiceNumberInput,
    invoiceDateInput,
    stampUrlInput,
    signatureUrlInput,
    showStampAndSignature,
  ]);

  async function handleDownloadPreviewPdf() {
    if (!previewDocumentData || generatingPdf) return;
    setGeneratingPdf(true);
    setModalError(null);
    try {
      await downloadFakturKwitansiPdf(previewDocumentData);
    } catch {
      setModalError("Gagal men-generate PDF Faktur & Kwitansi.");
    } finally {
      setGeneratingPdf(false);
    }
  }

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    const poIdParam = searchParams.get("poId");
    if (tabParam === "INVOICED" || tabParam === "READY_TO_INVOICE") {
      setActiveTab(tabParam);
    }
    if (!poIdParam) return;
    const needle = poIdParam.trim().toLowerCase();
    const match = (g: InvoicingPoGroupDTO) =>
      g.po.id.toLowerCase() === needle ||
      g.po.poNumber.toLowerCase() === needle;

    const inReady = data.readyToInvoice.find(match);
    if (inReady) {
      setActiveTab("READY_TO_INVOICE");
      handleOpenModal(inReady);
      router.replace("/invoicing", { scroll: false });
      return;
    }
    const inUnshipped = data.unshippedPreInvoice.find(match);
    if (inUnshipped) {
      setActiveTab("READY_TO_INVOICE");
      setShowUnshippedInReadyTab(true);
      handleOpenModal(inUnshipped);
      router.replace("/invoicing", { scroll: false });
      return;
    }
    const inInvoiced = data.alreadyInvoiced.find(match);
    if (inInvoiced) {
      setActiveTab("INVOICED");
      handleOpenModal(inInvoiced);
      router.replace("/invoicing", { scroll: false });
    }
  }, [
    searchParams,
    data.readyToInvoice,
    data.unshippedPreInvoice,
    data.alreadyInvoiced,
    handleOpenModal,
    router,
  ]);

  async function handleSubmitInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGroup) return;

    if (!invoiceNumberInput.trim()) {
      setModalError("Nomor Invoice wajib diisi.");
      return;
    }
    if (!isSafeAssetUrl(invoiceFileUrl, { allowPdfDataUri: true })) {
      setModalError("URL atau lampiran file Invoice tidak aman.");
      return;
    }
    if (!isSafeAssetUrl(taxInvoiceFileUrl, { allowPdfDataUri: true })) {
      setModalError("URL atau lampiran file Faktur Pajak tidak aman.");
      return;
    }

    setSubmitting(true);
    setModalError(null);
    try {
      let finalInvoiceFileUrl = invoiceFileUrl || null;
      let finalInvoiceFileName = invoiceFileName || null;

      // Auto-generate 2-page Faktur & Kwitansi PDF when no manual invoice file was uploaded
      if (!finalInvoiceFileUrl && previewDocumentData) {
        try {
          const { blob, fileName } =
            await generateFakturKwitansiPdfBlob(previewDocumentData);
          const formData = new FormData();
          formData.append("file", blob, fileName);
          formData.append("category", "INVOICE");
          const uploadRes = await fetch("/api/upload", {
            method: "POST",
            body: formData,
          });
          const uploadJson = (await uploadRes.json()) as {
            ok?: boolean;
            url?: string;
            fileName?: string;
          };
          if (uploadRes.ok && uploadJson.ok && uploadJson.url) {
            finalInvoiceFileUrl = uploadJson.url;
            finalInvoiceFileName = uploadJson.fileName || fileName;
          }
        } catch {
          // Proceed with invoice issuance even if auto-PDF upload fails
        }
      }

      const res = await fetch(
        `/api/invoicing/${encodeURIComponent(selectedGroup.po.id)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invoiceNumber: invoiceNumberInput.trim(),
            invoiceDate: invoiceDateInput,
            taxInvoiceNumber: taxInvoiceNumberInput.trim() || null,
            taxInvoiceDate: taxInvoiceDateInput || invoiceDateInput,
            invoiceFileUrl: finalInvoiceFileUrl,
            invoiceFileName: finalInvoiceFileName,
            taxInvoiceFileUrl: taxInvoiceFileUrl || null,
            taxInvoiceFileName: taxInvoiceFileName || null,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menerbitkan invoice PO.");
      }

      // Sync into Generator Dokumen history with deterministic ID (idempotent upsert)
      if (hasPermission("document_generator.create") && previewDocumentData) {
        const safeUploadedFileUrl =
          finalInvoiceFileUrl && !finalInvoiceFileUrl.startsWith("data:")
            ? finalInvoiceFileUrl
            : null;
        fetch("/api/generated-documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: `GDOC-INV-${selectedGroup.po.id}`,
            docType: "FAKTUR_KWITANSI",
            docNumber: invoiceNumberInput.trim(),
            title: `Faktur & Kwitansi PO ${selectedGroup.po.poNumber}`,
            clientName: selectedGroup.po.clientName,
            date: invoiceDateInput,
            hasPpn: selectedGroup.po.hasPpn,
            subtotal: selectedGroup.aggregate.nilaiBarang,
            dppAmount: selectedGroup.aggregate.dppAmount,
            ppnAmount: selectedGroup.aggregate.ppnAmount,
            totalAmount: selectedGroup.aggregate.contractValue,
            payload: {
              poId: selectedGroup.po.id,
              poNumber: selectedGroup.po.poNumber,
              fPoNumber: selectedGroup.po.poNumber,
              fItems: previewDocumentData.items.map((it) => ({
                name: it.name,
                qty: it.qty,
                unit: it.unit,
                price: it.price,
              })),
              docData: previewDocumentData,
              ...(safeUploadedFileUrl
                ? {
                    invoiceFileUrl: safeUploadedFileUrl,
                    invoiceFileName: finalInvoiceFileName,
                  }
                : {}),
            },
          }),
        }).catch(() => {});
      }

      setSelectedGroup(null);
      await refreshQueue();
      void refreshNavBadges();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menerbitkan invoice."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleExportCsv() {
    const headers = [
      "ID PO",
      "No PO",
      "Klien",
      "Plant",
      "Kategori",
      "Jumlah Item",
      "DPP (11/12)",
      "PPN 12%",
      "Total Kontrak",
      "No Invoice",
      "Tgl Invoice",
      "No Faktur Coretax",
      "Mode Cut-Off",
    ];
    const rows = filteredList.map((g) => [
      g.po.id,
      g.po.poNumber,
      g.po.clientName,
      g.po.plant,
      g.po.orderCategory,
      g.items.length,
      g.aggregate.dppAmount,
      g.aggregate.ppnAmount,
      g.aggregate.contractValue,
      g.po.invoiceNumber ?? "-",
      g.po.invoiceDate ?? "-",
      g.po.taxInvoiceNumber ?? "-",
      g.isLegacyInvoice ? "Legacy Cut-Off" : "Normal",
    ]);
    void exportTableToXlsx(
      `Invoicing_PO_${activeTab}_${new Date().toISOString().slice(0, 10)}`,
      headers,
      rows
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-line shadow-xs">
        <div className="flex items-start gap-3">
          <span className="p-2.5 rounded-xl bg-accent-soft text-accent-strong shrink-0">
            <ReceiptText className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-ink">
              Invoicing PO &amp; Faktur Pajak Coretax
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Penerbitan tagihan resmi 1 pintu per PO. Menyimpan invoice otomatis
              menyinkronkan seluruh item PO dan memposting estafet modal
              (1114 ke 1115) serta beban PPN (5180 ke 2400) untuk proyek baru.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button variant="unstyled"
            type="button"
            onClick={refreshQueue}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>
          <Button variant="unstyled"
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </Button>
        </div>
      </div>

      {pageError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      )}

      {/* 2 Sub-Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Button variant="unstyled"
          type="button"
          onClick={() => setActiveTab("READY_TO_INVOICE")}
          className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
            activeTab === "READY_TO_INVOICE"
              ? "bg-accent-soft/70 border-blue-400 ring-2 ring-blue-500/20"
              : "bg-white border-line hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider">
              Siap Tagih (Belum Invoice)
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800">
              {readyList.length} PO
            </span>
          </div>
          <div className="mt-2 text-lg font-black text-ink font-mono">
            {formatIDR(
              readyList.reduce((s, g) => s + g.aggregate.contractValue, 0)
            )}
          </div>
          <p className="text-[11px] text-ink-muted mt-0.5">
            PO sudah kirim ke plant / BAST diterima dan belum diterbitkan
            invoice resmi.
          </p>
        </Button>

        <Button variant="unstyled"
          type="button"
          onClick={() => setActiveTab("INVOICED")}
          className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
            activeTab === "INVOICED"
              ? "bg-accent-soft/70 border-blue-400 ring-2 ring-blue-500/20"
              : "bg-white border-line hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider">
              Sudah Terbit Invoice (Menunggu Cair)
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-blue-100 text-blue-800">
              {data.alreadyInvoiced.length} PO
            </span>
          </div>
          <div className="mt-2 text-lg font-black text-ink font-mono">
            {formatIDR(data.totals.invoicedContractTotal)}
          </div>
          <p className="text-[11px] text-ink-muted mt-0.5">
            Invoice &amp; Faktur Coretax sudah terbit dan menunggu pelunasan di
            menu Pencairan Project.
          </p>
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-line shadow-xs flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px] relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <Input unstyled
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari No PO, Klien, No Invoice, atau nama barang..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-line rounded-xl bg-canvas focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-accent focus:outline-hidden"
          />
        </div>

        <select
          value={plantFilter}
          onChange={(e) => setPlantFilter(e.target.value)}
          className="px-3 py-2 text-xs font-semibold border border-line rounded-xl bg-canvas focus:bg-white focus:outline-hidden"
        >
          <option value="ALL">Semua Plant</option>
          {data.plants.map((pl) => (
            <option key={pl} value={pl}>
              {pl}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) =>
            setCategoryFilter(e.target.value as "ALL" | "BARANG" | "JASA")
          }
          className="px-3 py-2 text-xs font-semibold border border-line rounded-xl bg-canvas focus:bg-white focus:outline-hidden"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="BARANG">Barang</option>
          <option value="JASA">Jasa</option>
        </select>

        {activeTab === "READY_TO_INVOICE" &&
          data.unshippedPreInvoice.length > 0 && (
            <Button variant="unstyled"
              type="button"
              onClick={() => setShowUnshippedInReadyTab((v) => !v)}
              className={`px-3 py-2 text-xs font-bold rounded-xl border transition cursor-pointer ${
                showUnshippedInReadyTab
                  ? "bg-amber-100 text-amber-800 border-amber-300"
                  : "bg-canvas text-ink-muted border-line hover:bg-slate-100"
              }`}
            >
              {showUnshippedInReadyTab
                ? `Sembunyikan Belum Kirim (${data.unshippedPreInvoice.length})`
                : `Tampilkan Belum Kirim (${data.unshippedPreInvoice.length})`}
            </Button>
          )}

        {activeTab === "INVOICED" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="unstyled"
              type="button"
              onClick={() =>
                setAgingFilter((prev) => (prev === "GTE_15" ? "ALL" : "GTE_15"))
              }
              className={`px-3 py-2 text-xs font-bold rounded-xl border transition inline-flex items-center gap-1.5 cursor-pointer ${
                agingFilter === "GTE_15"
                  ? "bg-amber-600 text-white border-amber-600"
                  : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Tagihan &gt;= 15 Hari ({agingCounts.gte15})</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() =>
                setAgingFilter((prev) => (prev === "GT_30" ? "ALL" : "GT_30"))
              }
              className={`px-3 py-2 text-xs font-bold rounded-xl border transition inline-flex items-center gap-1.5 cursor-pointer ${
                agingFilter === "GT_30"
                  ? "bg-rose-600 text-white border-rose-600"
                  : "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>&gt; 30 Hari ({agingCounts.gt30})</span>
            </Button>
          </div>
        )}
      </div>

      {/* PO Queue Table */}
      <div className="bg-white border border-line rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 uppercase font-bold text-[10px] tracking-wider">
                <th className="py-3 px-4 text-left">PO &amp; Klien</th>
                <th className="py-3 px-3 text-left">Rincian Item</th>
                <th className="py-3 px-3 text-right">DPP (11/12)</th>
                <th className="py-3 px-3 text-right">PPN 12%</th>
                <th className="py-3 px-4 text-right">Total Kontrak</th>
                <th className="py-3 px-4 text-left">Status Penagihan</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-ink-subtle">
                    Tidak ada Purchase Order pada antrean ini.
                  </td>
                </tr>
              ) : (
                filteredList.map((g) => (
                  <tr key={g.po.id} className="hover:bg-canvas/80 transition">
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-ink text-sm">
                          {g.po.poNumber}
                        </span>
                        {g.isLegacyInvoice && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                            Legacy Cut-Off
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-ink-muted font-semibold mt-0.5">
                        {g.po.clientName}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                          {g.po.plant || "-"}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-accent-soft text-accent-strong">
                          {g.po.orderCategory}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top max-w-[280px]">
                      <div className="text-xs font-bold text-ink">
                        {g.items.length} Baris Item
                      </div>
                      <div className="text-[11px] text-ink-muted mt-1 line-clamp-2">
                        {g.items.map((it) => it.name).join(", ") || "-"}
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-top text-right font-mono text-slate-700">
                      {formatIDR(g.aggregate.dppAmount)}
                    </td>

                    <td className="py-3.5 px-3 align-top text-right font-mono text-accent-strong font-bold">
                      {formatIDR(g.aggregate.ppnAmount)}
                    </td>

                    <td className="py-3.5 px-4 align-top text-right font-mono font-black text-ink">
                      {formatIDR(g.aggregate.contractValue)}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {g.po.invoiceNumber ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-xs">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-mono">
                              {g.po.invoiceNumber}
                            </span>
                          </div>
                          {g.po.taxInvoiceNumber && (
                            <div className="text-[11px] text-ink-muted font-mono">
                              FP: {g.po.taxInvoiceNumber}
                            </div>
                          )}
                          <div className="text-[10px] text-ink-subtle">
                            Tgl: {g.po.invoiceDate || "-"}
                          </div>
                          {(() => {
                            const aging = evaluateInvoiceAging(
                              g.po.invoiceDate,
                              Boolean(g.po.invoiceNumber),
                              false,
                              todayIso
                            );
                            if (aging.level === "NONE") return null;
                            return (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  aging.level === "OVERDUE_30"
                                    ? "bg-rose-100 text-rose-800 border border-rose-200"
                                    : aging.level === "WATCH_15_30"
                                      ? "bg-amber-100 text-amber-800 border border-amber-200"
                                      : "bg-slate-100 text-ink-muted border border-line"
                                }`}
                              >
                                <Clock className="w-2.5 h-2.5" />
                                <span>{aging.label}</span>
                              </span>
                            );
                          })()}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            {g.aggregate.statusLabel}
                          </span>
                          <div className="text-[10px] text-ink-muted font-medium">
                            {g.aggregate.statusSubLabel}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top text-center">
                      {canIssue ? (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => handleOpenModal(g)}
                          title={
                            g.po.invoiceNumber
                              ? "Ubah Invoice & Faktur PO"
                              : "Terbitkan Invoice PO"
                          }
                          aria-label={
                            g.po.invoiceNumber
                              ? "Ubah Invoice & Faktur PO"
                              : "Terbitkan Invoice PO"
                          }
                          className={`p-2 rounded-xl inline-flex items-center justify-center transition cursor-pointer ${
                            g.po.invoiceNumber
                              ? "bg-slate-100 hover:bg-slate-200 text-slate-700"
                              : "bg-accent-strong hover:bg-accent-strong-hover text-white shadow-xs"
                          }`}
                        >
                          {g.po.invoiceNumber ? (
                            <Edit3 className="w-4 h-4" />
                          ) : (
                            <ReceiptText className="w-4 h-4" />
                          )}
                        </Button>
                      ) : (
                        <span className="text-[10px] text-ink-subtle">
                          Read-only
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 1-Door PO Invoicing Modal */}
      {selectedGroup && (
        <ModalShell
          onClose={() => setSelectedGroup(null)}
          title={`Invoicing PO: ${selectedGroup.po.poNumber}`}
          subtitle={`${selectedGroup.po.clientName} · ${selectedGroup.po.plant}`}
          size="lg"
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <Button variant="unstyled"
                type="button"
                onClick={() => setSelectedGroup(null)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-ink-muted hover:bg-canvas cursor-pointer"
              >
                Batal
              </Button>
              {previewDocumentData && (
                <Button variant="unstyled"
                  type="button"
                  disabled={generatingPdf}
                  onClick={handleDownloadPreviewPdf}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5"
                >
                  {generatingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Download PDF</span>
                </Button>
              )}
              <Button variant="unstyled"
                type="submit"
                form="po-invoice-form"
                disabled={submitting || generatingPdf}
                className="px-5 py-2 bg-accent-strong hover:bg-accent-strong-hover disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer shadow-xs inline-flex items-center gap-1.5"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {submitting
                    ? "Menyimpan Invoice..."
                    : "Simpan & Terbitkan Invoice PO"}
                </span>
              </Button>
            </div>
          }
        >
          <div className="mb-4 flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="inline-flex bg-slate-100 p-1 rounded-xl gap-1">
              <Button variant="unstyled"
                type="button"
                onClick={() => setModalViewMode("FORM")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  modalViewMode === "FORM"
                    ? "bg-white text-ink shadow-2xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Form Invoice &amp; Faktur Pajak
              </Button>
              <Button variant="unstyled"
                type="button"
                onClick={() => setModalViewMode("PREVIEW")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  modalViewMode === "PREVIEW"
                    ? "bg-accent-strong text-white shadow-2xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Pratinjau Kwitansi &amp; Faktur (2 Hal)
              </Button>
            </div>
            <span className="text-[10px] font-semibold text-ink-muted hidden sm:inline">
              Kosongkan file Invoice untuk Auto-Generate PDF 2 halaman
            </span>
          </div>

          {modalViewMode === "PREVIEW" && previewDocumentData ? (
            <div className="space-y-4">
              <SignatureStampControl
                show={showStampAndSignature}
                onToggleShow={setShowStampAndSignature}
                slots={[
                  {
                    key: "stamp",
                    label: "Stempel Perusahaan",
                    url: stampUrlInput,
                    onChange: setStampUrlInput,
                    defaultUrl: data.company?.stampUrl || "",
                  },
                  {
                    key: "signature",
                    label: "TTD Direktur",
                    url: signatureUrlInput,
                    onChange: setSignatureUrlInput,
                    defaultUrl: data.company?.directorSignatureUrl || "",
                  },
                ]}
              />
              <FakturKwitansiPreview data={previewDocumentData} />
            </div>
          ) : null}

          <form
            id="po-invoice-form"
            onSubmit={handleSubmitInvoice}
            className={`space-y-4 ${modalViewMode === "PREVIEW" ? "hidden" : ""}`}
          >
            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="bg-canvas p-4 rounded-2xl border border-line space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-ink-muted font-semibold">
                  Jumlah Item PO:
                </span>
                <span className="font-bold text-ink">
                  {selectedGroup.items.length} Item Proyek
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted font-semibold">
                  DPP PPN (11/12):
                </span>
                <span className="font-mono font-bold text-ink">
                  {formatIDR(selectedGroup.aggregate.dppAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted font-semibold">PPN 12%:</span>
                <span className="font-mono font-bold text-accent-strong">
                  {formatIDR(selectedGroup.aggregate.ppnAmount)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-line">
                <span className="text-ink font-bold">
                  Total Kontrak Penagihan:
                </span>
                <span className="font-mono font-black text-ink">
                  {formatIDR(selectedGroup.aggregate.contractValue)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nomor Invoice Resmi *
                </label>
                <Input unstyled
                  type="text"
                  required
                  value={invoiceNumberInput}
                  onChange={(e) => {
                    setInvoiceNumberCustomized(true);
                    setInvoiceNumberInput(e.target.value);
                  }}
                  placeholder="Contoh: 101/DEMO/XI/2026"
                  className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-accent focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tanggal Invoice *
                </label>
                <Input unstyled
                  type="date"
                  required
                  value={invoiceDateInput}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setInvoiceDateInput(nextDate);
                    if (!invoiceNumberCustomized && selectedGroup && nextDate) {
                      setInvoiceNumberInput(
                        buildSuggestedInvoiceNumber(selectedGroup, nextDate)
                      );
                    }
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-accent focus:outline-hidden"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nomor Faktur Pajak Coretax
                </label>
                <Input unstyled
                  type="text"
                  value={taxInvoiceNumberInput}
                  onChange={(e) => setTaxInvoiceNumberInput(e.target.value)}
                  placeholder="Contoh: 04002600000000001"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-accent focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tanggal Faktur Pajak Coretax
                </label>
                <Input unstyled
                  type="date"
                  value={taxInvoiceDateInput}
                  onChange={(e) => setTaxInvoiceDateInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-accent focus:outline-hidden"
                />
              </div>
            </div>

            {/* File Uploads (Physical /api/upload + Drag & Drop + Ctrl+V Paste) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <AttachmentDropzone
                label="PDF / Gambar Invoice (Kosong = Auto-Generate PDF)"
                category="INVOICE"
                valueUrl={invoiceFileUrl}
                valueName={invoiceFileName}
                onChange={(url, name) => {
                  setInvoiceFileUrl(url);
                  setInvoiceFileName(name);
                }}
                onError={setModalError}
                compact
              />

              <AttachmentDropzone
                label="PDF / Gambar Faktur Pajak Coretax"
                category="FAKTUR_PAJAK"
                valueUrl={taxInvoiceFileUrl}
                valueName={taxInvoiceFileName}
                onChange={(url, name) => {
                  setTaxInvoiceFileUrl(url);
                  setTaxInvoiceFileName(name);
                }}
                onError={setModalError}
                compact
                listenWindowPaste
              />
            </div>

            {selectedGroup.isLegacyInvoice ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed flex items-start gap-2">
                <FileCheck2 className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  <strong>Mode Legacy Cut-Off:</strong> PO ini bertanda
                  pra-cutoff. Sistem hanya menyimpan arsip nomor dan berkas
                  invoice tanpa membuat jurnal estafet 1115/1114 atau beban PPN
                  ganda.
                </span>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-accent-soft/70 border border-accent/30 text-[11px] text-blue-900 leading-relaxed flex items-start gap-2">
                <FileCheck2 className="w-4 h-4 shrink-0 mt-0.5 text-accent-strong" />
                <span>
                  <strong>Otomatisasi Akuntansi:</strong> Menyimpan invoice ini
                  akan memindahkan saldo modal terbuka dari Piutang Barang
                  (1114) ke Piutang Invoice (1115) dan mengakui Beban PPN
                  (5180 ke 2400) secara idempoten.
                </span>
              </div>
            )}
          </form>
        </ModalShell>
      )}
    </div>
  );
}
