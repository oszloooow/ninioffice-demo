import React from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import ReportsView from "@/components/accounting/ReportsView";
import TaxCalculatorPanel from "@/components/accounting/TaxCalculatorPanel";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listAccounts } from "@/services/accounting/coa-service";
import { listJournalMonths } from "@/services/accounting/journal-service";
import {
  getBalanceSheet,
  getDebtSummary,
  getGeneralLedgers,
  getIncomeStatement,
  getReportCompanyInfo,
} from "@/services/accounting/report-service";
import { getMonthlyTaxSummary } from "@/services/accounting/tax-service";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "reports.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Laporan Keuangan
              (Neraca, Laba Rugi, Buku Besar, dan Rekap Hutang &amp; Piutang).
            </p>
          </div>
        </div>
      </div>
    );
  }

  const company = await getReportCompanyInfo();
  const [
    initialBalanceSheet,
    initialIncomeStatement,
    initialLedgers,
    initialDebtSummary,
    accounts,
    availableMonths,
    initialTaxSummary,
  ] = await Promise.all([
    getBalanceSheet({}),
    getIncomeStatement({}),
    getGeneralLedgers("ALL_ACTIVE", {}),
    getDebtSummary({}),
    listAccounts(),
    listJournalMonths(),
    getMonthlyTaxSummary(company.periodYear || 2026),
  ]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <ReportsView
        initialBalanceSheet={initialBalanceSheet}
        initialIncomeStatement={initialIncomeStatement}
        initialLedgers={initialLedgers}
        initialDebtSummary={initialDebtSummary}
        company={company}
        accounts={accounts}
        availableMonths={availableMonths}
        taxPanelSlot={
          <TaxCalculatorPanel
            initialSummary={initialTaxSummary}
            accounts={accounts}
          />
        }
      />
    </div>
  );
}
