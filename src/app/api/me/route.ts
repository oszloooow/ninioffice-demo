import { NextRequest, NextResponse } from "next/server";
import { handleApiError, parseJsonBody, requireAuth } from "@/lib/rbac";
import {
  getRequestIp,
  getServerSessionContext,
  serializeSessionContext,
} from "@/lib/session";
import {
  updateOwnProfile,
  updateOwnProfileSchema,
} from "@/services/admin/user-service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    return NextResponse.json({
      ok: true,
      ...serializeSessionContext(ctx),
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseJsonBody(req, updateOwnProfileSchema);
    const ipAddress = await getRequestIp(req.headers);

    const updatedUser = await updateOwnProfile(body, ctx, ipAddress);
    const refreshed = await getServerSessionContext(req.headers);

    if (refreshed) {
      return NextResponse.json({
        ok: true,
        ...serializeSessionContext(refreshed),
      });
    }

    return NextResponse.json({
      ok: true,
      user: updatedUser,
      roleCodes: ctx.roleCodes,
      permissions: Array.from(ctx.permissions).sort(),
      isSuperOrDev: ctx.isSuperOrDev,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
