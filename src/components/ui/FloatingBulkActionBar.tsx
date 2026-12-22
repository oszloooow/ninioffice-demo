"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useState } from "react";
import {
  Banknote,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Truck,
  X,
} from "lucide-react";
import ModalShell from "./ModalShell";
import ConfirmModal from "./ConfirmModal";

export interface BulkActionProjectItem {
  code: string;
  name: string;
}

export interface FloatingBulkActionBarProps {
  selectedCodes: string[];
  projects?: BulkActionProjectItem[];
  shippingCouriers?: string[];
  onToggleCode?: (code: string) => void;
  onClear: () => void;
  onBulkUpdate: (updates: Record<string, unknown>) => Promise<void>;
  onOpenBatchDisbursement: () => void;
}

/**
 * Floating bottom action bar for bulk project operations with a collapsible selection summary.
 */
export default function FloatingBulkActionBar({
  selectedCodes,
  projects = [],
  shippingCouriers = [],
  onToggleCode,
  onClear,
  onBulkUpdate,
  onOpenBatchDisbursement,
}: FloatingBulkActionBarProps) {
  const [activeModal, setActiveModal] = useState<"SHIPPING" | "INVOICE" | null>(
    null
  );
  const [showList, setShowList] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [shippingCourier, setShippingCourier] = useState(
    () => shippingCouriers[0] || "Indah Logistik Cargo"
  );
  const effectiveCourier =
    shippingCouriers.length > 0 && !shippingCouriers.includes(shippingCourier)
      ? shippingCouriers[0]
      : shippingCourier;
  const [trackingNumber, setTrackingNumber] = useState("");
  const [sentToPlantDate, setSentToPlantDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [fakturPajakNumber, setFakturPajakNumber] = useState("");
  const [dialogNotice, setDialogNotice] = useState<{
    title: string;
    message: string;
    variant?: "danger" | "warning" | "primary" | "success" | "info";
  } | null>(null);

  if (selectedCodes.length === 0) return null;

  async function handleSaveShipping() {
    setSubmitting(true);
    try {
      await onBulkUpdate({
        shippingCourier: effectiveCourier,
        trackingNumber,
        sentToPlantDate,
      });
      setActiveModal(null);
      onClear();
    } catch (err: unknown) {
      setDialogNotice({
        title: "Gagal Memperbarui Pengiriman",
        message:
          (err as Error)?.message || "Gagal memperbarui data pengiriman.",
        variant: "danger",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveInvoice() {
    setSubmitting(true);
    try {
      await onBulkUpdate({
        invoiceNumber,
        invoiceDate,
        fakturPajakNumber,
      });
      setActiveModal(null);
      onClear();
    } catch (err: unknown) {
      setDialogNotice({
        title: "Gagal Memperbarui Invoice",
        message: (err as Error)?.message || "Gagal memperbarui data invoice.",
        variant: "danger",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {showList && (
        <div className="fixed bottom-[calc(9.5rem+env(safe-area-inset-bottom))] md:bottom-20 left-1/2 -translate-x-1/2 z-45 bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-slate-700 w-[95vw] max-w-lg p-3.5 max-h-72 overflow-hidden flex flex-col animate-in fade-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-blue-400">
                Daftar Proyek Terpilih
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold">
                {selectedCodes.length} Item
              </span>
            </div>
            <Button variant="unstyled"
              type="button"
              onClick={() => setShowList(false)}
              className="text-ink-subtle hover:text-white text-xs font-semibold px-2 py-0.5 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              Tutup
            </Button>
          </div>

          <div className="overflow-y-auto divide-y divide-slate-800/60 pr-1 space-y-1">
            {selectedCodes.map((code) => {
              const p = projects.find((proj) => proj.code === code);
              return (
                <div
                  key={code}
                  className="py-1.5 px-2 rounded-lg hover:bg-slate-800/80 flex items-center justify-between gap-3 text-xs transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-black text-blue-400 shrink-0">
                      {code}
                    </span>
                    <span className="text-slate-200 truncate font-medium">
                      {p?.name || "(Nama Project Kosong)"}
                    </span>
                  </div>
                  {onToggleCode && (
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => onToggleCode(code)}
                      className="text-ink-muted hover:text-rose-400 p-1 rounded-md hover:bg-slate-700 transition shrink-0 cursor-pointer"
                      title="Hapus dari checklist"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-45 bg-slate-900 text-white px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-2xl shadow-2xl flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-start gap-2 sm:gap-4 max-w-[95vw] border border-slate-700 animate-in fade-in slide-in-from-bottom-4 duration-200">
        <div className="flex items-center gap-2 pr-3 border-r border-slate-700">
          <span className="w-6 h-6 rounded-full bg-blue-500 text-white font-black text-xs flex items-center justify-center">
            {selectedCodes.length}
          </span>
          <span className="text-xs font-semibold text-slate-200 whitespace-nowrap">
            Proyek Dipilih
          </span>
          <Button variant="unstyled"
            type="button"
            onClick={() => setShowList((v) => !v)}
            className="ml-1 px-2 py-1 text-[11px] font-bold rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 hover:text-white flex items-center gap-1 transition cursor-pointer"
            title={
              showList
                ? "Sembunyikan daftar proyek terpilih"
                : "Lihat daftar proyek terpilih"
            }
          >
            <span>{showList ? "Tutup" : "Lihat"}</span>
            {showList ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveModal("SHIPPING")}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl text-xs font-medium transition cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5 text-blue-400" />
            <span className="hidden sm:inline">Set Resi &amp;</span> Kirim
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveModal("INVOICE")}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl text-xs font-medium transition cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Set No</span> Invoice
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={onOpenBatchDisbursement}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>Pencairan Project</span>
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={onClear}
            className="p-1.5 text-ink-subtle hover:text-white rounded-lg transition ml-1 cursor-pointer"
            title="Batal Pilih"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {activeModal === "SHIPPING" && (
        <ModalShell
          title={`Set Resi & Ekspedisi Bersama (${selectedCodes.length} Proyek)`}
          subtitle="Nomor resi dan kurir yang sama akan langsung diaplikasikan ke semua proyek terpilih."
          size="md"
          onClose={() => setActiveModal(null)}
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ekspedisi / Kurir
              </label>
              <select
                value={effectiveCourier}
                onChange={(e) => setShippingCourier(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
              >
                {shippingCouriers.length > 0 ? (
                  shippingCouriers.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="Indah Logistik Cargo">
                      Indah Logistik Cargo
                    </option>
                    <option value="JNE Trucking (JTR)">
                      JNE Trucking (JTR)
                    </option>
                    <option value="J&T Cargo">J&amp;T Cargo</option>
                    <option value="Dakota Cargo">Dakota Cargo</option>
                    <option value="Kargo / Kurir Internal">
                      Kargo / Kurir Internal
                    </option>
                    <option value="Lainnya">Lainnya</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nomor Resi / AWB Pengiriman
              </label>
              <Input unstyled
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="Contoh: IDH1234567890"
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanggal Pengiriman ke Plant
              </label>
              <Input unstyled
                type="date"
                value={sentToPlantDate}
                onChange={(e) => setSentToPlantDate(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
              />
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
              <Button variant="unstyled"
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-2 text-xs font-bold text-ink-muted hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="button"
                disabled={submitting}
                onClick={handleSaveShipping}
                className="px-5 py-2 text-xs font-bold bg-accent-strong hover:bg-accent-strong-hover text-white rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Terapkan ke {selectedCodes.length} Proyek</span>
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {activeModal === "INVOICE" && (
        <ModalShell
          title={`Set Nomor Invoice & Faktur Bersama (${selectedCodes.length} Proyek)`}
          subtitle="Gunakan jika beberapa item digabung dalam satu nomor tagihan / invoice yang sama."
          size="md"
          onClose={() => setActiveModal(null)}
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nomor Invoice Penagihan
              </label>
              <Input unstyled
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Contoh: INV-2026/XI/089"
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanggal Invoice
              </label>
              <Input unstyled
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nomor Faktur Pajak Coretax (Opsional)
              </label>
              <Input unstyled
                type="text"
                value={fakturPajakNumber}
                onChange={(e) => setFakturPajakNumber(e.target.value)}
                placeholder="Contoh: 010.002-26.12345678"
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent"
              />
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
              <Button variant="unstyled"
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-2 text-xs font-bold text-ink-muted hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="button"
                disabled={submitting}
                onClick={handleSaveInvoice}
                className="px-5 py-2 text-xs font-bold bg-accent-strong hover:bg-accent-strong-hover text-white rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Terapkan ke {selectedCodes.length} Proyek</span>
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {dialogNotice && (
        <ConfirmModal
          isOpen={true}
          isAlert={true}
          title={dialogNotice.title}
          message={dialogNotice.message}
          variant={dialogNotice.variant || "danger"}
          confirmLabel="Tutup"
          onConfirm={() => setDialogNotice(null)}
        />
      )}
    </>
  );
}
