import React from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import ProjectsView from "@/components/projects/ProjectsView";
import { hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { getCompanyProfile } from "@/services/admin/company-service";
import { listMasterData } from "@/services/master/master-service";
import { getProjectRecap } from "@/services/projects/project-service";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasPermission(session, "projects.read")) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Rekap PO &amp; Project.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [recap, masterItems, company] = await Promise.all([
    getProjectRecap(),
    listMasterData({ activeOnly: true }),
    getCompanyProfile(),
  ]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <ProjectsView
        initialRecap={recap}
        initialMasterItems={masterItems}
        clientLocationLabel={company.clientLocationLabel}
        company={company}
      />
    </div>
  );
}
