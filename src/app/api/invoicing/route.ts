import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import { listInvoicingQueue } from "@/services/invoicing/invoicing-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "invoicing.read");
    const params = req.nextUrl.searchParams;
    const result = await listInvoicingQueue({
      search: params.get("search") ?? undefined,
      plant: params.get("plant") ?? undefined,
      orderCategory: params.get("orderCategory") ?? undefined,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
