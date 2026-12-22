import { asc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { accounts, debtCodes, journalTransactions } from "@/db/schema";
import { roundPrecision } from "@/lib/accounting-math";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { type DbExecutor, recordAuditLog } from "@/services/admin/audit-service";

export const DEBT_CODE_TYPES = ["HUTANG", "PIUTANG"] as const;
export type DebtCodeType = (typeof DEBT_CODE_TYPES)[number];

export interface DebtCodeDTO {
  code: string;
  type: DebtCodeType;
  ownerName: string;
  openingBalance: number;
  accountCode: string | null;
  notes: string | null;
}

const debtTypeSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(DEBT_CODE_TYPES, {
    errorMap: () => ({
      message: "Jenis kode harus HUTANG atau PIUTANG.",
    }),
  })
);

const openingBalanceSchema = z.coerce
  .number({
    invalid_type_error: "Saldo awal harus berupa angka.",
  })
  .finite("Saldo awal tidak valid.")
  .min(0, "Saldo awal tidak boleh bernilai negatif.")
  .transform((val) => roundPrecision(val));

export const upsertDebtCodeSchema = z.object({
  code: z
    .string({ required_error: "Kode hutang/piutang wajib diisi." })
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v.length >= 1 && v.length <= 32, {
      message: "Kode hutang/piutang wajib 1-32 karakter.",
    })
    .refine((v) => /^[A-Z0-9._-]+$/.test(v), {
      message:
        "Kode hanya boleh berisi huruf, angka, titik, underscore, atau strip.",
    }),
  type: debtTypeSchema.default("HUTANG"),
  ownerName: z
    .string({ required_error: "Nama pihak / pemilik saldo wajib diisi." })
    .trim()
    .min(1, "Nama pihak / pemilik saldo wajib diisi.")
    .max(200, "Nama pihak maksimal 200 karakter."),
  openingBalance: openingBalanceSchema.optional().default(0),
  accountCode: z.string().trim().max(32).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const updateDebtCodeSchema = z.object({
  type: debtTypeSchema.optional(),
  ownerName: z
    .string()
    .trim()
    .min(1, "Nama pihak / pemilik saldo wajib diisi.")
    .max(200, "Nama pihak maksimal 200 karakter.")
    .optional(),
  openingBalance: openingBalanceSchema.optional(),
  accountCode: z.string().trim().max(32).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export type UpsertDebtCodeInput = z.input<typeof upsertDebtCodeSchema>;
export type UpdateDebtCodeInput = z.input<typeof updateDebtCodeSchema>;

function normalizeNullableText(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  return trimmed === "" ? null : trimmed;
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
      result.error.issues[0]?.message || "Data kode hutang/piutang tidak valid.",
      result.error.issues
    );
  }
  return result.data;
}

function mapDebtCodeRow(row: typeof debtCodes.$inferSelect): DebtCodeDTO {
  const normalizedType: DebtCodeType =
    row.type.trim().toUpperCase() === "PIUTANG" ? "PIUTANG" : "HUTANG";

  return {
    code: row.code,
    type: normalizedType,
    ownerName: row.ownerName,
    openingBalance: roundPrecision(Number(row.openingBalance ?? 0)),
    accountCode: row.accountCode ?? null,
    notes: row.notes ?? null,
  };
}

async function assertAccountExistsIfProvided(
  tx: DbExecutor,
  accountCode: string | null
): Promise<void> {
  if (!accountCode) return;

  const [acc] = await tx
    .select({ code: accounts.code })
    .from(accounts)
    .where(eq(accounts.code, accountCode))
    .limit(1);

  if (!acc) {
    throw new ApiError(
      400,
      "INVALID_ACCOUNT_CODE",
      `Kode akun COA '${accountCode}' tidak ditemukan.`
    );
  }
}

/**
 * Lists all debt and receivable codes ordered ascending by code.
 */
export async function listDebtCodes(): Promise<DebtCodeDTO[]> {
  const rows = await db
    .select()
    .from(debtCodes)
    .orderBy(asc(debtCodes.code));

  return rows.map(mapDebtCodeRow);
}

/**
 * Creates or updates a debt/receivable tracking code transactionally with COA link validation and audit logging.
 */
export async function upsertDebtCode(
  input: UpsertDebtCodeInput,
  actor: SessionContext,
  ipAddress?: string | null,
  options?: { mode?: "create" | "update" }
): Promise<DebtCodeDTO> {
  const parsed = parseOrThrowValidation(upsertDebtCodeSchema, input);
  const cleanAccountCode = normalizeNullableText(parsed.accountCode);
  const cleanNotes = normalizeNullableText(parsed.notes);
  const formattedOpening = roundPrecision(parsed.openingBalance).toFixed(8);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(debtCodes)
      .where(eq(debtCodes.code, parsed.code))
      .limit(1);

    if (options?.mode === "create" && existing) {
      throw new ApiError(
        409,
        "DEBT_CODE_EXISTS",
        `Kode '${parsed.code}' sudah terdaftar.`
      );
    }
    if (options?.mode === "update" && !existing) {
      throw new ApiError(
        404,
        "DEBT_CODE_NOT_FOUND",
        `Kode '${parsed.code}' tidak ditemukan.`
      );
    }

    await assertAccountExistsIfProvided(tx, cleanAccountCode);

    if (existing) {
      if (!hasPermission(actor, "master.update")) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Akses ditolak: Anda tidak memiliki izin 'master.update'."
        );
      }

      const beforeDto = mapDebtCodeRow(existing);
      const [updated] = await tx
        .update(debtCodes)
        .set({
          type: parsed.type,
          ownerName: parsed.ownerName,
          openingBalance: formattedOpening,
          accountCode: cleanAccountCode,
          notes: cleanNotes,
        })
        .where(eq(debtCodes.code, parsed.code))
        .returning();

      const afterDto = mapDebtCodeRow(updated);
      await recordAuditLog(tx, {
        action: "UPDATE_DEBT_CODE",
        entityType: "DEBT_CODE",
        entityId: parsed.code,
        actor: actor.user,
        details: {
          before: beforeDto,
          after: afterDto,
        },
        ipAddress,
      });
      return afterDto;
    }

    if (!hasPermission(actor, "master.create")) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Akses ditolak: Anda tidak memiliki izin 'master.create'."
      );
    }

    const [created] = await tx
      .insert(debtCodes)
      .values({
        code: parsed.code,
        type: parsed.type,
        ownerName: parsed.ownerName,
        openingBalance: formattedOpening,
        accountCode: cleanAccountCode,
        notes: cleanNotes,
      })
      .returning();

    const dto = mapDebtCodeRow(created);
    await recordAuditLog(tx, {
      action: "CREATE_DEBT_CODE",
      entityType: "DEBT_CODE",
      entityId: dto.code,
      actor: actor.user,
      details: { debtCode: dto },
      ipAddress,
    });
    return dto;
  });
}

