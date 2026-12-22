import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db, type Database } from "@/db";
import { documents, projects } from "@/db/schema";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { recordAuditLog } from "@/services/admin/audit-service";

export const DOCUMENT_CATEGORIES = [
  "PO Klien Resmi",
  "Surat Jalan / Resi",
  "BAST / Cap Basah",
  "Invoice & Faktur Pajak",
  "Nota / Bukti Beli Supplier",
  "Bukti Transfer Bank",
  "Lainnya",
] as const;

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export interface DocumentDTO {
  id: string;
  category: string;
  title: string;
  fileUrl: string;
  fileName: string;
  projectCode: string | null;
  poNumber: string | null;
  uploadedBy: string | null;
  uploadedByName: string | null;
  uploadedAt: string | null;
  notes: string | null;
}

export interface ListDocumentsFilter {
  category?: string;
  projectCode?: string;
  poNumber?: string;
  search?: string;
}

export const createDocumentSchema = z.object({
  category: z
    .string()
    .trim()
    .min(1, "Kategori dokumen wajib dipilih.")
    .max(120, "Kategori dokumen terlalu panjang."),
  title: z
    .string()
    .trim()
    .min(1, "Judul dokumen wajib diisi.")
    .max(255, "Judul dokumen maksimal 255 karakter."),
  fileUrl: z
    .string()
    .trim()
    .min(1, "URL berkas dokumen wajib diisi.")
    .refine(
      (value) => isSafeAssetUrl(value, { allowPdfDataUri: true }),
      "URL berkas tidak aman atau menggunakan skema yang dilarang."
    ),
  fileName: z
    .string()
    .trim()
    .min(1, "Nama berkas wajib diisi.")
    .max(255, "Nama berkas terlalu panjang."),
  projectCode: z.string().trim().max(100).nullable().optional(),
  poNumber: z.string().trim().max(100).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

function mapDocumentRow(row: typeof documents.$inferSelect): DocumentDTO {
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    fileUrl: row.fileUrl,
    fileName: row.fileName,
    projectCode: row.projectCode ?? null,
    poNumber: row.poNumber ?? null,
    uploadedBy: row.uploadedBy ?? null,
    uploadedByName: row.uploadedByName ?? null,
    uploadedAt: row.uploadedAt ? row.uploadedAt.toISOString() : null,
    notes: row.notes ?? null,
  };
}

/**
 * Lists digital documents filtered by category, projectCode, poNumber, or free-text search.
 */
export async function listDocuments(
  filters: ListDocumentsFilter = {},
  database: Database = db
): Promise<DocumentDTO[]> {
  const conditions = [];

  const category = filters.category?.trim();
  if (category && category !== "ALL") {
    conditions.push(eq(documents.category, category));
  }

  const projectCode = filters.projectCode?.trim();
  if (projectCode) {
    conditions.push(eq(documents.projectCode, projectCode));
  }

  const poNumber = filters.poNumber?.trim();
  if (poNumber) {
    conditions.push(eq(documents.poNumber, poNumber));
  }

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      or(
        ilike(documents.title, pattern),
        ilike(documents.fileName, pattern),
        ilike(documents.category, pattern),
        ilike(documents.projectCode, pattern),
        ilike(documents.poNumber, pattern),
        ilike(documents.notes, pattern)
      )
    );
  }

  const rows = await database
    .select()
    .from(documents)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(documents.uploadedAt), desc(documents.id));

  return rows.map(mapDocumentRow);
}

/**
 * Registers a newly uploaded digital document inside a transaction with an audit log entry.
 */
export async function createDocument(
  rawInput: CreateDocumentInput,
  actor: SessionContext,
  ipAddress?: string | null,
  database: Database = db
): Promise<DocumentDTO> {
  const input = createDocumentSchema.parse(rawInput);

  if (!isSafeAssetUrl(input.fileUrl, { allowPdfDataUri: true })) {
    throw new ApiError(
      400,
      "INVALID_FILE_URL",
      "URL berkas tidak aman atau menggunakan skema yang dilarang."
    );
  }

  const cleanProjectCode = input.projectCode?.trim() || null;
  let cleanPoNumber = input.poNumber?.trim() || null;

  return database.transaction(async (tx) => {
    if (cleanProjectCode && !cleanPoNumber) {
      const [proj] = await tx
        .select({ poNumber: projects.poNumber })
        .from(projects)
        .where(eq(projects.code, cleanProjectCode))
        .limit(1);
      if (proj?.poNumber) {
        cleanPoNumber = proj.poNumber;
      }
    }

    const id = `DOC-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const now = new Date();

    const [inserted] = await tx
      .insert(documents)
      .values({
        id,
        category: input.category,
        title: input.title,
        fileUrl: input.fileUrl,
        fileName: input.fileName,
        projectCode: cleanProjectCode,
        poNumber: cleanPoNumber,
        uploadedBy: actor.user.id,
        uploadedByName: actor.user.name || actor.user.username,
        uploadedAt: now,
        notes: input.notes?.trim() || null,
      })
      .returning();

    await recordAuditLog(tx, {
      action: "CREATE_DOCUMENT",
      entityType: "document",
      entityId: id,
      actor: actor.user,
      details: {
        category: inserted.category,
        title: inserted.title,
        fileName: inserted.fileName,
        projectCode: inserted.projectCode,
        poNumber: inserted.poNumber,
      },
      ipAddress: ipAddress ?? null,
    });

    return mapDocumentRow(inserted);
  });
}

/**
 * Permanently deletes a digital document record inside a transaction with audit logging.
 * Enforces sensitive `documents.delete` permission as defense-in-depth.
 */
export async function deleteDocument(
  id: string,
  actor: SessionContext,
  ipAddress?: string | null,
  database: Database = db
): Promise<{ id: string }> {
  if (!hasPermission(actor, "documents.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'documents.delete'."
    );
  }

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(documents)
      .where(eq(documents.id, id))
      .limit(1);

    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Dokumen tidak ditemukan.");
    }

    await tx.delete(documents).where(eq(documents.id, id));

    await recordAuditLog(tx, {
      action: "DELETE_DOCUMENT",
      entityType: "document",
      entityId: id,
      actor: actor.user,
      details: {
        category: existing.category,
        title: existing.title,
        fileName: existing.fileName,
        projectCode: existing.projectCode,
        poNumber: existing.poNumber,
      },
      ipAddress: ipAddress ?? null,
    });

    return { id };
  });
}
