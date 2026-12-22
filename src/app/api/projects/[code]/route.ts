import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteProject,
  getProjectByCode,
  updateProjectItem,
  updateProjectItemSchema,
} from "@/services/projects/project-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    await requirePermission(req, "projects.read");
    const { code } = await context.params;
    const detail = await getProjectByCode(decodeURIComponent(code));
    return NextResponse.json({ ok: true, ...detail });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const actor = await requirePermission(req, "projects.update");
    const { code } = await context.params;
    const body = await parseJsonBody(req, updateProjectItemSchema);
    const ipAddress = await getRequestIp(req.headers);

    const updated = await updateProjectItem(
      decodeURIComponent(code),
      body,
      actor,
      ipAddress
    );
    return NextResponse.json({ ok: true, ...updated });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const actor = await requirePermission(req, "projects.delete");
    const { code } = await context.params;
    const ipAddress = await getRequestIp(req.headers);
    const decodedCode = decodeURIComponent(code);

    await deleteProject(decodedCode, actor, ipAddress);
    return NextResponse.json({ ok: true, deletedCode: decodedCode });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