/**
 * Partially updates an existing debt/receivable code by code with `master.update` permission and audit logging.
 */
export async function updateDebtCodeByCode(
  code: string,
  input: UpdateDebtCodeInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<DebtCodeDTO> {
  if (!hasPermission(actor, "master.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'master.update'."
    );
  }

  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) {
    throw new ApiError(
      400,
      "INVALID_DEBT_CODE",
      "Kode hutang/piutang wajib diisi."
    );
  }

  const parsed = parseOrThrowValidation(updateDebtCodeSchema, input);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(debtCodes)
      .where(eq(debtCodes.code, cleanCode))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "DEBT_CODE_NOT_FOUND",
        `Kode '${cleanCode}' tidak ditemukan.`
      );
    }

    const beforeDto = mapDebtCodeRow(existing);
    const nextAccountCode =
      parsed.accountCode !== undefined
        ? normalizeNullableText(parsed.accountCode)
        : existing.accountCode;

    await assertAccountExistsIfProvided(tx, nextAccountCode);

    const nextOpening =
      parsed.openingBalance !== undefined
        ? roundPrecision(parsed.openingBalance).toFixed(8)
        : existing.openingBalance ?? "0";

    const [updated] = await tx
      .update(debtCodes)
      .set({
        type: parsed.type ?? beforeDto.type,
        ownerName: parsed.ownerName ?? existing.ownerName,
        openingBalance: nextOpening,
        accountCode: nextAccountCode,
        notes:
          parsed.notes !== undefined
            ? normalizeNullableText(parsed.notes)
            : existing.notes,
      })
      .where(eq(debtCodes.code, cleanCode))
      .returning();

    const afterDto = mapDebtCodeRow(updated);
    await recordAuditLog(tx, {
      action: "UPDATE_DEBT_CODE",
      entityType: "DEBT_CODE",
      entityId: cleanCode,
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
 * Deletes an unused debt/receivable code after verifying no journal `debt_code` or `project_code` references it.
 */
export async function deleteDebtCode(
  code: string,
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

  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) {
    throw new ApiError(
      400,
      "INVALID_DEBT_CODE",
      "Kode hutang/piutang wajib diisi."
    );
  }

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(debtCodes)
      .where(eq(debtCodes.code, cleanCode))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "DEBT_CODE_NOT_FOUND",
        `Kode '${cleanCode}' tidak ditemukan.`
      );
    }

    const [journalRef] = await tx
      .select({ id: journalTransactions.id })
      .from(journalTransactions)
      .where(
        or(
          eq(journalTransactions.debtCode, cleanCode),
          eq(journalTransactions.projectCode, cleanCode)
        )
      )
      .limit(1);

    if (journalRef) {
      throw new ApiError(
        409,
        "DEBT_CODE_IN_USE",
        `Kode ${cleanCode} (${existing.ownerName}) tidak dapat dihapus karena masih digunakan oleh transaksi jurnal.`
      );
    }

    await tx.delete(debtCodes).where(eq(debtCodes.code, cleanCode));

    await recordAuditLog(tx, {
      action: "DELETE_DEBT_CODE",
      entityType: "DEBT_CODE",
      entityId: cleanCode,
      actor: actor.user,
      details: {
        deletedDebtCode: mapDebtCodeRow(existing),
      },
      ipAddress,
    });
  });
}
