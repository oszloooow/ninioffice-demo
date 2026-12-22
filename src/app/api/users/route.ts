import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requireAnyPermission,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  actorIsDeveloper,
  createUser,
  createUserSchema,
  listUsers,
} from "@/services/admin/user-service";

export async function GET(req: NextRequest) {
  try {
    const actor = await requireAnyPermission(req, [
      "users.read",
      "users.manage",
    ]);
    const users = await listUsers({
      includeSystemDeveloper: actorIsDeveloper(actor),
    });
    return NextResponse.json({ ok: true, users });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "users.manage");
    const body = await parseJsonBody(req, createUserSchema);
    const ipAddress = await getRequestIp(req.headers);

    const user = await createUser(body, actor, ipAddress);
    return NextResponse.json({ ok: true, user }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
