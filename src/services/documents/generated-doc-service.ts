import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db, type Database } from "@/db";
import { generatedDocuments } from "@/db/schema";
import { calculatePoTax, roundPrecision } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { safeJsonbValue } from "@/lib/jsonb";
import {
  calculateQuotationTotals,
  type QuotationPpnMode,
} from "@/lib/pdf/quotation-pdf";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { recordAuditLog } from "@/services/admin/audit-service";

export const GENERATED_DOC_TYPES = [
  "QUOTATION",
  "FAKTUR_KWITANSI",
  "BAST_SJ",
] as const;

export type GeneratedDocType = (typeof GENERATED_DOC_TYPES)[number];

export interface GeneratedDocumentDTO {
  id: string;
  docType: GeneratedDocType | string;
  docNumber: string;
  title: string | null;
  clientName: string | null;
  date: string | null;
  hasPpn: boolean;
  subtotal: number;
  dppAmount: number;
  ppnAmount: number;
  totalAmount: number;
  payload: Record<string, unknown>;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ListGeneratedDocumentsFilter {
  docType?: string;
  search?: string;
}

export const upsertGeneratedDocumentSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  docType: z.enum(GENERATED_DOC_TYPES, {
    errorMap: () => ({
      message: "Jenis dokumen harus QUOTATION, FAKTUR_KWITANSI, atau BAST_SJ.",
    }),
  }),
  docNumber: z
    .string()
    .trim()
    .min(1, "Nomor dokumen wajib diisi.")
    .max(160, "Nomor dokumen terlalu panjang."),
  title: z.string().trim().max(300).nullable().optional(),
  clientName: z.string().trim().max(255).nullable().optional(),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal dokumen harus berformat YYYY-MM-DD.")
    .nullable()
    .optional(),
  hasPpn: z.boolean().optional().default(false),
  subtotal: z.coerce.number().finite().min(0).optional().default(0),
  dppAmount: z.coerce.number().finite().min(0).optional(),
  ppnAmount: z.coerce.number().finite().min(0).optional(),
  totalAmount: z.coerce.number().finite().min(0).optional(),
  payload: z.unknown().optional(),
});

export type UpsertGeneratedDocumentInput = z.input<
  typeof upsertGeneratedDocumentSchema
>;

function validatePayloadAssetUrls(
  obj: unknown,
  depth: number = 0
): void {
  if (depth > 5 || !obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    for (const entry of obj) {
      validatePayloadAssetUrls(entry, depth + 1);
    }
    return;
  }
  const record = obj as Record<string, unknown>;
  for (const [key, val] of Object.entries(record)) {
    if (typeof val === "string" && key.toLowerCase().endsWith("url")) {
      if (!isSafeAssetUrl(val, { allowPdfDataUri: false })) {
        throw new ApiError(
          400,
          "INVALID_ASSET_URL",
          `URL aset '${key}' tidak aman atau menggunakan skema yang dilarang.`
        );
      }
    } else if (val && typeof val === "object") {
      validatePayloadAssetUrls(val, depth + 1);
    }
  }
}

function mapGeneratedDocumentRow(
  row: typeof generatedDocuments.$inferSelect
): GeneratedDocumentDTO {
  return {
    id: row.id,
    docType: row.docType,
    docNumber: row.docNumber,
    title: row.title ?? null,
    clientName: row.clientName ?? null,
    date: row.date ?? null,
    hasPpn: Boolean(row.hasPpn),
    subtotal: roundPrecision(Number(row.subtotal ?? 0)),
    dppAmount: roundPrecision(Number(row.dppAmount ?? 0)),
    ppnAmount: roundPrecision(Number(row.ppnAmount ?? 0)),
    totalAmount: roundPrecision(Number(row.totalAmount ?? 0)),
    payload: safeJsonbValue<Record<string, unknown>>(row.payload, {}),
    createdBy: row.createdBy ?? null,
    createdByName: row.createdByName ?? null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

/**
 * Lists generated documents filtered by `docType` and/or free-text `search`.
 */
export async function listGeneratedDocuments(
  filters: ListGeneratedDocumentsFilter = {},
  database: Database = db
): Promise<GeneratedDocumentDTO[]> {
  const conditions = [];

  const docType = filters.docType?.trim().toUpperCase();
  if (docType && docType !== "ALL") {
    conditions.push(eq(generatedDocuments.docType, docType));
  }

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      or(
        ilike(generatedDocuments.docNumber, pattern),
        ilike(generatedDocuments.title, pattern),
        ilike(generatedDocuments.clientName, pattern)
      )
    );
  }

  const rows = await database
    .select()
    .from(generatedDocuments)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(generatedDocuments.updatedAt), desc(generatedDocuments.id));

  return rows.map(mapGeneratedDocumentRow);
}

/**
 * Creates or updates a generated document inside a PostgreSQL transaction.
 * Recalculates DPP/PPN/Total using Coretax 2-stage rounding, sanitizes JSONB payload,
 * validates asset URLs, and writes a structured audit log entry.
 */
