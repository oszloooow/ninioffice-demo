import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import { deletePettyCashExpense } from "@/services/accounting/petty-cash-service";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "petty_cash.delete");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const ipAddress = await getRequestIp(req.headers);

    const result = await deletePettyCashExpense(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
