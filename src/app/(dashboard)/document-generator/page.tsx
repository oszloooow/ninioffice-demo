import React from "react";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { Lock } from "lucide-react";
import DocumentGeneratorView from "@/components/documents/DocumentGeneratorView";
import type {
  GeneratorPoOption,
  GeneratorProjectOption,
} from "@/components/documents/BastSjGeneratorPanel";
import { db } from "@/db";
import { projects, purchaseOrders } from "@/db/schema";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { getCompanyProfile } from "@/services/admin/company-service";
import { listGeneratedDocuments } from "@/services/documents/generated-doc-service";

export const dynamic = "force-dynamic";

export default async function DocumentGeneratorPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "document_generator.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk membuka halaman Generator Dokumen.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [company, initialDocuments, poRows, projectRows] = await Promise.all([
    getCompanyProfile(),
    listGeneratedDocuments(),
    db
      .select({
        id: purchaseOrders.id,
        poNumber: purchaseOrders.poNumber,
        clientName: purchaseOrders.clientName,
        poDate: purchaseOrders.poDate,
        dueDate: purchaseOrders.dueDate,
        contractValue: purchaseOrders.contractValue,
        bastNumber: purchaseOrders.bastNumber,
      })
      .from(purchaseOrders)
      .orderBy(desc(purchaseOrders.createdAt)),
    db
      .select({
        code: projects.code,
        name: projects.name,
        poNumber: projects.poNumber,
        internalPoCode: projects.internalPoCode,
        mmNumber: projects.mmNumber,
        qty: projects.qty,
        unit: projects.unit,
        poUnitPrice: projects.poUnitPrice,
        poTotalBeforeTax: projects.poTotalBeforeTax,
        contractValue: projects.contractValue,
        hasPpn: projects.hasPpn,
        poDate: projects.poDate,
        dueDate: projects.dueDate,
        clientName: projects.clientName,
        workStatus: projects.workStatus,
        bastNumber: projects.bastNumber,
        invoiceNumber: projects.invoiceNumber,
      })
      .from(projects)
      .orderBy(desc(projects.createdAt)),
  ]);

  const poOptions: GeneratorPoOption[] = poRows.map((po) => ({
    id: po.id,
    poNumber: po.poNumber,
    clientName: po.clientName,
    poDate: po.poDate ?? null,
    dueDate: po.dueDate ?? null,
    contractValue: Number(po.contractValue ?? 0),
    bastNumber: po.bastNumber ?? null,
  }));

  const projectOptions: GeneratorProjectOption[] = projectRows.map((p) => ({
    code: p.code,
    name: p.name,
    poNumber: p.poNumber ?? null,
    internalPoCode: p.internalPoCode ?? null,
    mmNumber: p.mmNumber ?? null,
    qty: Number(p.qty ?? 1),
    unit: p.unit ?? "EA",
    poUnitPrice: Number(p.poUnitPrice ?? 0),
    poTotalBeforeTax: Number(p.poTotalBeforeTax ?? 0),
    contractValue: Number(p.contractValue ?? 0),
    hasPpn: p.hasPpn ?? true,
    poDate: p.poDate ?? null,
    dueDate: p.dueDate ?? null,
    clientName: p.clientName ?? null,
    workStatus: p.workStatus ?? null,
    bastNumber: p.bastNumber ?? null,
    sjNumber: null,
    invoiceNumber: p.invoiceNumber ?? null,
  }));

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <DocumentGeneratorView
        company={company}
        initialDocuments={initialDocuments}
        purchaseOrders={poOptions}
        projects={projectOptions}
      />
    </div>
  );
}
