import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  listAccounts,
  listAccountsWithBalances,
  upsertAccount,
  upsertAccountSchema,
} from "@/services/accounting/coa-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "accounts.read");
    const includeBalances =
      req.nextUrl.searchParams.get("includeBalances") === "true";
    const accounts = includeBalances
      ? await listAccountsWithBalances()
      : await listAccounts();
    return NextResponse.json({ ok: true, accounts });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "accounts.create");
    const body = await parseJsonBody(req, upsertAccountSchema);
    const ipAddress = await getRequestIp(req.headers);

    const account = await upsertAccount(body, actor, ipAddress, {
      mode: "create",
    });
    return NextResponse.json({ ok: true, account }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
