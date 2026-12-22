import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requireSuperOrDev,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteRole,
  updateRole,
  updateRoleSchema,
} from "@/services/admin/rbac-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireSuperOrDev(req);
    const { id } = await context.params;
    const body = await parseJsonBody(req, updateRoleSchema);
    const ipAddress = await getRequestIp(req.headers);

    const role = await updateRole(id, body, actor, ipAddress);
    return NextResponse.json({ ok: true, role });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireSuperOrDev(req);
    const { id } = await context.params;
    const ipAddress = await getRequestIp(req.headers);

    const result = await deleteRole(id, actor, ipAddress);
    return NextResponse.json(result);
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
