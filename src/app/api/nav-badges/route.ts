import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { getNavQueueCounts } from "@/services/dashboard/nav-badge-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const counts = await getNavQueueCounts(session);
    return NextResponse.json({ ok: true, counts });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
