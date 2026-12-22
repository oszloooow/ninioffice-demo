"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Cloud,
  FileSearch,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
} from "lucide-react";
import PeriodClosingPanel from "@/components/accounting/PeriodClosingPanel";
import GoogleDriveBackupView from "@/components/admin/GoogleDriveBackupView";
import type { PeriodClosingDTO } from "@/services/accounting/period-service";
import type {
  AuditLogDTO,
  AuditLogListResult,
} from "@/services/admin/audit-service";
import type { GdriveBackupPublicDTO } from "@/services/documents/gdrive-backup-service";

export type SettingsTab = "backup" | "periods" | "audit";

export interface SettingsViewProps {
  initialTab?: SettingsTab;
  companyName?: string;
  defaultPeriodYear?: number;
  canReadBackup: boolean;
  canManageBackup: boolean;
  canReadPeriods: boolean;
  canReadAudit: boolean;
  initialBackupStatus?: GdriveBackupPublicDTO | null;
  initialPeriods?: PeriodClosingDTO[];
  initialAuditLogs?: AuditLogListResult | null;
}

function formatAuditTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function summarizeDetails(details: Record<string, unknown> | null): string {
  if (!details) return "-";
  if (typeof details.message === "string" && details.message.trim()) {
    return details.message;
  }
  const serialized = JSON.stringify(details);
  if (serialized.length <= 160) return serialized;
  return `${serialized.slice(0, 157)}...`;
}

/**
 * Unified `/settings` page shell with 3 tabs:
 * 1. Backup Google Drive (.sql.gz)
 * 2. Tutup Buku / Period Closing
 * 3. Audit Log Aktivitas
 */
