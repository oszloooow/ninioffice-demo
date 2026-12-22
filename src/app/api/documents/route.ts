import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  createDocument,
  createDocumentSchema,
  listDocuments,
} from "@/services/documents/document-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "documents.read");

    const params = req.nextUrl.searchParams;
    const items = await listDocuments({
      category: params.get("category") ?? undefined,
      projectCode: params.get("projectCode") ?? undefined,
      poNumber: params.get("poNumber") ?? undefined,
      search: params.get("search") ?? undefined,
    });

    return NextResponse.json({ ok: true, documents: items });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "documents.create");
    const body = await parseJsonBody(req, createDocumentSchema);
    const ipAddress = await getRequestIp(req.headers);

    const document = await createDocument(body, actor, ipAddress);
    return NextResponse.json({ ok: true, document }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
