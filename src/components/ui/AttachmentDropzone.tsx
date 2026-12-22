"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import ModalShell from "@/components/ui/ModalShell";
import { isSafeAssetUrl } from "@/lib/asset-url";
import {
  extractFileFromClipboard,
  shouldHandleWindowPaste,
} from "@/lib/clipboard-paste";

export interface AttachmentDropzoneProps {
  label?: string;
  category: string;
  valueUrl: string;
  valueName: string;
  onChange: (nextUrl: string, nextName: string) => void;
  onError?: (message: string | null) => void;
  accept?: string;
  disabled?: boolean;
  compact?: boolean;
  listenWindowPaste?: boolean;
  placeholder?: string;
}

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/**
 * Unified physical file uploader (`/api/upload`) supporting Click, Drag & Drop,
 * and Ctrl+V / Cmd+V WhatsApp screenshot clipboard paste, with safe inline preview.
 */
export default function AttachmentDropzone({
  label,
  category,
  valueUrl,
  valueName,
  onChange,
  onError,
  accept = "application/pdf,image/png,image/jpeg,image/webp,image/gif,.xlsx,.xls,.csv,.doc,.docx",
  disabled = false,
  compact = false,
  listenWindowPaste = false,
  placeholder = "Klik, seret file, atau Ctrl+V screenshot WA (PDF/Gambar maks 50 MB)",
}: AttachmentDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const uploadFile = useCallback(
    async (file: File) => {
      if (disabled || uploading) return;
      if (file.size > MAX_UPLOAD_BYTES) {
        onError?.("Ukuran berkas melebihi batas maksimal 50 MB.");
        return;
      }

      onError?.(null);
      setUploading(true);
      try {
        const formData = new FormData();
        formData.append("file", file, file.name);
        formData.append("category", category);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const json = (await res.json()) as {
          ok?: boolean;
          url?: string;
          fileName?: string;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.url) {
          onError?.(json.error || "Gagal mengunggah berkas lampiran.");
          return;
        }
        onChange(json.url, json.fileName || file.name);
      } catch {
        onError?.("Terjadi kesalahan jaringan saat mengunggah berkas.");
      } finally {
        setUploading(false);
      }
    },
    [category, disabled, onChange, onError, uploading]
  );

  useEffect(() => {
    if (!listenWindowPaste || disabled) return;
    function handleWindowPaste(e: ClipboardEvent) {
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        !shouldHandleWindowPaste(
          activeEl?.tagName ?? null,
          Boolean(activeEl?.isContentEditable)
        )
      ) {
        return;
      }
      const pasted = extractFileFromClipboard(e.clipboardData);
      if (pasted) {
        e.preventDefault();
        void uploadFile(pasted);
      }
    }
    window.addEventListener("paste", handleWindowPaste);
    return () => window.removeEventListener("paste", handleWindowPaste);
  }, [listenWindowPaste, disabled, uploadFile]);

  function handleContainerPaste(e: React.ClipboardEvent) {
    if (disabled) return;
    const pasted = extractFileFromClipboard(e.clipboardData);
    if (pasted) {
      e.preventDefault();
      e.stopPropagation();
      void uploadFile(pasted);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) void uploadFile(file);
  }

  const hasSafeFile =
    Boolean(valueUrl) && isSafeAssetUrl(valueUrl, { allowPdfDataUri: true });
  const isPdf =
    valueUrl.startsWith("data:application/pdf") ||
    valueUrl.toLowerCase().endsWith(".pdf") ||
    valueName.toLowerCase().endsWith(".pdf");

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-[11px] font-bold text-slate-700">
          {label}
        </label>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled || uploading}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void uploadFile(f);
        }}
        className="hidden"
      />

      {hasSafeFile ? (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-semibold text-emerald-950 truncate">
              {valueName || "Lampiran tersimpan"}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button variant="unstyled"
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="p-1.5 rounded-lg bg-white hover:bg-accent-soft text-accent-strong border border-emerald-200 cursor-pointer"
              title="Pratinjau lampiran"
            >
              <Eye className="w-3.5 h-3.5" />
            </Button>
            {!disabled && (
              <>
                <Button variant="unstyled"
                  type="button"
                  disabled={uploading}
                  onClick={() => inputRef.current?.click()}
                  className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-emerald-200 cursor-pointer"
                  title="Ganti berkas"
                >
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                </Button>
                <Button variant="unstyled"
                  type="button"
                  disabled={uploading}
                  onClick={() => onChange("", "")}
                  className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-emerald-200 cursor-pointer"
                  title="Hapus lampiran"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div
          tabIndex={disabled ? -1 : 0}
          role="button"
          onPaste={handleContainerPaste}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!disabled && !uploading) inputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !disabled && !uploading) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`rounded-xl border-2 border-dashed transition text-center focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
            compact ? "px-3 py-2.5" : "px-4 py-4"
          } ${
            disabled
              ? "border-line bg-canvas text-ink-subtle cursor-not-allowed"
              : dragOver
                ? "border-blue-500 bg-accent-soft/70 text-accent-strong cursor-pointer"
                : "border-slate-300 hover:border-blue-400 bg-canvas/60 hover:bg-accent-soft/30 text-ink-muted cursor-pointer"
          }`}
        >
          <div className="flex items-center justify-center gap-2 text-xs font-semibold">
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 text-accent-strong animate-spin" />
                <span>Mengunggah berkas...</span>
              </>
            ) : (
              <>
                <Upload className="w-4 h-4 text-ink-muted shrink-0" />
                <span>{placeholder}</span>
              </>
            )}
          </div>
          {!uploading && !compact && (
            <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-ink-subtle">
              <ClipboardPaste className="w-3 h-3" />
              <span>Klik kotak ini lalu tekan Ctrl+V untuk tempel gambar langsung</span>
            </div>
          )}
        </div>
      )}

      {previewOpen && hasSafeFile && (
        <ModalShell
          title={`Pratinjau: ${valueName || "Lampiran"}`}
          size="lg"
          zIndex={70}
          onClose={() => setPreviewOpen(false)}
        >
          <div className="flex flex-col items-center justify-center min-h-[300px]">
            {isPdf ? (
              <iframe
                src={valueUrl}
                title={valueName || "Pratinjau PDF"}
                className="w-full h-[65vh] rounded-xl border border-line"
              />
            ) : /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(
                valueUrl.split("#")[0] ?? ""
              ) || valueUrl.startsWith("data:image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={valueUrl}
                alt={valueName || "Pratinjau Lampiran"}
                className="max-h-[65vh] w-auto rounded-xl border border-line object-contain"
              />
            ) : (
              <div className="p-6 text-center space-y-3">
                <FileText className="w-10 h-10 text-ink-subtle mx-auto" />
                <div className="text-xs font-semibold text-slate-700">
                  Berkas non-gambar tidak dapat dipratinjau langsung di browser.
                </div>
                <a
                  href={valueUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Unduh / Buka Berkas</span>
                </a>
              </div>
            )}
          </div>
        </ModalShell>
      )}
    </div>
  );
}
