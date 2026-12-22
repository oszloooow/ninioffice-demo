import React from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import DashboardView from "@/components/dashboard/DashboardView";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listJournalMonths } from "@/services/accounting/journal-service";
import { getDashboardSummary } from "@/services/dashboard/dashboard-service";
import { Card } from "@/ui/niniworks/card";

export const dynamic = "force-dynamic";

export default async function DashboardHomePage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "dashboard.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <Card className="bg-danger-soft border-danger flex items-start gap-3">
          <Lock className="w-6 h-6 text-danger shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-ink">
              Akses Terbatas
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Anda tidak memiliki izin untuk melihat halaman Dashboard.
            </p>
          </div>
        </Card>
      </div>
    );
  }

  const [initialSummary, availableMonths] = await Promise.all([
    getDashboardSummary(),
    listJournalMonths(),
  ]);

  const availableYears = Array.from(
    new Set(
      availableMonths
        .map((m) => m.slice(0, 4))
        .filter((y) => /^\d{4}$/.test(y))
    )
  ).sort((a, b) => b.localeCompare(a));

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <DashboardView
        initialSummary={initialSummary}
        availableYears={availableYears}
      />
    </div>
  );
}
