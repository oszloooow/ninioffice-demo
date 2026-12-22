import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  setFreeShipping,
  setFreeShippingSchema,
} from "@/services/projects/project-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const actor = await requirePermission(req, "projects.update");
    const { code } = await context.params;
    const body = await parseJsonBody(req, setFreeShippingSchema);
    const ipAddress = await getRequestIp(req.headers);

    const project = await setFreeShipping(
      decodeURIComponent(code),
      body.isFreeShipping,
      actor,
      ipAddress
    );
    return NextResponse.json({ ok: true, project });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
