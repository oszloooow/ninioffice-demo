"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Download,
  FileCheck2,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Square,
  Trash2,
  Truck,
} from "lucide-react";
import BastSjPreview from "@/components/documents/BastSjPreview";
import SignatureStampControl from "@/components/documents/SignatureStampControl";
import CurrencyInput from "@/components/ui/CurrencyInput";
import {
  extractNilaiBarangFromContract,
  formatIDR,
  roundPrecision,
} from "@/lib/accounting-math";
import { terbilangRupiah } from "@/lib/number-to-words";
import {
  cleanCodeNumber,
  downloadBastSjPdf,
  formatBastSjNumber,
  formatDateBastUpper,
  formatDateSjSlash,
  generateCombinedBastSjPdfBlob,
  getNextBastSequence,
  getNextSjSequence,
  resolveClientShortCode,
  type BastSjDocumentData,
  type BastSjItemRow,
  type BastSjPoSource,
  type BastSjProjectSource,
} from "@/lib/pdf/bast-sj-pdf";
import type { CompanyProfileDTO } from "@/services/admin/company-service";
import type { GeneratedDocumentDTO } from "@/services/documents/generated-doc-service";

export interface EditableBastSjItem extends BastSjItemRow {
  selected: boolean;
  origQty?: number;
}

export interface GeneratorPoOption {
  id: string;
  poNumber: string;
  clientName: string;
  poDate: string | null;
  dueDate: string | null;
  contractValue: number;
  bastNumber: string | null;
}

export interface GeneratorProjectOption extends BastSjProjectSource {
  code: string;
  name: string;
  poNumber: string | null;
  internalPoCode?: string | null;
  invoiceNumber?: string | null;
}

export interface BastSjGeneratorPanelProps {
  company: CompanyProfileDTO;
  purchaseOrders: GeneratorPoOption[];
  projects: GeneratorProjectOption[];
  generatedDocuments: GeneratedDocumentDTO[];
  canCreate: boolean;
  lockedPo?: GeneratorPoOption | null;
  viewMode?: "SPLIT" | "EDITOR" | "PREVIEW";
  externalLoadDoc?: GeneratedDocumentDTO | null;
  onExternalLoadConsumed?: () => void;
  onSavedToHistory?: (savedDoc: GeneratedDocumentDTO, message: string) => void;
}

async function uploadPdfBlobOrFallback(
  blob: Blob,
  fileName: string,
  dataUrl: string
): Promise<string> {
  try {
    const formData = new FormData();
    formData.append("file", blob, fileName);
    formData.append("category", "BAST_SJ");
    const res = await fetch("/api/upload", {
      method: "POST",
      body: formData,
    });
    const json = await res.json();
    if (res.ok && json.ok && json.url) {
      return String(json.url);
    }
  } catch {
    // Fallback to dataUrl if upload fails
  }
  return dataUrl;
}

