import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  listDebtCodes,
  upsertDebtCode,
  upsertDebtCodeSchema,
} from "@/services/master/debt-code-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "master.read");
    const debtCodes = await listDebtCodes();
    return NextResponse.json({ ok: true, debtCodes });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "master.create");
    const body = await parseJsonBody(req, upsertDebtCodeSchema);
    const ipAddress = await getRequestIp(req.headers);

    const debtCode = await upsertDebtCode(body, actor, ipAddress, {
      mode: "create",
    });
    return NextResponse.json({ ok: true, debtCode }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
