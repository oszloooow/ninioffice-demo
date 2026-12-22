import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  bulkUpdateProjects,
  bulkUpdateProjectsSchema,
} from "@/services/projects/project-service";

export async function PATCH(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "projects.update");
    const body = await parseJsonBody(req, bulkUpdateProjectsSchema);
    const ipAddress = await getRequestIp(req.headers);

    const result = await bulkUpdateProjects(body, actor, ipAddress);
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
