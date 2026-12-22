import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import { deleteDisbursement } from "@/services/disbursements/disbursement-service";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "disbursements.delete");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const ipAddress = await getRequestIp(req.headers);

    const result = await deleteDisbursement(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
