"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Globe2,
  Loader2,
  PackageCheck,
  Truck,
} from "lucide-react";
import ShippingSelect from "@/components/master/ShippingSelect";
import ModalShell from "@/components/ui/ModalShell";
import { getJakartaTodayIso } from "@/lib/date-aging";
import type { MasterDataDTO } from "@/services/master/master-service";
import type { ProjectItemDTO } from "@/services/projects/po-service";

export interface QuickShipModalProps {
  isOpen: boolean;
  item: ProjectItemDTO | null;
  siblingUnshippedItems: readonly ProjectItemDTO[];
  masterItems: readonly MasterDataDTO[];
  locationLabel: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onMasterItemCreated?: (item: MasterDataDTO) => void;
}

/**
 * Compact 1-click logistics gatekeeper modal triggered when marking a BARANG item
 * as "Kirim" (KIRIM_PLANT) before warehouse arrival or courier/import tracking fields are filled.
 */
export default function QuickShipModal({
  isOpen,
  item,
  siblingUnshippedItems,
  masterItems,
  locationLabel,
  onClose,
  onSaved,
  onMasterItemCreated,
}: QuickShipModalProps) {
  const [purchaseOrigin, setPurchaseOrigin] = useState<"LOKAL" | "IMPOR">(
    "LOKAL"
  );
  const [arrivedAtOfficeDate, setArrivedAtOfficeDate] = useState("");
  const [sentToPlantDate, setSentToPlantDate] = useState("");
  const [shippingCourier, setShippingCourier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [originTrackingCode, setOriginTrackingCode] = useState("");
  const [markingCode, setMarkingCode] = useState("");
  const [applyToSiblings, setApplyToSiblings] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !item) return;
    const today = getJakartaTodayIso();
    setPurchaseOrigin(item.purchaseOrigin === "IMPOR" ? "IMPOR" : "LOKAL");
    setArrivedAtOfficeDate(item.arrivedAtOfficeDate || today);
    setSentToPlantDate(item.sentToPlantDate || today);
    setShippingCourier(item.shippingCourier || "");
    setTrackingNumber(item.trackingNumber || "");
    setOriginTrackingCode(item.originTrackingCode || "");
    setMarkingCode(item.markingCode || "");
    setApplyToSiblings(siblingUnshippedItems.length > 0);
    setError(null);
  }, [isOpen, item, siblingUnshippedItems.length]);

  if (!isOpen || !item) return null;

  function handleApplyInternalCourier() {
    const compactDate = getJakartaTodayIso().replace(/-/g, "");
    setPurchaseOrigin("LOKAL");
    setShippingCourier("Kurir Internal");
    setTrackingNumber(`ANTAR-LANGSUNG-${compactDate}`);
    setError(null);
  }

  async function handleQuickAddShipping(
    name: string
  ): Promise<MasterDataDTO | void> {
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "SHIPPING", name }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      item?: MasterDataDTO;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.item) {
      throw new Error(json.error || "Gagal menambahkan ekspedisi.");
    }
    onMasterItemCreated?.(json.item);
    return json.item;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;

    if (!arrivedAtOfficeDate) {
      setError("Tanggal barang tiba di gudang / kantor wajib diisi.");
      return;
    }

    if (purchaseOrigin === "IMPOR") {
      if (!originTrackingCode.trim() || !markingCode.trim()) {
        setError(
          "Barang impor wajib mengisi Tracking Code Negara Asal dan Marking Code."
        );
        return;
      }
    } else {
      if (!shippingCourier.trim() || !trackingNumber.trim()) {
        setError(
          "Barang lokal wajib mengisi Ekspedisi/Kurir dan Nomor Resi (atau klik Kurir Internal)."
        );
        return;
      }
    }

    setSubmitting(true);
    setError(null);

    const payload = {
      purchaseOrigin,
      arrivedAtOfficeDate,
      sentToPlantDate: sentToPlantDate || getJakartaTodayIso(),
      shippingCourier: shippingCourier.trim() || null,
      trackingNumber: trackingNumber.trim() || null,
      originTrackingCode:
        purchaseOrigin === "IMPOR" ? originTrackingCode.trim() || null : null,
      markingCode:
        purchaseOrigin === "IMPOR" ? markingCode.trim() || null : null,
      workStatus: "KIRIM_PLANT" as const,
    };

    try {
      const targetCodes =
        applyToSiblings && siblingUnshippedItems.length > 0
          ? [item.code, ...siblingUnshippedItems.map((s) => s.code)]
          : [item.code];

      const res =
        targetCodes.length > 1
          ? await fetch("/api/projects/bulk", {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                projectCodes: targetCodes,
                updates: payload,
              }),
            })
          : await fetch(`/api/projects/${encodeURIComponent(item.code)}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(payload),
            });

      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Gagal menyimpan data pengiriman.");
        return;
      }

      await onSaved();
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menyimpan pengiriman."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      onClose={onClose}
      title="Kirim Barang Cepat (Gatekeeper Logistik)"
      subtitle={`${item.code} · ${item.name}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1.5">
            Asal Pengadaan Barang
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="unstyled"
              type="button"
              onClick={() => setPurchaseOrigin("LOKAL")}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                purchaseOrigin === "LOKAL"
                  ? "bg-accent-strong text-white border-blue-600"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-canvas"
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Lokal / Domestik</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => setPurchaseOrigin("IMPOR")}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                purchaseOrigin === "IMPOR"
                  ? "bg-accent-strong text-white border-indigo-600"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-canvas"
              }`}
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span>Impor (Luar Negeri)</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">
              Tgl Tiba Gudang / Kantor <span className="text-rose-500">*</span>
            </label>
            <Input unstyled
              type="date"
              required
              value={arrivedAtOfficeDate}
              onChange={(e) => setArrivedAtOfficeDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-ink-muted uppercase mb-1">
              Tgl Kirim ke {locationLabel}
            </label>
            <Input unstyled
              type="date"
              value={sentToPlantDate}
              onChange={(e) => setSentToPlantDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
            />
          </div>
        </div>

        {purchaseOrigin === "LOKAL" ? (
          <div className="space-y-3 p-3.5 rounded-xl bg-canvas border border-line">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 uppercase">
                Ekspedisi &amp; Resi Pengiriman
              </span>
              <Button variant="unstyled"
                type="button"
                onClick={handleApplyInternalCourier}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>Kurir Internal / Antar Langsung</span>
              </Button>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">
                Ekspedisi / Kurir <span className="text-rose-500">*</span>
              </label>
              <ShippingSelect
                value={shippingCourier}
                onChange={(name) => setShippingCourier(name)}
                shippingItems={masterItems}
                onQuickAdd={handleQuickAddShipping}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-ink-muted mb-1">
                Nomor Resi / Referensi Kirim{" "}
                <span className="text-rose-500">*</span>
              </label>
              <Input unstyled
                type="text"
                required
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="Contoh: JNE123456789 atau ANTAR-LANGSUNG-20261125"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl bg-white"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3 p-3.5 rounded-xl bg-accent-soft/60 border border-accent/30">
            <div className="text-[11px] font-bold text-indigo-800 uppercase">
              Identitas Pengiriman Impor
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Tracking Code Negara Asal{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <Input unstyled
                  type="text"
                  required
                  value={originTrackingCode}
                  onChange={(e) => setOriginTrackingCode(e.target.value)}
                  placeholder="Misal: SF1234567890"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Marking Code Gudang <span className="text-rose-500">*</span>
                </label>
                <Input unstyled
                  type="text"
                  required
                  value={markingCode}
                  onChange={(e) => setMarkingCode(e.target.value)}
                  placeholder="Misal: DEMO-IMP-042"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Ekspedisi Lanjutan Lokal (Opsional)
                </label>
                <ShippingSelect
                  value={shippingCourier}
                  onChange={(name) => setShippingCourier(name)}
                  shippingItems={masterItems}
                  onQuickAdd={handleQuickAddShipping}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Resi Lokal (Opsional)
                </label>
                <Input unstyled
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="Opsional"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl bg-white"
                />
              </div>
            </div>
          </div>
        )}

        {siblingUnshippedItems.length > 0 && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-accent-soft/70 border border-accent/30 cursor-pointer">
            <input
              type="checkbox"
              checked={applyToSiblings}
              onChange={(e) => setApplyToSiblings(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-accent-strong cursor-pointer"
            />
            <div className="text-xs text-slate-700">
              <div className="font-bold text-blue-900">
                Terapkan sekaligus ke {siblingUnshippedItems.length} item lain
                yang belum dikirim di PO ini
              </div>
              <div className="text-[11px] text-accent-strong mt-0.5">
                {siblingUnshippedItems
                  .slice(0, 3)
                  .map((s) => s.code)
                  .join(", ")}
                {siblingUnshippedItems.length > 3
                  ? ` +${siblingUnshippedItems.length - 3} lainnya`
                  : ""}
              </div>
            </div>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
          <Button variant="unstyled"
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-canvas cursor-pointer"
          >
            Batal
          </Button>
          <Button variant="unstyled"
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>
              {applyToSiblings && siblingUnshippedItems.length > 0
                ? `Simpan & Kirim ${siblingUnshippedItems.length + 1} Item`
                : "Simpan & Tandai Kirim"}
            </span>
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}
