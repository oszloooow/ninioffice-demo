import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  listGeneratedDocuments,
  upsertGeneratedDocument,
  upsertGeneratedDocumentSchema,
} from "@/services/documents/generated-doc-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "document_generator.read");

    const params = req.nextUrl.searchParams;
    const items = await listGeneratedDocuments({
      docType: params.get("docType") ?? undefined,
      search: params.get("search") ?? undefined,
    });

    return NextResponse.json({ ok: true, documents: items });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "document_generator.create");
    const body = await parseJsonBody(req, upsertGeneratedDocumentSchema);
    const ipAddress = await getRequestIp(req.headers);

    const { document, isUpdate } = await upsertGeneratedDocument(
      body,
      actor,
      ipAddress
    );
    return NextResponse.json(
      { ok: true, document },
      { status: isUpdate ? 200 : 201 }
    );
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
