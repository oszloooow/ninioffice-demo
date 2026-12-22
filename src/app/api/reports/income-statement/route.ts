import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import {
  getIncomeStatement,
  parseReportQueryParams,
} from "@/services/accounting/report-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "reports.read");
    const filter = parseReportQueryParams(req.nextUrl.searchParams);
    const report = await getIncomeStatement(filter);

    return NextResponse.json({
      ok: true,
      report,
      filter,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
