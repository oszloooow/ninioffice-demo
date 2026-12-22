import React from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import SettingsView from "@/components/admin/SettingsView";
import { hasAnyPermission, hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listPeriodClosings } from "@/services/accounting/period-service";
import { listAuditLogs } from "@/services/admin/audit-service";
import { getCompanyProfile } from "@/services/admin/company-service";
import { getGdriveBackupStatus } from "@/services/documents/gdrive-backup-service";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  const canReadBackup = hasAnyPermission(session, [
    "settings.read",
    "backup.manage",
  ]);
  const canManageBackup = hasPermission(session, "backup.manage");
  const canReadPeriods = hasAnyPermission(session, [
    "periods.read",
    "periods.close",
    "periods.reopen",
  ]);
  const canReadAudit = hasPermission(session, "audit.read");

  if (!canReadBackup && !canReadPeriods && !canReadAudit) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk mengakses halaman Pengaturan
              Sistem, Backup Google Drive, Tutup Buku, maupun Audit Log.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [company, initialBackupStatus, initialPeriods, initialAuditLogs] =
    await Promise.all([
      getCompanyProfile().catch(() => null),
      canReadBackup ? getGdriveBackupStatus() : Promise.resolve(null),
      canReadPeriods ? listPeriodClosings() : Promise.resolve([]),
      canReadAudit
        ? listAuditLogs({ page: 1, pageSize: 20 })
        : Promise.resolve(null),
    ]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <SettingsView
        companyName={company?.name}
        defaultPeriodYear={company?.periodYear ?? 2026}
        canReadBackup={canReadBackup}
        canManageBackup={canManageBackup}
        canReadPeriods={canReadPeriods}
        canReadAudit={canReadAudit}
        initialBackupStatus={initialBackupStatus}
        initialPeriods={initialPeriods}
        initialAuditLogs={initialAuditLogs}
      />
    </div>
  );
}
