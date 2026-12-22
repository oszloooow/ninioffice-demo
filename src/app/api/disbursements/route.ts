import { NextRequest, NextResponse } from "next/server";
import { handleApiError, parseJsonBody, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  executeBatchDisbursement,
  executeBatchDisbursementSchema,
  listDisbursementsAndQueue,
} from "@/services/disbursements/disbursement-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "disbursements.read");
    const params = req.nextUrl.searchParams;
    const result = await listDisbursementsAndQueue({
      search: params.get("search") ?? undefined,
      orderCategory: params.get("orderCategory") ?? undefined,
      invoiceStatus: params.get("invoiceStatus") ?? undefined,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "disbursements.execute");
    const body = await parseJsonBody(req, executeBatchDisbursementSchema);
    const ipAddress = await getRequestIp(req.headers);

    const result = await executeBatchDisbursement(body, actor, ipAddress);
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
