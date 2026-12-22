"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FilePlus2,
  Package,
  Plus,
  Save,
  Scissors,
  Settings2,
  Trash2,
} from "lucide-react";
import type { CompanyProfileDTO } from "@/services/admin/company-service";
import type { GeneratedDocumentDTO } from "@/services/documents/generated-doc-service";
import type { GeneratorProjectOption } from "@/components/documents/BastSjGeneratorPanel";
import {
  LABEL_PAPER_PRESETS,
  LabelPaperPreset,
  ShippingLabelCard,
  ShippingLabelContentMode,
  ShippingLabelItem,
  ShippingLabelPoGroup,
  ShippingLabelSettings,
  createDefaultShippingLabelSettings,
  createEmptyShippingLabelCard,
  downloadShippingLabelPdf,
  expandLabelsByCopies,
} from "@/lib/pdf/shipping-label-pdf";
import ShippingLabelPreview from "@/components/documents/ShippingLabelPreview";

interface ShippingLabelGeneratorPanelProps {
  company: CompanyProfileDTO;
  projects: GeneratorProjectOption[];
  viewMode: "SPLIT" | "EDITOR" | "PREVIEW";
  externalLoadDoc?: GeneratedDocumentDTO | null;
  onExternalLoadConsumed?: () => void;
  onSavedToHistory?: (doc: GeneratedDocumentDTO, msg: string) => void;
}

interface PoOptionSummary {
  poNumber: string;
  clientName: string;
  plant: string;
  items: ShippingLabelItem[];
}

