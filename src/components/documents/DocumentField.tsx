"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import ConfirmModal from "@/components/ui/ConfirmModal";
import ModalShell from "@/components/ui/ModalShell";
import { isSafeAssetUrl } from "@/lib/asset-url";

/**
 * Triggers a manual download for a verified safe document URL.
 */
export function downloadFile(url: string, name: string): void {
  if (!url || !isSafeAssetUrl(url, { allowPdfDataUri: true })) {
    return;
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = name || "dokumen";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function guessFileKind(url: string, name: string): "image" | "pdf" | "other" {
  const lowerUrl = url.trim().toLowerCase();
  const lowerName = (name || "").trim().toLowerCase();
  if (
    lowerUrl.startsWith("data:image/") ||
    /\.(png|jpe?g|gif|webp)(\?.*)?$/.test(lowerName) ||
    /\.(png|jpe?g|gif|webp)(\?.*)?$/.test(lowerUrl)
  ) {
    return "image";
  }
  if (
    lowerUrl.startsWith("data:application/pdf") ||
    /\.pdf(\?.*)?$/.test(lowerName) ||
    /\.pdf(\?.*)?$/.test(lowerUrl)
  ) {
    return "pdf";
  }
  return "other";
}

export interface FilePreviewModalProps {
  url: string;
  name: string;
  onClose: () => void;
}

/**
 * Safe modal preview for uploaded images and PDFs without auto-downloading.
 */
export function FilePreviewModal({
  url,
  name,
  onClose,
}: FilePreviewModalProps) {
  const isSafe = Boolean(url) && isSafeAssetUrl(url, { allowPdfDataUri: true });
  const kind = isSafe ? guessFileKind(url, name) : "other";
  const [blobUrl, setBlobUrl] = useState<string>("");

  useEffect(() => {
    if (!isSafe || kind !== "pdf") {
      setBlobUrl("");
      return;
    }
    let objectUrl = "";
    let active = true;

    fetch(url)
      .then((res) => res.blob())
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (active) setBlobUrl(url);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, kind, isSafe]);

  return (
    <ModalShell
      title={name || "Pratinjau Dokumen"}
      onClose={onClose}
      size="lg"
      zIndex={70}
      footer={
        isSafe ? (
          <Button variant="unstyled"
            type="button"
            onClick={() => downloadFile(url, name)}
            className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh</span>
          </Button>
        ) : undefined
      }
    >
      {!isSafe ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>URL dokumen tidak valid atau tidak aman untuk ditampilkan.</span>
        </div>
      ) : kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={name || "Dokumen"}
          className="max-w-full max-h-[65dvh] mx-auto rounded-lg object-contain"
        />
      ) : kind === "pdf" ? (
        blobUrl ? (
          <iframe
            src={blobUrl}
            title={name || "Pratinjau PDF"}
            className="w-full h-[65dvh] rounded-lg border border-line"
          />
        ) : (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memuat pratinjau PDF...</span>
          </div>
        )
      ) : (
        <div className="text-center text-xs text-ink-muted py-10">
          Pratinjau tidak tersedia untuk jenis berkas ini. Gunakan tombol Unduh.
        </div>
      )}
    </ModalShell>
  );
}

export interface DocumentFieldProps {
  label: string;
  fileUrl?: string;
  fileName?: string;
  onChange: (url: string, name: string) => void | Promise<void>;
  onRemove: () => void | Promise<void>;
  disabled?: boolean;
  accept?: string;
  hint?: string;
}

/**
 * Reusable single-document upload slot calling `POST /api/upload` with safe preview,
 * manual download, replace, and confirmation-gated removal.
 */
export default function DocumentField({
  label,
  fileUrl,
  fileName,
  onChange,
  onRemove,
  disabled = false,
  accept = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.xlsx,.xls,.csv,.doc,.docx",
  hint,
}: DocumentFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const hasSafeUrl =
    Boolean(fileUrl) && isSafeAssetUrl(fileUrl, { allowPdfDataUri: true });

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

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
        setUploadError(json.error || "Gagal mengunggah berkas.");
        return;
      }

      if (!isSafeAssetUrl(json.url, { allowPdfDataUri: true })) {
        setUploadError("URL hasil unggahan tidak valid.");
        return;
      }

      await onChange(json.url, json.fileName || file.name);
    } catch {
      setUploadError("Terjadi kesalahan jaringan saat mengunggah berkas.");
    } finally {
      setUploading(false);
    }
  }

  const iconBtnClass =
    "p-1.5 rounded-lg text-ink-muted hover:bg-slate-100 hover:text-ink cursor-pointer disabled:opacity-40 transition";

  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-bold text-slate-700">{label}</div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={handleFileSelect}
      />

      {fileUrl ? (
        <div className="flex items-center gap-2 rounded-xl border border-line bg-canvas px-2.5 py-2">
          <FileText className="w-4 h-4 text-accent-strong shrink-0" />
          <span className="flex-1 min-w-0 truncate text-xs font-semibold text-ink">
            {fileName || "Dokumen"}
          </span>
          {hasSafeUrl && (
            <>
              <Button variant="unstyled"
                type="button"
                title="Lihat"
                onClick={() => setPreviewOpen(true)}
                className={iconBtnClass}
              >
                <Eye className="w-4 h-4" />
              </Button>
              <Button variant="unstyled"
                type="button"
                title="Unduh"
                onClick={() => downloadFile(fileUrl, fileName || "dokumen")}
                className={iconBtnClass}
              >
                <Download className="w-4 h-4" />
              </Button>
            </>
          )}
          {!disabled && (
            <>
              <Button variant="unstyled"
                type="button"
                title="Ganti berkas"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
                className={iconBtnClass}
              >
                {uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Pencil className="w-4 h-4" />
                )}
              </Button>
              <Button variant="unstyled"
                type="button"
                title="Hapus"
                disabled={uploading}
                onClick={() => setConfirmRemoveOpen(true)}
                className={`${iconBtnClass} hover:text-rose-600`}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </>
          )}
        </div>
      ) : (
        <Button variant="unstyled"
          type="button"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
          className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-ink-muted hover:border-blue-400 hover:text-accent-strong cursor-pointer disabled:opacity-50 transition"
        >
          {uploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Upload className="w-3.5 h-3.5" />
          )}
          <span>{uploading ? "Mengunggah..." : "Unggah Berkas"}</span>
        </Button>
      )}

      {uploadError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {hint && <div className="text-[10px] text-ink-subtle">{hint}</div>}

      {previewOpen && fileUrl && (
        <FilePreviewModal
          url={fileUrl}
          name={fileName || "Dokumen"}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      <ConfirmModal
        isOpen={confirmRemoveOpen}
        title="Hapus Lampiran"
        message={`Apakah Anda yakin ingin menghapus berkas "${fileName || label || "Dokumen"}"?`}
        confirmLabel="Hapus Berkas"
        variant="danger"
        onConfirm={async () => {
          setConfirmRemoveOpen(false);
          await onRemove();
        }}
        onCancel={() => setConfirmRemoveOpen(false)}
      />
    </div>
  );
}
