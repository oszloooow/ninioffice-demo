"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Package,
  Plus,
  ReceiptText,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import BastSjGeneratorPanel, {
  type GeneratorPoOption,
  type GeneratorProjectOption,
} from "@/components/documents/BastSjGeneratorPanel";
import ShippingLabelGeneratorPanel from "@/components/documents/ShippingLabelGeneratorPanel";
import {
  downloadShippingLabelPdf,
  type ShippingLabelCard,
  type ShippingLabelSettings,
} from "@/lib/pdf/shipping-label-pdf";
import FakturKwitansiPreview from "@/components/documents/FakturKwitansiPreview";
import QuotationPreview from "@/components/documents/QuotationPreview";
import SignatureStampControl from "@/components/documents/SignatureStampControl";
import { useUser } from "@/components/providers/UserProvider";
import ConfirmModal from "@/components/ui/ConfirmModal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import {
  calculatePoTax,
  formatDocumentIDR,
  roundPrecision,
} from "@/lib/accounting-math";
import { downloadExcelWorkbook } from "@/lib/export-excel";
import {
  DEFAULT_INVOICE_FORMAT,
  formatInvoiceNumber,
  getNextInvoiceSequence,
} from "@/lib/invoice-number";
import { terbilangRupiah } from "@/lib/number-to-words";
import {
  downloadBastSjPdf,
  type BastSjDocumentData,
} from "@/lib/pdf/bast-sj-pdf";
import {
  downloadFakturKwitansiPdf,
  formatDateIndo,
  type FakturItemRow,
  type FakturKwitansiDocumentData,
} from "@/lib/pdf/faktur-pdf";
import {
  calculateQuotationTotals,
  downloadQuotationPdf,
  formatQuotationNumber,
  getNextQuotationSequence,
  type QuotationDocumentData,
  type QuotationItemRow,
  type QuotationPpnMode,
} from "@/lib/pdf/quotation-pdf";
import type { CompanyProfileDTO } from "@/services/admin/company-service";
import type { GeneratedDocumentDTO } from "@/services/documents/generated-doc-service";

export interface DocumentGeneratorViewProps {
  company: CompanyProfileDTO;
  initialDocuments: GeneratedDocumentDTO[];
  purchaseOrders: GeneratorPoOption[];
  projects: GeneratorProjectOption[];
}

