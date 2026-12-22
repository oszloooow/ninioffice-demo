import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  createMasterItem,
  createMasterItemSchema,
  listMasterData,
  type MasterKind,
} from "@/services/master/master-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "master.read");
    const params = req.nextUrl.searchParams;
    const kindParam = params.get("kind") ?? undefined;
    const activeOnly = params.get("activeOnly") === "true";
    const search = params.get("search") ?? undefined;

    const items = await listMasterData({
      kind: kindParam as MasterKind | undefined,
      activeOnly,
      search,
    });
    return NextResponse.json({ ok: true, items });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "master.create");
    const body = await parseJsonBody(req, createMasterItemSchema);
    const ipAddress = await getRequestIp(req.headers);

    const item = await createMasterItem(body, actor, ipAddress);
    return NextResponse.json({ ok: true, item }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
