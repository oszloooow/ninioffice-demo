import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import { listAuditLogs } from "@/services/admin/audit-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "audit.read");
    const sp = req.nextUrl.searchParams;

    const search = sp.get("search") ?? undefined;
    const action = sp.get("action") ?? undefined;
    const entityType = sp.get("entityType") ?? undefined;
    const actorUsername = sp.get("actorUsername") ?? undefined;
    const pageRaw = sp.get("page");
    const pageSizeRaw = sp.get("pageSize");

    const result = await listAuditLogs({
      search,
      action,
      entityType,
      actorUsername,
      page: pageRaw ? Number(pageRaw) : undefined,
      pageSize: pageSizeRaw ? Number(pageSizeRaw) : undefined,
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
