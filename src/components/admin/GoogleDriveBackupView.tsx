"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Database,
  FolderOpen,
  HardDrive,
  Info,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Terminal,
  Unlink,
  X,
} from "lucide-react";
import ConfirmModal from "@/components/ui/ConfirmModal";
import type { GdriveBackupPublicDTO } from "@/services/documents/gdrive-backup-service";

export interface GoogleDriveBackupViewProps {
  initialStatus?: GdriveBackupPublicDTO | null;
  canManageBackup: boolean;
  companyName?: string;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatTimestampId(iso: string | null | undefined): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} WIB`;
}

function GoogleIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
// nini-ignore: warna resmi logo SVG merek Google Drive
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
// nini-ignore: warna resmi logo SVG merek Google Drive
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
// nini-ignore: warna resmi logo SVG merek Google Drive
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
// nini-ignore: warna resmi logo SVG merek Google Drive
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

/**
 * Encrypted PostgreSQL (.sql.gz) Google Drive Cloud Backup management view.
 * Intentionally omits any in-app database reset or JSON restore controls;
 * disaster recovery is performed via CLI `pg_restore` / `psql`.
 */
export default function GoogleDriveBackupView({
  initialStatus,
  canManageBackup,
  companyName,
}: GoogleDriveBackupViewProps) {
  const [status, setStatus] = useState<GdriveBackupPublicDTO | null>(
    initialStatus ?? null
  );
  const [loading, setLoading] = useState(!initialStatus);
  const [backupRunning, setBackupRunning] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false);

  const [folderNameInput, setFolderNameInput] = useState(
    initialStatus?.folderName ?? "Demo_PostgreSQL_Backups"
  );
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(
    initialStatus?.autoBackupEnabled ?? false
  );

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/backup/gdrive", { cache: "no-store" });
      const json = (await res.json()) as {
        ok?: boolean;
        status?: GdriveBackupPublicDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.status) {
        throw new Error(json.error || "Gagal memuat status backup Google Drive.");
      }
      setStatus(json.status);
      setFolderNameInput(json.status.folderName || "Demo_PostgreSQL_Backups");
      setAutoBackupEnabled(json.status.autoBackupEnabled);
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memuat status backup Google Drive.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialStatus) {
      void fetchStatus();
    }
  }, [initialStatus, fetchStatus]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const sp = new URLSearchParams(window.location.search);
    const gd = sp.get("gdrive");
    const msg = sp.get("msg");
    if (gd === "connected") {
      setBanner({
        type: "success",
        text: "Google Drive berhasil terhubung dengan enkripsi AES-256-GCM. Siap untuk backup PostgreSQL (.sql.gz).",
      });
      void fetchStatus();
    } else if (gd === "error") {
      setBanner({
        type: "error",
        text: `Gagal menghubungkan Google Drive: ${msg || "Otorisasi dibatalkan."}`,
      });
    }

    function handleAuthMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (!event.data || typeof event.data !== "object") return;
      const payload = event.data as { type?: string; message?: string };
      if (payload.type === "GDRIVE_AUTH_SUCCESS") {
        setBanner({
          type: "success",
          text:
            payload.message ||
            "Google Drive berhasil terhubung. Folder cadangan .sql.gz siap digunakan.",
        });
        void fetchStatus();
      } else if (payload.type === "GDRIVE_AUTH_ERROR") {
        setBanner({
          type: "error",
          text: payload.message || "Gagal menghubungkan Google Drive.",
        });
      }
    }

    window.addEventListener("message", handleAuthMessage);
    return () => window.removeEventListener("message", handleAuthMessage);
  }, [fetchStatus]);

  function handleOpenGoogleOAuth() {
    if (!canManageBackup) return;
    const width = 600;
    const height = 720;
    const left = Math.max(0, window.screen.width / 2 - width / 2);
    const top = Math.max(0, window.screen.height / 2 - height / 2);
    window.open(
      "/api/auth/google/login",
      "demo_gdrive_oauth_popup",
      `toolbar=no,location=no,status=no,menubar=no,scrollbars=yes,resizable=yes,width=${width},height=${height},top=${top},left=${left}`
    );
  }

  async function handleRunBackupNow() {
    if (!canManageBackup) return;
    setBackupRunning(true);
    setBanner(null);
    try {
      const res = await fetch("/api/backup/gdrive", {
        method: "POST",
      });
      const json = (await res.json()) as {
        ok?: boolean;
        backup?: { fileName: string; sizeBytes: number };
        status?: GdriveBackupPublicDTO;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(
          json.error || "Gagal mengeksekusi backup PostgreSQL (.sql.gz)."
        );
      }
      if (json.status) {
        setStatus(json.status);
      } else {
        await fetchStatus();
      }
      setBanner({
        type: "success",
        text: `Backup PostgreSQL berhasil diunggah: ${json.backup?.fileName ?? "backup.sql.gz"} (${formatBytes(json.backup?.sizeBytes)}).`,
      });
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal mengeksekusi backup PostgreSQL.",
      });
      await fetchStatus();
    } finally {
      setBackupRunning(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageBackup) return;
    setSavingSettings(true);
    setBanner(null);
    try {
      const res = await fetch("/api/backup/gdrive", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          folderName: folderNameInput.trim() || "Demo_PostgreSQL_Backups",
          autoBackupEnabled,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        status?: GdriveBackupPublicDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.status) {
        throw new Error(json.error || "Gagal menyimpan pengaturan backup.");
      }
      setStatus(json.status);
      setFolderNameInput(json.status.folderName);
      setAutoBackupEnabled(json.status.autoBackupEnabled);
      setBanner({
        type: "success",
        text: "Konfigurasi folder dan jadwal otomatis Google Drive berhasil diperbarui.",
      });
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan pengaturan backup.",
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleConfirmDisconnect() {
    if (!canManageBackup) return;
    setDisconnecting(true);
    setBanner(null);
    try {
      const res = await fetch("/api/backup/gdrive", {
        method: "DELETE",
      });
      const json = (await res.json()) as {
        ok?: boolean;
        status?: GdriveBackupPublicDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.status) {
        throw new Error(json.error || "Gagal memutuskan koneksi Google Drive.");
      }
      setStatus(json.status);
      setAutoBackupEnabled(false);
      setShowDisconnectConfirm(false);
      setBanner({
        type: "success",
        text: "Koneksi Google Drive telah diputuskan dan token terenkripsi telah dihapus.",
      });
    } catch (err: unknown) {
      setShowDisconnectConfirm(false);
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memutuskan koneksi Google Drive.",
      });
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="p-5 rounded-2xl bg-slate-900 text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-white/10 text-sky-400">
              <Database className="w-5 h-5" />
            </span>
            <h2 className="text-base font-extrabold">
              Cloud Backup PostgreSQL (.sql.gz) - Google Drive
            </h2>
          </div>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Pencadangan penuh database PostgreSQL ({companyName || "Perusahaan"})
            menggunakan <code>pg_dump --no-owner --no-privileges | gzip</code>{" "}
            dengan token OAuth terenkripsi AES-256-GCM.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="unstyled"
            type="button"
            onClick={() => void fetchStatus()}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>

          {status?.connected && (
            <span className="px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Terhubung</span>
            </span>
          )}
        </div>
      </div>

      {/* Status Banner */}
      {banner && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setBanner(null)}
            className="text-ink-subtle hover:text-ink-muted p-0.5 cursor-pointer"
            aria-label="Tutup pesan"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Main Card */}
      <div className="bg-white rounded-2xl border border-line p-6 shadow-xs space-y-6">
        {loading && !status ? (
          <div className="py-12 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Memuat status koneksi Google Drive...</span>
          </div>
        ) : !status?.connected ? (
          <div className="text-center py-6 space-y-4 max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-accent-soft text-accent-strong flex items-center justify-center mx-auto">
              <Cloud className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-extrabold text-ink">
                Google Drive Belum Terhubung
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Hubungkan akun Google resmi perusahaan untuk menyimpan arsip{" "}
                <code>.sql.gz</code> secara aman. Refresh token dienkripsi
                menggunakan AES-256-GCM sebelum disimpan ke PostgreSQL.
              </p>
            </div>

            {canManageBackup ? (
              <div className="pt-2">
                <Button variant="unstyled"
                  type="button"
                  onClick={handleOpenGoogleOAuth}
                  className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-white hover:bg-canvas text-ink font-bold text-xs border border-slate-300 shadow-xs transition cursor-pointer"
                >
                  <GoogleIcon className="w-4 h-4" />
                  <span>Hubungkan Google Drive</span>
                </Button>
              </div>
            ) : (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
                Anda hanya memiliki izin baca (<code>settings.read</code>).
                Izin <code>backup.manage</code> diperlukan untuk menghubungkan
                Google Drive.
              </p>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-center gap-3 text-[11px] text-ink-subtle">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>Scope drive.file (Folder Khusus)</span>
              </span>
              <span>|</span>
              <span>AES-256-GCM Token Vault</span>
              <span>|</span>
              <span>Format pg_dump .sql.gz</span>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Connected Account Strip */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-canvas border border-line">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-ink">
                    Akun Terhubung:{" "}
                    <span className="text-accent-strong">
                      {status.accountEmail || "Google Drive"}
                    </span>
                  </div>
                  <div className="text-[11px] text-ink-muted font-mono mt-0.5">
                    Folder: <b>{status.folderName}</b>
                    {status.folderId ? ` (${status.folderId})` : ""}
                  </div>
                </div>
              </div>

              {canManageBackup && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => void handleRunBackupNow()}
                    disabled={backupRunning}
                    className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover disabled:opacity-50 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {backupRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Membuat .sql.gz...</span>
                      </>
                    ) : (
                      <>
                        <HardDrive className="w-3.5 h-3.5" />
                        <span>Cadangkan Sekarang (.sql.gz)</span>
                      </>
                    )}
                  </Button>

                  <Button variant="unstyled"
                    type="button"
                    onClick={() => setShowDisconnectConfirm(true)}
                    className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Putuskan</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Settings & Last Backup Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Folder & Cron Auto-Backup Settings */}
              <form
                onSubmit={handleSaveSettings}
                className="p-4 rounded-xl border border-line bg-white space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold text-ink">
                  <FolderOpen className="w-4 h-4 text-accent-strong" />
                  <span>Pengaturan Folder &amp; Jadwal Cron</span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Nama Folder Google Drive
                  </label>
                  <Input unstyled
                    type="text"
                    disabled={!canManageBackup}
                    value={folderNameInput}
                    onChange={(e) => setFolderNameInput(e.target.value)}
                    placeholder="Demo_PostgreSQL_Backups"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-canvas"
                  />
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-canvas border border-line cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageBackup}
                    checked={autoBackupEnabled}
                    onChange={(e) => setAutoBackupEnabled(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-ink block">
                      Aktifkan Backup Otomatis Terjadwal (Cron)
                    </span>
                    <span className="text-[11px] text-ink-muted block mt-0.5">
                      Endpoint <code>/api/cron/backup-gdrive</code> hanya
                      menjalankan backup otomatis jika opsi ini aktif dan
                      header <code>CRON_SECRET</code> valid.
                    </span>
                  </div>
                </label>

                {canManageBackup && (
                  <div className="flex justify-end">
                    <Button variant="unstyled"
                      type="submit"
                      disabled={savingSettings}
                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {savingSettings ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Simpan Pengaturan</span>
                    </Button>
                  </div>
                )}
              </form>

              {/* Last Backup Status */}
              <div className="p-4 rounded-xl border border-line bg-white space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-ink">
                    <HardDrive className="w-4 h-4 text-emerald-600" />
                    <span>Riwayat Backup Terakhir</span>
                  </div>
                  {status.lastBackupStatus === "SUCCESS" ? (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                      BERHASIL
                    </span>
                  ) : status.lastBackupStatus === "FAILED" ? (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold">
                      GAGAL
                    </span>
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-ink-muted font-bold">
                      BELUM PERNAH
                    </span>
                  )}
                </div>

                {status.lastBackupAt ? (
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 text-ink-muted">
                      <span>Waktu Backup:</span>
                      <b className="text-ink">
                        {formatTimestampId(status.lastBackupAt)}
                      </b>
                    </div>
                    <div className="flex justify-between gap-2 text-ink-muted">
                      <span>Nama File:</span>
                      <code
                        className="text-ink font-bold text-[11px] truncate max-w-[220px]"
                        title={status.lastBackupFileName ?? undefined}
                      >
                        {status.lastBackupFileName || "-"}
                      </code>
                    </div>
                    <div className="flex justify-between gap-2 text-ink-muted">
                      <span>Ukuran Kompresi:</span>
                      <b className="text-ink font-mono">
                        {formatBytes(status.lastBackupSizeBytes)}
                      </b>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-ink-subtle italic py-2">
                    Belum ada riwayat backup tercatat. Klik &quot;Cadangkan
                    Sekarang (.sql.gz)&quot; untuk membuat arsip pertama.
                  </p>
                )}

                {status.lastBackupError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700">
                    <b>Error terakhir:</b> {status.lastBackupError}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CLI Recovery Guidance Note */}
      <div className="p-4 rounded-2xl bg-canvas border border-line text-xs text-slate-700 space-y-2">
        <div className="flex items-center gap-2 font-bold text-ink">
          <Terminal className="w-4 h-4 text-slate-700 shrink-0" />
          <span>Prosedur Pemulihan Database (CLI PostgreSQL Only)</span>
        </div>
        <p className="text-[11px] text-ink-muted leading-relaxed">
          Demi keamanan integritas pembukuan produksi, pemulihan database tidak
          tersedia melalui tombol UI. Untuk memulihkan cadangan{" "}
          <code>.sql.gz</code> dari Google Drive, unduh arsip lalu jalankan
          melalui terminal server:
        </p>
        <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto">
          {`gunzip -c demo_company_YYYY-MM-DD_HH-mm-ss.sql.gz | psql "$DATABASE_URL"`}
        </pre>
      </div>

      {/* Scope & Encryption Note */}
      <div className="p-4 rounded-2xl bg-accent-soft/70 border border-accent/30/70 text-xs text-blue-950 space-y-1">
        <div className="flex items-center gap-2 font-bold">
          <Info className="w-4 h-4 text-accent-strong shrink-0" />
          <span>Keamanan Enkripsi &amp; Scope Google Drive</span>
        </div>
        <p className="text-[11px] text-ink-muted leading-relaxed">
          Sistem hanya menggunakan scope <code>drive.file</code> dan mengenkripsi
          refresh token OAuth dengan AES-256-GCM menggunakan{" "}
          <code>APP_ENCRYPTION_KEY</code>. Token tidak pernah dikirim kembali ke
          browser maupun dicatat dalam audit log.
        </p>
      </div>

      <ConfirmModal
        isOpen={showDisconnectConfirm}
        title="Putuskan Koneksi Google Drive"
        message="Memutuskan koneksi akan menghapus token OAuth terenkripsi dan menonaktifkan backup otomatis terjadwal. File arsip yang sudah ada di Google Drive tidak akan dihapus. Lanjutkan?"
        variant="danger"
        confirmLabel="Ya, Putuskan"
        cancelLabel="Batal"
        loading={disconnecting}
        onConfirm={() => void handleConfirmDisconnect()}
        onCancel={() => setShowDisconnectConfirm(false)}
      />
    </div>
  );
}
