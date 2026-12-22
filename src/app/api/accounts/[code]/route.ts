import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteAccount,
  updateAccountByCode,
  updateAccountSchema,
} from "@/services/accounting/coa-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const actor = await requirePermission(req, "accounts.update");
    const { code } = await context.params;
    const decodedCode = decodeURIComponent(code);
    const body = await parseJsonBody(req, updateAccountSchema);
    const ipAddress = await getRequestIp(req.headers);

    const account = await updateAccountByCode(
      decodedCode,
      body,
      actor,
      ipAddress
    );
    return NextResponse.json({ ok: true, account });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const actor = await requirePermission(req, "accounts.delete");
    const { code } = await context.params;
    const decodedCode = decodeURIComponent(code);
    const ipAddress = await getRequestIp(req.headers);

    await deleteAccount(decodedCode, actor, ipAddress);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
