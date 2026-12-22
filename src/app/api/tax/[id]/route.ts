import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  updateTaxEntry,
  updateTaxEntrySchema,
} from "@/services/accounting/tax-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "tax.update");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const body = await parseJsonBody(req, updateTaxEntrySchema);
    const ipAddress = await getRequestIp(req.headers);

    const result = await updateTaxEntry(decodedId, body, actor, ipAddress);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
