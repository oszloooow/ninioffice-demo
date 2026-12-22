import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  closePeriod,
  closePeriodSchema,
  listPeriodClosings,
} from "@/services/accounting/period-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "periods.read");
    const periods = await listPeriodClosings();
    return NextResponse.json({ ok: true, periods });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "periods.close");
    const body = await parseJsonBody(req, closePeriodSchema);
    const ipAddress = await getRequestIp(req.headers);

    const period = await closePeriod(body, actor, ipAddress);
    return NextResponse.json({ ok: true, period }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
