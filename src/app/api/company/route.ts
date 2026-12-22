import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleApiError, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteLegalDocument,
  getCompanyProfile,
  legalDocumentInputSchema,
  updateCompanyProfile,
  updateCompanySchema,
  upsertLegalDocument,
} from "@/services/admin/company-service";

const companyActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("UPSERT_LEGAL_DOC"),
    document: legalDocumentInputSchema,
  }),
  z.object({
    action: z.literal("DELETE_LEGAL_DOC"),
    docId: z.string().trim().min(1, "ID dokumen wajib diisi."),
  }),
]);

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "company.read");
    const company = await getCompanyProfile();
    return NextResponse.json({ ok: true, company });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "company.update");

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new ApiError(400, "INVALID_JSON", "Format JSON request tidak valid.");
    }

    const ipAddress = await getRequestIp(req.headers);

    if (
      rawBody &&
      typeof rawBody === "object" &&
      !Array.isArray(rawBody) &&
      "action" in rawBody
    ) {
      const actionPayload = companyActionSchema.parse(rawBody);
      if (actionPayload.action === "UPSERT_LEGAL_DOC") {
        const company = await upsertLegalDocument(
          actionPayload.document,
          actor,
          ipAddress
        );
        return NextResponse.json({ ok: true, company });
      }
      const company = await deleteLegalDocument(
        actionPayload.docId,
        actor,
        ipAddress
      );
      return NextResponse.json({ ok: true, company });
    }

    const body = updateCompanySchema.parse(rawBody);
    const company = await updateCompanyProfile(body, actor, ipAddress);
    return NextResponse.json({ ok: true, company });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
