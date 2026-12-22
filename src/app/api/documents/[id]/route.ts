import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import { deleteDocument } from "@/services/documents/document-service";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "documents.delete");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const ipAddress = await getRequestIp(req.headers);

    await deleteDocument(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
