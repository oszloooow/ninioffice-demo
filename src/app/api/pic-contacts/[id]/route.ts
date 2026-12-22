import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deletePicContact,
  updatePicContact,
  updatePicContactSchema,
} from "@/services/master/pic-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "master.update");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const body = await parseJsonBody(req, updatePicContactSchema);
    const ipAddress = await getRequestIp(req.headers);

    const contact = await updatePicContact(decodedId, body, actor, ipAddress);
    return NextResponse.json({ ok: true, contact });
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

    await deletePicContact(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
