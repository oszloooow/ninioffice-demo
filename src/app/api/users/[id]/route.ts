import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteUser,
  updateUser,
  updateUserSchema,
} from "@/services/admin/user-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "users.manage");
    const { id } = await context.params;
    const body = await parseJsonBody(req, updateUserSchema);
    const ipAddress = await getRequestIp(req.headers);

    const user = await updateUser(id, body, actor, ipAddress);
    return NextResponse.json({ ok: true, user });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "users.manage");
    const { id } = await context.params;
    const ipAddress = await getRequestIp(req.headers);

    const result = await deleteUser(id, actor, ipAddress);
    return NextResponse.json(result);
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
