import { NextRequest, NextResponse } from "next/server";
import { ApiError, handleApiError, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  reopenPeriod,
  reopenPeriodSchema,
} from "@/services/accounting/period-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "periods.reopen");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);

    let rawBody: unknown = {};
    const text = await req.text();
    if (text.trim()) {
      try {
        rawBody = JSON.parse(text);
      } catch {
        throw new ApiError(
          400,
          "INVALID_JSON",
          "Format JSON request tidak valid."
        );
      }
    }

    const body = reopenPeriodSchema.parse(rawBody);
    const ipAddress = await getRequestIp(req.headers);

    const period = await reopenPeriod(decodedId, actor, body, ipAddress);
    return NextResponse.json({ ok: true, period });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