export default function BastSjGeneratorPanel({
  company,
  purchaseOrders,
  projects,
  generatedDocuments,
  canCreate,
  lockedPo = null,
  viewMode = "SPLIT",
  externalLoadDoc = null,
  onExternalLoadConsumed,
  onSavedToHistory,
}: BastSjGeneratorPanelProps) {
  const todayIso = new Date().toISOString().split("T")[0];
  const useSbiTemplate = company.featureFlags.enableBastSbiTemplate !== false;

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

  const ptKopHeader =
    company.letterheadHeaderUrl || "/templates/demo-kop-header.svg";
  const ptKopFooter =
    company.letterheadFooterUrl || "/templates/demo-kop-footer.svg";

  const defaultBastSeq = useMemo(
    () => getNextBastSequence(projects, purchaseOrders, generatedDocuments),
    [projects, purchaseOrders, generatedDocuments]
  );

  const defaultSjSeq = useMemo(
    () => getNextSjSequence(projects, generatedDocuments),
    [projects, generatedDocuments]
  );

  const poOptions = useMemo(() => {
    const options: Array<{
      key: string;
      label: string;
      po?: GeneratorPoOption;
      items: GeneratorProjectOption[];
    }> = [];
    const seenPoNumbers = new Set<string>();

    purchaseOrders.forEach((po) => {
      const clean = (po.poNumber || "").trim();
      const childItems = projects.filter(
        (p) =>
          (clean && p.poNumber === clean) ||
          (po.id && p.internalPoCode === po.id)
      );
      if (clean) seenPoNumbers.add(clean);
      options.push({
        key: po.id || clean,
        label: `${po.id ? `[${po.id}] ` : ""}PO ${cleanCodeNumber(clean) || "-"} - ${po.clientName} (${childItems.length} item)`,
        po,
        items: childItems,
      });
    });

    const orphanMap = new Map<string, GeneratorProjectOption[]>();
    projects.forEach((p) => {
      const clean = (p.poNumber || "").trim();
      if (!clean || seenPoNumbers.has(clean)) return;
      if (!orphanMap.has(clean)) orphanMap.set(clean, []);
      orphanMap.get(clean)!.push(p);
    });
    orphanMap.forEach((items, poNum) => {
      options.push({
        key: poNum,
        label: `PO ${cleanCodeNumber(poNum)} - ${items[0]?.clientName || "-"} (${items.length} item)`,
        items,
      });
    });

    return options;
  }, [purchaseOrders, projects]);

  const [docId, setDocId] = useState<string | null>(null);
  const [selectedPoKey, setSelectedPoKey] = useState<string>("");
  const [rawStorePoNumber, setRawStorePoNumber] = useState<string>("");

  const [bastNumber, setBastNumber] = useState<string>(() =>
    formatBastSjNumber({
      seq: defaultBastSeq,
      ptCode: companyCode,
      clientCode: useSbiTemplate ? "SBI" : "CLI",
      date: new Date(),
    })
  );
  const [bastDate, setBastDate] = useState<string>(todayIso);
  const [sjNumber, setSjNumber] = useState<string>(() =>
    formatBastSjNumber({
      seq: defaultSjSeq,
      ptCode: companyCode,
      clientCode: useSbiTemplate ? "SBI" : "CLI",
      date: new Date(),
    })
  );
  const [sjDate, setSjDate] = useState<string>(todayIso);

  const [showOptionalMeta, setShowOptionalMeta] = useState<boolean>(false);
  const [docDate, setDocDate] = useState<string>("");
  const [deliveryNote, setDeliveryNote] = useState<string>("");
  const [billOfLading, setBillOfLading] = useState<string>("");

  const [poNumber, setPoNumber] = useState<string>("");
  const [poDate, setPoDate] = useState<string>("");
  const [poDeliveryDate, setPoDeliveryDate] = useState<string>("");
  const [poTotalValue, setPoTotalValue] = useState<number>(0);

  const [clientName, setClientName] = useState<string>(
    useSbiTemplate ? "PT. SOLUSI BANGUN INDONESIA" : ""
  );
  const [clientDestination, setClientDestination] =
    useState<string>("Di Tempat");
  const [bastSignerName, setBastSignerName] = useState<string>(
    company.directorName || "Direktur Demo"
  );
  const [sjSignerName, setSjSignerName] = useState<string>(
    (company.sjSignerName || "PENANDATANGAN").toUpperCase()
  );
  const [showStampAndSignature, setShowStampAndSignature] =
    useState<boolean>(true);
  const [stampUrl, setStampUrl] = useState<string>(
    company.stampUrl ?? "/templates/demo-stamp.svg"
  );
  const [bastSignatureUrl, setBastSignatureUrl] = useState<string>(
    company.directorSignatureUrl ?? "/templates/demo-ttd.svg"
  );
  const [sjSignatureUrl, setSjSignatureUrl] = useState<string>(
    company.sjSignatureUrl ?? "/templates/demo-ttd.svg"
  );

  const [items, setItems] = useState<EditableBastSjItem[]>([
    {
      no: 1,
      mmNumber: "",
      name: "",
      qty: 1,
      unit: "EA",
      price: 0,
      total: 0,
      selected: true,
    },
  ]);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  function loadPoIntoForm(
    poObj: BastSjPoSource | undefined,
    poItems: GeneratorProjectOption[],
    poKey: string
  ) {
    setSelectedPoKey(poKey);
    const rawPo = poObj?.poNumber || poItems[0]?.poNumber || "";
    setRawStorePoNumber(rawPo);
    const cleanedPo = cleanCodeNumber(rawPo);
    setPoNumber(cleanedPo);
    setPoDate(poObj?.poDate || poItems[0]?.poDate || "");
    setPoDeliveryDate(poObj?.dueDate || poItems[0]?.dueDate || "");

    const resolvedClient =
      poObj?.clientName ||
      poItems[0]?.clientName ||
      (useSbiTemplate ? "PT. SOLUSI BANGUN INDONESIA" : "");
    setClientName(resolvedClient);
    setClientDestination("Di Tempat");

    let parentTotal = Number(poObj?.contractValue || 0);
    if (parentTotal <= 0) {
      parentTotal = poItems.reduce((sum, p) => {
        const origQty = Math.max(1, Number(p.qty || 1));
        const unitPrice = Number(p.poUnitPrice || 0);
        const val =
          Number(p.contractValue || 0) > 0
            ? Number(p.contractValue)
            : Number(p.poTotalBeforeTax || 0) > 0
              ? Number(p.poTotalBeforeTax)
              : roundPrecision(origQty * unitPrice);
        return sum + val;
      }, 0);
    }
    setPoTotalValue(roundPrecision(parentTotal));

    if (!docId) {
      const clientCode = resolveClientShortCode(resolvedClient);
      setBastNumber(
        formatBastSjNumber({
          seq: defaultBastSeq,
          ptCode: companyCode,
          clientCode,
          date: bastDate,
        })
      );
      setSjNumber(
        formatBastSjNumber({
          seq: defaultSjSeq,
          ptCode: companyCode,
          clientCode,
          date: sjDate,
        })
      );
    }

    if (poItems.length > 0) {
      const mapped: EditableBastSjItem[] = poItems.map((p, idx) => {
        const origQty = Math.max(1, Number(p.qty || 1));
        const hasPpn = p.hasPpn !== false;
        let unitPrice = Number(p.poUnitPrice || 0);
        if (unitPrice <= 0) {
          const baseTotal =
            Number(p.poTotalBeforeTax || 0) > 0
              ? Number(p.poTotalBeforeTax)
              : extractNilaiBarangFromContract(
                  Number(p.contractValue || 0),
                  hasPpn
                );
          unitPrice = origQty > 0 ? roundPrecision(baseTotal / origQty) : 0;
        }
        return {
          no: idx + 1,
          projectCode: p.code,
          mmNumber: cleanCodeNumber(p.mmNumber),
          name: (p.name || "").trim(),
          qty: origQty,
          origQty,
          unit: (p.unit || "EA").trim().toUpperCase(),
          price: unitPrice,
          total: roundPrecision(origQty * unitPrice),
          selected: p.workStatus !== "DIBATALKAN",
        };
      });
      setItems(mapped);
    }
  }

  useEffect(() => {
    if (!lockedPo) return;
    const clean = (lockedPo.poNumber || "").trim();
    const childItems = projects.filter(
      (p) =>
        (clean && p.poNumber === clean) ||
        (lockedPo.id && p.internalPoCode === lockedPo.id)
    );
    loadPoIntoForm(lockedPo, childItems, lockedPo.id || clean);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedPo?.id, lockedPo?.poNumber]);

  useEffect(() => {
    if (!externalLoadDoc || externalLoadDoc.docType !== "BAST_SJ") return;
    const p = externalLoadDoc.payload || {};
    setDocId(externalLoadDoc.id);
    if (typeof p.selectedPoKey === "string") setSelectedPoKey(p.selectedPoKey);
    if (typeof p.rawStorePoNumber === "string") {
      setRawStorePoNumber(p.rawStorePoNumber);
    }
    setBastNumber(String(p.bastNumber || externalLoadDoc.docNumber || ""));
    setBastDate(String(p.bastDate || externalLoadDoc.date || todayIso));
    setSjNumber(String(p.sjNumber || ""));
    setSjDate(String(p.sjDate || externalLoadDoc.date || todayIso));
    setDocDate(String(p.docDate || ""));
    setDeliveryNote(String(p.deliveryNote || ""));
    setBillOfLading(String(p.billOfLading || ""));
    setPoNumber(String(p.poNumber || ""));
    setPoDate(String(p.poDate || ""));
    setPoDeliveryDate(String(p.poDeliveryDate || ""));
    setPoTotalValue(Number(p.poTotalValue || externalLoadDoc.totalAmount || 0));
    setClientName(String(p.clientName || externalLoadDoc.clientName || ""));
    setClientDestination(String(p.clientDestination || "Di Tempat"));
    setBastSignerName(
      String(
        p.bastSignerName || company.directorName || "Direktur Demo"
      )
    );
    setSjSignerName(String(p.sjSignerName || company.sjSignerName || "PENANDATANGAN"));
    setShowStampAndSignature(p.showStampAndSignature !== false);
    if (typeof p.stampUrl === "string") setStampUrl(p.stampUrl);
    if (typeof p.bastSignatureUrl === "string") {
      setBastSignatureUrl(p.bastSignatureUrl);
    }
    if (typeof p.sjSignatureUrl === "string") {
      setSjSignatureUrl(p.sjSignatureUrl);
    }
    if (Array.isArray(p.items) && p.items.length > 0) {
      setItems(
        p.items.map((rawItem, idx) => {
          const it = rawItem as Record<string, unknown>;
          return {
            no: idx + 1,
            projectCode:
              typeof it.projectCode === "string" ? it.projectCode : undefined,
            mmNumber: String(it.mmNumber || ""),
            name: String(it.name || ""),
            qty: Number(it.qty || 1),
            origQty:
              it.origQty !== undefined ? Number(it.origQty) : undefined,
            unit: String(it.unit || "EA"),
            price: Number(it.price || 0),
            total: Number(it.total || 0),
            selected: it.selected !== false,
          };
        })
      );
    }
    onExternalLoadConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalLoadDoc]);

  const selectedItems = useMemo(() => {
    return items
      .filter((it) => it.selected)
      .map((it, idx) => ({
        ...it,
        no: idx + 1,
      }));
  }, [items]);

  const partialTotal = useMemo(() => {
    return roundPrecision(
      selectedItems.reduce((sum, it) => sum + (Number(it.total) || 0), 0)
    );
  }, [selectedItems]);

  const bastSjDocData: BastSjDocumentData = useMemo(() => {
    return {
      bastNumber: bastNumber.trim(),
      bastDate,
      bastDateFormatted: formatDateBastUpper(bastDate),
      sjNumber: sjNumber.trim(),
      sjDate,
      sjDateFormatted: formatDateSjSlash(sjDate),
      docDate: docDate.trim(),
      deliveryNote: deliveryNote.trim(),
      billOfLading: billOfLading.trim(),
      poNumber: cleanCodeNumber(poNumber),
      poDateFormatted: formatDateBastUpper(poDate),
      poDeliveryDateFormatted: formatDateBastUpper(poDeliveryDate),
      poTotalValue: Number(poTotalValue || 0),
      vendorNumber: (company.vendorNumber || "5110187").trim(),
      vendorName: (company.name || "PT DEMO NINIWORKS")
        .trim()
        .toUpperCase(),
      vendorAddress: (company.address || "").trim(),
      vendorPhone: (company.phone || "").trim(),
      city: (company.city || "Cilacap").trim(),
      clientName:
        clientName.trim() ||
        (useSbiTemplate ? "PT. SOLUSI BANGUN INDONESIA" : "Klien"),
      clientDestination: clientDestination.trim() || "Di Tempat",
      bastSignerName: bastSignerName.trim(),
      sjSignerName: sjSignerName.trim().toUpperCase(),
      items: selectedItems,
      total: partialTotal,
      terbilang: terbilangRupiah(partialTotal).toUpperCase(),
      headerUrl: ptKopHeader,
      footerUrl: ptKopFooter,
      stampUrl,
      bastSignatureUrl,
      sjSignatureUrl,
      showStampAndSignature,
      useSbiTemplate,
    };
  }, [
    bastNumber,
    bastDate,
    sjNumber,
    sjDate,
    docDate,
    deliveryNote,
    billOfLading,
    poNumber,
    poDate,
    poDeliveryDate,
    poTotalValue,
    company,
    clientName,
    clientDestination,
    bastSignerName,
    sjSignerName,
    selectedItems,
    partialTotal,
    ptKopHeader,
    ptKopFooter,
    stampUrl,
    bastSignatureUrl,
    sjSignatureUrl,
    showStampAndSignature,
    useSbiTemplate,
  ]);

  const handleToggleItem = (idx: number) => {
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, selected: !it.selected } : it))
    );
  };

  const handleSelectAll = () => {
    setItems((prev) => prev.map((it) => ({ ...it, selected: true })));
  };

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        no: prev.length + 1,
        mmNumber: "",
        name: "",
        qty: 1,
        unit: "EA",
        price: 0,
        total: 0,
        selected: true,
      },
    ]);
  };

  const handleUpdateItem = (
    idx: number,
    field: keyof EditableBastSjItem,
    val: string | number | boolean
  ) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const updated = { ...it, [field]: val };
        if (field === "qty" || field === "price") {
          const q = Number(field === "qty" ? val : updated.qty) || 0;
          const p = Number(field === "price" ? val : updated.price) || 0;
          updated.total = roundPrecision(q * p);
        }
        return updated;
      })
    );
  };

  const handleDeleteItem = (idx: number) => {
    setItems((prev) =>
      prev.filter((_, i) => i !== idx).map((it, i) => ({ ...it, no: i + 1 }))
    );
  };

  const handleResetForm = () => {
    setDocId(null);
    setSelectedPoKey("");
    setRawStorePoNumber("");
    setBastNumber(
      formatBastSjNumber({
        seq: defaultBastSeq,
        ptCode: companyCode,
        clientCode: useSbiTemplate ? "SBI" : "CLI",
        date: todayIso,
      })
    );
    setBastDate(todayIso);
    setSjNumber(
      formatBastSjNumber({
        seq: defaultSjSeq,
        ptCode: companyCode,
        clientCode: useSbiTemplate ? "SBI" : "CLI",
        date: todayIso,
      })
    );
    setSjDate(todayIso);
    setDocDate("");
    setDeliveryNote("");
    setBillOfLading("");
    setPoNumber("");
    setPoDate("");
    setPoDeliveryDate("");
    setPoTotalValue(0);
    setClientName(useSbiTemplate ? "PT. SOLUSI BANGUN INDONESIA" : "");
    setClientDestination("Di Tempat");
    setItems([
      {
        no: 1,
        mmNumber: "",
        name: "",
        qty: 1,
        unit: "EA",
        price: 0,
        total: 0,
        selected: true,
      },
    ]);
    setStatusError(null);
    setStatusSuccess(null);
  };

  const validateBeforeRun = (): boolean => {
    setStatusError(null);
    if (selectedItems.length === 0) {
      setStatusError(
        "Pilih minimal 1 item barang untuk di-generate ke BAST & Surat Jalan."
      );
      return false;
    }
    if (!bastNumber.trim() || !sjNumber.trim()) {
      setStatusError("Nomor BAST dan Nomor Surat Jalan wajib diisi.");
      return false;
    }
    return true;
  };

  const persistGeneratedRecord = async (
    attachToPoDossier: boolean,
    pdfRes?: { blob: Blob; dataUrl: string; fileName: string }
  ): Promise<{
    savedDoc: GeneratedDocumentDTO;
    poArchived: boolean;
    poArchiveError?: string;
  } | null> => {
    if (!canCreate) return null;

    const firstItemName = selectedItems[0]?.name || "Serah Terima Barang";
    const title = `BAST & SJ ${poNumber ? `PO ${poNumber}` : firstItemName} (${selectedItems.length} item)`;

    const body = {
      id: docId || undefined,
      docType: "BAST_SJ" as const,
      docNumber: bastNumber.trim(),
      title,
      clientName: bastSjDocData.clientName,
      date: bastDate,
      hasPpn: false,
      subtotal: partialTotal,
      payload: {
        selectedPoKey,
        rawStorePoNumber,
        bastNumber: bastSjDocData.bastNumber,
        bastDate,
        sjNumber: bastSjDocData.sjNumber,
        sjDate,
        docDate,
        deliveryNote,
        billOfLading,
        poNumber: bastSjDocData.poNumber,
        poDate,
        poDeliveryDate,
        poTotalValue,
        clientName: bastSjDocData.clientName,
        clientDestination: bastSjDocData.clientDestination,
        bastSignerName: bastSjDocData.bastSignerName,
        sjSignerName: bastSjDocData.sjSignerName,
        showStampAndSignature,
        stampUrl,
        bastSignatureUrl,
        sjSignatureUrl,
        items,
        docData: bastSjDocData,
      },
    };

    const url = docId
      ? `/api/generated-documents/${encodeURIComponent(docId)}`
      : "/api/generated-documents";
    const res = await fetch(url, {
      method: docId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      throw new Error(json.error || "Gagal menyimpan dokumen BAST & SJ.");
    }

    const savedDoc = json.document as GeneratedDocumentDTO;
    setDocId(savedDoc.id);

    let poArchived = false;
    let poArchiveError: string | undefined;
    const targetPoNumber = lockedPo?.poNumber || rawStorePoNumber || poNumber;
    if (attachToPoDossier && targetPoNumber) {
      try {
        const pdfArtifact =
          pdfRes || (await generateCombinedBastSjPdfBlob(bastSjDocData));
        const fileUrl = await uploadPdfBlobOrFallback(
          pdfArtifact.blob,
          pdfArtifact.fileName,
          pdfArtifact.dataUrl
        );
        const archiveRes = await fetch("/api/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            poNumber: targetPoNumber,
            category: "BAST / Cap Basah",
            title: `BAST (${bastSjDocData.bastNumber}) & SJ (${bastSjDocData.sjNumber}) - ${selectedItems.length} Item`,
            fileName: pdfArtifact.fileName,
            fileUrl,
            notes: `Pengiriman ${selectedItems.length} item: ${selectedItems.map((it) => `${it.name} (${it.qty} ${it.unit})`).join("; ")}`,
          }),
        });
        const archiveJson = await archiveRes.json().catch(() => null);
        if (!archiveRes.ok || !archiveJson?.ok) {
          poArchiveError =
            archiveJson?.error ||
            `Arsip PO gagal (HTTP ${archiveRes.status}).`;
        } else {
          poArchived = true;
        }
      } catch (archiveErr: unknown) {
        poArchiveError =
          archiveErr instanceof Error
            ? archiveErr.message
            : "Arsip berkas ke PO gagal karena kesalahan jaringan.";
      }
    }

    return { savedDoc, poArchived, poArchiveError };
  };

  const handleSaveOnly = async () => {
    if (!validateBeforeRun()) return;
    setIsSaving(true);
    setStatusSuccess(null);
    setStatusError(null);
    try {
      const hasLinkedPo = Boolean(lockedPo?.poNumber || rawStorePoNumber);
      const result = await persistGeneratedRecord(hasLinkedPo);
      if (result) {
        const msg = result.poArchived
          ? `BAST & SJ ${bastNumber} berhasil disimpan ke riwayat dan arsip PO.`
          : `BAST & SJ ${bastNumber} berhasil disimpan ke Daftar Dokumen.`;
        setStatusSuccess(msg);
        if (result.poArchiveError) {
          setStatusError(
            `Riwayat tersimpan, tetapi pengarsipan otomatis ke berkas PO gagal: ${result.poArchiveError}`
          );
        }
        onSavedToHistory?.(result.savedDoc, msg);
      }
    } catch (err: unknown) {
      setStatusError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan dokumen BAST & SJ."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadAndSave = async (
    mode: "COMBINED" | "BAST_ONLY" | "SJ_ONLY"
  ) => {
    if (!validateBeforeRun()) return;
    setIsGenerating(true);
    setStatusSuccess(null);
    setStatusError(null);
    try {
      const pdfRes = await downloadBastSjPdf(bastSjDocData, mode);
      const shouldAttach =
        mode === "COMBINED" && Boolean(lockedPo?.poNumber || rawStorePoNumber);
      const result = canCreate
        ? await persistGeneratedRecord(shouldAttach, pdfRes)
        : null;
      const msg = result
        ? result.poArchived
          ? `PDF ${pdfRes.fileName} berhasil diunduh, dicatat ke Daftar Dokumen, dan diarsipkan ke PO.`
          : `PDF ${pdfRes.fileName} berhasil diunduh dan dicatat ke Daftar Dokumen.`
        : `PDF ${pdfRes.fileName} berhasil diunduh.`;
      setStatusSuccess(msg);
      if (result?.poArchiveError) {
        setStatusError(
          `PDF & riwayat tersimpan, tetapi pengarsipan otomatis ke berkas PO gagal: ${result.poArchiveError}`
        );
      }
      if (result) onSavedToHistory?.(result.savedDoc, msg);
    } catch (err: unknown) {
      setStatusError(
        err instanceof Error
          ? err.message
          : "Gagal membuat PDF BAST & Surat Jalan."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div
      className={`grid gap-6 ${viewMode === "SPLIT" ? "lg:grid-cols-12" : "grid-cols-1"}`}
    >
      {(viewMode === "SPLIT" || viewMode === "EDITOR") && (
        <div
          className={`${viewMode === "SPLIT" ? "lg:col-span-6 min-w-0" : "w-full min-w-0"} space-y-4`}
        >
          {statusError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{statusError}</span>
            </div>
          )}

          {statusSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusSuccess}</span>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-line dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="font-bold text-sm text-ink dark:text-white flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-accent-strong" />
                <span>
                  {useSbiTemplate
                    ? "Identitas BAST SBI & Surat Jalan"
                    : "Identitas BAST / Berita Acara Serah Terima & Surat Jalan"}
                </span>
              </div>
              {!lockedPo && (
                <Button variant="unstyled"
                  type="button"
                  onClick={handleResetForm}
                  className="text-xs text-ink-muted hover:text-slate-700 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </Button>
              )}
            </div>

            {!lockedPo && (
              <div className="p-3 bg-accent-soft/70 dark:bg-blue-950/40 border border-accent/30 dark:border-blue-800 rounded-xl space-y-1.5">
                <label className="block text-[11px] font-bold text-blue-900 dark:text-blue-200">
                  Tarik Otomatis dari PO Aktif (Opsional - Kirim Penuh / Parsial)
                </label>
                <select
                  value={selectedPoKey}
                  onChange={(e) => {
                    const key = e.target.value;
                    const found = poOptions.find((o) => o.key === key);
                    if (found) {
                      setDocId(null);
                      loadPoIntoForm(found.po, found.items, found.key);
                    }
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-ink dark:text-white font-medium"
                >
                  <option value="">
                    -- Pilih Nomor PO untuk mengisi item otomatis --
                  </option>
                  {poOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Nomor BAST
                </label>
                <Input unstyled
                  type="text"
                  value={bastNumber}
                  onChange={(e) => setBastNumber(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Tanggal BAST
                </label>
                <Input unstyled
                  type="date"
                  value={bastDate}
                  onChange={(e) => setBastDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Nomor Surat Jalan (SJ)
                </label>
                <Input unstyled
                  type="text"
                  value={sjNumber}
                  onChange={(e) => setSjNumber(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Tanggal Surat Jalan
                </label>
                <Input unstyled
                  type="date"
                  value={sjDate}
                  onChange={(e) => setSjDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Nomor PO
                </label>
                <Input unstyled
                  type="text"
                  value={poNumber}
                  onChange={(e) => setPoNumber(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Nilai PO Induk (IDR)
                </label>
                <CurrencyInput
                  value={poTotalValue}
                  onChange={(val) => setPoTotalValue(val)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Nama Klien / Penerima
                </label>
                <Input unstyled
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Tujuan / Plant
                </label>
                <Input unstyled
                  type="text"
                  value={clientDestination}
                  onChange={(e) => setClientDestination(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Penandatangan BAST
                </label>
                <Input unstyled
                  type="text"
                  value={bastSignerName}
                  onChange={(e) => setBastSignerName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink-muted mb-1">
                  Penandatangan Surat Jalan
                </label>
                <Input unstyled
                  type="text"
                  value={sjSignerName}
                  onChange={(e) => setSjSignerName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                />
              </div>
            </div>

            <Button variant="unstyled"
              type="button"
              onClick={() => setShowOptionalMeta((prev) => !prev)}
              className="text-[11px] font-bold text-ink-muted hover:text-ink inline-flex items-center gap-1 cursor-pointer"
            >
              {showOptionalMeta ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>
                Metadata Opsional (Tgl PO, Delivery Date, Doc Date, Delivery
                Note, BoL)
              </span>
            </Button>

            {showOptionalMeta && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Tanggal PO
                  </label>
                  <Input unstyled
                    type="date"
                    value={poDate}
                    onChange={(e) => setPoDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Delivery Date PO
                  </label>
                  <Input unstyled
                    type="date"
                    value={poDeliveryDate}
                    onChange={(e) => setPoDeliveryDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Doc Date
                  </label>
                  <Input unstyled
                    type="text"
                    value={docDate}
                    onChange={(e) => setDocDate(e.target.value)}
                    placeholder="Opsional"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Delivery Note
                  </label>
                  <Input unstyled
                    type="text"
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                    placeholder="Opsional"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Bill of Lading
                  </label>
                  <Input unstyled
                    type="text"
                    value={billOfLading}
                    onChange={(e) => setBillOfLading(e.target.value)}
                    placeholder="Opsional"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-line"
                  />
                </div>
              </div>
            )}

            <SignatureStampControl
              show={showStampAndSignature}
              onToggleShow={setShowStampAndSignature}
              slots={[
                {
                  key: "stamp",
                  label: "Cap / Stempel Perusahaan",
                  url: stampUrl,
                  onChange: setStampUrl,
                  defaultUrl: company.stampUrl ?? "/templates/demo-stamp.svg",
                },
                {
                  key: "bastSig",
                  label: "TTD BAST (Direktur)",
                  url: bastSignatureUrl,
                  onChange: setBastSignatureUrl,
                  defaultUrl:
                    company.directorSignatureUrl ??
                    "/templates/demo-ttd.svg",
                },
                {
                  key: "sjSig",
                  label: "TTD Surat Jalan",
                  url: sjSignatureUrl,
                  onChange: setSjSignatureUrl,
                  defaultUrl:
                    company.sjSignatureUrl ?? "/templates/demo-ttd.svg",
                },
              ]}
            />
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-line dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-ink">
                Daftar Item Barang ({selectedItems.length}/{items.length}{" "}
                dipilih)
              </div>
              <div className="flex items-center gap-2">
                <Button variant="unstyled"
                  type="button"
                  onClick={handleSelectAll}
                  className="text-[11px] font-bold text-ink-muted hover:text-ink px-2 py-1 rounded-lg border border-line cursor-pointer"
                >
                  Pilih Semua
                </Button>
                <Button variant="unstyled"
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-accent-strong bg-accent-soft hover:bg-blue-100 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Baris</span>
                </Button>
              </div>
            </div>

            <div className="space-y-2.5">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border space-y-2 ${
                    item.selected
                      ? "border-line bg-canvas/60"
                      : "border-slate-100 bg-canvas/20 opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => handleToggleItem(idx)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      {item.selected ? (
                        <CheckSquare className="w-4 h-4 text-accent-strong" />
                      ) : (
                        <Square className="w-4 h-4 text-ink-subtle" />
                      )}
                      <span>Item #{idx + 1}</span>
                    </Button>
                    {items.length > 1 && (
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => handleDeleteItem(idx)}
                        className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                        aria-label={`Hapus item ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <Input unstyled
                      type="text"
                      value={item.mmNumber}
                      onChange={(e) =>
                        handleUpdateItem(idx, "mmNumber", e.target.value)
                      }
                      placeholder={useSbiTemplate ? "Material Master" : "Kode"}
                      className="sm:col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white font-mono"
                    />
                    <Input unstyled
                      type="text"
                      value={item.name}
                      onChange={(e) =>
                        handleUpdateItem(idx, "name", e.target.value)
                      }
                      placeholder="Nama / Deskripsi Barang"
                      className="sm:col-span-9 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white"
                    />
                    <Input unstyled
                      type="number"
                      min={0}
                      step="any"
                      value={item.qty}
                      onChange={(e) =>
                        handleUpdateItem(idx, "qty", Number(e.target.value))
                      }
                      placeholder="Qty"
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white font-mono"
                    />
                    <Input unstyled
                      type="text"
                      value={item.unit}
                      onChange={(e) =>
                        handleUpdateItem(idx, "unit", e.target.value)
                      }
                      placeholder="Satuan"
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white uppercase"
                    />
                    <div className="sm:col-span-4">
                      <CurrencyInput
                        value={item.price}
                        onChange={(val) => handleUpdateItem(idx, "price", val)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-line bg-white font-mono"
                      />
                    </div>
                    <div className="sm:col-span-4 flex items-center justify-end px-2 text-xs font-mono font-bold text-ink">
                      {formatIDR(item.total)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-line flex items-center justify-between text-xs font-bold">
              <span className="text-ink-muted">Total Nilai Serah Terima</span>
              <span className="font-mono text-sm text-ink">
                {formatIDR(partialTotal)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canCreate && (
              <Button variant="unstyled"
                type="button"
                disabled={isSaving || isGenerating}
                onClick={handleSaveOnly}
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
              disabled={isGenerating || isSaving}
              onClick={() => handleDownloadAndSave("COMBINED")}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Unduh PDF Gabungan (BAST + SJ)</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              disabled={isGenerating || isSaving}
              onClick={() => handleDownloadAndSave("BAST_ONLY")}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>BAST Saja</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              disabled={isGenerating || isSaving}
              onClick={() => handleDownloadAndSave("SJ_ONLY")}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>SJ Saja</span>
            </Button>
          </div>
        </div>
      )}

      {(viewMode === "SPLIT" || viewMode === "PREVIEW") && (
        <div
          className={`${viewMode === "SPLIT" ? "lg:col-span-6 min-w-0" : "w-full min-w-0"}`}
        >
          <BastSjPreview data={bastSjDocData} />
        </div>
      )}
    </div>
  );
}
