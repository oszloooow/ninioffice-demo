"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import DocumentField, {
  downloadFile,
  FilePreviewModal,
} from "@/components/documents/DocumentField";
import { useUser } from "@/components/providers/UserProvider";
import ConfirmModal from "@/components/ui/ConfirmModal";
import DataTable, { type ColumnDef } from "@/components/ui/DataTable";
import ModalShell from "@/components/ui/ModalShell";
import { isSafeAssetUrl } from "@/lib/asset-url";
import type { DocumentDTO } from "@/services/documents/document-service";

const DOCUMENT_CATEGORIES = [
  "PO Klien Resmi",
  "Surat Jalan / Resi",
  "BAST / Cap Basah",
  "Invoice & Faktur Pajak",
  "Nota / Bukti Beli Supplier",
  "Bukti Transfer Bank",
  "Lainnya",
] as const;

export interface ProjectOption {
  code: string;
  name: string;
  poNumber: string | null;
}

export interface DocumentsViewProps {
  initialDocuments: DocumentDTO[];
  projectOptions: ProjectOption[];
}

function formatDateDisplay(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Centralized Digital Document Repository with category/project/PO/search filters,
 * modal upload flow (`POST /api/upload` + `POST /api/documents`), safe preview, and RBAC delete.
 */
export default function DocumentsView({
  initialDocuments,
  projectOptions,
}: DocumentsViewProps) {
  const { hasPermission } = useUser();
  const canCreate = hasPermission("documents.create");
  const canDelete = hasPermission("documents.delete");

  const [docs, setDocs] = useState<DocumentDTO[]>(initialDocuments);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [projectFilter, setProjectFilter] = useState("");
  const [poFilter, setPoFilter] = useState("");
  const [pageError, setPageError] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<DocumentDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [formCategory, setFormCategory] = useState<string>(
    DOCUMENT_CATEGORIES[0]
  );
  const [formTitle, setFormTitle] = useState("");
  const [formProjectCode, setFormProjectCode] = useState("");
  const [formPoNumber, setFormPoNumber] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formFileUrl, setFormFileUrl] = useState("");
  const [formFileName, setFormFileName] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const allCategories = useMemo(() => {
    const merged = new Set<string>(DOCUMENT_CATEGORIES);
    for (const d of docs) {
      if (d.category) merged.add(d.category);
    }
    return ["ALL", ...Array.from(merged)];
  }, [docs]);

  const distinctProjects = useMemo(() => {
    const codes = new Set<string>();
    for (const p of projectOptions) {
      if (p.code) codes.add(p.code);
    }
    for (const d of docs) {
      if (d.projectCode) codes.add(d.projectCode);
    }
    return Array.from(codes).sort((a, b) => a.localeCompare(b));
  }, [projectOptions, docs]);

  const distinctPos = useMemo(() => {
    const pos = new Set<string>();
    for (const p of projectOptions) {
      if (p.poNumber) pos.add(p.poNumber);
    }
    for (const d of docs) {
      if (d.poNumber) pos.add(d.poNumber);
    }
    return Array.from(pos).sort((a, b) => a.localeCompare(b));
  }, [projectOptions, docs]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (categoryFilter !== "ALL" && d.category !== categoryFilter) {
        return false;
      }
      if (projectFilter && (d.projectCode || "") !== projectFilter) {
        return false;
      }
      if (poFilter && (d.poNumber || "") !== poFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        d.title,
        d.fileName,
        d.category,
        d.projectCode || "",
        d.poNumber || "",
        d.notes || "",
        d.uploadedByName || "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [docs, categoryFilter, projectFilter, poFilter, search]);

  function openUploadModal() {
    setFormCategory(DOCUMENT_CATEGORIES[0]);
    setFormTitle("");
    setFormProjectCode("");
    setFormPoNumber("");
    setFormNotes("");
    setFormFileUrl("");
    setFormFileName("");
    setModalError(null);
    setUploadOpen(true);
  }

  function handleProjectSelect(code: string) {
    setFormProjectCode(code);
    const matched = projectOptions.find((p) => p.code === code);
    if (matched?.poNumber) {
      setFormPoNumber(matched.poNumber);
    }
  }

  async function handleSaveDocument(e: React.FormEvent) {
    e.preventDefault();
    setModalError(null);

    if (!formFileUrl || !formFileName) {
      setModalError("Silakan unggah berkas dokumen terlebih dahulu.");
      return;
    }

    if (!isSafeAssetUrl(formFileUrl, { allowPdfDataUri: true })) {
      setModalError("URL berkas tidak aman atau tidak valid.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category: formCategory,
          title: formTitle.trim() || formFileName,
          fileUrl: formFileUrl,
          fileName: formFileName,
          projectCode: formProjectCode.trim() || null,
          poNumber: formPoNumber.trim() || null,
          notes: formNotes.trim() || null,
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        document?: DocumentDTO;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.document) {
        setModalError(json.error || "Gagal menyimpan dokumen.");
        return;
      }

      setDocs((prev) => [json.document!, ...prev]);
      setUploadOpen(false);
    } catch {
      setModalError("Terjadi kesalahan jaringan saat menyimpan dokumen.");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setPageError(null);
    try {
      const res = await fetch(
        `/api/documents/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setPageError(json.error || "Gagal menghapus dokumen.");
        return;
      }
      setDocs((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch {
      setPageError("Terjadi kesalahan jaringan saat menghapus dokumen.");
    } finally {
      setDeleting(false);
    }
  }

  const columns: ColumnDef<DocumentDTO>[] = [
    {
      key: "title",
      label: "Dokumen",
      sortable: true,
      render: (doc) => (
        <div className="flex items-start gap-2.5 min-w-[200px]">
          <FileText className="w-4 h-4 text-accent-strong shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="font-bold text-ink truncate">{doc.title}</div>
            <div className="text-[11px] text-ink-muted truncate">
              {doc.fileName}
            </div>
            {doc.notes && (
              <div className="text-[10px] text-ink-subtle truncate mt-0.5">
                {doc.notes}
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      key: "category",
      label: "Kategori",
      sortable: true,
      render: (doc) => (
        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-accent-soft text-accent-strong text-[11px] font-bold whitespace-nowrap">
          {doc.category}
        </span>
      ),
    },
    {
      key: "projectCode",
      label: "Project / PO",
      sortable: true,
      render: (doc) => (
        <div className="text-xs whitespace-nowrap">
          <div className="font-semibold text-ink">
            {doc.poNumber ? `PO ${doc.poNumber}` : "Umum"}
          </div>
          {doc.projectCode && (
            <div className="text-[10px] text-ink-muted">{doc.projectCode}</div>
          )}
        </div>
      ),
    },
    {
      key: "uploadedAt",
      label: "Diunggah Oleh",
      sortable: true,
      sortValue: (doc) => doc.uploadedAt ?? "",
      render: (doc) => (
        <div className="text-xs whitespace-nowrap">
          <div className="font-medium text-ink-muted">
            {doc.uploadedByName || "-"}
          </div>
          <div className="text-[10px] text-ink-subtle">
            {formatDateDisplay(doc.uploadedAt)}
          </div>
        </div>
      ),
    },
    {
      key: "actions",
      label: "Aksi",
      align: "right",
      render: (doc) => {
        const safe = isSafeAssetUrl(doc.fileUrl, { allowPdfDataUri: true });
        return (
          <div className="inline-flex items-center justify-end gap-1">
            {safe && (
              <>
                <Button variant="unstyled"
                  type="button"
                  title="Pratinjau"
                  onClick={() => setPreviewDoc(doc)}
                  className="p-1.5 rounded-lg text-ink-muted hover:bg-soft hover:text-ink cursor-pointer transition"
                >
                  <Eye className="w-4 h-4" />
                </Button>
                <Button variant="unstyled"
                  type="button"
                  title="Unduh"
                  onClick={() => downloadFile(doc.fileUrl, doc.fileName)}
                  className="p-1.5 rounded-lg text-ink-muted hover:bg-soft hover:text-accent-strong cursor-pointer transition"
                >
                  <Download className="w-4 h-4" />
                </Button>
              </>
            )}
            {canDelete && (
              <Button variant="unstyled"
                type="button"
                title="Hapus Dokumen"
                onClick={() => setDeleteTarget(doc)}
                className="p-1.5 rounded-lg text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer transition"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const inputClass =
    "w-full px-3 py-2 text-xs border border-line-strong rounded-xl bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent";

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-ink flex items-center gap-2">
            <FolderOpen className="w-5 h-5 text-accent-strong" />
            <span>Arsip Dokumen Digital</span>
          </h1>
          <p className="text-xs text-ink-muted mt-0.5">
            {docs.length} dokumen tersimpan · repositori terpusat PO, BAST,
            Invoice, dan bukti transaksi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <Button variant="unstyled"
              type="button"
              onClick={openUploadModal}
              className="px-3.5 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>Unggah Dokumen</span>
            </Button>
          )}
        </div>
      </div>

      {pageError && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pageError}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setPageError(null)}
            className="p-1 rounded-lg hover:bg-danger-soft cursor-pointer"
            aria-label="Tutup pesan error"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-surface border border-line rounded-2xl p-3.5 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
            <Input unstyled
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul, nama berkas, PO, proyek, atau catatan..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-line-strong rounded-xl bg-surface"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter kode proyek"
            className={inputClass}
          >
            <option value="">Semua Project</option>
            {distinctProjects.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>

          <select
            value={poFilter}
            onChange={(e) => setPoFilter(e.target.value)}
            aria-label="Filter nomor PO"
            className={inputClass}
          >
            <option value="">Semua Nomor PO</option>
            {distinctPos.map((po) => (
              <option key={po} value={po}>
                PO {po}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {allCategories.map((cat) => (
            <Button variant="unstyled"
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer border transition ${
                categoryFilter === cat
                  ? "bg-ink text-white border-ink"
                  : "bg-surface text-ink-muted border-line hover:bg-canvas"
              }`}
            >
              {cat === "ALL" ? "Semua Kategori" : cat}
            </Button>
          ))}
        </div>
      </div>

      {/* Document Table */}
      <DataTable
        data={filteredDocs}
        columns={columns}
        keyExtractor={(doc) => doc.id}
        defaultSortKey="uploadedAt"
        defaultSortDirection="desc"
        emptyMessage="Belum ada dokumen yang cocok dengan filter saat ini."
      />

      {/* Upload Modal */}
      {uploadOpen && (
        <ModalShell
          title="Unggah Dokumen Digital"
          subtitle="Berkas akan disimpan aman ke repositori perusahaan."
          onClose={() => {
            if (!saving) setUploadOpen(false);
          }}
          size="md"
          footer={
            <>
              <Button variant="unstyled"
                type="button"
                disabled={saving}
                onClick={() => setUploadOpen(false)}
                className="px-4 py-2 rounded-xl border border-line-strong text-ink-muted text-xs font-semibold hover:bg-canvas cursor-pointer disabled:opacity-50"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                form="upload-document-form"
                disabled={saving || !formFileUrl}
                className="px-5 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Dokumen</span>
              </Button>
            </>
          }
        >
          <form
            id="upload-document-form"
            onSubmit={handleSaveDocument}
            className="space-y-3.5 text-xs"
          >
            {modalError && (
              <div className="rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <DocumentField
              label="Berkas Dokumen (PDF, Gambar, Excel, Word — maks. 50 MB)"
              fileUrl={formFileUrl}
              fileName={formFileName}
              onChange={(url, name) => {
                setFormFileUrl(url);
                setFormFileName(name);
                if (!formTitle.trim()) {
                  setFormTitle(name.replace(/\.[^.]+$/, ""));
                }
                setModalError(null);
              }}
              onRemove={() => {
                setFormFileUrl("");
                setFormFileName("");
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Kategori Dokumen
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className={inputClass}
                  required
                >
                  {DOCUMENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Judul Dokumen
                </label>
                <Input unstyled
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Contoh: PO Klien Plant Narogong"
                  className={inputClass}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Project (Opsional)
                </label>
                <select
                  value={formProjectCode}
                  onChange={(e) => handleProjectSelect(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Umum (tanpa project)</option>
                  {projectOptions.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.code}
                      {p.poNumber ? ` · PO ${p.poNumber}` : ""}
                      {p.name ? ` · ${p.name.slice(0, 24)}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Nomor PO (Opsional)
                </label>
                <Input unstyled
                  type="text"
                  value={formPoNumber}
                  onChange={(e) => setFormPoNumber(e.target.value)}
                  placeholder="Contoh: 4500123456"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Catatan (Opsional)
              </label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Keterangan tambahan dokumen..."
                className={inputClass}
              />
            </div>
          </form>
        </ModalShell>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <FilePreviewModal
          url={previewDoc.fileUrl}
          name={previewDoc.fileName || previewDoc.title}
          onClose={() => setPreviewDoc(null)}
        />
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Dokumen Digital"
        message={`Apakah Anda yakin ingin menghapus dokumen "${deleteTarget?.title || ""}" secara permanen?`}
        confirmLabel="Hapus Dokumen"
        variant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
