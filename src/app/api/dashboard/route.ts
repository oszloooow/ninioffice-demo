import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import {
  getDashboardSummary,
  parseDashboardQueryParams,
} from "@/services/dashboard/dashboard-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "dashboard.read");
    const filter = parseDashboardQueryParams(req.nextUrl.searchParams);
    const summary = await getDashboardSummary(filter);

    return NextResponse.json({
      ok: true,
      summary,
      filter,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
