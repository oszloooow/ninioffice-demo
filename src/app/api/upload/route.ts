import { NextRequest, NextResponse } from "next/server";
import { ApiError, handleApiError, requireAnyPermission } from "@/lib/rbac";
import { saveUploadedFile, validateUploadFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

const UPLOAD_PERMISSIONS = [
  "documents.create",
  "documents.update",
  "projects.create",
  "projects.update",
  "approvals.create",
  "approvals.decide",
  "invoicing.issue",
  "disbursements.execute",
  "company.update",
  "journal.create",
  "petty_cash.create",
  "document_generator.create",
  "document_generator.update",
] as const;

export async function POST(req: NextRequest) {
  try {
    await requireAnyPermission(req, UPLOAD_PERMISSIONS);

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      throw new ApiError(
        400,
        "INVALID_FORM_DATA",
        "Permintaan harus menggunakan format multipart/form-data."
      );
    }

    const entry = formData.get("file");
    if (!(entry instanceof File)) {
      throw new ApiError(
        400,
        "MISSING_FILE",
        "Berkas (field 'file') tidak ditemukan dalam permintaan."
      );
    }

    // Validate size, extension, and MIME type before buffering into memory
    validateUploadFile(entry.name || "", entry.type || "", entry.size);

    const arrayBuffer = await entry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await saveUploadedFile(
      buffer,
      entry.name || "upload",
      entry.type || "application/octet-stream"
    );

    return NextResponse.json(
      {
        ok: true,
        url: result.url,
        fileName: result.fileName,
        storageMode: result.storageMode,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