export default function SettingsView({
  initialTab,
  companyName,
  defaultPeriodYear,
  canReadBackup,
  canManageBackup,
  canReadPeriods,
  canReadAudit,
  initialBackupStatus,
  initialPeriods,
  initialAuditLogs,
}: SettingsViewProps) {
  const defaultTab: SettingsTab =
    initialTab ??
    (canReadBackup ? "backup" : canReadPeriods ? "periods" : "audit");

  const [activeTab, setActiveTab] = useState<SettingsTab>(defaultTab);

  // Audit Log state
  const [auditItems, setAuditItems] = useState<AuditLogDTO[]>(
    initialAuditLogs?.items ?? []
  );
  const [auditTotal, setAuditTotal] = useState<number>(
    initialAuditLogs?.total ?? 0
  );
  const [auditPage, setAuditPage] = useState<number>(
    initialAuditLogs?.page ?? 1
  );
  const [auditPageSize] = useState<number>(initialAuditLogs?.pageSize ?? 20);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("");
  const [auditEntityFilter, setAuditEntityFilter] = useState("");
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const tabParam = sp.get("tab");
    if (sp.get("gdrive") && canReadBackup) {
      setActiveTab("backup");
    } else if (tabParam === "backup" && canReadBackup) {
      setActiveTab("backup");
    } else if (tabParam === "periods" && canReadPeriods) {
      setActiveTab("periods");
    } else if (tabParam === "audit" && canReadAudit) {
      setActiveTab("audit");
    }
  }, [canReadBackup, canReadPeriods, canReadAudit]);

  const fetchAuditLogs = useCallback(
    async (
      targetPage: number,
      opts?: { search?: string; action?: string; entityType?: string }
    ) => {
      if (!canReadAudit) return;
      setAuditLoading(true);
      setAuditError(null);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(auditPageSize),
        });
        const qSearch = (opts?.search ?? auditSearch).trim();
        const qAction = (opts?.action ?? auditActionFilter).trim();
        const qEntity = (opts?.entityType ?? auditEntityFilter).trim();
        if (qSearch) params.set("search", qSearch);
        if (qAction) params.set("action", qAction);
        if (qEntity) params.set("entityType", qEntity);

        const res = await fetch(`/api/audit-logs?${params.toString()}`, {
          cache: "no-store",
        });
        const json = (await res.json()) as {
          ok?: boolean;
          items?: AuditLogDTO[];
          total?: number;
          page?: number;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.items) {
          throw new Error(json.error || "Gagal memuat audit log aktivitas.");
        }
        setAuditItems(json.items);
        setAuditTotal(json.total ?? 0);
        setAuditPage(json.page ?? targetPage);
      } catch (err: unknown) {
        setAuditError(
          err instanceof Error
            ? err.message
            : "Gagal memuat audit log aktivitas."
        );
      } finally {
        setAuditLoading(false);
      }
    },
    [
      canReadAudit,
      auditPageSize,
      auditSearch,
      auditActionFilter,
      auditEntityFilter,
    ]
  );

  function handleAuditFilterSubmit(e: React.FormEvent) {
    e.preventDefault();
    void fetchAuditLogs(1);
  }

  function handleResetAuditFilters() {
    setAuditSearch("");
    setAuditActionFilter("");
    setAuditEntityFilter("");
    void fetchAuditLogs(1, { search: "", action: "", entityType: "" });
  }

  const totalPages = Math.max(1, Math.ceil(auditTotal / auditPageSize));

  return (
    <div className="space-y-6">
      {/* Top Tab Bar */}
      <div className="bg-surface rounded-2xl border border-line p-2 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-soft rounded-xl w-full sm:w-auto">
          {canReadBackup && (
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("backup")}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === "backup"
                  ? "bg-surface text-accent-strong shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Cloud className="w-4 h-4 shrink-0" />
              <span>Backup Google Drive</span>
              {initialBackupStatus?.connected && (
                <span className="w-2 h-2 rounded-full bg-success shrink-0" />
              )}
            </Button>
          )}

          {canReadPeriods && (
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("periods")}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === "periods"
                  ? "bg-surface text-accent-strong shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Archive className="w-4 h-4 shrink-0" />
              <span>Tutup Buku / Period Closing</span>
            </Button>
          )}

          {canReadAudit && (
            <Button variant="unstyled"
              type="button"
              onClick={() => setActiveTab("audit")}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === "audit"
                  ? "bg-surface text-accent-strong shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <FileSearch className="w-4 h-4 shrink-0" />
              <span>Audit Log Aktivitas</span>
              <span className="px-1.5 py-0.5 rounded-full bg-soft/80 text-ink-muted text-[10px] font-mono">
                {auditTotal}
              </span>
            </Button>
          )}
        </div>

        <div className="hidden lg:flex items-center gap-2 pr-3 text-xs text-ink-subtle font-medium">
          <Settings className="w-4 h-4" />
          <span>Pengaturan Sistem &amp; Kepatuhan</span>
        </div>
      </div>

      {/* Tab 1: Google Drive Backup */}
      {activeTab === "backup" && canReadBackup && (
        <GoogleDriveBackupView
          initialStatus={initialBackupStatus}
          canManageBackup={canManageBackup}
          companyName={companyName}
        />
      )}

      {/* Tab 2: Period Closing */}
      {activeTab === "periods" && canReadPeriods && (
        <PeriodClosingPanel
          initialPeriods={initialPeriods}
          defaultYear={defaultPeriodYear}
        />
      )}

      {/* Tab 3: Audit Logs */}
      {activeTab === "audit" && canReadAudit && (
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-ink text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-surface/10 text-warning">
                  <FileSearch className="w-5 h-5" />
                </span>
                <h2 className="text-base font-extrabold">
                  Audit Log Aktivitas Sistem
                </h2>
              </div>
              <p className="text-xs text-ink-subtle max-w-2xl leading-relaxed">
                Jejak audit permanen setiap perubahan data keuangan, persetujuan,
                tutup buku, dan pencadangan cloud.
              </p>
            </div>

            <Button variant="unstyled"
              type="button"
              onClick={() => void fetchAuditLogs(auditPage)}
              disabled={auditLoading}
              className="px-3.5 py-2 rounded-xl bg-surface/10 hover:bg-surface/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 self-start md:self-auto"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${auditLoading ? "animate-spin" : ""}`}
              />
              <span>Muat Ulang</span>
            </Button>
          </div>

          {/* Filter Form */}
          <form
            onSubmit={handleAuditFilterSubmit}
            className="bg-surface rounded-2xl border border-line p-4 shadow-xs grid grid-cols-1 md:grid-cols-4 gap-3 text-xs"
          >
            <div className="relative md:col-span-2">
              <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-2.5" />
              <Input unstyled
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Cari aksi, entitas, aktor, atau detail..."
                className="w-full h-9 pl-8 pr-3 border border-line-strong rounded-lg bg-surface"
              />
            </div>

            <Input unstyled
              type="text"
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              placeholder="Filter Action (misal: CREATE_JOURNAL)"
              className="w-full h-9 px-3 border border-line-strong rounded-lg bg-surface font-mono text-[11px]"
            />

            <div className="flex items-center gap-2">
              <Input unstyled
                type="text"
                value={auditEntityFilter}
                onChange={(e) => setAuditEntityFilter(e.target.value)}
                placeholder="Entity Type"
                className="w-full h-9 px-3 border border-line-strong rounded-lg bg-surface font-mono text-[11px]"
              />
              <Button variant="unstyled"
                type="submit"
                className="h-9 px-3.5 rounded-lg bg-accent-strong hover:bg-accent-strong-hover text-white font-bold shrink-0 cursor-pointer"
              >
                Cari
              </Button>
              {(auditSearch || auditActionFilter || auditEntityFilter) && (
                <Button variant="unstyled"
                  type="button"
                  onClick={handleResetAuditFilters}
                  className="h-9 px-2.5 rounded-lg border border-line-strong text-ink-muted hover:bg-canvas font-bold shrink-0 cursor-pointer"
                >
                  Reset
                </Button>
              )}
            </div>
          </form>

          {auditError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-danger-soft border border-danger/30 text-danger text-xs font-semibold flex items-center gap-2"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{auditError}</span>
            </div>
          )}

          {/* Table */}
          <div className="bg-surface rounded-2xl border border-line shadow-xs overflow-hidden">
            {auditLoading ? (
              <div className="py-12 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Memuat catatan audit log...</span>
              </div>
            ) : auditItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-ink-subtle">
                Tidak ada catatan audit log yang sesuai dengan filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-soft text-ink-muted font-bold uppercase text-[10px] border-b border-line">
                    <tr>
                      <th className="py-3 px-4">Waktu</th>
                      <th className="py-3 px-3">Aktor</th>
                      <th className="py-3 px-3">Aksi</th>
                      <th className="py-3 px-3">Entitas</th>
                      <th className="py-3 px-4">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {auditItems.map((log) => (
                      <tr key={log.id} className="hover:bg-canvas align-top">
                        <td className="py-3 px-4 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                          {formatAuditTimestamp(log.timestamp)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-bold text-ink">
                            {log.actorName}
                          </div>
                          <div className="text-[11px] text-ink-subtle font-mono">
                            @{log.actorUsername}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-soft text-ink font-mono font-bold text-[10px]">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-semibold text-ink-muted">
                            {log.entityType || "-"}
                          </div>
                          {log.entityId && (
                            <div className="text-[11px] text-ink-subtle font-mono">
                              {log.entityId}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[11px] text-ink-muted max-w-md break-words font-mono">
                          {summarizeDetails(log.details)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-line flex items-center justify-between text-xs text-ink-muted bg-canvas/50">
              <span>
                Menampilkan <b>{auditItems.length}</b> dari <b>{auditTotal}</b>{" "}
                catatan (Halaman {auditPage} / {totalPages})
              </span>
              <div className="flex items-center gap-1.5">
                <Button variant="unstyled"
                  type="button"
                  disabled={auditPage <= 1 || auditLoading}
                  onClick={() => void fetchAuditLogs(auditPage - 1)}
                  className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-canvas disabled:opacity-40 inline-flex items-center gap-1 font-bold cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Sebelumnya</span>
                </Button>
                <Button variant="unstyled"
                  type="button"
                  disabled={auditPage >= totalPages || auditLoading}
                  onClick={() => void fetchAuditLogs(auditPage + 1)}
                  className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-canvas disabled:opacity-40 inline-flex items-center gap-1 font-bold cursor-pointer"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
