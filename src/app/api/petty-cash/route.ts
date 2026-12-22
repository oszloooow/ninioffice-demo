import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  createPettyCashExpense,
  createPettyCashSchema,
  listPettyCashExpenses,
} from "@/services/accounting/petty-cash-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "petty_cash.read");
    const params = req.nextUrl.searchParams;

    const result = await listPettyCashExpenses({
      month: params.get("month") ?? undefined,
      year: params.get("year") ?? undefined,
      search: params.get("search") ?? undefined,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "petty_cash.create");
    const body = await parseJsonBody(req, createPettyCashSchema);
    const ipAddress = await getRequestIp(req.headers);

    const result = await createPettyCashExpense(body, actor, ipAddress);
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