export async function upsertGeneratedDocument(
  rawInput: UpsertGeneratedDocumentInput,
  actor: SessionContext,
  ipAddress?: string | null,
  database: Database = db
): Promise<{ document: GeneratedDocumentDTO; isUpdate: boolean }> {
  const input = upsertGeneratedDocumentSchema.parse(rawInput);

  const sanitizedPayload = safeJsonbValue<Record<string, unknown>>(
    input.payload,
    {}
  );
  validatePayloadAssetUrls(sanitizedPayload);

  const cleanSubtotal = roundPrecision(Number(input.subtotal || 0));
  let hasPpn = Boolean(input.hasPpn);
  let dppAmount = cleanSubtotal;
  let ppnAmount = 0;
  let totalAmount = cleanSubtotal;

  if (input.docType === "BAST_SJ") {
    hasPpn = false;
    dppAmount = cleanSubtotal;
    ppnAmount = 0;
    totalAmount = cleanSubtotal;
  } else if (input.docType === "QUOTATION") {
    const rawMode = sanitizedPayload.qPpnMode;
    const ppnMode: QuotationPpnMode =
      rawMode === "INCLUDE_12" || rawMode === "ADD_12" || rawMode === "NONE"
        ? rawMode
        : hasPpn
          ? "ADD_12"
          : "NONE";
    hasPpn = ppnMode !== "NONE";
    const totals = calculateQuotationTotals(cleanSubtotal, ppnMode);
    dppAmount = totals.dpp;
    ppnAmount = totals.ppn;
    totalAmount = totals.total;
  } else {
    const tax = calculatePoTax(cleanSubtotal, hasPpn);
    dppAmount = tax.dpp;
    ppnAmount = tax.ppn;
    totalAmount = tax.contractValue;
  }

  const targetDate =
    input.date || new Date().toISOString().slice(0, 10);

  return database.transaction(async (tx) => {
    const existing = input.id
      ? (
          await tx
            .select()
            .from(generatedDocuments)
            .where(eq(generatedDocuments.id, input.id))
            .limit(1)
        )[0]
      : undefined;

    const now = new Date();
    const targetId =
      existing?.id ||
      input.id ||
      `GDOC-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    const values = {
      docType: input.docType,
      docNumber: input.docNumber,
      title: input.title?.trim() || null,
      clientName: input.clientName?.trim() || null,
      date: targetDate,
      hasPpn,
      subtotal: cleanSubtotal.toFixed(8),
      dppAmount: dppAmount.toFixed(8),
      ppnAmount: ppnAmount.toFixed(8),
      totalAmount: totalAmount.toFixed(8),
      payload: sanitizedPayload,
      updatedAt: now,
    };

    let saved: typeof generatedDocuments.$inferSelect;
    const isUpdate = Boolean(existing);

    if (existing) {
      const [updated] = await tx
        .update(generatedDocuments)
        .set(values)
        .where(eq(generatedDocuments.id, existing.id))
        .returning();
      saved = updated;
    } else {
      const [inserted] = await tx
        .insert(generatedDocuments)
        .values({
          id: targetId,
          ...values,
          createdBy: actor.user.username,
          createdByName: actor.user.name || actor.user.username,
          createdAt: now,
        })
        .returning();
      saved = inserted;
    }

    await recordAuditLog(tx, {
      action: isUpdate
        ? "UPDATE_GENERATED_DOCUMENT"
        : "CREATE_GENERATED_DOCUMENT",
      entityType: "generated_document",
      entityId: saved.id,
      actor: actor.user,
      details: {
        docType: saved.docType,
        docNumber: saved.docNumber,
        title: saved.title,
        clientName: saved.clientName,
        totalAmount,
      },
      ipAddress: ipAddress ?? null,
    });

    return {
      document: mapGeneratedDocumentRow(saved),
      isUpdate,
    };
  });
}

/**
 * Permanently deletes a generated document inside a transaction with audit logging.
 * Enforces sensitive `document_generator.delete` permission as defense-in-depth.
 */
export async function deleteGeneratedDocument(
  id: string,
  actor: SessionContext,
  ipAddress?: string | null,
  database: Database = db
): Promise<{ id: string }> {
  if (!hasPermission(actor, "document_generator.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'document_generator.delete'."
    );
  }

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(generatedDocuments)
      .where(eq(generatedDocuments.id, id))
      .limit(1);

    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Dokumen generator tidak ditemukan.");
    }

    await tx
      .delete(generatedDocuments)
      .where(eq(generatedDocuments.id, id));

    await recordAuditLog(tx, {
      action: "DELETE_GENERATED_DOCUMENT",
      entityType: "generated_document",
      entityId: id,
      actor: actor.user,
      details: {
        docType: existing.docType,
        docNumber: existing.docNumber,
        title: existing.title,
        clientName: existing.clientName,
      },
      ipAddress: ipAddress ?? null,
    });

    return { id };
  });
}
