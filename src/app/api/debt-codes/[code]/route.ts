import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteDebtCode,
  updateDebtCodeByCode,
  updateDebtCodeSchema,
} from "@/services/master/debt-code-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const actor = await requirePermission(req, "master.update");
    const { code } = await context.params;
    const decodedCode = decodeURIComponent(code);
    const body = await parseJsonBody(req, updateDebtCodeSchema);
    const ipAddress = await getRequestIp(req.headers);

    const debtCode = await updateDebtCodeByCode(
      decodedCode,
      body,
      actor,
      ipAddress
    );
    return NextResponse.json({ ok: true, debtCode });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const actor = await requirePermission(req, "master.delete");
    const { code } = await context.params;
    const decodedCode = decodeURIComponent(code);
    const ipAddress = await getRequestIp(req.headers);

    await deleteDebtCode(decodedCode, actor, ipAddress);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
