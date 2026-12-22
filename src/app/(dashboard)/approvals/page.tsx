import React from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import ApprovalView from "@/components/approvals/ApprovalView";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listAccounts } from "@/services/accounting/coa-service";
import { getCompanyProfile } from "@/services/admin/company-service";
import {
  getEligiblePoItemsForApproval,
  listApprovals,
} from "@/services/approvals/approval-service";
import { listDebtCodes } from "@/services/master/debt-code-service";
import { listMasterData } from "@/services/master/master-service";
import { listProjects } from "@/services/projects/project-service";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "approvals.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Pengajuan Dana
              &amp; Approval.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [
    initialApprovals,
    initialEligiblePos,
    allProjects,
    accounts,
    masterItems,
    debtCodes,
    companyProfile,
  ] = await Promise.all([
    listApprovals(),
    getEligiblePoItemsForApproval(),
    listProjects(),
    listAccounts(),
    listMasterData({ activeOnly: true }),
    listDebtCodes(),
    getCompanyProfile(),
  ]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <ApprovalView
        initialApprovals={initialApprovals}
        initialEligiblePos={initialEligiblePos}
        allProjects={allProjects}
        accounts={accounts}
        masterItems={masterItems}
        debtCodes={debtCodes}
        companyProfile={companyProfile}
      />
    </div>
  );
}
