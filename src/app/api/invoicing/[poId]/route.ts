import { NextRequest, NextResponse } from "next/server";
import { handleApiError, parseJsonBody, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  issuePoInvoice,
  issuePoInvoiceSchema,
} from "@/services/invoicing/invoicing-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ poId: string }> }
) {
  try {
    const actor = await requirePermission(req, "invoicing.issue");
    const { poId } = await context.params;
    const decodedPoId = decodeURIComponent(poId);
    const body = await parseJsonBody(req, issuePoInvoiceSchema);
    const ipAddress = await getRequestIp(req.headers);

    const result = await issuePoInvoice(decodedPoId, body, actor, ipAddress);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
