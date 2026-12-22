import React from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import PettyCashView from "@/components/accounting/PettyCashView";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listAccounts } from "@/services/accounting/coa-service";
import { listPettyCashExpenses } from "@/services/accounting/petty-cash-service";

export const dynamic = "force-dynamic";

export default async function PettyCashPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "petty_cash.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Kas Kecil (Petty
              Cash).
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [initialData, accounts] = await Promise.all([
    listPettyCashExpenses({}),
    listAccounts(),
  ]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <PettyCashView initialData={initialData} accounts={accounts} />
    </div>
  );
}
