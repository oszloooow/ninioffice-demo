import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  createApproval,
  createApprovalSchema,
  getEligiblePoItemsForApproval,
  listApprovals,
} from "@/services/approvals/approval-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "approvals.read");
    const params = req.nextUrl.searchParams;
    const mode = params.get("mode")?.trim().toLowerCase();

    if (mode === "eligible-pos") {
      const eligible = await getEligiblePoItemsForApproval();
      return NextResponse.json({ ok: true, ...eligible });
    }

    const approvals = await listApprovals({
      status: params.get("status") ?? undefined,
      category: params.get("category") ?? undefined,
      projectCode: params.get("projectCode") ?? undefined,
      search: params.get("search") ?? undefined,
    });

    return NextResponse.json({ ok: true, approvals });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "approvals.create");
    const body = await parseJsonBody(req, createApprovalSchema);
    const ipAddress = await getRequestIp(req.headers);

    const approval = await createApproval(body, actor, ipAddress);
    return NextResponse.json({ ok: true, approval }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
