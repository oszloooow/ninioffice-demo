import { randomUUID } from "node:crypto";
import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { masterData } from "@/db/schema";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { normalizePhoneNumber } from "@/lib/phone-utils";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { recordAuditLog } from "@/services/admin/audit-service";

export const MASTER_KINDS = [
  "SUPPLIER",
  "CLIENT",
  "PLANT",
  "UNIT",
  "BANK",
  "SHIPPING",
  "EXPENSE_CATEGORY",
] as const;

export type MasterKind = (typeof MASTER_KINDS)[number];
export type MasterRecordKind = MasterKind | "DOC_TYPE";

const ALL_SUPPORTED_KINDS = [...MASTER_KINDS, "DOC_TYPE"] as const;

export interface MasterDataDTO {
  id: string;
  kind: MasterRecordKind;
  name: string;
  code: string | null;
  address: string | null;
  phone: string | null;
  accountNumber: string | null;
  bankName: string | null;
  trackingUrl: string | null;
  active: boolean;
  createdAt: string | null;
}

export interface ListMasterDataFilters {
  kind?: MasterKind | "DOC_TYPE";
  activeOnly?: boolean;
  search?: string;
}

const masterKindSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(ALL_SUPPORTED_KINDS, {
    errorMap: () => ({
      message: "Kategori master data tidak valid.",
    }),
  })
);

const safeTrackingUrlSchema = z
  .string()
  .trim()
  .max(2000, "URL tracking maksimal 2000 karakter.")
  .refine(
    (val) =>
      isSafeAssetUrl(val) && !val.trim().toLowerCase().startsWith("data:"),
    {
      message:
        "URL tracking tidak valid atau tidak aman. Hanya URL http(s) atau path relatif '/' yang diizinkan.",
    }
  )
  .nullable()
  .optional();

export const createMasterItemSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(
      /^[A-Za-z0-9._-]+$/,
      "ID master data hanya boleh berisi huruf, angka, titik, underscore, atau strip."
    )
    .optional(),
  kind: masterKindSchema,
  name: z
    .string({ required_error: "Nama master data wajib diisi." })
    .trim()
    .min(1, "Nama master data wajib diisi.")
    .max(200, "Nama master data maksimal 200 karakter."),
  code: z.string().trim().max(80).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  phone: z.string().trim().max(60).nullable().optional(),
  accountNumber: z.string().trim().max(80).nullable().optional(),
  bankName: z.string().trim().max(120).nullable().optional(),
  trackingUrl: safeTrackingUrlSchema,
  active: z.boolean().optional().default(true),
});

export const updateMasterItemSchema = z.object({
  kind: masterKindSchema.optional(),
  name: z
    .string()
    .trim()
    .min(1, "Nama master data wajib diisi.")
    .max(200, "Nama master data maksimal 200 karakter.")
    .optional(),
  code: z.string().trim().max(80).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  phone: z.string().trim().max(60).nullable().optional(),
  accountNumber: z.string().trim().max(80).nullable().optional(),
  bankName: z.string().trim().max(120).nullable().optional(),
  trackingUrl: safeTrackingUrlSchema,
  active: z.boolean().optional(),
});

export type CreateMasterItemInput = z.input<typeof createMasterItemSchema>;
export type UpdateMasterItemInput = z.input<typeof updateMasterItemSchema>;

function normalizeNullableText(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  return trimmed === "" ? null : trimmed;
}

function normalizeNullablePhone(raw: string | null | undefined): string | null {
  const clean = normalizeNullableText(raw);
  if (!clean) return null;
  return normalizePhoneNumber(clean) || clean;
}

function parseOrThrowValidation<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message || "Data master tidak valid.",
      result.error.issues
    );
  }
  return result.data;
}

