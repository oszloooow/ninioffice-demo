import { asc, eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  accounts,
  approvals,
  debtCodes,
  journalTransactions,
  pettyCashExpenses,
} from "@/db/schema";
import { roundPrecision } from "@/lib/accounting-math";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { type DbExecutor, recordAuditLog } from "@/services/admin/audit-service";

export type AccountPosition = "NERACA" | "LABA RUGI" | "LR";

export const ACCOUNT_CATEGORIES = [
  "AKTIVA_LANCAR",
  "AKTIVA_TETAP",
  "HUTANG",
  "EKUITAS",
  "PENDAPATAN",
  "BEBAN_PROJECT",
  "BEBAN_OPERASIONAL",
] as const;

export type AccountCategory = (typeof ACCOUNT_CATEGORIES)[number];
export type NormalBalance = "DEBIT" | "CREDIT";

export interface AccountDTO {
  code: string;
  name: string;
  position: AccountPosition;
  category: AccountCategory;
  isHeader: boolean;
  normalBalance: NormalBalance;
  openingDebit: number;
  openingCredit: number;
}

export interface AccountBalanceDTO extends AccountDTO {
  mutationDebit: number;
  mutationCredit: number;
  endingBalance: number;
}

const VALID_POSITIONS = ["NERACA", "LABA RUGI", "LR"] as const;

const positionSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z
    .enum(VALID_POSITIONS, {
      errorMap: () => ({
        message: "Posisi akun harus NERACA atau LABA RUGI.",
      }),
    })
    .transform((val): "NERACA" | "LABA RUGI" =>
      val === "LR" ? "LABA RUGI" : val
    )
);

const categorySchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(ACCOUNT_CATEGORIES, {
    errorMap: () => ({
      message: "Kategori kelompok akun tidak valid.",
    }),
  })
);

const normalBalanceSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(["DEBIT", "CREDIT"], {
    errorMap: () => ({
      message: "Saldo normal harus DEBIT atau CREDIT.",
    }),
  })
);

const nonNegativeAmountSchema = z.coerce
  .number({
    invalid_type_error: "Nominal saldo awal harus berupa angka.",
  })
  .finite("Nominal saldo awal tidak valid.")
  .min(0, "Saldo awal tidak boleh bernilai negatif.")
  .transform((val) => roundPrecision(val));

export const upsertAccountSchema = z.object({
  code: z
    .string({ required_error: "Kode akun wajib diisi." })
    .trim()
    .min(1, "Kode akun wajib diisi.")
    .max(32, "Kode akun maksimal 32 karakter.")
    .regex(
      /^[A-Za-z0-9._-]+$/,
      "Kode akun hanya boleh berisi huruf, angka, titik, underscore, atau strip."
    ),
  name: z
    .string({ required_error: "Nama akun wajib diisi." })
    .trim()
    .min(1, "Nama akun wajib diisi.")
    .max(200, "Nama akun maksimal 200 karakter."),
  position: positionSchema,
  category: categorySchema,
  isHeader: z.boolean().optional().default(false),
  normalBalance: normalBalanceSchema.optional(),
  openingDebit: nonNegativeAmountSchema.optional().default(0),
  openingCredit: nonNegativeAmountSchema.optional().default(0),
});

export const updateAccountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama akun wajib diisi.")
    .max(200, "Nama akun maksimal 200 karakter.")
    .optional(),
  position: positionSchema.optional(),
  category: categorySchema.optional(),
  isHeader: z.boolean().optional(),
  normalBalance: normalBalanceSchema.optional(),
  openingDebit: nonNegativeAmountSchema.optional(),
  openingCredit: nonNegativeAmountSchema.optional(),
});

export type UpsertAccountInput = z.input<typeof upsertAccountSchema>;
export type UpdateAccountInput = z.input<typeof updateAccountSchema>;

function parseOrThrowValidation<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message || "Data akun tidak valid.",
      result.error.issues
    );
  }
  return result.data;
}

