import { NextRequest, NextResponse } from "next/server";
import { ApiError, handleApiError, requireAnyPermission } from "@/lib/rbac";
import { getMonthlyTaxSummary } from "@/services/accounting/tax-service";

export async function GET(req: NextRequest) {
  try {
    await requireAnyPermission(req, ["reports.read", "tax.read"]);
    const yearParam = req.nextUrl.searchParams.get("year");
    let year = 2026;
    if (yearParam) {
      const parsed = Number.parseInt(yearParam, 10);
      if (!Number.isInteger(parsed) || parsed < 2000 || parsed > 2100) {
        throw new ApiError(
          400,
          "INVALID_YEAR",
          "Parameter tahun pajak tidak valid."
        );
      }
      year = parsed;
    }

    const summary = await getMonthlyTaxSummary(year);
    return NextResponse.json({ ok: true, summary });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