export default function ShippingLabelGeneratorPanel({
  company,
  projects,
  viewMode,
  externalLoadDoc,
  onExternalLoadConsumed,
  onSavedToHistory,
}: ShippingLabelGeneratorPanelProps) {
  const defaultSenderName = company.name || "PT. Mitra Handal Core";
  const defaultSenderPhone = company.phone || "";

  const [docId, setDocId] = useState<string | null>(null);
  const [batchTitle, setBatchTitle] = useState<string>("");
  const [settings, setSettings] = useState<ShippingLabelSettings>(() =>
    createDefaultShippingLabelSettings(defaultSenderName, defaultSenderPhone)
  );
  const [labels, setLabels] = useState<ShippingLabelCard[]>(() => [
    createEmptyShippingLabelCard(),
  ]);
  const [poPickerSearch, setPoPickerSearch] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Daftar Plant / Klien diturunkan dari proyek aktif
  const plantOptions = useMemo(() => {
    const map = new Map<
      string,
      { id: string; kind: "CLIENT" | "PLANT"; name: string; phone: string; address: string }
    >();
    for (const p of projects || []) {
      const client = p.clientName?.trim();
      if (client && !map.has(`CLIENT:${client}`)) {
        map.set(`CLIENT:${client}`, {
          id: `client-${map.size}`,
          kind: "CLIENT",
          name: client,
          phone: "",
          address: "",
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [projects]);

  // Daftar PIC (opsional, dinamis)
  const picOptions = useMemo(
    () => [] as Array<{ id: string; name: string; phone?: string; plant?: string; clientName?: string }>,
    []
  );

  // Kelompokkan seluruh item proyek per Nomor PO (bukan yang DIBATALKAN)
  const poOptions = useMemo<PoOptionSummary[]>(() => {
    const map = new Map<string, PoOptionSummary>();
    for (const proj of projects || []) {
      const poRaw = (proj.poNumber || "").trim();
      if (!poRaw) continue;
      if ((proj.workStatus || "").toUpperCase().includes("BATAL")) {
        continue;
      }

      const existing = map.get(poRaw);
      const item: ShippingLabelItem = {
        projectCode: proj.code,
        mmNumber: proj.mmNumber || "",
        name: proj.name || "",
        qty: Number(proj.qty) || 1,
        unit: proj.unit || "ea",
        maxQty: Number(proj.qty) || 1,
        selected: true,
      };

      if (existing) {
        existing.items.push(item);
      } else {
        map.set(poRaw, {
          poNumber: poRaw,
          clientName: proj.clientName || "",
          plant: "",
          items: [item],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      b.poNumber.localeCompare(a.poNumber)
    );
  }, [projects]);

  // Muat kembali dari tab Riwayat Dokumen jika dipilih
  useEffect(() => {
    if (!externalLoadDoc || externalLoadDoc.docType !== "SHIPPING_LABEL") return;
    const payload = (externalLoadDoc.payload || {}) as Record<string, any>;
    setDocId(externalLoadDoc.id);
    setBatchTitle(externalLoadDoc.title || "");
    if (payload.settings) {
      setSettings({
        ...createDefaultShippingLabelSettings(defaultSenderName, defaultSenderPhone),
        ...payload.settings,
      });
    }
    if (Array.isArray(payload.labels) && payload.labels.length > 0) {
      setLabels(payload.labels);
    }
    onExternalLoadConsumed?.();
  }, [externalLoadDoc, defaultSenderName, defaultSenderPhone, onExternalLoadConsumed]);

  const updateSettings = <K extends keyof ShippingLabelSettings>(
    key: K,
    value: ShippingLabelSettings[K]
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const applyQuickPreset = (
    preset: LabelPaperPreset,
    layoutMode: "GRID" | "EXACT_MM",
    cols: number,
    rows: number,
    marginMm = 8,
    gapMm = 5
  ) => {
    setSettings((prev) => ({
      ...prev,
      paperPreset: preset,
      orientation: "portrait",
      layoutMode,
      cols,
      rows,
      marginMm,
      gapMm,
    }));
  };

  const updateCard = (
    cardId: string,
    updater: (card: ShippingLabelCard) => ShippingLabelCard
  ) => {
    setLabels((prev) => prev.map((c) => (c.id === cardId ? updater(c) : c)));
  };

  const handleAddCard = (contentMode: ShippingLabelContentMode) => {
    const card = createEmptyShippingLabelCard();
    card.contentMode = contentMode;
    setLabels((prev) => [...prev, card]);
  };

  const handleDuplicateCard = (cardId: string) => {
    setLabels((prev) => {
      const idx = prev.findIndex((c) => c.id === cardId);
      if (idx < 0) return prev;
      const clone: ShippingLabelCard = {
        ...JSON.parse(JSON.stringify(prev[idx])),
        id: `LBL-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
  };

  const handleDeleteCard = (cardId: string) => {
    setLabels((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((c) => c.id !== cardId);
    });
  };

  const handleMoveCard = (cardId: string, dir: -1 | 1) => {
    setLabels((prev) => {
      const idx = prev.findIndex((c) => c.id === cardId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleSelectPlant = (cardId: string, masterId: string) => {
    const found = plantOptions.find((m) => m.id === masterId);
    if (!found) return;
    updateCard(cardId, (card) => ({
      ...card,
      recipientCompany:
        found.kind === "CLIENT" ? found.name : card.recipientCompany || found.name,
      recipientPlant: found.kind === "PLANT" ? found.name : card.recipientPlant || "",
      recipientPhone: found.phone || card.recipientPhone,
      recipientAddress: found.address || card.recipientAddress,
    }));
  };

  const handleSelectPic = (cardId: string, picId: string) => {
    const found = picOptions.find((p) => p.id === picId);
    if (!found) return;
    updateCard(cardId, (card) => ({
      ...card,
      recipientPic: found.name.toLowerCase().startsWith("yth")
        ? found.name
        : `Yth. ${found.name}`,
      recipientPhone: found.phone || card.recipientPhone,
      recipientPlant: found.plant || card.recipientPlant,
    }));
  };

  const handleAddPoToCard = (cardId: string, poNumber: string) => {
    const po = poOptions.find((p) => p.poNumber === poNumber);
    if (!po) return;
    updateCard(cardId, (card) => {
      const alreadyExists = card.poGroups.some((g) => g.poNumber === po.poNumber);
      if (alreadyExists) return card;

      const newGroup: ShippingLabelPoGroup = {
        poNumber: po.poNumber,
        items: po.items.map((it) => ({ ...it, selected: true })),
      };

      return {
        ...card,
        recipientCompany: card.recipientCompany || po.clientName || "",
        recipientPlant: card.recipientPlant || po.plant || "",
        poGroups: [...card.poGroups, newGroup],
      };
    });
    setPoPickerSearch((prev) => ({ ...prev, [cardId]: "" }));
  };

  const handleRemovePoFromCard = (cardId: string, poNumber: string) => {
    updateCard(cardId, (card) => ({
      ...card,
      poGroups: card.poGroups.filter((g) => g.poNumber !== poNumber),
    }));
  };

  const handleTogglePoItem = (
    cardId: string,
    poNumber: string,
    itemIndex: number
  ) => {
    updateCard(cardId, (card) => ({
      ...card,
      poGroups: card.poGroups.map((g) => {
        if (g.poNumber !== poNumber) return g;
        return {
          ...g,
          items: g.items.map((it, idx) =>
            idx === itemIndex ? { ...it, selected: !it.selected } : it
          ),
        };
      }),
    }));
  };

  const handleUpdatePoItemQty = (
    cardId: string,
    poNumber: string,
    itemIndex: number,
    qty: number
  ) => {
    updateCard(cardId, (card) => ({
      ...card,
      poGroups: card.poGroups.map((g) => {
        if (g.poNumber !== poNumber) return g;
        return {
          ...g,
          items: g.items.map((it, idx) =>
            idx === itemIndex ? { ...it, qty: Math.max(0, qty) } : it
          ),
        };
      }),
    }));
  };

  const handleSaveToHistory = async () => {
    setErrorMsg(null);
    setIsSaving(true);
    try {
      const expandedCount = expandLabelsByCopies(labels).length;
      const firstRec =
        labels[0]?.recipientPlant ||
        labels[0]?.recipientCompany ||
        labels[0]?.recipientPic ||
        "Paket";
      const allPos = Array.from(
        new Set(
          labels.flatMap((c) => c.poGroups.map((g) => g.poNumber).filter(Boolean))
        )
      );
      const docNumber =
        allPos.length === 1
          ? `LBL-${allPos[0]}`
          : allPos.length > 1
            ? `LBL-${allPos.length}PO`
            : `LBL-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;
      const title =
        batchTitle.trim() ||
        `Label Paket (${expandedCount} label) - ${firstRec}`;

      const res = await fetch("/api/generated-documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: docId || undefined,
          docType: "SHIPPING_LABEL",
          docNumber,
          title,
          clientName: firstRec,
          date: new Date().toISOString().slice(0, 10),
          hasPpn: false,
          subtotal: 0,
          dppAmount: 0,
          ppnAmount: 0,
          totalAmount: 0,
          payload: {
            settings,
            labels,
          },
        }),
      });
      const json = (await res.json()) as {
        data?: GeneratedDocumentDTO;
        error?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || "Gagal menyimpan label paket.");
      }

      setDocId(json.data.id);
      onSavedToHistory?.(
        json.data,
        `Label paket (${expandedCount} label) berhasil disimpan ke riwayat!`
      );
    } catch (err) {
      setErrorMsg((err as Error)?.message || "Gagal menyimpan label paket.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadPdf = () => {
    setErrorMsg(null);
    setIsDownloading(true);
    try {
      downloadShippingLabelPdf(labels, settings);
    } catch (err) {
      setErrorMsg((err as Error)?.message || "Gagal membuat PDF label paket.");
    } finally {
      setIsDownloading(false);
    }
  };

  const totalExpanded = useMemo(
    () => expandLabelsByCopies(labels).length,
    [labels]
  );

  const showEditor = viewMode === "SPLIT" || viewMode === "EDITOR";
  const showPreview = viewMode === "SPLIT" || viewMode === "PREVIEW";

  return (
    <div
      className={`grid gap-5 ${
        viewMode === "SPLIT" ? "xl:grid-cols-12" : "grid-cols-1"
      }`}
    >
      {/* ==================== PANEL EDITOR ==================== */}
      {showEditor && (
        <div
          className={`space-y-4 ${
            viewMode === "SPLIT" ? "xl:col-span-6" : "max-w-4xl"
          }`}
        >
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {errorMsg}
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-line dark:border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Package className="w-4 h-4 text-sky-600 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-ink dark:text-white truncate">
                  Label Alamat Paket ({totalExpanded} label)
                </div>
                <div className="text-[11px] text-ink-muted">
                  Atur ukuran kertas, hemat halaman, multi-PO/parsial &amp; custom
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="unstyled"
                type="button"
                onClick={handleSaveToHistory}
                disabled={isSaving}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-canvas dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? "Menyimpan..." : "Simpan Riwayat"}</span>
              </Button>
              <Button variant="unstyled"
                type="button"
                onClick={handleDownloadPdf}
                disabled={isDownloading}
                className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isDownloading ? "Membuat PDF..." : "Download PDF"}</span>
              </Button>
            </div>
          </div>

          {/* Card 1: Pengaturan Kertas & Ukuran Label */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-line dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-ink dark:text-slate-100 uppercase tracking-wide">
              <Settings2 className="w-4 h-4 text-sky-600" />
              <span>Ukuran Kertas &amp; Tata Letak Cetak</span>
            </div>

            {/* Preset Cepat */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "A4 • 2 Label", fn: () => applyQuickPreset("A4", "GRID", 1, 2) },
                { label: "A4 • 3 Label", fn: () => applyQuickPreset("A4", "GRID", 1, 3) },
                { label: "A4 • 4 Label", fn: () => applyQuickPreset("A4", "GRID", 2, 2) },
                { label: "A4 • 6 Label", fn: () => applyQuickPreset("A4", "GRID", 2, 3) },
                {
                  label: "Thermal 100x150",
                  fn: () => applyQuickPreset("THERMAL_100x150", "GRID", 1, 1, 3, 0),
                },
                {
                  label: "Thermal 100x100",
                  fn: () => applyQuickPreset("THERMAL_100x100", "GRID", 1, 1, 3, 0),
                },
              ].map((p) => (
                <Button variant="unstyled"
                  key={p.label}
                  type="button"
                  onClick={p.fn}
                  className="px-2.5 py-1 rounded-lg border border-line dark:border-slate-700 bg-canvas dark:bg-slate-800 hover:bg-sky-50 hover:border-sky-300 dark:hover:bg-sky-950/40 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer transition"
                >
                  {p.label}
                </Button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                  Ukuran Kertas
                </label>
                <select
                  value={settings.paperPreset}
                  onChange={(e) =>
                    updateSettings("paperPreset", e.target.value as LabelPaperPreset)
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                >
                  {(Object.keys(LABEL_PAPER_PRESETS) as LabelPaperPreset[]).map((k) => (
                    <option key={k} value={k}>
                      {LABEL_PAPER_PRESETS[k].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                  Orientasi
                </label>
                <select
                  value={settings.orientation}
                  onChange={(e) =>
                    updateSettings(
                      "orientation",
                      e.target.value as "portrait" | "landscape"
                    )
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                  Mode Ukuran
                </label>
                <select
                  value={settings.layoutMode}
                  onChange={(e) =>
                    updateSettings(
                      "layoutMode",
                      e.target.value as "GRID" | "EXACT_MM"
                    )
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                >
                  <option value="GRID">Bagi Grid</option>
                  <option value="EXACT_MM">Ukuran mm</option>
                </select>
              </div>
            </div>

            {settings.paperPreset === "CUSTOM" && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                    Lebar Kertas (mm)
                  </label>
                  <Input unstyled
                    type="number"
                    min={40}
                    max={600}
                    value={settings.customPaperWidthMm}
                    onChange={(e) =>
                      updateSettings("customPaperWidthMm", Number(e.target.value))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                    Tinggi Kertas (mm)
                  </label>
                  <Input unstyled
                    type="number"
                    min={40}
                    max={600}
                    value={settings.customPaperHeightMm}
                    onChange={(e) =>
                      updateSettings("customPaperHeightMm", Number(e.target.value))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {settings.layoutMode === "GRID" ? (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                      Kolom
                    </label>
                    <Input unstyled
                      type="number"
                      min={1}
                      max={6}
                      value={settings.cols}
                      onChange={(e) => updateSettings("cols", Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                      Baris
                    </label>
                    <Input unstyled
                      type="number"
                      min={1}
                      max={10}
                      value={settings.rows}
                      onChange={(e) => updateSettings("rows", Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                      Lebar Label (mm)
                    </label>
                    <Input unstyled
                      type="number"
                      min={30}
                      max={400}
                      value={settings.labelWidthMm}
                      onChange={(e) =>
                        updateSettings("labelWidthMm", Number(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                      Tinggi Label (mm)
                    </label>
                    <Input unstyled
                      type="number"
                      min={25}
                      max={400}
                      value={settings.labelHeightMm}
                      onChange={(e) =>
                        updateSettings("labelHeightMm", Number(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                  Margin (mm)
                </label>
                <Input unstyled
                  type="number"
                  min={0}
                  max={40}
                  value={settings.marginMm}
                  onChange={(e) =>
                    updateSettings("marginMm", Number(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                  Jarak (mm)
                </label>
                <Input unstyled
                  type="number"
                  min={0}
                  max={25}
                  value={settings.gapMm}
                  onChange={(e) => updateSettings("gapMm", Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                  Skala Font ({Math.round(settings.fontScale * 100)}%)
                </label>
                <input
                  type="range"
                  min={0.7}
                  max={1.4}
                  step={0.05}
                  value={settings.fontScale}
                  onChange={(e) =>
                    updateSettings("fontScale", Number(e.target.value))
                  }
                  className="w-full accent-sky-600 mt-1.5"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showCutLines}
                  onChange={(e) => updateSettings("showCutLines", e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                <Scissors className="w-3.5 h-3.5 text-ink-muted" />
                <span>Garis potong</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showQty}
                  onChange={(e) => updateSettings("showQty", e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                <span>Tampilkan qty (x1, x3)</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showSenderPhone}
                  onChange={(e) =>
                    updateSettings("showSenderPhone", e.target.checked)
                  }
                  className="rounded border-slate-300 text-sky-600"
                />
                <span>No. HP Pengirim</span>
              </label>
            </div>
          </div>

          {/* Card 2: Pengirim Default & Judul Sesi */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-line dark:border-slate-800 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                  Pengirim Default
                </label>
                <Input unstyled
                  type="text"
                  value={settings.defaultSenderName}
                  onChange={(e) =>
                    updateSettings("defaultSenderName", e.target.value)
                  }
                  placeholder="Nama PT / Pengirim"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                  No. HP Pengirim Default
                </label>
                <Input unstyled
                  type="text"
                  value={settings.defaultSenderPhone}
                  onChange={(e) =>
                    updateSettings("defaultSenderPhone", e.target.value)
                  }
                  placeholder="+62-..."
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                Nama Batch (opsional, untuk riwayat)
              </label>
              <Input unstyled
                type="text"
                value={batchTitle}
                onChange={(e) => setBatchTitle(e.target.value)}
                placeholder="Contoh: Pengiriman Tuban & Lhoknga Minggu Ini"
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
              />
            </div>
          </div>

          {/* Daftar Kartu Label */}
          <div className="space-y-3">
            {labels.map((card, cardIdx) => {
              const poQuery = (poPickerSearch[card.id] || "").trim().toLowerCase();
              const filteredPos = poOptions
                .filter((p) => {
                  if (!poQuery) return true;
                  return (
                    p.poNumber.toLowerCase().includes(poQuery) ||
                    p.plant.toLowerCase().includes(poQuery) ||
                    p.clientName.toLowerCase().includes(poQuery) ||
                    p.items.some(
                      (i) =>
                        i.name.toLowerCase().includes(poQuery) ||
                        (i.mmNumber || "").toLowerCase().includes(poQuery)
                    )
                  );
                })
                .slice(0, 12);

              return (
                <div
                  key={card.id}
                  className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-line dark:border-slate-800 space-y-3"
                >
                  {/* Header Kartu */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
                        Label #{cardIdx + 1}
                      </span>
                      <div className="flex items-center gap-1 text-[11px] text-ink-muted">
                        <span>Rangkap:</span>
                        <Input unstyled
                          type="number"
                          min={1}
                          max={50}
                          value={card.copies}
                          onChange={(e) =>
                            updateCard(card.id, (c) => ({
                              ...c,
                              copies: Math.max(1, Number(e.target.value) || 1),
                            }))
                          }
                          className="w-12 px-1.5 py-0.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white text-center"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => handleMoveCard(card.id, -1)}
                        disabled={cardIdx === 0}
                        title="Geser naik"
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-ink-muted disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => handleMoveCard(card.id, 1)}
                        disabled={cardIdx === labels.length - 1}
                        title="Geser turun"
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-ink-muted disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => handleDuplicateCard(card.id)}
                        title="Duplikat label"
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-ink-muted dark:text-slate-300 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => handleDeleteCard(card.id)}
                        disabled={labels.length <= 1}
                        title="Hapus label"
                        className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>

                  {/* Override Pengirim (opsional) */}
                  <div className="space-y-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted dark:text-ink-subtle cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(card.senderOverride)}
                        onChange={(e) =>
                          updateCard(card.id, (c) => ({
                            ...c,
                            senderOverride: e.target.checked,
                            senderName: c.senderName || settings.defaultSenderName,
                            senderPhone:
                              c.senderPhone || settings.defaultSenderPhone,
                          }))
                        }
                        className="rounded border-slate-300 text-sky-600"
                      />
                      <span>Ubah pengirim khusus label ini</span>
                    </label>
                    {card.senderOverride && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input unstyled
                          type="text"
                          value={card.senderName || ""}
                          onChange={(e) =>
                            updateCard(card.id, (c) => ({
                              ...c,
                              senderName: e.target.value,
                            }))
                          }
                          placeholder="Nama pengirim"
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                        />
                        <Input unstyled
                          type="text"
                          value={card.senderPhone || ""}
                          onChange={(e) =>
                            updateCard(card.id, (c) => ({
                              ...c,
                              senderPhone: e.target.value,
                            }))
                          }
                          placeholder="No. HP pengirim"
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                        />
                      </div>
                    )}
                  </div>

                  {/* Quick Fill Penerima dari Master Plant & PIC */}
                  {(plantOptions.length > 0 || picOptions.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {plantOptions.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            handleSelectPlant(card.id, e.target.value);
                            e.target.value = "";
                          }}
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-line dark:border-slate-700 bg-canvas dark:bg-slate-800/70 text-slate-700 dark:text-slate-200"
                        >
                          <option value="">Isi cepat dari Plant / Klien...</option>
                          {plantOptions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} {m.kind === "CLIENT" ? "(Klien)" : "(Plant)"}
                            </option>
                          ))}
                        </select>
                      )}
                      {picOptions.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            handleSelectPic(card.id, e.target.value);
                            e.target.value = "";
                          }}
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-line dark:border-slate-700 bg-canvas dark:bg-slate-800/70 text-slate-700 dark:text-slate-200"
                        >
                          <option value="">Isi cepat dari Kontak PIC...</option>
                          {picOptions.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} {p.plant ? `- ${p.plant}` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  {/* Form Penerima */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input unstyled
                      type="text"
                      value={card.recipientPic}
                      onChange={(e) =>
                        updateCard(card.id, (c) => ({
                          ...c,
                          recipientPic: e.target.value,
                        }))
                      }
                      placeholder="Yth. Nama Penerima / Tim Unit"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                    <Input unstyled
                      type="text"
                      value={card.recipientPhone}
                      onChange={(e) =>
                        updateCard(card.id, (c) => ({
                          ...c,
                          recipientPhone: e.target.value,
                        }))
                      }
                      placeholder="No. HP Penerima (+62-...)"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                    <Input unstyled
                      type="text"
                      value={card.recipientCompany}
                      onChange={(e) =>
                        updateCard(card.id, (c) => ({
                          ...c,
                          recipientCompany: e.target.value,
                        }))
                      }
                      placeholder="Nama Perusahaan (mis. PT. Solusi Bangun Indonesia)"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                    <Input unstyled
                      type="text"
                      value={card.recipientPlant || ""}
                      onChange={(e) =>
                        updateCard(card.id, (c) => ({
                          ...c,
                          recipientPlant: e.target.value,
                        }))
                      }
                      placeholder="Plant / Gedung (opsional)"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                    <textarea
                      rows={2}
                      value={card.recipientAddress}
                      onChange={(e) =>
                        updateCard(card.id, (c) => ({
                          ...c,
                          recipientAddress: e.target.value,
                        }))
                      }
                      placeholder="Alamat lengkap tujuan pengiriman..."
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white resize-y"
                    />
                    <Input unstyled
                      type="text"
                      value={card.recipientUp || ""}
                      onChange={(e) =>
                        updateCard(card.id, (c) => ({
                          ...c,
                          recipientUp: e.target.value,
                        }))
                      }
                      placeholder="U/p : (opsional, mis. nama bagian/PIC tambahan)"
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                    />
                  </div>

                  {/* Mode Isi Paket */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "PO", label: "PO / Item (Multi-PO & Parsial)" },
                          { id: "CUSTOM", label: "Custom / Non-PO" },
                          { id: "MIXED", label: "Gabungan (PO + Custom)" },
                        ] as Array<{ id: ShippingLabelContentMode; label: string }>
                      ).map((m) => (
                        <Button variant="unstyled"
                          key={m.id}
                          type="button"
                          onClick={() =>
                            updateCard(card.id, (c) => ({ ...c, contentMode: m.id }))
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                            card.contentMode === m.id
                              ? "bg-sky-600 text-white border-sky-600"
                              : "bg-canvas dark:bg-slate-800 text-ink-muted dark:text-slate-300 border-line dark:border-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {m.label}
                        </Button>
                      ))}
                    </div>

                    {/* Bagian Multi-PO & Parsial Item */}
                    {(card.contentMode === "PO" || card.contentMode === "MIXED") && (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <Input unstyled
                            type="text"
                            value={poPickerSearch[card.id] || ""}
                            onChange={(e) =>
                              setPoPickerSearch((prev) => ({
                                ...prev,
                                [card.id]: e.target.value,
                              }))
                            }
                            placeholder="Cari Nomor PO / MM / nama barang untuk ditambah..."
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white"
                          />
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) handleAddPoToCard(card.id, e.target.value);
                              e.target.value = "";
                            }}
                            className="w-44 px-2 py-1.5 text-xs rounded-lg border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 font-semibold"
                          >
                            <option value="">+ Tambah PO...</option>
                            {filteredPos.map((po) => (
                              <option key={po.poNumber} value={po.poNumber}>
                                {po.poNumber} ({po.items.length} item)
                              </option>
                            ))}
                          </select>
                        </div>

                        {card.poGroups.length === 0 ? (
                          <div className="text-[11px] text-ink-subtle italic py-1">
                            Belum ada PO dipilih. Pilih 1 atau lebih PO dari dropdown di atas.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {card.poGroups.map((group) => (
                              <div
                                key={group.poNumber}
                                className="rounded-xl border border-line dark:border-slate-700 bg-canvas/70 dark:bg-slate-800/50 p-2.5 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="text-xs font-bold font-mono text-ink dark:text-white">
                                    PO NO {group.poNumber}
                                  </div>
                                  <Button variant="unstyled"
                                    type="button"
                                    onClick={() =>
                                      handleRemovePoFromCard(card.id, group.poNumber)
                                    }
                                    className="text-[11px] text-rose-500 hover:underline font-semibold cursor-pointer"
                                  >
                                    Hapus PO
                                  </Button>
                                </div>

                                <div className="space-y-1">
                                  {group.items.map((item, idx) => (
                                    <div
                                      key={`${group.poNumber}-${idx}`}
                                      className="flex items-center gap-2 text-[11px]"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={item.selected}
                                        onChange={() =>
                                          handleTogglePoItem(
                                            card.id,
                                            group.poNumber,
                                            idx
                                          )
                                        }
                                        className="rounded border-slate-300 text-sky-600 shrink-0"
                                      />
                                      <span
                                        className={`flex-1 min-w-0 truncate ${
                                          item.selected
                                            ? "text-ink dark:text-slate-100"
                                            : "text-ink-subtle line-through"
                                        }`}
                                        title={`${item.mmNumber || ""} ${item.name}`}
                                      >
                                        {item.mmNumber ? (
                                          <span className="font-mono font-semibold mr-1">
                                            {item.mmNumber}
                                          </span>
                                        ) : null}
                                        {item.name}
                                      </span>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <span className="text-ink-subtle">Qty:</span>
                                        <Input unstyled
                                          type="number"
                                          min={0}
                                          step="any"
                                          disabled={!item.selected}
                                          value={item.qty}
                                          onChange={(e) =>
                                            handleUpdatePoItemQty(
                                              card.id,
                                              group.poNumber,
                                              idx,
                                              Number(e.target.value)
                                            )
                                          }
                                          className="w-14 px-1.5 py-0.5 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-ink dark:text-white text-center disabled:opacity-40"
                                        />
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Bagian Custom / Non-PO */}
                    {(card.contentMode === "CUSTOM" ||
                      card.contentMode === "MIXED") && (
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted dark:text-ink-subtle mb-1">
                          Teks Isi Paket Custom (1 baris = 1 baris di label)
                        </label>
                        <textarea
                          rows={2}
                          value={card.customText}
                          onChange={(e) =>
                            updateCard(card.id, (c) => ({
                              ...c,
                              customText: e.target.value,
                            }))
                          }
                          placeholder="Contoh: Dokumen Registrasi & Pakta Integritas"
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-ink dark:text-white resize-y"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tombol Tambah Label Baru */}
          <div className="flex flex-wrap gap-2">
            <Button variant="unstyled"
              type="button"
              onClick={() => handleAddCard("PO")}
              className="flex-1 min-w-[180px] py-2.5 px-3 rounded-xl border-2 border-dashed border-sky-300 dark:border-sky-800 hover:bg-sky-50 dark:hover:bg-sky-950/30 text-xs font-bold text-sky-700 dark:text-sky-300 flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Label PO</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => handleAddCard("CUSTOM")}
              className="flex-1 min-w-[180px] py-2.5 px-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:bg-canvas dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Tambah Label Custom</span>
            </Button>
          </div>
        </div>
      )}

      {/* ==================== PANEL PREVIEW ==================== */}
      {showPreview && (
        <div
          className={`${
            viewMode === "SPLIT"
              ? "xl:col-span-6 xl:sticky xl:top-4 self-start"
              : "w-full"
          }`}
        >
          <div className="bg-canvas dark:bg-slate-900/60 p-4 rounded-2xl border border-line dark:border-slate-800">
            <ShippingLabelPreview labels={labels} settings={settings} />
          </div>
        </div>
      )}
    </div>
  );
}
