"use client";

import { Button } from "@/ui/niniworks/button";
import React from "react";
import { RotateCcw, Stamp, Trash2, Upload } from "lucide-react";
import { isSafeAssetUrl } from "@/lib/asset-url";

export interface SignatureStampSlot {
  key: string;
  label: string;
  url: string;
  onChange: (val: string) => void;
  defaultUrl: string;
  presets?: { label: string; url: string }[];
}

export interface SignatureStampControlProps {
  title?: string;
  show: boolean;
  onToggleShow: (next: boolean) => void;
  slots: SignatureStampSlot[];
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Gagal membaca berkas gambar."));
    reader.readAsDataURL(file);
  });
}

/**
 * Compact reusable control to toggle and upload/select Company Stamp & Signature images
 * for both 1:1 live preview and PDF export.
 */
export default function SignatureStampControl({
  title = "TTD & Cap (Stempel) pada Dokumen",
  show,
  onToggleShow,
  slots,
}: SignatureStampControlProps) {
  async function handleUploadFile(
    e: React.ChangeEvent<HTMLInputElement>,
    onChange: (val: string) => void
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      if (isSafeAssetUrl(dataUrl, { allowPdfDataUri: false })) {
        onChange(dataUrl);
      }
    } catch {
      // Ignore unreadable file
    }
  }

  return (
    <div className="p-3 rounded-xl border border-line dark:border-slate-700 bg-canvas/70 dark:bg-slate-800/40 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] font-bold text-ink dark:text-slate-200 flex items-center gap-1.5">
          <Stamp className="w-3.5 h-3.5 text-accent-strong shrink-0" />
          <span>{title}</span>
        </div>
        <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={show}
            onChange={(e) => onToggleShow(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-accent-strong focus:ring-indigo-500 cursor-pointer"
          />
          <span>Tampilkan TTD &amp; Cap</span>
        </label>
      </div>

      {show && (
        <div
          className={`grid gap-2.5 ${
            slots.length >= 3
              ? "grid-cols-1 sm:grid-cols-3"
              : "grid-cols-1 sm:grid-cols-2"
          }`}
        >
          {slots.map((slot) => {
            const safeUrl =
              slot.url && isSafeAssetUrl(slot.url, { allowPdfDataUri: false })
                ? slot.url
                : "";
            return (
              <div
                key={slot.key}
                className="p-2.5 rounded-xl border border-line dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2"
              >
                <div className="text-[10px] font-bold text-ink-muted dark:text-slate-300 leading-tight">
                  {slot.label}
                </div>

                <div className="h-12 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-canvas dark:bg-slate-800/50 flex items-center justify-center p-1 overflow-hidden">
                  {safeUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={safeUrl}
                      alt={slot.label}
                      className="h-full w-auto max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-ink-subtle">
                      Tanpa Gambar
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                  <label className="inline-flex items-center gap-1 font-bold text-accent-strong hover:text-indigo-800 cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>Unggah</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleUploadFile(e, slot.onChange)}
                      className="hidden"
                    />
                  </label>

                  <div className="flex items-center gap-1.5">
                    {slot.presets?.map((preset) => (
                      <Button variant="unstyled"
                        key={preset.label}
                        type="button"
                        onClick={() => slot.onChange(preset.url)}
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-bold cursor-pointer transition ${
                          slot.url === preset.url
                            ? "bg-accent-soft border-indigo-300 text-accent-strong"
                            : "bg-canvas border-line text-ink-muted hover:bg-slate-100"
                        }`}
                      >
                        {preset.label}
                      </Button>
                    ))}
                    {!slot.presets && slot.defaultUrl && (
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => slot.onChange(slot.defaultUrl)}
                        className="text-ink-muted hover:text-ink inline-flex items-center gap-0.5 font-semibold cursor-pointer"
                        title="Kembalikan gambar default"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Default</span>
                      </Button>
                    )}
                    {slot.url && (
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => slot.onChange("")}
                        className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                        title="Hapus gambar"
                        aria-label={`Hapus ${slot.label}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
