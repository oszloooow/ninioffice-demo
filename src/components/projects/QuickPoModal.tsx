"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import SupplierSelect from "@/components/master/SupplierSelect";
import { useUser } from "@/components/providers/UserProvider";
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
import { getJakartaTodayIso } from "@/lib/date-aging";
import { parsePastedPoRows } from "@/lib/po-excel-paste";
import type { MasterDataDTO } from "@/services/master/master-service";
import type {
  OrderCategory,
  PurchaseOrderWithItemsDTO,
} from "@/services/projects/po-service";

export interface QuickPoModalProps {
  isOpen: boolean;
  onClose: () => void;
  editPoData?: PurchaseOrderWithItemsDTO | null;
  existingPos?: readonly PurchaseOrderWithItemsDTO[];
  masterItems: readonly MasterDataDTO[];
  existingProjectsCount?: number;
  maxProjectNumber?: number;
  onSaved: () => Promise<void> | void;
  onMasterItemCreated?: (item: MasterDataDTO) => void;
}

interface PoItemFormRow {
  rowId: string;
  code: string;
  name: string;
  mmNumber: string;
  qty: number;
  unit: string;
  poUnitPrice: number;
  buyUnitPrice: number;
  supplierName: string;
}

function previewProrateBuy(
  items: readonly PoItemFormRow[],
  lumpsumBuy: number
): Map<string, number> {
  const result = new Map<string, number>();
  if (items.length === 0 || lumpsumBuy <= 0) return result;

  const totalUnits = Math.round(lumpsumBuy * 100);
  const values = items.map((it) => ({
    rowId: it.rowId,
    val: roundPrecision((it.qty || 1) * (it.poUnitPrice || 0)),
  }));
  const positive = values.filter((v) => v.val > 0);
  if (positive.length === 0) {
    let running = 0;
    items.forEach((it, idx) => {
      const units =
        idx === items.length - 1
          ? totalUnits - running
          : Math.min(totalUnits - running, Math.round(totalUnits / items.length));
      running += units;
      result.set(it.rowId, units / 100);
    });
    return result;
  }

  const totalVal = positive.reduce((s, v) => s + v.val, 0);
  const lastId = positive[positive.length - 1]!.rowId;
  let running = 0;
  for (const v of positive) {
    const units =
      v.rowId === lastId
        ? totalUnits - running
        : Math.min(
            totalUnits - running,
            Math.max(0, Math.round((totalUnits * v.val) / totalVal))
          );
    running += units;
    result.set(v.rowId, units / 100);
  }
  return result;
}

/**
 * Modal for creating or editing a Purchase Order along with multi-item line specifications,
 * 2-stage Coretax PPN preview, configurable platform fee, and optional lumpsum buy proration.
 */
