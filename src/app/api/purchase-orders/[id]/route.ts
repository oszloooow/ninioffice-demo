import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deletePurchaseOrder,
  getPurchaseOrderById,
  updatePoMetadataSchema,
  updatePurchaseOrderMetadata,
} from "@/services/projects/po-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission(req, "projects.read");
    const { id } = await context.params;
    const data = await getPurchaseOrderById(decodeURIComponent(id));
    return NextResponse.json({
      ok: true,
      purchaseOrder: data.po,
      items: data.items,
      aggregate: data.aggregate,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "projects.update");
    const { id } = await context.params;
    const body = await parseJsonBody(req, updatePoMetadataSchema);
    const ipAddress = await getRequestIp(req.headers);

    const data = await updatePurchaseOrderMetadata(
      decodeURIComponent(id),
      body,
      actor,
      ipAddress
    );
    return NextResponse.json({
      ok: true,
      purchaseOrder: data.po,
      items: data.items,
      aggregate: data.aggregate,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "projects.delete");
    const { id } = await context.params;
    const ipAddress = await getRequestIp(req.headers);
    const decodedId = decodeURIComponent(id);

    await deletePurchaseOrder(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true, deletedId: decodedId });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