function mapMasterRow(row: typeof masterData.$inferSelect): MasterDataDTO {
  const upperKind = row.kind.trim().toUpperCase();
  const kind: MasterRecordKind = (
    ALL_SUPPORTED_KINDS as readonly string[]
  ).includes(upperKind)
    ? (upperKind as MasterRecordKind)
    : "EXPENSE_CATEGORY";

  return {
    id: row.id,
    kind,
    name: row.name,
    code: row.code ?? null,
    address: row.address ?? null,
    phone: row.phone ?? null,
    accountNumber: row.accountNumber ?? null,
    bankName: row.bankName ?? null,
    trackingUrl: row.trackingUrl ?? null,
    active: row.active !== false,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

/**
 * Lists master data records with optional category (`kind`), `activeOnly`, and text search filters.
 */
export async function listMasterData(
  filters?: ListMasterDataFilters
): Promise<MasterDataDTO[]> {
  const conditions: SQL[] = [];

  if (filters?.kind) {
    const cleanKind = filters.kind.trim().toUpperCase();
    if ((ALL_SUPPORTED_KINDS as readonly string[]).includes(cleanKind)) {
      conditions.push(eq(masterData.kind, cleanKind));
    } else {
      throw new ApiError(
        400,
        "INVALID_MASTER_KIND",
        `Kategori master data '${filters.kind}' tidak valid.`
      );
    }
  }

  if (filters?.activeOnly) {
    conditions.push(eq(masterData.active, true));
  }

  const cleanSearch = filters?.search?.trim();
  if (cleanSearch) {
    const pattern = `%${cleanSearch}%`;
    const searchClause = or(
      ilike(masterData.name, pattern),
      ilike(masterData.code, pattern),
      ilike(masterData.phone, pattern),
      ilike(masterData.address, pattern),
      ilike(masterData.bankName, pattern)
    );
    if (searchClause) {
      conditions.push(searchClause);
    }
  }

  const rows = await db
    .select()
    .from(masterData)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(masterData.kind), asc(masterData.name));

  return rows.map(mapMasterRow);
}

/**
 * Creates a new master data item inside a transaction with RBAC enforcement and audit logging.
 */
export async function createMasterItem(
  input: CreateMasterItemInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<MasterDataDTO> {
  if (!hasPermission(actor, "master.create")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'master.create'."
    );
  }

  const parsed = parseOrThrowValidation(createMasterItemSchema, input);

  return db.transaction(async (tx) => {
    const targetId =
      parsed.id ||
      `MD-${parsed.kind}-${randomUUID().slice(0, 8).toUpperCase()}`;

    if (parsed.id) {
      const [existing] = await tx
        .select({ id: masterData.id })
        .from(masterData)
        .where(eq(masterData.id, targetId))
        .limit(1);
      if (existing) {
        throw new ApiError(
          409,
          "MASTER_ITEM_EXISTS",
          `Master data dengan ID '${targetId}' sudah terdaftar.`
        );
      }
    }

    const [created] = await tx
      .insert(masterData)
      .values({
        id: targetId,
        kind: parsed.kind,
        name: parsed.name,
        code: normalizeNullableText(parsed.code),
        address: normalizeNullableText(parsed.address),
        phone: normalizeNullablePhone(parsed.phone),
        accountNumber: normalizeNullableText(parsed.accountNumber),
        bankName: normalizeNullableText(parsed.bankName),
        trackingUrl: normalizeNullableText(parsed.trackingUrl),
        active: parsed.active,
      })
      .returning();

    const dto = mapMasterRow(created);
    await recordAuditLog(tx, {
      action: "CREATE_MASTER_ITEM",
      entityType: "MASTER_DATA",
      entityId: dto.id,
      actor: actor.user,
      details: { item: dto },
      ipAddress,
    });
    return dto;
  });
}

/**
 * Partially updates an existing master data item inside a transaction with RBAC enforcement and audit logging.
 */
export async function updateMasterItem(
  id: string,
  input: UpdateMasterItemInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<MasterDataDTO> {
  if (!hasPermission(actor, "master.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'master.update'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(400, "INVALID_ID", "ID master data wajib diisi.");
  }

  const parsed = parseOrThrowValidation(updateMasterItemSchema, input);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(masterData)
      .where(eq(masterData.id, cleanId))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "MASTER_ITEM_NOT_FOUND",
        `Master data dengan ID '${cleanId}' tidak ditemukan.`
      );
    }

    const beforeDto = mapMasterRow(existing);

    const [updated] = await tx
      .update(masterData)
      .set({
        kind: parsed.kind ?? existing.kind,
        name: parsed.name ?? existing.name,
        code:
          parsed.code !== undefined
            ? normalizeNullableText(parsed.code)
            : existing.code,
        address:
          parsed.address !== undefined
            ? normalizeNullableText(parsed.address)
            : existing.address,
        phone:
          parsed.phone !== undefined
            ? normalizeNullablePhone(parsed.phone)
            : existing.phone,
        accountNumber:
          parsed.accountNumber !== undefined
            ? normalizeNullableText(parsed.accountNumber)
            : existing.accountNumber,
        bankName:
          parsed.bankName !== undefined
            ? normalizeNullableText(parsed.bankName)
            : existing.bankName,
        trackingUrl:
          parsed.trackingUrl !== undefined
            ? normalizeNullableText(parsed.trackingUrl)
            : existing.trackingUrl,
        active:
          parsed.active !== undefined
            ? parsed.active
            : existing.active !== false,
      })
      .where(eq(masterData.id, cleanId))
      .returning();

    const afterDto = mapMasterRow(updated);
    await recordAuditLog(tx, {
      action: "UPDATE_MASTER_ITEM",
      entityType: "MASTER_DATA",
      entityId: cleanId,
      actor: actor.user,
      details: {
        before: beforeDto,
        after: afterDto,
      },
      ipAddress,
    });
    return afterDto;
  });
}

/**
 * Deletes a master data item inside a transaction with RBAC enforcement and audit logging.
 */
export async function deleteMasterItem(
  id: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<void> {
  if (!hasPermission(actor, "master.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'master.delete'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(400, "INVALID_ID", "ID master data wajib diisi.");
  }

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(masterData)
      .where(eq(masterData.id, cleanId))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "MASTER_ITEM_NOT_FOUND",
        `Master data dengan ID '${cleanId}' tidak ditemukan.`
      );
    }

    await tx.delete(masterData).where(eq(masterData.id, cleanId));

    await recordAuditLog(tx, {
      action: "DELETE_MASTER_ITEM",
      entityType: "MASTER_DATA",
      entityId: cleanId,
      actor: actor.user,
      details: {
        deletedItem: mapMasterRow(existing),
      },
      ipAddress,
    });
  });
}