export default function DocumentGeneratorView({
  company,
  initialDocuments,
  purchaseOrders,
  projects,
}: DocumentGeneratorViewProps) {
  const { hasPermission } = useUser();
  const canCreate = hasPermission("document_generator.create");
  const canDelete = hasPermission("document_generator.delete");

  const useSbiTemplate = company.featureFlags.enableBastSbiTemplate !== false;

  const [savedDocuments, setSavedDocuments] =
    useState<GeneratedDocumentDTO[]>(initialDocuments);
  const [activeTab, setActiveTab] = useState<
    "QUOTATION" | "FAKTUR_KWITANSI" | "BAST_SJ" | "SHIPPING_LABEL" | "HISTORY"
  >("QUOTATION");
  const [viewMode, setViewMode] = useState<"SPLIT" | "EDITOR" | "PREVIEW">(
    "SPLIT"
  );
  const [loadedBastSjDoc, setLoadedBastSjDoc] =
    useState<GeneratedDocumentDTO | null>(null);
  const [loadedShippingLabelDoc, setLoadedShippingLabelDoc] =
    useState<GeneratedDocumentDTO | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GeneratedDocumentDTO | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const ptKopHeader =
    company.letterheadHeaderUrl || "/templates/demo-kop-header.svg";
  const ptKopFooter =
    company.letterheadFooterUrl || "/templates/demo-kop-footer.svg";
  const todayIso = new Date().toISOString().split("T")[0];

  const companyCode = useMemo(() => {
    const raw = company.name || "DEMO";
    const match = raw.match(/DEMO/i);
    if (match) return match[0].toUpperCase();
    const cleaned = raw
      .replace(/^(PT\.?|CV\.?|UD\.?)\s+/i, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (cleaned.length >= 2) {
      return cleaned
        .slice(0, 3)
        .map((w) => w[0])
        .join("")
        .toUpperCase();
    }
    return "PT";
  }, [company.name]);

  const upsertLocalHistory = (doc: GeneratedDocumentDTO) => {
    setSavedDocuments((prev) => {
      const idx = prev.findIndex((item) => item.id === doc.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = doc;
        return next;
      }
      return [doc, ...prev];
    });
  };

  // ==========================================
  // TAB 1: QUOTATION STATE
  // ==========================================
  const defaultQuotationSeq = useMemo(() => {
    const fromSaved = savedDocuments
      .filter((d) => d.docType === "QUOTATION")
      .map((d) => d.docNumber);
    return getNextQuotationSequence(fromSaved);
  }, [savedDocuments]);

  const [qDocId, setQDocId] = useState<string | null>(null);
  const [qNumber, setQNumber] = useState<string>(() =>
    formatQuotationNumber({
      seq: defaultQuotationSeq,
      companyCode,
      date: new Date(),
      yearFormat: "4DIGIT",
    })
  );
  const [qDate, setQDate] = useState<string>(todayIso);
  const [qClientName, setQClientName] = useState<string>(
    useSbiTemplate ? "PT. SOLUSI BANGUN INDONESIA" : ""
  );
  const [qClientPic, setQClientPic] = useState<string>(
    useSbiTemplate ? "Up. Procurement SBI" : ""
  );
  const [qClientCity, setQClientCity] = useState<string>("Di Tempat");
  const [qGreeting, setQGreeting] = useState<string>("Dengan Hormat,");
  const [qOpeningText, setQOpeningText] = useState<string>(
    "Berikut kami sampaikan penawaran harga untuk pekerjaan/kebutuhan yang diminta sebagai berikut :"
  );
  const [qPpnMode, setQPpnMode] = useState<QuotationPpnMode>("NONE");
  const [qClosingText, setQClosingText] = useState<string>(
    "Demikian penawaran dari kami, atas kerjasamanya kami ucapkan terimakasih."
  );
  const [qDirectorName, setQDirectorName] = useState<string>(
    company.directorName || "Direktur Demo"
  );
  const [qDirectorTitle, setQDirectorTitle] = useState<string>(
    company.directorTitle || "Direktur"
  );
  const [qShowStampAndSig, setQShowStampAndSig] = useState<boolean>(true);
  const [qStampUrl, setQStampUrl] = useState<string>(
    company.stampUrl ?? "/templates/demo-stamp.svg"
  );
  const [qSignatureUrl, setQSignatureUrl] = useState<string>(
    company.directorSignatureUrl ?? "/templates/demo-ttd.svg"
  );

  const [qItems, setQItems] = useState<QuotationItemRow[]>([
    {
      no: 1,
      partName: "",
      typeBrand: "",
      qty: 1,
      unit: "ea",
      price: 0,
      total: 0,
      notes: "",
    },
  ]);

  const qSubtotal = useMemo(
    () =>
      roundPrecision(
        qItems.reduce((acc, it) => acc + (Number(it.total) || 0), 0)
      ),
    [qItems]
  );

  const qTotals = useMemo(
    () => calculateQuotationTotals(qSubtotal, qPpnMode),
    [qSubtotal, qPpnMode]
  );

  const quotationDocData: QuotationDocumentData = useMemo(
    () => ({
      quotationNumber: qNumber,
      dateFormatted: formatDateIndo(qDate, company.city || "Cilacap"),
      clientName: qClientName,
      clientPic: qClientPic,
      clientAddressCity: qClientCity,
      openingGreeting: qGreeting,
      openingText: qOpeningText,
      items: qItems,
      subtotal: qTotals.subtotal,
      ppnMode: qPpnMode,
      dpp: qTotals.dpp,
      ppn: qTotals.ppn,
      total: qTotals.total,
      closingText: qClosingText,
      companyName: company.name || "PT DEMO NINIWORKS",
      directorName: qDirectorName,
      directorTitle: qDirectorTitle,
      headerUrl: ptKopHeader,
      footerUrl: ptKopFooter,
      stampUrl: qStampUrl,
      signatureUrl: qSignatureUrl,
      showStampAndSignature: qShowStampAndSig,
    }),
    [
      qNumber,
      qDate,
      qClientName,
      qClientPic,
      qClientCity,
      qGreeting,
      qOpeningText,
      qItems,
      qTotals,
      qPpnMode,
      qClosingText,
      company,
      qDirectorName,
      qDirectorTitle,
      ptKopHeader,
      ptKopFooter,
      qStampUrl,
      qSignatureUrl,
      qShowStampAndSig,
    ]
  );

  const handleAddQItem = () => {
    setQItems((prev) => [
      ...prev,
      {
        no: prev.length + 1,
        partName: "",
        typeBrand: "",
        qty: 1,
        unit: "ea",
        price: 0,
        total: 0,
        notes: "",
      },
    ]);
  };

  const handleUpdateQItem = (
    index: number,
    field: keyof QuotationItemRow,
    value: string | number
  ) => {
    setQItems((prev) => {
      const updated = [...prev];
      const target = { ...updated[index], [field]: value };
      if (field === "qty" || field === "price") {
        const q = Number(field === "qty" ? value : target.qty) || 0;
        const p = Number(field === "price" ? value : target.price) || 0;
        target.total = roundPrecision(q * p);
      }
      updated[index] = target;
      return updated;
    });
  };

  const handleDeleteQItem = (index: number) => {
    setQItems((prev) =>
      prev.filter((_, i) => i !== index).map((it, i) => ({ ...it, no: i + 1 }))
    );
  };

  const handleDuplicateQItem = (index: number) => {
    setQItems((prev) => {
      const duplicated = { ...prev[index], no: prev.length + 1 };
      return [...prev, duplicated].map((it, i) => ({ ...it, no: i + 1 }));
    });
  };

  const handleResetQForm = () => {
    setQDocId(null);
    setQNumber(
      formatQuotationNumber({
        seq: defaultQuotationSeq,
        companyCode,
        date: new Date(),
        yearFormat: "4DIGIT",
      })
    );
    setQDate(todayIso);
    setQClientName(useSbiTemplate ? "PT. SOLUSI BANGUN INDONESIA" : "");
    setQClientPic(useSbiTemplate ? "Up. Procurement SBI" : "");
    setQClientCity("Di Tempat");
    setQGreeting("Dengan Hormat,");
    setQOpeningText(
      "Berikut kami sampaikan penawaran harga untuk pekerjaan/kebutuhan yang diminta sebagai berikut :"
    );
    setQPpnMode("NONE");
    setQItems([
      {
        no: 1,
        partName: "",
        typeBrand: "",
        qty: 1,
        unit: "ea",
        price: 0,
        total: 0,
        notes: "",
      },
    ]);
  };

  // ==========================================
  // TAB 2: FAKTUR & KWITANSI STATE
  // ==========================================
  const defaultInvoiceSeq = useMemo(() => {
    const extraNums = savedDocuments
      .filter((d) => d.docType === "FAKTUR_KWITANSI")
      .map((d) => d.docNumber);
    return getNextInvoiceSequence(projects, [], extraNums);
  }, [projects, savedDocuments]);

  const [fDocId, setFDocId] = useState<string | null>(null);
  const [fNumber, setFNumber] = useState<string>(() =>
    formatInvoiceNumber(
      company.invoiceNumberFormat || DEFAULT_INVOICE_FORMAT,
      {
        seq: defaultInvoiceSeq,
        ptCode: companyCode,
        clientCode: useSbiTemplate ? "SBI" : "CLI",
        date: new Date(),
      }
    )
  );
  const [fDate, setFDate] = useState<string>(todayIso);
  const [fPoNumber, setFPoNumber] = useState<string>("-");
  const [fVendorNumber, setFVendorNumber] = useState<string>(
    company.vendorNumber || "5110187"
  );
  const [fClientName, setFClientName] = useState<string>(
    useSbiTemplate ? "PT. SOLUSI BANGUN INDONESIA" : ""
  );
  const [fClientCity, setFClientCity] = useState<string>(
    company.city || "Cilacap"
  );
  const [fPaymentNote, setFPaymentNote] = useState<string>(
    "Pembayaran untuk pengadaan barang sesuai rincian faktur"
  );
  const [fDirectorName, setFDirectorName] = useState<string>(
    company.directorName || "Direktur Demo"
  );
  const [fShowStampAndSig, setFShowStampAndSig] = useState<boolean>(true);
  const [fStampUrl, setFStampUrl] = useState<string>(
    company.stampUrl ?? "/templates/demo-stamp.svg"
  );
  const [fSignatureUrl, setFSignatureUrl] = useState<string>(
    company.directorSignatureUrl ?? "/templates/demo-ttd.svg"
  );
  const [fBankName, setFBankName] = useState<string>(
    company.bankName || "Bank Mandiri"
  );
  const [fBankAccountNumber, setFBankAccountNumber] = useState<string>(
    company.bankAccountNumber || ""
  );
  const [fBankAccountHolder, setFBankAccountHolder] = useState<string>(
    company.bankAccountHolder || company.name || ""
  );
  const [fHasPpn, setFHasPpn] = useState<boolean>(false);

  const [fItems, setFItems] = useState<FakturItemRow[]>([
    {
      no: 1,
      name: "",
      qty: 1,
      unit: "EA",
      price: 0,
      total: 0,
    },
  ]);

  const fSubtotal = useMemo(
    () =>
      roundPrecision(
        fItems.reduce((acc, it) => acc + (Number(it.total) || 0), 0)
      ),
    [fItems]
  );

  const fTax = useMemo(
    () => calculatePoTax(fSubtotal, fHasPpn),
    [fSubtotal, fHasPpn]
  );

  const fTerbilang = useMemo(
    () => terbilangRupiah(fTax.contractValue),
    [fTax.contractValue]
  );

  const fakturDocData: FakturKwitansiDocumentData = useMemo(
    () => ({
      invoiceNumber: fNumber,
      poNumber: fPoNumber,
      vendorNumber: fVendorNumber,
      clientName: fClientName,
      clientAddressCity: fClientCity,
      dateFormatted: formatDateIndo(fDate, company.city || "Cilacap"),
      terbilang: fTerbilang,
      paymentNote: fPaymentNote,
      directorName: fDirectorName,
      bankName: fBankName,
      bankAccountNumber: fBankAccountNumber,
      bankAccountHolder: fBankAccountHolder,
      items: fItems,
      subtotal: fSubtotal,
      dpp: fTax.dpp,
      ppn: fTax.ppn,
      total: fTax.contractValue,
      headerUrl: ptKopHeader,
      footerUrl: ptKopFooter,
      stampUrl: fStampUrl,
      signatureUrl: fSignatureUrl,
      showStampAndSignature: fShowStampAndSig,
    }),
    [
      fNumber,
      fPoNumber,
      fVendorNumber,
      fClientName,
      fClientCity,
      fDate,
      fTerbilang,
      fPaymentNote,
      fDirectorName,
      fBankName,
      fBankAccountNumber,
      fBankAccountHolder,
      fItems,
      fSubtotal,
      fTax,
      company.city,
      ptKopHeader,
      ptKopFooter,
      fStampUrl,
      fSignatureUrl,
      fShowStampAndSig,
    ]
  );

  const handleAddFItem = () => {
    setFItems((prev) => [
      ...prev,
      { no: prev.length + 1, name: "", qty: 1, unit: "EA", price: 0, total: 0 },
    ]);
  };

  const handleUpdateFItem = (
    index: number,
    field: keyof FakturItemRow,
    value: string | number
  ) => {
    setFItems((prev) => {
      const updated = [...prev];
      const target = { ...updated[index], [field]: value };
      if (field === "qty" || field === "price") {
        const q = Number(field === "qty" ? value : target.qty) || 0;
        const p = Number(field === "price" ? value : target.price) || 0;
        target.total = roundPrecision(q * p);
      }
      updated[index] = target;
      return updated;
    });
  };

  const handleDeleteFItem = (index: number) => {
    setFItems((prev) =>
      prev.filter((_, i) => i !== index).map((it, i) => ({ ...it, no: i + 1 }))
    );
  };

  const handleCopyFromQuotation = () => {
    setFPoNumber(qNumber || "-");
    setFClientName(qClientName || "");
    setFClientCity(qClientCity || company.city || "Cilacap");
    setFDate(qDate || todayIso);
    setFHasPpn(qPpnMode !== "NONE");
    setFPaymentNote(`Pembayaran sesuai Surat Penawaran No. ${qNumber}`);

    const mappedItems: FakturItemRow[] = qItems
      .filter((it) => it.partName || it.price > 0)
      .map((it, idx) => ({
        no: idx + 1,
        name:
          [it.partName, it.typeBrand].filter(Boolean).join(" - ") ||
          "Item Pekerjaan",
        qty: it.qty || 1,
        unit: it.unit || "EA",
        price: it.price || 0,
        total: it.total || 0,
      }));

    if (mappedItems.length > 0) {
      setFItems(mappedItems);
    }

    setActiveTab("FAKTUR_KWITANSI");
    setSaveSuccessMsg(
      `Konten dari Surat Penawaran ${qNumber} berhasil disalin ke Faktur & Kwitansi.`
    );
  };

  // ==========================================
  // SAVE TO REST API
  // ==========================================
  const handleSaveQuotation = async () => {
    if (!canCreate) return;
    setIsSaving(true);
    setPageError(null);
    setSaveSuccessMsg(null);
    try {
      const firstPartName = qItems[0]?.partName || "Penawaran Harga";
      const title = `${firstPartName} (${qItems.length} baris)`;

      const body = {
        id: qDocId || undefined,
        docType: "QUOTATION" as const,
        docNumber: qNumber.trim(),
        title,
        clientName: qClientName.trim(),
        date: qDate,
        hasPpn: qPpnMode !== "NONE",
        subtotal: qTotals.subtotal,
        payload: {
          qNumber,
          qDate,
          qClientName,
          qClientPic,
          qClientCity,
          qGreeting,
          qOpeningText,
          qPpnMode,
          qClosingText,
          qDirectorName,
          qDirectorTitle,
          qShowStampAndSig,
          qStampUrl,
          qSignatureUrl,
          qItems,
          docData: quotationDocData,
        },
      };

      const url = qDocId
        ? `/api/generated-documents/${encodeURIComponent(qDocId)}`
        : "/api/generated-documents";
      const res = await fetch(url, {
        method: qDocId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menyimpan Surat Penawaran.");
      }

      const saved = json.document as GeneratedDocumentDTO;
      setQDocId(saved.id);
      upsertLocalHistory(saved);
      setSaveSuccessMsg(
        `Surat Penawaran ${saved.docNumber} berhasil disimpan.`
      );
    } catch (err: unknown) {
      setPageError(
        err instanceof Error ? err.message : "Gagal menyimpan Surat Penawaran."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveFakturKwitansi = async () => {
    if (!canCreate) return;
    setIsSaving(true);
    setPageError(null);
    setSaveSuccessMsg(null);
    try {
      const firstItemName = fItems[0]?.name || "Pengadaan Barang";
      const title = `${firstItemName} (${fItems.length} baris)`;

      const body = {
        id: fDocId || undefined,
        docType: "FAKTUR_KWITANSI" as const,
        docNumber: fNumber.trim(),
        title,
        clientName: fClientName.trim(),
        date: fDate,
        hasPpn: fHasPpn,
        subtotal: fSubtotal,
        payload: {
          fNumber,
          fDate,
          fPoNumber,
          fVendorNumber,
          fClientName,
          fClientCity,
          fPaymentNote,
          fDirectorName,
          fBankName,
          fBankAccountNumber,
          fBankAccountHolder,
          fHasPpn,
          fShowStampAndSig,
          fStampUrl,
          fSignatureUrl,
          fItems,
          docData: fakturDocData,
        },
      };

      const url = fDocId
        ? `/api/generated-documents/${encodeURIComponent(fDocId)}`
        : "/api/generated-documents";
      const res = await fetch(url, {
        method: fDocId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menyimpan Faktur & Kwitansi.");
      }

      const saved = json.document as GeneratedDocumentDTO;
      setFDocId(saved.id);
      upsertLocalHistory(saved);
      setSaveSuccessMsg(
        `Faktur & Kwitansi ${saved.docNumber} berhasil disimpan.`
      );
    } catch (err: unknown) {
      setPageError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan Faktur & Kwitansi."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadQuotation = async () => {
    setIsGeneratingPdf(true);
    setPageError(null);
    try {
      await downloadQuotationPdf(quotationDocData);
      if (canCreate) {
        await handleSaveQuotation();
      }
    } catch (err: unknown) {
      setPageError(
        err instanceof Error ? err.message : "Gagal membuat PDF penawaran."
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadFakturKwitansi = async () => {
    setIsGeneratingPdf(true);
    setPageError(null);
    try {
      await downloadFakturKwitansiPdf(fakturDocData);
      if (canCreate) {
        await handleSaveFakturKwitansi();
      }
    } catch (err: unknown) {
      setPageError(
        err instanceof Error
          ? err.message
          : "Gagal membuat PDF Faktur & Kwitansi."
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // ==========================================
  // TAB 4: HISTORY & EXCEL EXPORT
  // ==========================================
  const [searchFilter, setSearchFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<
    "ALL" | "QUOTATION" | "FAKTUR_KWITANSI" | "BAST_SJ" | "SHIPPING_LABEL"
  >("ALL");
  const [taxFilter, setTaxFilter] = useState<"ALL" | "PPN" | "NON_PPN">("ALL");

  const filteredSavedDocs = useMemo(() => {
    return savedDocuments.filter((d) => {
      if (typeFilter !== "ALL" && d.docType !== typeFilter) return false;
      if (taxFilter === "PPN" && !d.hasPpn) return false;
      if (taxFilter === "NON_PPN" && d.hasPpn) return false;
      if (searchFilter.trim()) {
        const q = searchFilter.toLowerCase();
        const matchNum = (d.docNumber || "").toLowerCase().includes(q);
        const matchClient = (d.clientName || "").toLowerCase().includes(q);
        const matchTitle = (d.title || "").toLowerCase().includes(q);
        if (!matchNum && !matchClient && !matchTitle) return false;
      }
      return true;
    });
  }, [savedDocuments, typeFilter, taxFilter, searchFilter]);

  const handleLoadDocToEditor = (doc: GeneratedDocumentDTO) => {
    const p = doc.payload || {};
    if (doc.docType === "QUOTATION") {
      setQDocId(doc.id);
      setQNumber(String(p.qNumber || doc.docNumber || ""));
      setQDate(String(p.qDate || doc.date || todayIso));
      setQClientName(String(p.qClientName || doc.clientName || ""));
      if (p.qClientPic !== undefined) setQClientPic(String(p.qClientPic || ""));
      if (typeof p.qClientCity === "string") setQClientCity(p.qClientCity);
      if (typeof p.qGreeting === "string") setQGreeting(p.qGreeting);
      if (typeof p.qOpeningText === "string") setQOpeningText(p.qOpeningText);
      if (
        p.qPpnMode === "NONE" ||
        p.qPpnMode === "INCLUDE_12" ||
        p.qPpnMode === "ADD_12"
      ) {
        setQPpnMode(p.qPpnMode);
      } else {
        setQPpnMode(doc.hasPpn ? "ADD_12" : "NONE");
      }
      if (typeof p.qClosingText === "string") setQClosingText(p.qClosingText);
      if (typeof p.qDirectorName === "string") {
        setQDirectorName(p.qDirectorName);
      }
      if (typeof p.qDirectorTitle === "string") {
        setQDirectorTitle(p.qDirectorTitle);
      }
      if (p.qShowStampAndSig !== undefined) {
        setQShowStampAndSig(Boolean(p.qShowStampAndSig));
      }
      if (typeof p.qStampUrl === "string") setQStampUrl(p.qStampUrl);
      if (typeof p.qSignatureUrl === "string") {
        setQSignatureUrl(p.qSignatureUrl);
      }
      if (Array.isArray(p.qItems) && p.qItems.length > 0) {
        setQItems(p.qItems as QuotationItemRow[]);
      }
      setActiveTab("QUOTATION");
      setViewMode("SPLIT");
    } else if (doc.docType === "FAKTUR_KWITANSI") {
      setFDocId(doc.id);
      setFNumber(String(p.fNumber || doc.docNumber || ""));
      setFDate(String(p.fDate || doc.date || todayIso));
      if (typeof p.fPoNumber === "string") setFPoNumber(p.fPoNumber);
      if (typeof p.fVendorNumber === "string") setFVendorNumber(p.fVendorNumber);
      setFClientName(String(p.fClientName || doc.clientName || ""));
      if (typeof p.fClientCity === "string") setFClientCity(p.fClientCity);
      if (typeof p.fPaymentNote === "string") setFPaymentNote(p.fPaymentNote);
      if (typeof p.fDirectorName === "string") {
        setFDirectorName(p.fDirectorName);
      }
      if (typeof p.fBankName === "string") setFBankName(p.fBankName);
      if (typeof p.fBankAccountNumber === "string") {
        setFBankAccountNumber(p.fBankAccountNumber);
      }
      if (typeof p.fBankAccountHolder === "string") {
        setFBankAccountHolder(p.fBankAccountHolder);
      }
      if (p.fShowStampAndSig !== undefined) {
        setFShowStampAndSig(Boolean(p.fShowStampAndSig));
      }
      if (typeof p.fStampUrl === "string") setFStampUrl(p.fStampUrl);
      if (typeof p.fSignatureUrl === "string") {
        setFSignatureUrl(p.fSignatureUrl);
      }
      setFHasPpn(doc.hasPpn);
      if (Array.isArray(p.fItems) && p.fItems.length > 0) {
        setFItems(p.fItems as FakturItemRow[]);
      }
      setActiveTab("FAKTUR_KWITANSI");
      setViewMode("SPLIT");
    } else if (doc.docType === "BAST_SJ") {
      setLoadedBastSjDoc(doc);
      setActiveTab("BAST_SJ");
      setViewMode("SPLIT");
    } else if (doc.docType === "SHIPPING_LABEL") {
      setLoadedShippingLabelDoc(doc);
      setActiveTab("SHIPPING_LABEL");
      setViewMode("SPLIT");
    }
  };

  const handleInstantDownload = async (doc: GeneratedDocumentDTO) => {
    setIsGeneratingPdf(true);
    setPageError(null);
    try {
      const p = doc.payload || {};
      if (doc.docType === "QUOTATION") {
        const docData = (p.docData as QuotationDocumentData | undefined) ?? {
          quotationNumber: doc.docNumber,
          dateFormatted: formatDateIndo(doc.date, company.city || "Cilacap"),
          clientName: doc.clientName || "-",
          clientAddressCity: String(p.qClientCity || "Di Tempat"),
          clientPic: typeof p.qClientPic === "string" ? p.qClientPic : undefined,
          openingGreeting: String(p.qGreeting || "Dengan Hormat,"),
          openingText: String(
            p.qOpeningText || "Berikut penawaran harga sebagai berikut :"
          ),
          items: Array.isArray(p.qItems) ? (p.qItems as QuotationItemRow[]) : [],
          subtotal: doc.subtotal,
          ppnMode: doc.hasPpn ? "ADD_12" : "NONE",
          dpp: doc.dppAmount,
          ppn: doc.ppnAmount,
          total: doc.totalAmount,
          closingText: String(
            p.qClosingText || "Demikian penawaran dari kami, terimakasih."
          ),
          companyName: company.name || "PT DEMO NINIWORKS",
          directorName: String(
            p.qDirectorName || company.directorName || "Direktur Demo"
          ),
          directorTitle: String(
            p.qDirectorTitle || company.directorTitle || "Direktur"
          ),
          headerUrl: ptKopHeader,
          footerUrl: ptKopFooter,
        };
        await downloadQuotationPdf(docData);
      } else if (doc.docType === "FAKTUR_KWITANSI") {
        const docData = (p.docData as FakturKwitansiDocumentData | undefined) ?? {
          invoiceNumber: doc.docNumber,
          poNumber: String(p.fPoNumber || "-"),
          vendorNumber: String(p.fVendorNumber || company.vendorNumber || ""),
          clientName: doc.clientName || "-",
          clientAddressCity: String(p.fClientCity || company.city || "Cilacap"),
          dateFormatted: formatDateIndo(doc.date, company.city || "Cilacap"),
          terbilang: terbilangRupiah(doc.totalAmount),
          paymentNote: String(p.fPaymentNote || "Pembayaran barang"),
          directorName: String(
            p.fDirectorName || company.directorName || "Direktur Demo"
          ),
          bankName: String(p.fBankName || company.bankName || "Bank Mandiri"),
          bankAccountNumber: String(
            p.fBankAccountNumber || company.bankAccountNumber || ""
          ),
          bankAccountHolder: String(
            p.fBankAccountHolder || company.bankAccountHolder || company.name
          ),
          items: Array.isArray(p.fItems) ? (p.fItems as FakturItemRow[]) : [],
          subtotal: doc.subtotal,
          dpp: doc.dppAmount,
          ppn: doc.ppnAmount,
          total: doc.totalAmount,
          headerUrl: ptKopHeader,
          footerUrl: ptKopFooter,
        };
        await downloadFakturKwitansiPdf(docData);
      } else if (doc.docType === "BAST_SJ" && p.docData) {
        await downloadBastSjPdf(
          p.docData as BastSjDocumentData,
          "COMBINED"
        );
      } else if (
        doc.docType === "SHIPPING_LABEL" &&
        Array.isArray(p.labels) &&
        p.settings
      ) {
        downloadShippingLabelPdf(
          p.labels as ShippingLabelCard[],
          p.settings as ShippingLabelSettings
        );
      }
    } catch (err: unknown) {
      setPageError(
        err instanceof Error ? err.message : "Gagal mengunduh PDF dari riwayat."
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setPageError(null);
    try {
      const res = await fetch(
        `/api/generated-documents/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menghapus dokumen.");
      }
      setSavedDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setSaveSuccessMsg("Dokumen berhasil dihapus dari riwayat.");
    } catch (err: unknown) {
      setPageError(
        err instanceof Error ? err.message : "Gagal menghapus dokumen."
      );
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleExportHistoryExcel = async () => {
    setPageError(null);
    try {
      await downloadExcelWorkbook(`Rekap_Dokumen_${todayIso}.xlsx`, {
        sheetName: "Dokumen Generator",
        title: `Rekap Dokumen Generator - ${company.name}`,
        headers: [
          "No",
          "Jenis",
          "Nomor Dokumen",
          "Tanggal",
          "Klien",
          "Judul",
          "PPN",
          "Subtotal",
          "DPP",
          "PPN Amount",
          "Total",
        ],
        rows: filteredSavedDocs.map((d, idx) => [
          idx + 1,
          d.docType,
          d.docNumber,
          d.date || "-",
          d.clientName || "-",
          d.title || "-",
          d.hasPpn ? "PPN" : "Non-PPN",
          d.subtotal,
          d.dppAmount,
          d.ppnAmount,
          d.totalAmount,
        ]),
      });
    } catch (err: unknown) {
      setPageError(
        err instanceof Error ? err.message : "Gagal mengekspor Excel."
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-line dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold text-ink dark:text-white tracking-tight">
              Generator Dokumen Bisnis &amp; Ekspor PDF/Excel
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Buat Surat Penawaran, Faktur &amp; Kwitansi (PPN 2-Tahap Coretax),
              serta{" "}
              {useSbiTemplate
                ? "BAST SBI & Surat Jalan"
                : "BAST / Berita Acara Serah Terima & Surat Jalan"}{" "}
              dengan pratinjau 1:1.
            </p>
          </div>

          {activeTab !== "HISTORY" && (
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl self-start">
              {(["SPLIT", "EDITOR", "PREVIEW"] as const).map((mode) => (
                <Button variant="unstyled"
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1 ${
                    viewMode === mode
                      ? "bg-white text-accent-strong shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {mode === "EDITOR" && <Edit3 className="w-3.5 h-3.5" />}
                  {mode === "PREVIEW" && <Eye className="w-3.5 h-3.5" />}
                  <span>
                    {mode === "SPLIT"
                      ? "Split"
                      : mode === "EDITOR"
                        ? "Editor"
                        : "Pratinjau"}
                  </span>
                </Button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveTab("QUOTATION")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "QUOTATION"
                ? "bg-accent-strong text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Surat Penawaran</span>
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveTab("FAKTUR_KWITANSI")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "FAKTUR_KWITANSI"
                ? "bg-accent-strong text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5" />
            <span>Faktur &amp; Kwitansi</span>
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveTab("BAST_SJ")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "BAST_SJ"
                ? "bg-accent-strong text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>
              {useSbiTemplate ? "BAST SBI & Surat Jalan" : "BAST & Surat Jalan"}
            </span>
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveTab("SHIPPING_LABEL")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "SHIPPING_LABEL"
                ? "bg-accent-strong text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Label Paket</span>
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveTab("HISTORY")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "HISTORY"
                ? "bg-accent-strong text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Riwayat Dokumen ({savedDocuments.length})</span>
          </Button>
        </div>
      </div>

      {pageError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      )}

      {saveSuccessMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* TAB 1: QUOTATION */}
      {activeTab === "QUOTATION" && (
        <div
          className={`grid gap-6 ${viewMode === "SPLIT" ? "lg:grid-cols-12" : "grid-cols-1"}`}
        >
          {(viewMode === "SPLIT" || viewMode === "EDITOR") && (
            <div
              className={`${viewMode === "SPLIT" ? "lg:col-span-6 min-w-0" : "w-full min-w-0"} space-y-4`}
            >
              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-line space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-sm font-bold text-ink">
                    Detail Surat Penawaran (Quotation)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button variant="unstyled"
                      type="button"
                      onClick={handleCopyFromQuotation}
                      className="text-xs font-bold text-accent-strong hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Salin ke Faktur</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                    <Button variant="unstyled"
                      type="button"
                      onClick={handleResetQForm}
                      className="text-xs text-ink-muted hover:text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Nomor Penawaran
                    </label>
                    <Input unstyled
                      type="text"
                      value={qNumber}
                      onChange={(e) => setQNumber(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Tanggal
                    </label>
                    <Input unstyled
                      type="date"
                      value={qDate}
                      onChange={(e) => setQDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Nama Klien
                    </label>
                    <Input unstyled
                      type="text"
                      value={qClientName}
                      onChange={(e) => setQClientName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      PIC / Up.
                    </label>
                    <Input unstyled
                      type="text"
                      value={qClientPic}
                      onChange={(e) => setQClientPic(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Kota / Tujuan
                    </label>
                    <Input unstyled
                      type="text"
                      value={qClientCity}
                      onChange={(e) => setQClientCity(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Mode PPN (Coretax 2-Tahap)
                    </label>
                    <select
                      value={qPpnMode}
                      onChange={(e) =>
                        setQPpnMode(e.target.value as QuotationPpnMode)
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line bg-white"
                    >
                      <option value="NONE">Non-PPN</option>
                      <option value="ADD_12">Tambah PPN 12% (DPP 11/12)</option>
                      <option value="INCLUDE_12">
                        Sudah Termasuk PPN 12%
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Teks Pembuka
                  </label>
                  <textarea
                    rows={2}
                    value={qOpeningText}
                    onChange={(e) => setQOpeningText(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                  />
                </div>

                <SignatureStampControl
                  show={qShowStampAndSig}
                  onToggleShow={setQShowStampAndSig}
                  slots={[
                    {
                      key: "qStamp",
                      label: "Stempel Perusahaan",
                      url: qStampUrl,
                      onChange: setQStampUrl,
                      defaultUrl: company.stampUrl ?? "/templates/demo-stamp.svg",
                    },
                    {
                      key: "qSig",
                      label: "Tanda Tangan Direktur",
                      url: qSignatureUrl,
                      onChange: setQSignatureUrl,
                      defaultUrl:
                        company.directorSignatureUrl ??
                        "/templates/demo-ttd.svg",
                    },
                  ]}
                />
              </div>

              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-line space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    Daftar Item Penawaran ({qItems.length} baris)
                  </span>
                  <Button variant="unstyled"
                    type="button"
                    onClick={handleAddQItem}
                    className="inline-flex items-center gap-1 text-xs font-bold text-accent-strong bg-accent-soft hover:bg-blue-100 px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Item</span>
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {qItems.map((it, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl border border-line bg-canvas/60 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-ink-muted">
                          Baris #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => handleDuplicateQItem(idx)}
                            className="text-ink-muted hover:text-ink p-1 cursor-pointer"
                            title="Duplikat baris"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </Button>
                          {qItems.length > 1 && (
                            <Button variant="unstyled"
                              type="button"
                              onClick={() => handleDeleteQItem(idx)}
                              className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <Input unstyled
                          type="text"
                          value={it.partName}
                          onChange={(e) =>
                            handleUpdateQItem(idx, "partName", e.target.value)
                          }
                          placeholder="Nama Part / Barang"
                          className="sm:col-span-6 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white"
                        />
                        <Input unstyled
                          type="text"
                          value={it.typeBrand}
                          onChange={(e) =>
                            handleUpdateQItem(idx, "typeBrand", e.target.value)
                          }
                          placeholder="Merk & Tipe"
                          className="sm:col-span-6 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white"
                        />
                        <Input unstyled
                          type="number"
                          min={0}
                          step="any"
                          value={it.qty}
                          onChange={(e) =>
                            handleUpdateQItem(
                              idx,
                              "qty",
                              Number(e.target.value)
                            )
                          }
                          className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white font-mono"
                        />
                        <Input unstyled
                          type="text"
                          value={it.unit}
                          onChange={(e) =>
                            handleUpdateQItem(idx, "unit", e.target.value)
                          }
                          placeholder="Unit"
                          className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white"
                        />
                        <div className="sm:col-span-4">
                          <CurrencyInput
                            value={it.price}
                            onChange={(val) =>
                              handleUpdateQItem(idx, "price", val)
                            }
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white font-mono"
                          />
                        </div>
                        <Input unstyled
                          type="text"
                          value={it.notes || ""}
                          onChange={(e) =>
                            handleUpdateQItem(idx, "notes", e.target.value)
                          }
                          placeholder="Keterangan"
                          className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-line space-y-1 text-xs">
                  <div className="flex justify-between text-ink-muted">
                    <span>Subtotal</span>
                    <span className="font-mono">
                      {formatDocumentIDR(qTotals.subtotal)}
                    </span>
                  </div>
                  {qPpnMode !== "NONE" && (
                    <>
                      <div className="flex justify-between text-ink-muted">
                        <span>DPP (11/12)</span>
                        <span className="font-mono">
                          {formatDocumentIDR(qTotals.dpp)}
                        </span>
                      </div>
                      <div className="flex justify-between text-ink-muted">
                        <span>PPN 12%</span>
                        <span className="font-mono">
                          {formatDocumentIDR(qTotals.ppn)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between font-bold text-sm text-ink pt-1">
                    <span>Total Penawaran</span>
                    <span className="font-mono">
                      {formatDocumentIDR(qTotals.total)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {canCreate && (
                  <Button variant="unstyled"
                    type="button"
                    disabled={isSaving || isGeneratingPdf}
                    onClick={handleSaveQuotation}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-canvas text-ink text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Simpan Draft</span>
                  </Button>
                )}
                <Button variant="unstyled"
                  type="button"
                  disabled={isGeneratingPdf || isSaving}
                  onClick={handleDownloadQuotation}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Unduh PDF Surat Penawaran</span>
                </Button>
              </div>
            </div>
          )}

          {(viewMode === "SPLIT" || viewMode === "PREVIEW") && (
            <div
              className={`${viewMode === "SPLIT" ? "lg:col-span-6 min-w-0" : "w-full min-w-0"}`}
            >
              <QuotationPreview data={quotationDocData} />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FAKTUR & KWITANSI */}
      {activeTab === "FAKTUR_KWITANSI" && (
        <div
          className={`grid gap-6 ${viewMode === "SPLIT" ? "lg:grid-cols-12" : "grid-cols-1"}`}
        >
          {(viewMode === "SPLIT" || viewMode === "EDITOR") && (
            <div
              className={`${viewMode === "SPLIT" ? "lg:col-span-6 min-w-0" : "w-full min-w-0"} space-y-4`}
            >
              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-line space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <span className="text-sm font-bold text-ink">
                    Detail Faktur &amp; Kwitansi
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {fPoNumber.trim() && (
                      <Link
                        href={`/invoicing?poId=${encodeURIComponent(
                          purchaseOrders.find(
                            (p) =>
                              p.poNumber.trim().toLowerCase() ===
                              fPoNumber.trim().toLowerCase()
                          )?.id || fPoNumber.trim()
                        )}`}
                        className="px-2.5 py-1 rounded-lg bg-accent-soft hover:bg-indigo-100 text-accent-strong border border-accent/30 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <ReceiptText className="w-3 h-3" />
                        <span>Lanjut Terbitkan di Invoicing PO</span>
                      </Link>
                    )}
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fHasPpn}
                        onChange={(e) => setFHasPpn(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-accent-strong"
                      />
                      <span>Kenakan PPN 12% (DPP 11/12)</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Nomor Invoice / Kwitansi
                    </label>
                    <Input unstyled
                      type="text"
                      value={fNumber}
                      onChange={(e) => setFNumber(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Tanggal
                    </label>
                    <Input unstyled
                      type="date"
                      value={fDate}
                      onChange={(e) => setFDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Nomor PO
                    </label>
                    <Input unstyled
                      type="text"
                      value={fPoNumber}
                      onChange={(e) => setFPoNumber(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Nomor Vendor
                    </label>
                    <Input unstyled
                      type="text"
                      value={fVendorNumber}
                      onChange={(e) => setFVendorNumber(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Nama Klien
                    </label>
                    <Input unstyled
                      type="text"
                      value={fClientName}
                      onChange={(e) => setFClientName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Kota Klien
                    </label>
                    <Input unstyled
                      type="text"
                      value={fClientCity}
                      onChange={(e) => setFClientCity(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Bank Transfer
                    </label>
                    <Input unstyled
                      type="text"
                      value={fBankName}
                      onChange={(e) => setFBankName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-muted mb-1">
                      Nomor Rekening
                    </label>
                    <Input unstyled
                      type="text"
                      value={fBankAccountNumber}
                      onChange={(e) => setFBankAccountNumber(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Catatan Pembayaran
                  </label>
                  <Input unstyled
                    type="text"
                    value={fPaymentNote}
                    onChange={(e) => setFPaymentNote(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                  />
                </div>

                <SignatureStampControl
                  show={fShowStampAndSig}
                  onToggleShow={setFShowStampAndSig}
                  slots={[
                    {
                      key: "fStamp",
                      label: "Stempel Perusahaan",
                      url: fStampUrl,
                      onChange: setFStampUrl,
                      defaultUrl: company.stampUrl ?? "/templates/demo-stamp.svg",
                    },
                    {
                      key: "fSig",
                      label: "Tanda Tangan Direktur",
                      url: fSignatureUrl,
                      onChange: setFSignatureUrl,
                      defaultUrl:
                        company.directorSignatureUrl ??
                        "/templates/demo-ttd.svg",
                    },
                  ]}
                />
              </div>

              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-line space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    Rincian Barang / Jasa ({fItems.length} baris)
                  </span>
                  <Button variant="unstyled"
                    type="button"
                    onClick={handleAddFItem}
                    className="inline-flex items-center gap-1 text-xs font-bold text-accent-strong bg-accent-soft hover:bg-blue-100 px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Item</span>
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {fItems.map((it, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl border border-line bg-canvas/60 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-ink-muted">
                          Item #{idx + 1}
                        </span>
                        {fItems.length > 1 && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => handleDeleteFItem(idx)}
                            className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                            title="Hapus item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <Input unstyled
                          type="text"
                          value={it.name}
                          onChange={(e) =>
                            handleUpdateFItem(idx, "name", e.target.value)
                          }
                          placeholder="Nama Barang / Jasa"
                          className="sm:col-span-12 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white"
                        />
                        <Input unstyled
                          type="number"
                          min={0}
                          step="any"
                          value={it.qty}
                          onChange={(e) =>
                            handleUpdateFItem(
                              idx,
                              "qty",
                              Number(e.target.value)
                            )
                          }
                          className="sm:col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white font-mono"
                        />
                        <Input unstyled
                          type="text"
                          value={it.unit}
                          onChange={(e) =>
                            handleUpdateFItem(idx, "unit", e.target.value)
                          }
                          className="sm:col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white"
                        />
                        <div className="sm:col-span-6">
                          <CurrencyInput
                            value={it.price}
                            onChange={(val) =>
                              handleUpdateFItem(idx, "price", val)
                            }
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-line space-y-1 text-xs">
                  <div className="flex justify-between text-ink-muted">
                    <span>Subtotal</span>
                    <span className="font-mono">
                      {formatDocumentIDR(fSubtotal)}
                    </span>
                  </div>
                  {fHasPpn && (
                    <>
                      <div className="flex justify-between text-ink-muted">
                        <span>DPP (11/12)</span>
                        <span className="font-mono">
                          {formatDocumentIDR(fTax.dpp)}
                        </span>
                      </div>
                      <div className="flex justify-between text-ink-muted">
                        <span>PPN 12%</span>
                        <span className="font-mono">
                          {formatDocumentIDR(fTax.ppn)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between font-bold text-sm text-ink pt-1">
                    <span>Total Tagihan</span>
                    <span className="font-mono">
                      {formatDocumentIDR(fTax.contractValue)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {canCreate && (
                  <Button variant="unstyled"
                    type="button"
                    disabled={isSaving || isGeneratingPdf}
                    onClick={handleSaveFakturKwitansi}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-canvas text-ink text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Simpan Draft</span>
                  </Button>
                )}
                <Button variant="unstyled"
                  type="button"
                  disabled={isGeneratingPdf || isSaving}
                  onClick={handleDownloadFakturKwitansi}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Unduh PDF Faktur &amp; Kwitansi</span>
                </Button>
              </div>
            </div>
          )}

          {(viewMode === "SPLIT" || viewMode === "PREVIEW") && (
            <div
              className={`${viewMode === "SPLIT" ? "lg:col-span-6 min-w-0" : "w-full min-w-0"}`}
            >
              <FakturKwitansiPreview data={fakturDocData} />
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BAST & SURAT JALAN */}
      {activeTab === "BAST_SJ" && (
        <BastSjGeneratorPanel
          company={company}
          purchaseOrders={purchaseOrders}
          projects={projects}
          generatedDocuments={savedDocuments}
          canCreate={canCreate}
          viewMode={viewMode}
          externalLoadDoc={loadedBastSjDoc}
          onExternalLoadConsumed={() => setLoadedBastSjDoc(null)}
          onSavedToHistory={(savedDoc, msg) => {
            upsertLocalHistory(savedDoc);
            setSaveSuccessMsg(msg);
          }}
        />
      )}

      {/* TAB 3B: LABEL ALAMAT PAKET */}
      {activeTab === "SHIPPING_LABEL" && (
        <ShippingLabelGeneratorPanel
          company={company}
          projects={projects}
          viewMode={viewMode}
          externalLoadDoc={loadedShippingLabelDoc}
          onExternalLoadConsumed={() => setLoadedShippingLabelDoc(null)}
          onSavedToHistory={(savedDoc, msg) => {
            upsertLocalHistory(savedDoc);
            setSaveSuccessMsg(msg);
          }}
        />
      )}

      {/* TAB 4: HISTORY & EXCEL EXPORT */}
      {activeTab === "HISTORY" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-line p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                <Input unstyled
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Cari nomor dokumen, klien, atau judul..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-line"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(
                    e.target.value as
                      | "ALL"
                      | "QUOTATION"
                      | "FAKTUR_KWITANSI"
                      | "BAST_SJ"
                      | "SHIPPING_LABEL"
                  )
                }
                className="px-3 py-2 text-xs rounded-xl border border-line bg-white"
              >
                <option value="ALL">Semua Jenis</option>
                <option value="QUOTATION">Surat Penawaran</option>
                <option value="FAKTUR_KWITANSI">Faktur &amp; Kwitansi</option>
                <option value="BAST_SJ">BAST &amp; Surat Jalan</option>
                <option value="SHIPPING_LABEL">Label Alamat Paket</option>
              </select>

              <select
                value={taxFilter}
                onChange={(e) =>
                  setTaxFilter(e.target.value as "ALL" | "PPN" | "NON_PPN")
                }
                className="px-3 py-2 text-xs rounded-xl border border-line bg-white"
              >
                <option value="ALL">Semua Pajak</option>
                <option value="PPN">PPN</option>
                <option value="NON_PPN">Non-PPN</option>
              </select>
            </div>

            <Button variant="unstyled"
              type="button"
              onClick={handleExportHistoryExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer self-start md:self-auto"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Ekspor Excel (.xlsx)</span>
            </Button>
          </div>

          <div className="overflow-x-auto border border-line rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-canvas border-b border-line text-ink-muted font-bold">
                <tr>
                  <th className="py-2.5 px-3">Jenis</th>
                  <th className="py-2.5 px-3">Nomor Dokumen</th>
                  <th className="py-2.5 px-3">Tanggal</th>
                  <th className="py-2.5 px-3">Klien / Judul</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSavedDocs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-ink-subtle italic"
                    >
                      Tidak ada dokumen generator yang cocok dengan filter.
                    </td>
                  </tr>
                ) : (
                  filteredSavedDocs.map((doc) => (
                    <tr key={doc.id} className="hover:bg-canvas">
                      <td className="py-2.5 px-3 font-bold text-slate-700 whitespace-nowrap">
                        {doc.docType}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-ink whitespace-nowrap">
                        {doc.docNumber}
                      </td>
                      <td className="py-2.5 px-3 text-ink-muted whitespace-nowrap">
                        {doc.date || "-"}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-ink">
                          {doc.clientName || "-"}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {doc.title || "-"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-ink whitespace-nowrap">
                        {formatDocumentIDR(doc.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => handleLoadDocToEditor(doc)}
                            className="px-2 py-1 rounded-lg bg-accent-soft hover:bg-blue-100 text-accent-strong font-bold cursor-pointer"
                          >
                            Muat
                          </Button>
                          <Button variant="unstyled"
                            type="button"
                            disabled={isGeneratingPdf}
                            onClick={() => handleInstantDownload(doc)}
                            className="p-1.5 rounded-lg border border-line hover:bg-slate-100 text-slate-700 cursor-pointer"
                            title="Unduh PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </Button>
                          {canDelete && (
                            <Button variant="unstyled"
                              type="button"
                              onClick={() => setDeleteTarget(doc)}
                              className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                              title="Hapus Dokumen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Dokumen Generator?"
        message={`Dokumen ${deleteTarget?.docNumber ?? ""} akan dihapus permanen dari riwayat.`}
        confirmLabel="Hapus Permanen"
        variant="danger"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
