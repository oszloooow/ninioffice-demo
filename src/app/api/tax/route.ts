import { NextRequest, NextResponse } from "next/server";
import { ApiError, handleApiError, requirePermission } from "@/lib/rbac";
import { listTaxEntries } from "@/services/accounting/tax-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "tax.read");
    const yearParam = req.nextUrl.searchParams.get("year");
    let year: number | undefined;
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

    const entries = await listTaxEntries(year);
    return NextResponse.json({ ok: true, entries });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
