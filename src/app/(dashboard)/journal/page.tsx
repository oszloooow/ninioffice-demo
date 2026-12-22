import React from "react";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { Lock } from "lucide-react";
import JournalView from "@/components/accounting/JournalView";
import { db } from "@/db";
import { debtCodes, projects } from "@/db/schema";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listAccounts } from "@/services/accounting/coa-service";
import {
  listJournalMonths,
  listJournals,
} from "@/services/accounting/journal-service";

export const dynamic = "force-dynamic";

export default async function JournalPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "journal.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Buku Jurnal Umum.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [initialData, accounts, projectRows, debtCodeRows, availableMonths] =
    await Promise.all([
      listJournals({ page: 1, pageSize: 50 }),
      listAccounts(),
      db
        .select({
          code: projects.code,
          name: projects.name,
          poNumber: projects.poNumber,
          clientName: projects.clientName,
        })
        .from(projects)
        .orderBy(asc(projects.code)),
      db
        .select({
          code: debtCodes.code,
          type: debtCodes.type,
          ownerName: debtCodes.ownerName,
          accountCode: debtCodes.accountCode,
        })
        .from(debtCodes)
        .orderBy(asc(debtCodes.code)),
      listJournalMonths(),
    ]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <JournalView
        initialData={initialData}
        accounts={accounts}
        projects={projectRows}
        debtCodes={debtCodeRows}
        availableMonths={availableMonths}
      />
    </div>
  );
}
