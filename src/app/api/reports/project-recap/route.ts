import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireAnyPermission } from "@/lib/rbac";
import { getProjectRecap } from "@/services/projects/project-service";

export async function GET(req: NextRequest) {
  try {
    await requireAnyPermission(req, ["projects.read", "reports.read"]);
    const params = req.nextUrl.searchParams;
    const recap = await getProjectRecap({
      search: params.get("search") ?? undefined,
      plant: params.get("plant") ?? undefined,
      status: params.get("status") ?? undefined,
      clientType: params.get("clientType") ?? undefined,
      orderCategory: params.get("orderCategory") ?? undefined,
    });
    return NextResponse.json({ ok: true, ...recap });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