export default function QuickPoModal({
  isOpen,
  onClose,
  editPoData,
  existingPos = [],
  masterItems,
  maxProjectNumber = 0,
  onSaved,
  onMasterItemCreated,
}: QuickPoModalProps) {
  const { companyConfig, hasPermission } = useUser();
  const isEditMode = Boolean(editPoData);
  const locationLabel = companyConfig.clientLocationLabel || "Plant";

  const clientList = useMemo(
    () =>
      masterItems
        .filter((m) => m.kind === "CLIENT" && m.active)
        .sort((a, b) => a.name.localeCompare(b.name, "id")),
    [masterItems]
  );

  const plantList = useMemo(
    () =>
      masterItems
        .filter((m) => m.kind === "PLANT" && m.active)
        .sort((a, b) => a.name.localeCompare(b.name, "id")),
    [masterItems]
  );

  const supplierList = useMemo(
    () => masterItems.filter((m) => m.kind === "SUPPLIER" && m.active),
    [masterItems]
  );

  const unitList = useMemo(
    () =>
      masterItems
        .filter((m) => m.kind === "UNIT" && m.active)
        .map((m) => m.code || m.name),
    [masterItems]
  );

  const [orderCategory, setOrderCategory] = useState<OrderCategory>("BARANG");
  const [clientName, setClientName] = useState("");
  const [poNumber, setPoNumber] = useState("");
  const [vsoNumber, setVsoNumber] = useState("");
  const [plant, setPlant] = useState("");
  const [poDate, setPoDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dueDate, setDueDate] = useState("");
  const [hasPpn, setHasPpn] = useState(true);
  const [isPadi, setIsPadi] = useState(true);
  const [notes, setNotes] = useState("");
  const [poFileUrl, setPoFileUrl] = useState("");
  const [poFileName, setPoFileName] = useState("");
  const [useLumpsumBuy, setUseLumpsumBuy] = useState(false);
  const [lumpsumBuyCost, setLumpsumBuyCost] = useState(0);
  const [items, setItems] = useState<PoItemFormRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [showCopyPoPicker, setShowCopyPoPicker] = useState(false);
  const [copyPoQuery, setCopyPoQuery] = useState("");
  const [copiedSourceLabel, setCopiedSourceLabel] = useState<string | null>(
    null
  );
  const [showExcelPaste, setShowExcelPaste] = useState(false);
  const [excelPasteRaw, setExcelPasteRaw] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const poNumberInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setModalError(null);
    setShowCopyPoPicker(false);
    setCopyPoQuery("");
    setCopiedSourceLabel(null);
    setShowExcelPaste(false);
    setExcelPasteRaw("");

    if (editPoData) {
      const { po, items: existingItems } = editPoData;
      setOrderCategory(po.orderCategory);
      setClientName(po.clientName);
      setPoNumber(po.poNumber);
      setVsoNumber(po.vsoNumber || "");
      setPlant(po.plant || "");
      setPoDate(po.poDate || new Date().toISOString().slice(0, 10));
      setDueDate(po.dueDate || "");
      setHasPpn(po.hasPpn);
      setIsPadi(po.isPadi);
      setNotes(po.notes || "");
      setPoFileUrl(po.poFileUrl || "");
      setPoFileName(po.poFileName || "");
      setUseLumpsumBuy(false);
      setLumpsumBuyCost(0);

      if (existingItems.length > 0) {
        setItems(
          existingItems.map((it, idx) => ({
            rowId: `edit-${idx}-${it.code}`,
            code: it.code,
            name: it.name,
            mmNumber: it.mmNumber || "",
            qty: it.qty || 1,
            unit: it.unit || "EA",
            poUnitPrice: it.poUnitPrice || 0,
            buyUnitPrice: it.buyUnitPrice || 0,
            supplierName: it.supplierName || "",
          }))
        );
      } else {
        setItems([
          {
            rowId: `row-${Date.now()}`,
            code: `A${maxProjectNumber + 1}`,
            name: "",
            mmNumber: "",
            qty: 1,
            unit: unitList[0] || "EA",
            poUnitPrice: 0,
            buyUnitPrice: 0,
            supplierName: "",
          },
        ]);
      }
    } else {
      const defaultClient =
        clientList[0]?.name || "PT Solusi Bangun Indonesia Tbk";
      const isSbi = defaultClient.toLowerCase().includes("solusi bangun indonesia");
      setOrderCategory("BARANG");
      setClientName(defaultClient);
      setPoNumber("");
      setVsoNumber("");
      setPlant(plantList[0]?.name || "");
      setPoDate(new Date().toISOString().slice(0, 10));
      setDueDate("");
      setHasPpn(true);
      setIsPadi(isSbi);
      setNotes("");
      setPoFileUrl("");
      setPoFileName("");
      setUseLumpsumBuy(false);
      setLumpsumBuyCost(0);
      setItems([
        {
          rowId: `row-${Date.now()}-1`,
          code: `A${maxProjectNumber + 1}`,
          name: "",
          mmNumber: "",
          qty: 1,
          unit: unitList[0] || "EA",
          poUnitPrice: 0,
          buyUnitPrice: 0,
          supplierName: "",
        },
      ]);
    }
  }, [isOpen, editPoData, clientList, plantList, unitList, maxProjectNumber]);

  const proratedPreview = useMemo(
    () =>
      useLumpsumBuy && lumpsumBuyCost > 0
        ? previewProrateBuy(items, lumpsumBuyCost)
        : null,
    [useLumpsumBuy, lumpsumBuyCost, items]
  );

  const filteredCopyPos = useMemo(() => {
    if (isEditMode || existingPos.length === 0) return [];
    const q = copyPoQuery.trim().toLowerCase();
    const list = q
      ? existingPos.filter(
          ({ po, items: poItems }) =>
            po.id.toLowerCase().includes(q) ||
            po.poNumber.toLowerCase().includes(q) ||
            po.clientName.toLowerCase().includes(q) ||
            (po.plant ?? "").toLowerCase().includes(q) ||
            poItems.some((it) => it.name.toLowerCase().includes(q))
        )
      : existingPos;
    return list.slice(0, 8);
  }, [isEditMode, existingPos, copyPoQuery]);

  const parsedPasteRows = useMemo(
    () => (excelPasteRaw.trim() ? parsePastedPoRows(excelPasteRaw) : []),
    [excelPasteRaw]
  );

  const validPasteRows = useMemo(
    () => parsedPasteRows.filter((r) => r.valid),
    [parsedPasteRows]
  );

  function handleCopyFromPo(source: PurchaseOrderWithItemsDTO) {
    const { po, items: srcItems } = source;
    setOrderCategory(po.orderCategory);
    setClientName(po.clientName);
    setPlant(po.plant || "");
    setPoNumber("");
    setVsoNumber("");
    setPoDate(getJakartaTodayIso());
    setDueDate("");
    setHasPpn(po.hasPpn);
    setIsPadi(po.isPadi);
    setNotes(po.notes || "");
    setPoFileUrl("");
    setPoFileName("");
    setUseLumpsumBuy(false);
    setLumpsumBuyCost(0);

    const now = Date.now();
    if (srcItems.length > 0) {
      setItems(
        srcItems.map((it, idx) => ({
          rowId: `copy-${now}-${idx}`,
          code: `A${maxProjectNumber + 1 + idx}`,
          name: it.name,
          mmNumber: "",
          qty: it.qty || 1,
          unit: it.unit || unitList[0] || "EA",
          poUnitPrice: it.poUnitPrice || 0,
          buyUnitPrice: 0,
          supplierName: "",
        }))
      );
    }
    setCopiedSourceLabel(
      `Disalin dari PO ${po.poNumber} (${srcItems.length} item) — silakan isi Nomor PO baru.`
    );
    setShowCopyPoPicker(false);
    setCopyPoQuery("");
    setTimeout(() => poNumberInputRef.current?.focus(), 50);
  }

  function handleApplyPastedRows(replaceEmpty: boolean) {
    if (validPasteRows.length === 0) return;
    const now = Date.now();
    setItems((prev) => {
      const kept = replaceEmpty
        ? prev.filter(
            (row) => row.name.trim().length > 0 || row.poUnitPrice > 0
          )
        : prev;
      const appended: PoItemFormRow[] = validPasteRows.map((row, idx) => ({
        rowId: `paste-${now}-${idx}`,
        code: "",
        name: row.name,
        mmNumber: row.mmNumber,
        qty: row.qty,
        unit: row.unit || unitList[0] || "EA",
        poUnitPrice: row.poUnitPrice,
        buyUnitPrice: 0,
        supplierName: "",
      }));
      const merged = [...kept, ...appended];
      return merged.map((row, idx) => ({
        ...row,
        code: row.code || `A${maxProjectNumber + 1 + idx}`,
      }));
    });
    setExcelPasteRaw("");
    setShowExcelPaste(false);
  }

  const totals = useMemo(() => {
    let nilaiBarang = 0;
    let totalBuy = 0;
    for (const it of items) {
      const qty = it.qty > 0 ? it.qty : 1;
      nilaiBarang = roundPrecision(
        nilaiBarang + roundPrecision(qty * (it.poUnitPrice || 0))
      );
      if (proratedPreview) {
        totalBuy = roundPrecision(
          totalBuy + (proratedPreview.get(it.rowId) ?? 0)
        );
      } else {
        totalBuy = roundPrecision(
          totalBuy + roundPrecision(qty * (it.buyUnitPrice || 0))
        );
      }
    }
    const tax = calculatePoTax(nilaiBarang, hasPpn);
    const platformFee = calculatePlatformFee(
      nilaiBarang,
      companyConfig.platformFeeEnabled && isPadi,
      companyConfig.platformFeeRate
    );
    const pph23 =
      orderCategory === "JASA"
        ? Math.round(nilaiBarang * TAX_RATES.PPH23_SERVICE_RATE)
        : 0;
    const grossMargin = roundPrecision(nilaiBarang - totalBuy);
    const netMargin = roundPrecision(
      nilaiBarang - totalBuy - platformFee - pph23
    );

    return {
      nilaiBarang,
      dpp: tax.dpp,
      ppn: tax.ppn,
      contractValue: tax.contractValue,
      platformFee,
      pph23,
      totalBuy,
      grossMargin,
      netMargin,
    };
  }, [
    items,
    hasPpn,
    isPadi,
    orderCategory,
    proratedPreview,
    companyConfig.platformFeeEnabled,
    companyConfig.platformFeeRate,
  ]);

  function handleAddRow() {
    setItems((prev) => {
      let maxNum = maxProjectNumber;
      for (const it of prev) {
        const m = it.code.match(/^A(\d+)$/i);
        if (m) {
          const n = parseInt(m[1]!, 10);
          if (n > maxNum) maxNum = n;
        }
      }
      return [
        ...prev,
        {
          rowId: `row-${Date.now()}-${prev.length + 1}`,
          code: `A${maxNum + 1}`,
          name: "",
          mmNumber: "",
          qty: 1,
          unit: unitList[0] || "EA",
          poUnitPrice: 0,
          buyUnitPrice: 0,
          supplierName: "",
        },
      ];
    });
  }

  function handleRemoveRow(rowId: string) {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((r) => r.rowId !== rowId));
  }

  function handleUpdateRow<K extends keyof PoItemFormRow>(
    rowId: string,
    field: K,
    val: PoItemFormRow[K]
  ) {
    setItems((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, [field]: val } : r))
    );
  }

  async function handleQuickAddSupplier(name: string): Promise<MasterDataDTO | void> {
    if (!hasPermission("master.create")) return;
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "SUPPLIER", name, active: true }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      item?: MasterDataDTO;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.item) {
      throw new Error(json.error || "Gagal menambahkan supplier.");
    }
    onMasterItemCreated?.(json.item);
    return json.item;
  }

  async function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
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
      fd.append("category", "PO_KLIEN");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = (await res.json()) as {
        ok?: boolean;
        url?: string;
        fileName?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.url) {
        setModalError(json.error || "Gagal mengunggah berkas PO.");
        return;
      }
      setPoFileUrl(json.url);
      setPoFileName(json.fileName || file.name);
    } catch {
      setModalError("Terjadi gangguan jaringan saat mengunggah berkas PO.");
    }
  }

  async function handleSubmit() {
    setModalError(null);
    if (!poNumber.trim()) {
      setModalError("Nomor PO Klien wajib diisi.");
      return;
    }
    if (!clientName.trim()) {
      setModalError("Nama klien wajib diisi.");
      return;
    }
    if (dueDate && poDate && dueDate < poDate) {
      setModalError(
        "Tanggal jatuh tempo tidak boleh lebih awal dari tanggal PO."
      );
      return;
    }
    if (poFileUrl && !isSafeAssetUrl(poFileUrl, { allowPdfDataUri: true })) {
      setModalError("URL berkas PO tidak valid.");
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (!it.name.trim()) {
        setModalError(`Nama barang/jasa pada baris #${i + 1} wajib diisi.`);
        return;
      }
      if (!it.qty || it.qty <= 0) {
        setModalError(`Quantity pada baris #${i + 1} harus lebih dari 0.`);
        return;
      }
      if (it.poUnitPrice <= 0) {
        setModalError(
          `Harga satuan PO pada baris #${i + 1} harus lebih dari Rp 0.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/purchase-orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          isEditMode,
          po: {
            ...(editPoData ? { id: editPoData.po.id } : {}),
            poNumber: poNumber.trim(),
            vsoNumber: vsoNumber.trim() || null,
            clientName: clientName.trim(),
            plant: plant.trim(),
            poDate: poDate || null,
            dueDate: dueDate || null,
            orderCategory,
            isPadi,
            hasPpn,
            notes: notes.trim() || null,
            poFileUrl: poFileUrl.trim() || null,
            poFileName: poFileName.trim() || null,
          },
          ...(useLumpsumBuy && lumpsumBuyCost > 0
            ? { lumpsumBuyCost }
            : {}),
          items: items.map((it) => ({
            ...(it.code.trim() ? { code: it.code.trim().toUpperCase() } : {}),
            name: it.name.trim(),
            mmNumber: orderCategory === "BARANG" ? it.mmNumber.trim() || null : null,
            qty: it.qty || 1,
            unit: (it.unit || "EA").trim().toUpperCase(),
            poUnitPrice: it.poUnitPrice || 0,
            ...(!useLumpsumBuy && it.buyUnitPrice > 0
              ? { buyUnitPrice: it.buyUnitPrice }
              : {}),
            supplierName: it.supplierName.trim() || null,
          })),
        }),
      });

      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal menyimpan data PO.");
        return;
      }

      await onSaved();
      onClose();
    } catch (err: unknown) {
      setModalError(
        err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan PO."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!isOpen) return null;

  return (
    <ModalShell
      title={
        isEditMode
          ? `Edit Purchase Order (${editPoData?.po.poNumber || ""})`
          : "Input PO / Kontrak Klien Baru"
      }
      subtitle="1 Purchase Order dapat memuat 1 atau beberapa baris item barang/jasa dengan perhitungan PPN 2-tahap Coretax otomatis"
      size="2xl"
      onClose={() => {
        if (!saving) onClose();
      }}
      footer={
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-bold bg-slate-100 px-2 py-0.5 rounded border border-line text-ink">
              {items.length} Item
            </span>
            <span>Nilai Barang: {formatIDR(totals.nilaiBarang)}</span>
            <span>·</span>
            <span>
              Total Kontrak:{" "}
              <strong className="font-mono text-ink">
                {formatIDR(totals.contractValue)}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2 justify-end">
            <Button variant="unstyled"
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-ink-muted hover:bg-slate-100 rounded-xl border border-line cursor-pointer disabled:opacity-50"
            >
              Batal
            </Button>
            <Button variant="unstyled"
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="px-5 py-2 text-xs font-bold text-white bg-accent-strong hover:bg-accent-strong-hover rounded-xl shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{isEditMode ? "Simpan Perubahan PO" : "Simpan PO Baru"}</span>
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {modalError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{modalError}</span>
          </div>
        )}

        {/* Copy from Previous PO Bar (Create Mode) */}
        {!isEditMode && existingPos.length > 0 && (
          <div className="p-3 rounded-xl bg-accent-soft/60 border border-accent/30 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-blue-900">
                <span className="font-bold">Repeat Order?</span>{" "}
                <span className="text-accent-strong">
                  Salin klien, {locationLabel.toLowerCase()}, dan daftar item dari PO sebelumnya.
                </span>
              </div>
              <Button variant="unstyled"
                type="button"
                onClick={() => setShowCopyPoPicker((v) => !v)}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-blue-100 text-blue-800 border border-blue-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {showCopyPoPicker ? "Tutup Pilihan PO" : "Salin dari PO Lama"}
                </span>
              </Button>
            </div>

            {copiedSourceLabel && (
              <div className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{copiedSourceLabel}</span>
                </span>
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setCopiedSourceLabel(null)}
                  className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            )}

            {showCopyPoPicker && (
              <div className="bg-white rounded-xl border border-accent/30 p-2.5 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-2.5" />
                  <Input unstyled
                    type="text"
                    value={copyPoQuery}
                    onChange={(e) => setCopyPoQuery(e.target.value)}
                    placeholder="Cari nomor PO, klien, atau nama barang..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {filteredCopyPos.length === 0 ? (
                    <div className="py-3 text-center text-[11px] text-ink-subtle">
                      Tidak ada PO lama yang cocok.
                    </div>
                  ) : (
                    filteredCopyPos.map((entry) => (
                      <Button variant="unstyled"
                        key={entry.po.id}
                        type="button"
                        onClick={() => handleCopyFromPo(entry)}
                        className="w-full py-2 px-2.5 text-left hover:bg-accent-soft/70 rounded-lg flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-[11px] text-accent-strong">
                              {entry.po.id}
                            </span>
                            <span className="font-mono font-bold text-xs text-ink truncate">
                              {entry.po.poNumber}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-ink-muted font-semibold">
                              {entry.items.length} item
                            </span>
                          </div>
                          <div className="text-[11px] text-ink-muted truncate">
                            {entry.po.clientName} · {entry.po.plant || "-"}
                          </div>
                        </div>
                        <span className="text-[11px] font-bold text-accent-strong shrink-0">
                          Salin
                        </span>
                      </Button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Header Info */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-xl bg-canvas border border-line">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Kategori Order
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <Button variant="unstyled"
                type="button"
                onClick={() => setOrderCategory("BARANG")}
                className={`py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                  orderCategory === "BARANG"
                    ? "bg-accent-strong text-white border-blue-600"
                    : "bg-white text-slate-700 border-slate-300"
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>BARANG</span>
              </Button>
              <Button variant="unstyled"
                type="button"
                onClick={() => setOrderCategory("JASA")}
                className={`py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                  orderCategory === "JASA"
                    ? "bg-purple-600 text-white border-purple-600"
                    : "bg-white text-slate-700 border-slate-300"
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>JASA</span>
              </Button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Nomor PO Klien *
            </label>
            <Input unstyled
              ref={poNumberInputRef}
              type="text"
              value={poNumber}
              onChange={(e) => setPoNumber(e.target.value)}
              placeholder="Contoh: 7230016020"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Nomor VSO / Referensi Platform
            </label>
            <Input unstyled
              type="text"
              value={vsoNumber}
              onChange={(e) => setVsoNumber(e.target.value)}
              placeholder="Opsional (VSO-...)"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Klien / Perusahaan *
            </label>
            <Input unstyled
              type="text"
              list="quick-po-client-list"
              value={clientName}
              onChange={(e) => {
                const v = e.target.value;
                setClientName(v);
                if (v.toLowerCase().includes("solusi bangun indonesia")) {
                  setIsPadi(true);
                }
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
            />
            <datalist id="quick-po-client-list">
              {clientList.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              {locationLabel}
            </label>
            <Input unstyled
              type="text"
              list="quick-po-plant-list"
              value={plant}
              onChange={(e) => setPlant(e.target.value)}
              placeholder={`Pilih atau ketik ${locationLabel}`}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
            />
            <datalist id="quick-po-plant-list">
              {plantList.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Tanggal PO
              </label>
              <Input unstyled
                type="date"
                value={poDate}
                onChange={(e) => setPoDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Due Date
              </label>
              <Input unstyled
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 md:col-span-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={hasPpn}
                onChange={(e) => setHasPpn(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-accent-strong"
              />
              <span>Kenakan PPN 12% (DPP 11/12 Coretax)</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isPadi}
                onChange={(e) => setIsPadi(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600"
              />
              <span>
                Transaksi {companyConfig.platformFeeLabel || "Platform"} (
                {(companyConfig.platformFeeRate * 100).toFixed(2).replace(/\.?0+$/, "")}%)
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/*"
              onChange={handleFilePick}
              className="hidden"
            />
            <Button variant="unstyled"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-bold text-accent-strong bg-accent-soft hover:bg-blue-100 border border-accent/30 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{poFileName ? poFileName : "Lampirkan PDF/Foto PO"}</span>
            </Button>
          </div>
        </div>

        {/* Lumpsum Proration Option */}
        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-900 cursor-pointer">
            <input
              type="checkbox"
              checked={useLumpsumBuy}
              onChange={(e) => setUseLumpsumBuy(e.target.checked)}
              className="w-4 h-4 rounded border-amber-400 text-amber-600"
            />
            <span>
              Prorasi Modal Beli Lumpsum Otomatis (dibagi proporsional ke semua item)
            </span>
          </label>
          {useLumpsumBuy && (
            <div className="w-full sm:w-64">
              <CurrencyInput
                value={lumpsumBuyCost}
                onChange={setLumpsumBuyCost}
                placeholder="Total Modal Beli Lumpsum"
                className="w-full px-3 py-1.5 text-xs font-mono font-bold border border-amber-300 rounded-xl bg-white"
              />
            </div>
          )}
        </div>

        {/* Line Items Table */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Rincian Item PO ({items.length})
            </h4>
            <div className="flex items-center gap-2">
              {!isEditMode && (
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setShowExcelPaste((v) => !v)}
                  className={`px-3 py-1.5 text-xs font-bold border rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    showExcelPaste
                      ? "bg-accent-strong text-white border-indigo-600"
                      : "text-accent-strong bg-accent-soft hover:bg-indigo-100 border-accent/30"
                  }`}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste dari Excel</span>
                </Button>
              )}
              <Button variant="unstyled"
                type="button"
                onClick={handleAddRow}
                className="px-3 py-1.5 text-xs font-bold text-accent-strong bg-accent-soft hover:bg-blue-100 border border-accent/30 rounded-xl inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Baris Item</span>
              </Button>
            </div>
          </div>

          {!isEditMode && showExcelPaste && (
            <div className="p-3.5 rounded-xl bg-accent-soft/60 border border-accent/30 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-indigo-950">
                    Tempel Langsung dari Excel / Google Sheets
                  </div>
                  <div className="text-[11px] text-indigo-800 mt-0.5">
                    Format didukung (dipisah Tab atau titik koma):{" "}
                    <span className="font-mono">
                      Nama | Qty | Harga
                    </span>
                    ,{" "}
                    <span className="font-mono">
                      Nama | Qty | Satuan | Harga
                    </span>
                    , atau{" "}
                    <span className="font-mono">
                      No MM | Nama | Qty | Satuan | Harga
                    </span>
                    .
                  </div>
                </div>
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setShowExcelPaste(false)}
                  className="p-1 rounded-lg hover:bg-indigo-100 text-accent-strong cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <textarea
                rows={4}
                value={excelPasteRaw}
                onChange={(e) => setExcelPasteRaw(e.target.value)}
                placeholder={
                  "Valve DN50 Stainless\t2\tEA\t1.250.000\nGasket Spiral Wound\t10\tPCS\t75.000"
                }
                className="w-full px-3 py-2 text-xs font-mono border border-indigo-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
              />

              {parsedPasteRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-emerald-700">
                      Valid: {validPasteRows.length} baris
                    </span>
                    {parsedPasteRows.length - validPasteRows.length > 0 && (
                      <span className="text-rose-700">
                        Perlu diperbaiki:{" "}
                        {parsedPasteRows.length - validPasteRows.length} baris
                      </span>
                    )}
                  </div>
                  <div className="max-h-40 overflow-y-auto bg-white rounded-xl border border-line">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-canvas text-ink-muted font-bold border-b border-line">
                        <tr>
                          <th className="py-1.5 px-2">MM</th>
                          <th className="py-1.5 px-2">Nama Barang</th>
                          <th className="py-1.5 px-2 text-right">Qty</th>
                          <th className="py-1.5 px-2">Satuan</th>
                          <th className="py-1.5 px-2 text-right">Harga PO</th>
                          <th className="py-1.5 px-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedPasteRows.map((row, idx) => (
                          <tr
                            key={`paste-prev-${idx}`}
                            className={row.valid ? "" : "bg-rose-50/70"}
                          >
                            <td className="py-1.5 px-2 font-mono text-ink-muted">
                              {row.mmNumber || "-"}
                            </td>
                            <td className="py-1.5 px-2 font-semibold text-ink truncate max-w-[200px]">
                              {row.name || "-"}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {row.qty}
                            </td>
                            <td className="py-1.5 px-2">{row.unit}</td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {formatIDR(row.poUnitPrice)}
                            </td>
                            <td className="py-1.5 px-2">
                              {row.valid ? (
                                <span className="text-emerald-700 font-bold">
                                  Siap
                                </span>
                              ) : (
                                <span className="text-rose-700 font-semibold">
                                  {row.reason}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button variant="unstyled"
                      type="button"
                      disabled={validPasteRows.length === 0}
                      onClick={() => handleApplyPastedRows(true)}
                      className="px-3 py-1.5 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      Ganti Baris Kosong ({validPasteRows.length} Item)
                    </Button>
                    <Button variant="unstyled"
                      type="button"
                      disabled={validPasteRows.length === 0}
                      onClick={() => handleApplyPastedRows(false)}
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-accent-soft text-indigo-800 border border-indigo-300 text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      Tambahkan ke Daftar Item
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            {items.map((it, idx) => {
              const lineBeforeTax = roundPrecision(
                (it.qty || 1) * (it.poUnitPrice || 0)
              );
              const lineBuy = proratedPreview
                ? proratedPreview.get(it.rowId) ?? 0
                : roundPrecision((it.qty || 1) * (it.buyUnitPrice || 0));

              return (
                <div
                  key={it.rowId}
                  className="p-3.5 rounded-xl border border-line bg-white space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-ink-muted">
                        Item #{idx + 1}
                      </span>
                      <Input unstyled
                        type="text"
                        value={it.code}
                        onChange={(e) =>
                          handleUpdateRow(
                            it.rowId,
                            "code",
                            e.target.value.toUpperCase()
                          )
                        }
                        placeholder="Kode (auto)"
                        className="w-24 px-2 py-1 text-xs font-mono font-bold border border-slate-300 rounded-lg bg-canvas"
                      />
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono">
                      <span className="text-ink-muted">
                        Nilai:{" "}
                        <strong className="text-ink">
                          {formatIDR(lineBeforeTax)}
                        </strong>
                      </span>
                      {lineBuy > 0 && (
                        <span className="text-amber-700">
                          Modal: <strong>{formatIDR(lineBuy)}</strong>
                        </span>
                      )}
                      {items.length > 1 && (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => handleRemoveRow(it.rowId)}
                          className="p-1 text-ink-subtle hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                          title="Hapus baris item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                        Nama Barang / Lingkup Jasa *
                      </label>
                      <Input unstyled
                        type="text"
                        value={it.name}
                        onChange={(e) =>
                          handleUpdateRow(it.rowId, "name", e.target.value)
                        }
                        placeholder="Deskripsi item sesuai PO..."
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>

                    {orderCategory === "BARANG" && (
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                          No. Material (MM)
                        </label>
                        <Input unstyled
                          type="text"
                          value={it.mmNumber}
                          onChange={(e) =>
                            handleUpdateRow(it.rowId, "mmNumber", e.target.value)
                          }
                          placeholder="MM SAP"
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    )}

                    <div
                      className={
                        orderCategory === "BARANG"
                          ? "sm:col-span-2"
                          : "sm:col-span-3"
                      }
                    >
                      <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                        Qty &amp; Satuan
                      </label>
                      <div className="flex gap-1">
                        <Input unstyled
                          type="number"
                          min={0.01}
                          step="any"
                          value={it.qty}
                          onChange={(e) =>
                            handleUpdateRow(
                              it.rowId,
                              "qty",
                              Math.max(0, Number(e.target.value))
                            )
                          }
                          className="w-16 px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                        />
                        <Input unstyled
                          type="text"
                          list="quick-po-unit-list"
                          value={it.unit}
                          onChange={(e) =>
                            handleUpdateRow(
                              it.rowId,
                              "unit",
                              e.target.value.toUpperCase()
                            )
                          }
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    <div
                      className={
                        orderCategory === "BARANG"
                          ? "sm:col-span-3"
                          : "sm:col-span-4"
                      }
                    >
                      <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                        Harga Satuan PO (Sebelum PPN) *
                      </label>
                      <CurrencyInput
                        value={it.poUnitPrice}
                        onChange={(val) =>
                          handleUpdateRow(it.rowId, "poUnitPrice", val)
                        }
                        className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                        Supplier (Opsional)
                      </label>
                      <SupplierSelect
                        value={it.supplierName}
                        onChange={(val) =>
                          handleUpdateRow(it.rowId, "supplierName", val)
                        }
                        suppliers={supplierList}
                        onQuickAdd={
                          hasPermission("master.create")
                            ? handleQuickAddSupplier
                            : undefined
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                        {useLumpsumBuy
                          ? "Modal Beli (Hasil Prorasi Lumpsum)"
                          : "Harga Beli Satuan (Opsional)"}
                      </label>
                      {useLumpsumBuy ? (
                        <Input unstyled
                          type="text"
                          disabled
                          value={formatIDR(lineBuy)}
                          className="w-full px-3 py-2 text-xs font-mono font-bold bg-amber-50 text-amber-900 border border-amber-200 rounded-xl cursor-not-allowed"
                        />
                      ) : (
                        <CurrencyInput
                          value={it.buyUnitPrice}
                          onChange={(val) =>
                            handleUpdateRow(it.rowId, "buyUnitPrice", val)
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-xl bg-white"
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <datalist id="quick-po-unit-list">
            {unitList.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </div>

        {/* Live Tax & Margin Preview */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3.5 rounded-xl bg-slate-900 text-white text-xs">
          <div>
            <div className="text-[10px] text-ink-subtle">DPP (11/12)</div>
            <div className="font-mono font-bold mt-0.5">
              {formatIDR(totals.dpp)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-ink-subtle">PPN 12%</div>
            <div className="font-mono font-bold text-blue-300 mt-0.5">
              {formatIDR(totals.ppn)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-ink-subtle">Total Kontrak</div>
            <div className="font-mono font-extrabold text-white mt-0.5">
              {formatIDR(totals.contractValue)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-ink-subtle">
              Fee {companyConfig.platformFeeLabel || "Platform"}
            </div>
            <div className="font-mono font-bold text-amber-300 mt-0.5">
              {formatIDR(totals.platformFee)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-ink-subtle">
              Est. Margin Bersih (Non-PPN)
            </div>
            <div className="font-mono font-extrabold text-emerald-300 mt-0.5">
              {formatIDR(totals.netMargin)}
            </div>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
