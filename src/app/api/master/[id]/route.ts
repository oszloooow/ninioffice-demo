import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteMasterItem,
  updateMasterItem,
  updateMasterItemSchema,
} from "@/services/master/master-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "master.update");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const body = await parseJsonBody(req, updateMasterItemSchema);
    const ipAddress = await getRequestIp(req.headers);

    const item = await updateMasterItem(decodedId, body, actor, ipAddress);
    return NextResponse.json({ ok: true, item });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "master.delete");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const ipAddress = await getRequestIp(req.headers);

    await deleteMasterItem(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