function resolveDefaultNormalBalance(
  code: string,
  explicit?: NormalBalance
): NormalBalance {
  if (explicit === "DEBIT" || explicit === "CREDIT") {
    return explicit;
  }
  if (code.startsWith("2") || code.startsWith("3") || code.startsWith("4")) {
    return "CREDIT";
  }
  return "DEBIT";
}

function formatNumericColumn(value: number): string {
  return roundPrecision(value).toFixed(8);
}

/**
 * Prevents flipping an active account that already has posted journal entries into a non-postable header account.
 */
async function assertCanMarkAsHeader(
  tx: DbExecutor,
  code: string,
  beforeIsHeader: boolean,
  nextIsHeader: boolean,
  accountName: string
): Promise<void> {
  if (beforeIsHeader || !nextIsHeader) {
    return;
  }

  const [journalRef] = await tx
    .select({ id: journalTransactions.id })
    .from(journalTransactions)
    .where(
      or(
        eq(journalTransactions.debitAccount, code),
        eq(journalTransactions.creditAccount, code)
      )
    )
    .limit(1);

  if (journalRef) {
    throw new ApiError(
      409,
      "ACCOUNT_IN_USE",
      `Akun ${code} (${accountName}) tidak dapat diubah menjadi akun Header karena sudah digunakan oleh transaksi jurnal.`
    );
  }
}

function mapAccountRow(row: typeof accounts.$inferSelect): AccountDTO {
  const normalizedPos: AccountPosition =
    row.position === "LABA RUGI" || row.position === "LR"
      ? "LABA RUGI"
      : "NERACA";

  const validCategory = ACCOUNT_CATEGORIES.includes(
    row.category as AccountCategory
  )
    ? (row.category as AccountCategory)
    : "BEBAN_OPERASIONAL";

  return {
    code: row.code,
    name: row.name,
    position: normalizedPos,
    category: validCategory,
    isHeader: Boolean(row.isHeader),
    normalBalance: row.normalBalance === "CREDIT" ? "CREDIT" : "DEBIT",
    openingDebit: roundPrecision(Number(row.openingDebit ?? 0)),
    openingCredit: roundPrecision(Number(row.openingCredit ?? 0)),
  };
}

function computeDisplayBalance(
  account: AccountDTO,
  mutationDebit: number,
  mutationCredit: number
): number {
  if (account.isHeader) return 0;
  const totalDebit = roundPrecision(account.openingDebit + mutationDebit);
  const totalCredit = roundPrecision(account.openingCredit + mutationCredit);

  if (account.code.startsWith("1") || account.code.startsWith("5")) {
    return roundPrecision(totalDebit - totalCredit);
  }
  if (
    account.code.startsWith("2") ||
    account.code.startsWith("3") ||
    account.code.startsWith("4")
  ) {
    return roundPrecision(totalCredit - totalDebit);
  }
  return account.normalBalance === "CREDIT"
    ? roundPrecision(totalCredit - totalDebit)
    : roundPrecision(totalDebit - totalCredit);
}

/**
 * Lists all Chart of Accounts entries ordered ascending by account code.
 */
export async function listAccounts(): Promise<AccountDTO[]> {
  const rows = await db
    .select()
    .from(accounts)
    .orderBy(asc(accounts.code));
  return rows.map(mapAccountRow);
}

/**
 * Lists all Chart of Accounts entries enriched with SQL-aggregated approved journal mutations and balances.
 */
export async function listAccountsWithBalances(): Promise<AccountBalanceDTO[]> {
  const [accountList, debitSums, creditSums] = await Promise.all([
    listAccounts(),
    db
      .select({
        code: journalTransactions.debitAccount,
        total: sql<string>`COALESCE(SUM(${journalTransactions.debit}), 0)`,
      })
      .from(journalTransactions)
      .where(eq(journalTransactions.status, "approved"))
      .groupBy(journalTransactions.debitAccount),
    db
      .select({
        code: journalTransactions.creditAccount,
        total: sql<string>`COALESCE(SUM(${journalTransactions.credit}), 0)`,
      })
      .from(journalTransactions)
      .where(eq(journalTransactions.status, "approved"))
      .groupBy(journalTransactions.creditAccount),
  ]);

  const debitMap = new Map<string, number>();
  for (const row of debitSums) {
    debitMap.set(row.code, roundPrecision(Number(row.total ?? 0)));
  }

  const creditMap = new Map<string, number>();
  for (const row of creditSums) {
    creditMap.set(row.code, roundPrecision(Number(row.total ?? 0)));
  }

  return accountList.map((acc) => {
    const mutationDebit = debitMap.get(acc.code) ?? 0;
    const mutationCredit = creditMap.get(acc.code) ?? 0;
    return {
      ...acc,
      mutationDebit,
      mutationCredit,
      endingBalance: computeDisplayBalance(acc, mutationDebit, mutationCredit),
    };
  });
}

