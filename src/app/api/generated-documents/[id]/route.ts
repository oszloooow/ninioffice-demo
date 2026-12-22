import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteGeneratedDocument,
  upsertGeneratedDocument,
  upsertGeneratedDocumentSchema,
} from "@/services/documents/generated-doc-service";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "document_generator.create");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const body = await parseJsonBody(req, upsertGeneratedDocumentSchema);
    const ipAddress = await getRequestIp(req.headers);

    const { document } = await upsertGeneratedDocument(
      { ...body, id: decodedId },
      actor,
      ipAddress
    );
    return NextResponse.json({ ok: true, document });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "document_generator.delete");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const ipAddress = await getRequestIp(req.headers);

    await deleteGeneratedDocument(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
