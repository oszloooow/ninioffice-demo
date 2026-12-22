import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import { listProjects } from "@/services/projects/project-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "projects.read");
    const params = req.nextUrl.searchParams;
    const projects = await listProjects({
      search: params.get("search") ?? undefined,
      plant: params.get("plant") ?? undefined,
      status: params.get("status") ?? undefined,
      clientType: params.get("clientType") ?? undefined,
      orderCategory: params.get("orderCategory") ?? undefined,
      poId: params.get("poId") ?? undefined,
    });
    return NextResponse.json({ ok: true, projects });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
