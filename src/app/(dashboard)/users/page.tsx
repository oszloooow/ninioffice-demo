import React from "react";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { Lock } from "lucide-react";
import UsersView from "@/components/admin/UsersView";
import { db } from "@/db";
import { masterData } from "@/db/schema";
import { hasAnyPermission, hasPermission } from "@/lib/rbac";
import { getServerSessionContext } from "@/lib/session";
import { listRolesWithPermissions } from "@/services/admin/rbac-service";
import {
  actorIsDeveloper,
  listUsers,
} from "@/services/admin/user-service";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  if (!hasAnyPermission(session, ["users.read", "users.manage"])) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-start gap-3">
          <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-rose-900">
              Akses Terbatas
            </h2>
            <p className="text-xs text-rose-700 mt-1">
              Anda tidak memiliki izin untuk melihat halaman Manajemen User &amp;
              Multi-Role.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const [users, roles, banks] = await Promise.all([
    listUsers({ includeSystemDeveloper: actorIsDeveloper(session) }),
    listRolesWithPermissions(),
    db
      .select({
        id: masterData.id,
        name: masterData.name,
        code: masterData.code,
      })
      .from(masterData)
      .where(and(eq(masterData.kind, "BANK"), eq(masterData.active, true)))
      .orderBy(asc(masterData.name)),
  ]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6">
      <UsersView
        initialUsers={users}
        roles={roles}
        banks={banks}
        currentUser={session.user}
        currentUserRoles={session.roleCodes}
        canManage={hasPermission(session, "users.manage")}
        isSuperOrDev={session.isSuperOrDev}
      />
    </div>
  );
}
