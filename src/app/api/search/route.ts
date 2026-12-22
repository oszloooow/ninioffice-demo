import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { searchGlobalEntities } from "@/services/dashboard/nav-badge-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const q = req.nextUrl.searchParams.get("q") ?? "";
    const results = await searchGlobalEntities(q, session);
    return NextResponse.json({ ok: true, results });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
