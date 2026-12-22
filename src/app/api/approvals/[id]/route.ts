import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteApproval,
  getApprovalById,
} from "@/services/approvals/approval-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission(req, "approvals.read");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const approval = await getApprovalById(decodedId);
    return NextResponse.json({ ok: true, approval });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "approvals.delete");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const ipAddress = await getRequestIp(req.headers);

    const result = await deleteApproval(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
