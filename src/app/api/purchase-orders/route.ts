import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  listPurchaseOrdersWithItems,
  upsertPurchaseOrderWithItems,
  upsertPurchaseOrderWithItemsSchema,
} from "@/services/projects/po-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "projects.read");
    const params = req.nextUrl.searchParams;
    const purchaseOrders = await listPurchaseOrdersWithItems({
      search: params.get("search") ?? undefined,
      plant: params.get("plant") ?? undefined,
      status: params.get("status") ?? undefined,
      orderCategory: params.get("orderCategory") ?? undefined,
      clientType: params.get("clientType") ?? undefined,
    });
    return NextResponse.json({ ok: true, purchaseOrders });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "projects.create");
    const body = await parseJsonBody(req, upsertPurchaseOrderWithItemsSchema);
    const ipAddress = await getRequestIp(req.headers);

    const result = await upsertPurchaseOrderWithItems(body, actor, ipAddress);
    return NextResponse.json(
      {
        ok: true,
        purchaseOrder: result.purchaseOrder,
        items: result.items,
        aggregate: result.aggregate,
      },
      { status: result.isCreated ? 201 : 200 }
    );
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
