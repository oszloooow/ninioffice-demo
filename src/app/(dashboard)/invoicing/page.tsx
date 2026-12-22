import React from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import InvoicingView from "@/components/invoicing/InvoicingView";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listInvoicingQueue } from "@/services/invoicing/invoicing-service";

export const dynamic = "force-dynamic";

export default async function InvoicingPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "invoicing.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Invoicing PO.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const initialData = await listInvoicingQueue();

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <InvoicingView initialData={initialData} />
    </div>
  );
}
