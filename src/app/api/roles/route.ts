import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requireAnyPermission,
  requireSuperOrDev,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  createRole,
  createRoleSchema,
  listRolesWithPermissions,
} from "@/services/admin/rbac-service";

export async function GET(req: NextRequest) {
  try {
    await requireAnyPermission(req, [
      "roles.read",
      "roles.manage",
      "users.read",
      "users.manage",
    ]);
    const roles = await listRolesWithPermissions();
    return NextResponse.json({ ok: true, roles });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireSuperOrDev(req);
    const body = await parseJsonBody(req, createRoleSchema);
    const ipAddress = await getRequestIp(req.headers);

    const role = await createRole(body, actor, ipAddress);
    return NextResponse.json({ ok: true, role }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
