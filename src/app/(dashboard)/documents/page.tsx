import React from "react";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { Lock } from "lucide-react";
import DocumentsView, {
  type ProjectOption,
} from "@/components/documents/DocumentsView";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listDocuments } from "@/services/documents/document-service";

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "documents.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Arsip Dokumen.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [initialDocuments, projectRows] = await Promise.all([
    listDocuments(),
    db
      .select({
        code: projects.code,
        name: projects.name,
        poNumber: projects.poNumber,
      })
      .from(projects)
      .orderBy(desc(projects.createdAt)),
  ]);

  const projectOptions: ProjectOption[] = projectRows.map((p) => ({
    code: p.code,
    name: p.name,
    poNumber: p.poNumber ?? null,
  }));

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <DocumentsView
        initialDocuments={initialDocuments}
        projectOptions={projectOptions}
      />
    </div>
  );
}
