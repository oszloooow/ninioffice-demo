import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireAnyPermission } from "@/lib/rbac";
import { listPermissions } from "@/services/admin/rbac-service";

export async function GET(req: NextRequest) {
  try {
    await requireAnyPermission(req, ["roles.read", "roles.manage"]);
    const permissions = await listPermissions();
    return NextResponse.json({ ok: true, permissions });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