/**
 * Creates or updates a Chart of Accounts entry transactionally with RBAC enforcement and audit logging.
 */
export async function upsertAccount(
  input: UpsertAccountInput,
  actor: SessionContext,
  ipAddress?: string | null,
  options?: { mode?: "create" | "update" }
): Promise<AccountDTO> {
  const parsed = parseOrThrowValidation(upsertAccountSchema, input);
  const normalBalance = resolveDefaultNormalBalance(
    parsed.code,
    parsed.normalBalance
  );

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.code, parsed.code))
      .limit(1);

    if (options?.mode === "create" && existing) {
      throw new ApiError(
        409,
        "ACCOUNT_EXISTS",
        `Kode akun ${parsed.code} sudah terdaftar.`
      );
    }
    if (options?.mode === "update" && !existing) {
      throw new ApiError(
        404,
        "ACCOUNT_NOT_FOUND",
        `Kode akun ${parsed.code} tidak ditemukan.`
      );
    }

    if (existing) {
      if (!hasPermission(actor, "accounts.update")) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Akses ditolak: Anda tidak memiliki izin 'accounts.update'."
        );
      }

      const beforeDto = mapAccountRow(existing);
      await assertCanMarkAsHeader(
        tx,
        parsed.code,
        beforeDto.isHeader,
        parsed.isHeader,
        parsed.name
      );

      const [updated] = await tx
        .update(accounts)
        .set({
          name: parsed.name,
          position: parsed.position,
          category: parsed.category,
          isHeader: parsed.isHeader,
          normalBalance,
          openingDebit: formatNumericColumn(parsed.openingDebit),
          openingCredit: formatNumericColumn(parsed.openingCredit),
        })
        .where(eq(accounts.code, parsed.code))
        .returning();

      const dto = mapAccountRow(updated);
      await recordAuditLog(tx, {
        action: "UPDATE_ACCOUNT",
        entityType: "ACCOUNT",
        entityId: dto.code,
        actor: actor.user,
        details: {
          before: beforeDto,
          after: dto,
        },
        ipAddress,
      });
      return dto;
    }

    if (!hasPermission(actor, "accounts.create")) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Akses ditolak: Anda tidak memiliki izin 'accounts.create'."
      );
    }

    const [created] = await tx
      .insert(accounts)
      .values({
        code: parsed.code,
        name: parsed.name,
        position: parsed.position,
        category: parsed.category,
        isHeader: parsed.isHeader,
        normalBalance,
        openingDebit: formatNumericColumn(parsed.openingDebit),
        openingCredit: formatNumericColumn(parsed.openingCredit),
      })
      .returning();

    const dto = mapAccountRow(created);
    await recordAuditLog(tx, {
      action: "CREATE_ACCOUNT",
      entityType: "ACCOUNT",
      entityId: dto.code,
      actor: actor.user,
      details: { account: dto },
      ipAddress,
    });
    return dto;
  });
}

/**
 * Partially updates an existing Chart of Accounts entry by code with `accounts.update` permission and audit logging.
 */
