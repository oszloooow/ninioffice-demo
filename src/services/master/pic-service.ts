import { randomUUID } from "node:crypto";
import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { picContacts, projects } from "@/db/schema";
import { normalizePhoneNumber } from "@/lib/phone-utils";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { recordAuditLog } from "@/services/admin/audit-service";

export interface PicContactDTO {
  id: string;
  name: string;
  plant: string | null;
  company: string | null;
  role: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  active: boolean;
  createdAt: string | null;
}

export interface ListPicContactsFilters {
  activeOnly?: boolean;
  search?: string;
}

const optionalEmailSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
  z
    .union([
      z.literal(""),
      z.string().email("Format email kontak PIC tidak valid."),
    ])
    .nullable()
    .optional()
);

export const createPicContactSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(
      /^[A-Za-z0-9._-]+$/,
      "ID PIC hanya boleh berisi huruf, angka, titik, underscore, atau strip."
    )
    .optional(),
  name: z
    .string({ required_error: "Nama kontak PIC wajib diisi." })
    .trim()
    .min(1, "Nama kontak PIC wajib diisi.")
    .max(160, "Nama kontak PIC maksimal 160 karakter."),
  plant: z.string().trim().max(160).nullable().optional(),
  company: z.string().trim().max(200).nullable().optional(),
  role: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(60).nullable().optional(),
  email: optionalEmailSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
  active: z.boolean().optional().default(true),
});

export const updatePicContactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama kontak PIC wajib diisi.")
    .max(160, "Nama kontak PIC maksimal 160 karakter.")
    .optional(),
  plant: z.string().trim().max(160).nullable().optional(),
  company: z.string().trim().max(200).nullable().optional(),
  role: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(60).nullable().optional(),
  email: optionalEmailSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
  active: z.boolean().optional(),
});

export type CreatePicContactInput = z.input<typeof createPicContactSchema>;
export type UpdatePicContactInput = z.input<typeof updatePicContactSchema>;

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
      result.error.issues[0]?.message || "Data kontak PIC tidak valid.",
      result.error.issues
    );
  }
  return result.data;
}

