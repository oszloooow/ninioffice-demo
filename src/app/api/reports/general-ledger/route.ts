import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import {
  getGeneralLedger,
  getGeneralLedgers,
  parseGeneralLedgerQueryParams,
} from "@/services/accounting/report-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "reports.read");
    const { accountCode, ...filter } = parseGeneralLedgerQueryParams(
      req.nextUrl.searchParams
    );

    if (accountCode === "ALL" || accountCode === "ALL_ACTIVE") {
      const ledgers = await getGeneralLedgers(accountCode, filter);
      return NextResponse.json({
        ok: true,
        mode: accountCode,
        ledgers,
        filter,
      });
    }

    const ledger = await getGeneralLedger(accountCode, filter);
    return NextResponse.json({
      ok: true,
      ledger,
      ledgers: [ledger],
      filter,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
