import React from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import RolesMatrixView from "@/components/admin/RolesMatrixView";
import { hasAnyPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import {
  listPermissions,
  listRolesWithPermissions,
} from "@/services/admin/rbac-service";

export const dynamic = "force-dynamic";

export default async function RolesPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasAnyPermission(session, ["roles.read", "roles.manage"])) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Manajemen Role &amp;
              Matriks Permission RBAC.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [roles, permissions] = await Promise.all([
    listRolesWithPermissions(),
    listPermissions(),
  ]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <RolesMatrixView
        initialRoles={roles}
        permissions={permissions}
        canManage={session.isSuperOrDev}
      />
    </div>
  );
}