function mapPicRow(row: typeof picContacts.$inferSelect): PicContactDTO {
  return {
    id: row.id,
    name: row.name,
    plant: row.plant ?? null,
    company: row.company ?? null,
    role: row.role ?? null,
    phone: row.phone ?? null,
    email: row.email ?? null,
    notes: row.notes ?? null,
    active: row.active !== false,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

/**
 * Lists PIC contact directory records ordered alphabetically by name.
 */
export async function listPicContacts(
  filters?: ListPicContactsFilters
): Promise<PicContactDTO[]> {
  const conditions: SQL[] = [];

  if (filters?.activeOnly) {
    conditions.push(eq(picContacts.active, true));
  }

  const cleanSearch = filters?.search?.trim();
  if (cleanSearch) {
    const pattern = `%${cleanSearch}%`;
    const clause = or(
      ilike(picContacts.name, pattern),
      ilike(picContacts.plant, pattern),
      ilike(picContacts.company, pattern),
      ilike(picContacts.role, pattern),
      ilike(picContacts.phone, pattern),
      ilike(picContacts.email, pattern)
    );
    if (clause) {
      conditions.push(clause);
    }
  }

  const rows = await db
    .select()
    .from(picContacts)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(picContacts.name));

  return rows.map(mapPicRow);
}

/**
 * Creates a PIC contact inside a transaction with phone normalization, RBAC enforcement, and audit logging.
 */
export async function createPicContact(
  input: CreatePicContactInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<PicContactDTO> {
  if (!hasPermission(actor, "master.create")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'master.create'."
    );
  }

  const parsed = parseOrThrowValidation(createPicContactSchema, input);

  return db.transaction(async (tx) => {
    const targetId =
      parsed.id || `PIC-${randomUUID().slice(0, 8).toUpperCase()}`;

    if (parsed.id) {
      const [existing] = await tx
        .select({ id: picContacts.id })
        .from(picContacts)
        .where(eq(picContacts.id, targetId))
        .limit(1);
      if (existing) {
        throw new ApiError(
          409,
          "PIC_EXISTS",
          `Kontak PIC dengan ID '${targetId}' sudah terdaftar.`
        );
      }
    }

    const [created] = await tx
      .insert(picContacts)
      .values({
        id: targetId,
        name: parsed.name,
        plant: normalizeNullableText(parsed.plant),
        company: normalizeNullableText(parsed.company),
        role: normalizeNullableText(parsed.role),
        phone: normalizeNullablePhone(parsed.phone),
        email: normalizeNullableText(parsed.email),
        notes: normalizeNullableText(parsed.notes),
        active: parsed.active,
      })
      .returning();

    const dto = mapPicRow(created);
    await recordAuditLog(tx, {
      action: "CREATE_PIC_CONTACT",
      entityType: "PIC_CONTACT",
      entityId: dto.id,
      actor: actor.user,
      details: { contact: dto },
      ipAddress,
    });
    return dto;
  });
}

/**
 * Updates an existing PIC contact inside a transaction with RBAC enforcement and audit logging.
 */
export async function updatePicContact(
  id: string,
  input: UpdatePicContactInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<PicContactDTO> {
  if (!hasPermission(actor, "master.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'master.update'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(400, "INVALID_ID", "ID kontak PIC wajib diisi.");
  }

  const parsed = parseOrThrowValidation(updatePicContactSchema, input);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(picContacts)
      .where(eq(picContacts.id, cleanId))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "PIC_NOT_FOUND",
        `Kontak PIC dengan ID '${cleanId}' tidak ditemukan.`
      );
    }

    const beforeDto = mapPicRow(existing);

    const [updated] = await tx
      .update(picContacts)
      .set({
        name: parsed.name ?? existing.name,
        plant:
          parsed.plant !== undefined
            ? normalizeNullableText(parsed.plant)
            : existing.plant,
        company:
          parsed.company !== undefined
            ? normalizeNullableText(parsed.company)
            : existing.company,
        role:
          parsed.role !== undefined
            ? normalizeNullableText(parsed.role)
            : existing.role,
        phone:
          parsed.phone !== undefined
            ? normalizeNullablePhone(parsed.phone)
            : existing.phone,
        email:
          parsed.email !== undefined
            ? normalizeNullableText(parsed.email)
            : existing.email,
        notes:
          parsed.notes !== undefined
            ? normalizeNullableText(parsed.notes)
            : existing.notes,
        active:
          parsed.active !== undefined
            ? parsed.active
            : existing.active !== false,
      })
      .where(eq(picContacts.id, cleanId))
      .returning();

    const afterDto = mapPicRow(updated);
    await recordAuditLog(tx, {
      action: "UPDATE_PIC_CONTACT",
      entityType: "PIC_CONTACT",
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
 * Deletes a PIC contact safely inside a transaction, clearing any `projects.pic_id` references before deletion.
 */
export async function deletePicContact(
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
    throw new ApiError(400, "INVALID_ID", "ID kontak PIC wajib diisi.");
  }

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(picContacts)
      .where(eq(picContacts.id, cleanId))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "PIC_NOT_FOUND",
        `Kontak PIC dengan ID '${cleanId}' tidak ditemukan.`
      );
    }

    // `projects.pic_id` has no DB-level foreign key constraint, so clear stale references atomically.
    const unlinkedProjects = await tx
      .update(projects)
      .set({ picId: null })
      .where(eq(projects.picId, cleanId))
      .returning({ code: projects.code });

    await tx.delete(picContacts).where(eq(picContacts.id, cleanId));

    await recordAuditLog(tx, {
      action: "DELETE_PIC_CONTACT",
      entityType: "PIC_CONTACT",
      entityId: cleanId,
      actor: actor.user,
      details: {
        deletedContact: mapPicRow(existing),
        unlinkedProjectCodes: unlinkedProjects.map((p) => p.code),
      },
      ipAddress,
    });
  });
}