export async function updateAccountByCode(
  code: string,
  input: UpdateAccountInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<AccountDTO> {
  if (!hasPermission(actor, "accounts.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'accounts.update'."
    );
  }

  const cleanCode = code.trim();
  if (!cleanCode) {
    throw new ApiError(400, "INVALID_ACCOUNT_CODE", "Kode akun wajib diisi.");
  }

  const parsed = parseOrThrowValidation(updateAccountSchema, input);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.code, cleanCode))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "ACCOUNT_NOT_FOUND",
        `Kode akun ${cleanCode} tidak ditemukan.`
      );
    }

    const beforeDto = mapAccountRow(existing);
    const nextName = parsed.name ?? beforeDto.name;
    const nextPosition = parsed.position ?? beforeDto.position;
    const nextCategory = parsed.category ?? beforeDto.category;
    const nextIsHeader = parsed.isHeader ?? beforeDto.isHeader;
    const nextNormalBalance = parsed.normalBalance ?? beforeDto.normalBalance;
    const nextOpeningDebit = parsed.openingDebit ?? beforeDto.openingDebit;
    const nextOpeningCredit = parsed.openingCredit ?? beforeDto.openingCredit;

    await assertCanMarkAsHeader(
      tx,
      cleanCode,
      beforeDto.isHeader,
      nextIsHeader,
      nextName
    );

    const [updated] = await tx
      .update(accounts)
      .set({
        name: nextName,
        position: nextPosition === "LR" ? "LABA RUGI" : nextPosition,
        category: nextCategory,
        isHeader: nextIsHeader,
        normalBalance: nextNormalBalance,
        openingDebit: formatNumericColumn(nextOpeningDebit),
        openingCredit: formatNumericColumn(nextOpeningCredit),
      })
      .where(eq(accounts.code, cleanCode))
      .returning();

    const afterDto = mapAccountRow(updated);
    await recordAuditLog(tx, {
      action: "UPDATE_ACCOUNT",
      entityType: "ACCOUNT",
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
 * Deletes an unused Chart of Accounts entry after verifying no journals, approvals, petty cash, or debt codes reference it.
 */
export async function deleteAccount(
  code: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<void> {
  if (!hasPermission(actor, "accounts.delete")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'accounts.delete'."
    );
  }

  const cleanCode = code.trim();
  if (!cleanCode) {
    throw new ApiError(400, "INVALID_ACCOUNT_CODE", "Kode akun wajib diisi.");
  }

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.code, cleanCode))
      .limit(1);

    if (!existing) {
      throw new ApiError(
        404,
        "ACCOUNT_NOT_FOUND",
        `Kode akun ${cleanCode} tidak ditemukan.`
      );
    }

    const [journalRef] = await tx
      .select({ id: journalTransactions.id })
      .from(journalTransactions)
      .where(
        or(
          eq(journalTransactions.debitAccount, cleanCode),
          eq(journalTransactions.creditAccount, cleanCode)
        )
      )
      .limit(1);

    const [approvalRef] = await tx
      .select({ id: approvals.id })
      .from(approvals)
      .where(
        or(
          eq(approvals.debitAccount, cleanCode),
          eq(approvals.creditAccount, cleanCode)
        )
      )
      .limit(1);

    const [pettyRef] = await tx
      .select({ id: pettyCashExpenses.id })
      .from(pettyCashExpenses)
      .where(eq(pettyCashExpenses.expenseAccount, cleanCode))
      .limit(1);

    const [debtRef] = await tx
      .select({ code: debtCodes.code })
      .from(debtCodes)
      .where(eq(debtCodes.accountCode, cleanCode))
      .limit(1);

    if (journalRef || approvalRef || pettyRef || debtRef) {
      const reasons: string[] = [];
      if (journalRef) reasons.push("Jurnal Umum");
      if (approvalRef) reasons.push("Pengajuan Dana");
      if (pettyRef) reasons.push("Kas Kecil");
      if (debtRef) reasons.push("Kode Hutang/Piutang");
      throw new ApiError(
        409,
        "ACCOUNT_IN_USE",
        `Akun ${cleanCode} (${existing.name}) tidak dapat dihapus karena masih digunakan di ${reasons.join(", ")}.`
      );
    }

    await tx.delete(accounts).where(eq(accounts.code, cleanCode));

    await recordAuditLog(tx, {
      action: "DELETE_ACCOUNT",
      entityType: "ACCOUNT",
      entityId: cleanCode,
      actor: actor.user,
      details: {
        deletedAccount: mapAccountRow(existing),
      },
      ipAddress,
    });
  });
}
