import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  account as accountTable,
  roles as rolesTable,
  session as sessionTable,
  user as userTable,
  userRoles,
} from "@/db/schema";
import {
  INTERNAL_EMAIL_SUFFIX,
  isDeveloperUserRecord,
  maskInternalEmail,
} from "@/lib/auth";
import { hashScryptPassword, verifyAnyPassword } from "@/lib/password";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { recordAuditLog } from "@/services/admin/audit-service";

export interface UserDTO {
  id: string;
  username: string;
  displayUsername: string;
  name: string;
  email: string;
  emailVerified: boolean;
  title: string | null;
  phone: string | null;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  active: boolean;
  isSystemDeveloper: boolean;
  roleCodes: string[];
  createdAt: string;
  updatedAt: string;
}

const emailInputSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
  z
    .union([
      z.literal(""),
      z
        .string()
        .email("Format alamat email tidak valid.")
        .refine(
          (val) => !val.endsWith(INTERNAL_EMAIL_SUFFIX),
          "Domain @local.internal dicadangkan untuk sistem internal."
        ),
    ])
    .optional()
    .nullable()
);

const roleCodeListSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .transform((v) => v.toUpperCase())
  )
  .transform((arr) => Array.from(new Set(arr)));

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .refine(
      (v) => /^[a-z0-9._-]{3,50}$/.test(v),
      "Username harus 3-50 karakter (huruf kecil, angka, titik, underscore, atau strip)."
    ),
  name: z
    .string()
    .trim()
    .min(1, "Nama lengkap wajib diisi.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  email: emailInputSchema,
  password: z
    .string()
    .min(6, "Password minimal 6 karakter.")
    .max(128, "Password maksimal 128 karakter."),
  roleCodes: roleCodeListSchema.default([]),
  title: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  bankName: z.string().trim().max(120).optional().nullable(),
  accountNumber: z.string().trim().max(60).optional().nullable(),
  accountHolder: z.string().trim().max(120).optional().nullable(),
  emailVerified: z.boolean().optional().default(false),
  active: z.boolean().optional().default(true),
});

export const updateUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama lengkap wajib diisi.")
    .max(120, "Nama lengkap maksimal 120 karakter.")
    .optional(),
  email: emailInputSchema,
  password: z
    .union([
      z.literal(""),
      z
        .string()
        .min(6, "Password baru minimal 6 karakter.")
        .max(128, "Password baru maksimal 128 karakter."),
    ])
    .optional(),
  roleCodes: roleCodeListSchema.optional(),
  title: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  bankName: z.string().trim().max(120).optional().nullable(),
  accountNumber: z.string().trim().max(60).optional().nullable(),
  accountHolder: z.string().trim().max(120).optional().nullable(),
  emailVerified: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const updateOwnProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama lengkap wajib diisi.")
      .max(120, "Nama lengkap maksimal 120 karakter.")
      .optional(),
    email: emailInputSchema,
    phone: z.string().trim().max(40).optional().nullable(),
    title: z.string().trim().max(120).optional().nullable(),
    bankName: z.string().trim().max(120).optional().nullable(),
    accountNumber: z.string().trim().max(60).optional().nullable(),
    accountHolder: z.string().trim().max(120).optional().nullable(),
    currentPassword: z.string().optional(),
    newPassword: z
      .union([
        z.literal(""),
        z
          .string()
          .min(6, "Password baru minimal 6 karakter.")
          .max(128, "Password baru maksimal 128 karakter."),
      ])
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword && data.newPassword.length > 0 && !data.currentPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["currentPassword"],
        message: "Password saat ini wajib diisi untuk mengganti password.",
      });
    }
  });

export type CreateUserInput = z.input<typeof createUserSchema>;
export type UpdateUserInput = z.input<typeof updateUserSchema>;
export type UpdateOwnProfileInput = z.input<typeof updateOwnProfileSchema>;

function assertManageUsersPermission(actor: SessionContext): void {
  if (!hasPermission(actor, "users.manage")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'users.manage'."
    );
  }
}

export function actorIsDeveloper(actor: SessionContext): boolean {
  return (
    actor.user.isSystemDeveloper === true ||
    actor.roleCodes.includes("DEVELOPER") ||
    actor.user.username.toLowerCase() === "developer"
  );
}

function toUserDTO(
  row: typeof userTable.$inferSelect,
  roleCodes: string[]
): UserDTO {
  const username = row.username ?? "";
  return {
    id: row.id,
    username,
    displayUsername: row.displayUsername ?? username,
    name: row.name,
    email: maskInternalEmail(row.email),
    emailVerified: Boolean(row.emailVerified),
    title: row.title ?? null,
    phone: row.phone ?? null,
    bankName: row.bankName ?? null,
    accountNumber: row.accountNumber ?? null,
    accountHolder: row.accountHolder ?? null,
    active: row.active,
    isSystemDeveloper: row.isSystemDeveloper,
    roleCodes: [...roleCodes].sort(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function hydrateUserById(userId: string): Promise<UserDTO | null> {
  const [row] = await db
    .select()
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);

  if (!row) {
    return null;
  }

  const assigned = await db
    .select({ code: rolesTable.code })
    .from(userRoles)
    .innerJoin(rolesTable, eq(userRoles.roleId, rolesTable.id))
    .where(eq(userRoles.userId, row.id));

  return toUserDTO(
    row,
    assigned.map((r) => r.code)
  );
}

async function resolveRoleIdsByCode(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  roleCodes: string[]
): Promise<string[]> {
  if (roleCodes.length === 0) {
    return [];
  }

  const rows = await tx
    .select({ id: rolesTable.id, code: rolesTable.code })
    .from(rolesTable)
    .where(inArray(rolesTable.code, roleCodes));

  const idByCode = new Map(rows.map((r) => [r.code, r.id]));
  const missing = roleCodes.filter((code) => !idByCode.has(code));
  if (missing.length > 0) {
    throw new ApiError(
      400,
      "INVALID_ROLE",
      `Kode role tidak ditemukan: ${missing.join(", ")}`
    );
  }

  return roleCodes.map((code) => idByCode.get(code)!);
}

async function countOtherActiveSuperadmins(
  excludedUserId: string
): Promise<number> {
  const rows = await db
    .select({
      userId: userTable.id,
      roleCode: rolesTable.code,
    })
    .from(userTable)
    .innerJoin(userRoles, eq(userRoles.userId, userTable.id))
    .innerJoin(rolesTable, eq(userRoles.roleId, rolesTable.id))
    .where(
      and(
        eq(userTable.active, true),
        ne(userTable.id, excludedUserId),
        inArray(rolesTable.code, ["SUPERADMIN", "DEVELOPER"])
      )
    );

  return new Set(rows.map((r) => r.userId)).size;
}

/**
 * Lists Better Auth users with their assigned RBAC roles and masked internal emails.
 * Excludes system developer accounts unless `includeSystemDeveloper` is explicitly true.
 */
export async function listUsers(options?: {
  includeSystemDeveloper?: boolean;
}): Promise<UserDTO[]> {
  const includeSystemDeveloper = options?.includeSystemDeveloper === true;
  const allUsers = includeSystemDeveloper
    ? await db
        .select()
        .from(userTable)
        .orderBy(asc(userTable.createdAt), asc(userTable.username))
    : await db
        .select()
        .from(userTable)
        .where(eq(userTable.isSystemDeveloper, false))
        .orderBy(asc(userTable.createdAt), asc(userTable.username));

  const assignedRows = await db
    .select({
      userId: userRoles.userId,
      roleCode: rolesTable.code,
    })
    .from(userRoles)
    .innerJoin(rolesTable, eq(userRoles.roleId, rolesTable.id));

  const rolesByUser = new Map<string, string[]>();
  for (const row of assignedRows) {
    const list = rolesByUser.get(row.userId) ?? [];
    list.push(row.roleCode);
    rolesByUser.set(row.userId, list);
  }

  return allUsers.map((u) => toUserDTO(u, rolesByUser.get(u.id) ?? []));
}

/**
 * Creates a new Better Auth user, scrypt$ credential account, and RBAC user_roles atomically.
 */
export async function createUser(
  input: CreateUserInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<UserDTO> {
  assertManageUsersPermission(actor);
  const parsed = createUserSchema.parse(input);

  if (parsed.username === "developer") {
    throw new ApiError(
      403,
      "PROTECTED_DEVELOPER",
      "Username 'developer' dicadangkan untuk akun sistem."
    );
  }

  if (parsed.roleCodes.includes("DEVELOPER") && !actorIsDeveloper(actor)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Hanya akun Developer sistem yang dapat memberikan role DEVELOPER."
    );
  }

  if (parsed.roleCodes.includes("SUPERADMIN") && !actor.isSuperOrDev) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Hanya Superadmin atau Developer yang dapat memberikan role SUPERADMIN."
    );
  }

  const [existingUsername] = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.username, parsed.username))
    .limit(1);

  if (existingUsername) {
    throw new ApiError(
      409,
      "CONFLICT",
      `Username '${parsed.username}' sudah terdaftar.`
    );
  }

  const cleanEmail = (parsed.email ?? "").trim().toLowerCase();
  const resolvedEmail = cleanEmail
    ? cleanEmail
    : `${parsed.username}${INTERNAL_EMAIL_SUFFIX}`;
  const resolvedEmailVerified = cleanEmail ? Boolean(parsed.emailVerified) : false;

  const [existingEmail] = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, resolvedEmail))
    .limit(1);

  if (existingEmail) {
    throw new ApiError(
      409,
      "CONFLICT",
      `Email '${resolvedEmail}' sudah digunakan oleh pengguna lain.`
    );
  }

  const userId = `USR-${randomUUID().slice(0, 8).toUpperCase()}`;
  const passwordHash = hashScryptPassword(parsed.password);

  await db.transaction(async (tx) => {
    const roleIds = await resolveRoleIdsByCode(tx, parsed.roleCodes);

    await tx.insert(userTable).values({
      id: userId,
      name: parsed.name,
      email: resolvedEmail,
      emailVerified: resolvedEmailVerified,
      username: parsed.username,
      displayUsername: parsed.username,
      title: parsed.title || null,
      phone: parsed.phone || null,
      bankName: parsed.bankName || null,
      accountNumber: parsed.accountNumber || null,
      accountHolder: parsed.accountHolder || null,
      active: parsed.active,
      isSystemDeveloper: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await tx.insert(accountTable).values({
      id: `acc-${userId}`,
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    if (roleIds.length > 0) {
      await tx.insert(userRoles).values(
        roleIds.map((roleId) => ({
          userId,
          roleId,
        }))
      );
    }

    await recordAuditLog(tx, {
      action: "CREATE_USER",
      entityType: "USER",
      entityId: userId,
      actor: actor.user,
      details: {
        message: `Membuat akun user @${parsed.username} (${parsed.name}).`,
        username: parsed.username,
        name: parsed.name,
        roleCodes: parsed.roleCodes,
        active: parsed.active,
        hasExternalEmail: Boolean(cleanEmail),
      },
      ipAddress,
    });
  });

  const created = await hydrateUserById(userId);
  if (!created) {
    throw new ApiError(500, "INTERNAL_ERROR", "Gagal memuat user yang baru dibuat.");
  }
  return created;
}

/**
 * Updates an existing user's profile, roles, active status, or password while enforcing developer & lockout guards.
 */
export async function updateUser(
  userId: string,
  input: UpdateUserInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<UserDTO> {
  assertManageUsersPermission(actor);
  const parsed = updateUserSchema.parse(input);

  const [target] = await db
    .select()
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);

  if (!target) {
    throw new ApiError(404, "NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const currentRoleRows = await db
    .select({ code: rolesTable.code })
    .from(userRoles)
    .innerJoin(rolesTable, eq(userRoles.roleId, rolesTable.id))
    .where(eq(userRoles.userId, target.id));
  const currentRoleCodes = currentRoleRows.map((r) => r.code);

  // Protected developer account guard (cannot deactivate, strip DEVELOPER/SUPERADMIN, or allow non-developer edits)
  if (isDeveloperUserRecord(target)) {
    if (parsed.active === false) {
      throw new ApiError(
        403,
        "PROTECTED_DEVELOPER",
        "Akun developer sistem tidak dapat dinonaktifkan."
      );
    }
    if (
      parsed.roleCodes !== undefined &&
      (!parsed.roleCodes.includes("DEVELOPER") ||
        !parsed.roleCodes.includes("SUPERADMIN"))
    ) {
      throw new ApiError(
        403,
        "PROTECTED_DEVELOPER",
        "Role DEVELOPER dan SUPERADMIN tidak dapat dicabut dari akun developer sistem."
      );
    }
    if (!actorIsDeveloper(actor)) {
      throw new ApiError(
        403,
        "PROTECTED_DEVELOPER",
        "Hanya akun developer sistem yang dapat mengubah detail profil developer."
      );
    }
  }

  if (
    (currentRoleCodes.includes("SUPERADMIN") ||
      currentRoleCodes.includes("DEVELOPER")) &&
    !actor.isSuperOrDev
  ) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Hanya Superadmin atau Developer yang dapat mengubah akun Superadmin/Developer."
    );
  }

  if (
    parsed.roleCodes !== undefined &&
    parsed.roleCodes.includes("DEVELOPER") &&
    !currentRoleCodes.includes("DEVELOPER") &&
    !actorIsDeveloper(actor)
  ) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Hanya akun Developer sistem yang dapat memberikan role DEVELOPER."
    );
  }

  if (
    parsed.roleCodes !== undefined &&
    parsed.roleCodes.includes("SUPERADMIN") &&
    !currentRoleCodes.includes("SUPERADMIN") &&
    !actor.isSuperOrDev
  ) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Hanya Superadmin atau Developer yang dapat memberikan role SUPERADMIN."
    );
  }

  if (target.id === actor.user.id && parsed.active === false) {
    throw new ApiError(
      400,
      "SELF_DEACTIVATE",
      "Anda tidak dapat menonaktifkan akun Anda sendiri."
    );
  }

  if (
    target.id === actor.user.id &&
    parsed.roleCodes !== undefined &&
    actor.isSuperOrDev &&
    !parsed.roleCodes.includes("SUPERADMIN") &&
    !parsed.roleCodes.includes("DEVELOPER")
  ) {
    throw new ApiError(
      400,
      "SELF_DEMOTE",
      "Anda tidak dapat mencabut role Superadmin/Developer dari akun Anda sendiri."
    );
  }

  const wasPrivileged =
    currentRoleCodes.includes("SUPERADMIN") ||
    currentRoleCodes.includes("DEVELOPER");
  const nextActive = parsed.active ?? target.active;
  const nextRoles = parsed.roleCodes ?? currentRoleCodes;
  const willStayPrivileged =
    nextActive &&
    (nextRoles.includes("SUPERADMIN") || nextRoles.includes("DEVELOPER"));

  if (wasPrivileged && !willStayPrivileged) {
    const remaining = await countOtherActiveSuperadmins(target.id);
    if (remaining === 0) {
      throw new ApiError(
        400,
        "LAST_SUPERADMIN",
        "Minimal harus ada satu Superadmin aktif dalam sistem."
      );
    }
  }

  const targetUsername = target.username ?? target.id;
  let nextEmail = target.email;
  let nextEmailVerified = target.emailVerified;

  if (parsed.email !== undefined) {
    const cleanEmail = (parsed.email ?? "").trim().toLowerCase();
    if (!cleanEmail) {
      if (isDeveloperUserRecord(target)) {
        throw new ApiError(
          400,
          "INVALID_EMAIL",
          "Akun developer wajib mempertahankan email pemulihan eksternal."
        );
      }
      nextEmail = `${targetUsername}${INTERNAL_EMAIL_SUFFIX}`;
      nextEmailVerified = false;
    } else {
      const [conflictEmail] = await db
        .select({ id: userTable.id })
        .from(userTable)
        .where(
          and(eq(userTable.email, cleanEmail), ne(userTable.id, target.id))
        )
        .limit(1);
      if (conflictEmail) {
        throw new ApiError(
          409,
          "CONFLICT",
          `Email '${cleanEmail}' sudah digunakan oleh pengguna lain.`
        );
      }
      const emailChanged = cleanEmail !== target.email.trim().toLowerCase();
      nextEmail = cleanEmail;
      nextEmailVerified =
        parsed.emailVerified !== undefined
          ? parsed.emailVerified
          : emailChanged
            ? false
            : target.emailVerified;
    }
  } else if (
    parsed.emailVerified !== undefined &&
    !target.email.toLowerCase().endsWith(INTERNAL_EMAIL_SUFFIX)
  ) {
    nextEmailVerified = parsed.emailVerified;
  }

  const hasNewPassword = Boolean(parsed.password && parsed.password.length > 0);
  const newPasswordHash = hasNewPassword
    ? hashScryptPassword(parsed.password!)
    : null;

  await db.transaction(async (tx) => {
    const roleIds =
      parsed.roleCodes !== undefined
        ? await resolveRoleIdsByCode(tx, parsed.roleCodes)
        : null;

    await tx
      .update(userTable)
      .set({
        name: parsed.name ?? target.name,
        email: nextEmail,
        emailVerified: nextEmailVerified,
        title: parsed.title !== undefined ? parsed.title || null : target.title,
        phone: parsed.phone !== undefined ? parsed.phone || null : target.phone,
        bankName:
          parsed.bankName !== undefined
            ? parsed.bankName || null
            : target.bankName,
        accountNumber:
          parsed.accountNumber !== undefined
            ? parsed.accountNumber || null
            : target.accountNumber,
        accountHolder:
          parsed.accountHolder !== undefined
            ? parsed.accountHolder || null
            : target.accountHolder,
        active: nextActive,
        updatedAt: new Date(),
      })
      .where(eq(userTable.id, target.id));

    if (newPasswordHash) {
      const [existingCred] = await tx
        .select({ id: accountTable.id })
        .from(accountTable)
        .where(
          and(
            eq(accountTable.userId, target.id),
            eq(accountTable.providerId, "credential")
          )
        )
        .limit(1);

      if (existingCred) {
        await tx
          .update(accountTable)
          .set({ password: newPasswordHash, updatedAt: new Date() })
          .where(eq(accountTable.id, existingCred.id));
      } else {
        await tx.insert(accountTable).values({
          id: `acc-${target.id}`,
          accountId: target.id,
          providerId: "credential",
          userId: target.id,
          password: newPasswordHash,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
      await tx.delete(sessionTable).where(eq(sessionTable.userId, target.id));
    }

    if (parsed.active === false) {
      await tx.delete(sessionTable).where(eq(sessionTable.userId, target.id));
    }

    if (roleIds !== null) {
      await tx.delete(userRoles).where(eq(userRoles.userId, target.id));
      if (roleIds.length > 0) {
        await tx.insert(userRoles).values(
          roleIds.map((roleId) => ({
            userId: target.id,
            roleId,
          }))
        );
      }
    }

    await recordAuditLog(tx, {
      action:
        parsed.active === false
          ? "DEACTIVATE_USER"
          : parsed.active === true && !target.active
            ? "ACTIVATE_USER"
            : "UPDATE_USER",
      entityType: "USER",
      entityId: target.id,
      actor: actor.user,
      details: {
        message: `Memperbarui akun user @${targetUsername} (${parsed.name ?? target.name}).`,
        username: targetUsername,
        beforeActive: target.active,
        afterActive: nextActive,
        beforeRoles: currentRoleCodes,
        afterRoles: nextRoles,
        passwordChanged: hasNewPassword,
      },
      ipAddress,
    });
  });

  const updated = await hydrateUserById(target.id);
  if (!updated) {
    throw new ApiError(404, "NOT_FOUND", "Pengguna tidak ditemukan.");
  }
  return updated;
}

/**
 * Deletes a user account permanently while protecting the system developer account and self-deletion.
 */
export async function deleteUser(
  userId: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{ ok: true; deletedId: string }> {
  assertManageUsersPermission(actor);

  const [target] = await db
    .select()
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);

  if (!target) {
    throw new ApiError(404, "NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  if (isDeveloperUserRecord(target)) {
    throw new ApiError(
      403,
      "PROTECTED_DEVELOPER",
      "Akun developer sistem tidak dapat dihapus."
    );
  }

  if (target.id === actor.user.id) {
    throw new ApiError(
      400,
      "SELF_DELETE",
      "Anda tidak dapat menghapus akun Anda sendiri."
    );
  }

  const targetRoles = await db
    .select({ code: rolesTable.code })
    .from(userRoles)
    .innerJoin(rolesTable, eq(userRoles.roleId, rolesTable.id))
    .where(eq(userRoles.userId, target.id));
  const targetRoleCodes = targetRoles.map((r) => r.code);

  if (
    (targetRoleCodes.includes("SUPERADMIN") ||
      targetRoleCodes.includes("DEVELOPER")) &&
    !actor.isSuperOrDev
  ) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Hanya Superadmin atau Developer yang dapat menghapus akun Superadmin/Developer."
    );
  }

  if (
    targetRoleCodes.includes("SUPERADMIN") ||
    targetRoleCodes.includes("DEVELOPER")
  ) {
    const remaining = await countOtherActiveSuperadmins(target.id);
    if (remaining === 0) {
      throw new ApiError(
        400,
        "LAST_SUPERADMIN",
        "Tidak dapat menghapus Superadmin aktif terakhir."
      );
    }
  }

  await db.transaction(async (tx) => {
    await tx.delete(userTable).where(eq(userTable.id, target.id));

    await recordAuditLog(tx, {
      action: "DELETE_USER",
      entityType: "USER",
      entityId: target.id,
      actor: actor.user,
      details: {
        message: `Menghapus akun user @${target.username ?? target.id} (${target.name}).`,
        username: target.username ?? target.id,
        name: target.name,
        roles: targetRoleCodes,
      },
      ipAddress,
    });
  });

  return { ok: true, deletedId: target.id };
}

/**
 * Updates the signed-in user's own profile (name, contact, bank details, and password) without touching roles.
 */
export async function updateOwnProfile(
  input: UpdateOwnProfileInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<UserDTO> {
  const parsed = updateOwnProfileSchema.parse(input);

  const [target] = await db
    .select()
    .from(userTable)
    .where(eq(userTable.id, actor.user.id))
    .limit(1);

  if (!target || !target.active) {
    throw new ApiError(401, "UNAUTHORIZED", "Akun tidak ditemukan atau tidak aktif.");
  }

  const hasNewPassword = Boolean(
    parsed.newPassword && parsed.newPassword.length > 0
  );
  if (hasNewPassword) {
    const [credAccount] = await db
      .select({ id: accountTable.id, password: accountTable.password })
      .from(accountTable)
      .where(
        and(
          eq(accountTable.userId, target.id),
          eq(accountTable.providerId, "credential")
        )
      )
      .limit(1);

    const isCurrentValid = await verifyAnyPassword(
      parsed.currentPassword ?? "",
      credAccount?.password
    );
    if (!isCurrentValid) {
      throw new ApiError(
        400,
        "INVALID_PASSWORD",
        "Password saat ini tidak sesuai."
      );
    }
  }

  const targetUsername = target.username ?? target.id;
  let nextEmail = target.email;
  let nextEmailVerified = target.emailVerified;

  if (parsed.email !== undefined) {
    const cleanEmail = (parsed.email ?? "").trim().toLowerCase();
    if (!cleanEmail) {
      if (isDeveloperUserRecord(target)) {
        throw new ApiError(
          400,
          "INVALID_EMAIL",
          "Akun developer wajib mempertahankan email pemulihan eksternal."
        );
      }
      nextEmail = `${targetUsername}${INTERNAL_EMAIL_SUFFIX}`;
      nextEmailVerified = false;
    } else if (cleanEmail !== target.email.trim().toLowerCase()) {
      const [conflictEmail] = await db
        .select({ id: userTable.id })
        .from(userTable)
        .where(
          and(eq(userTable.email, cleanEmail), ne(userTable.id, target.id))
        )
        .limit(1);

      if (conflictEmail) {
        throw new ApiError(
          409,
          "CONFLICT",
          `Email '${cleanEmail}' sudah digunakan oleh pengguna lain.`
        );
      }
      nextEmail = cleanEmail;
      nextEmailVerified = false;
    }
  }

  const newPasswordHash = hasNewPassword
    ? hashScryptPassword(parsed.newPassword!)
    : null;

  await db.transaction(async (tx) => {
    await tx
      .update(userTable)
      .set({
        name: parsed.name ?? target.name,
        email: nextEmail,
        emailVerified: nextEmailVerified,
        phone: parsed.phone !== undefined ? parsed.phone || null : target.phone,
        title: parsed.title !== undefined ? parsed.title || null : target.title,
        bankName:
          parsed.bankName !== undefined
            ? parsed.bankName || null
            : target.bankName,
        accountNumber:
          parsed.accountNumber !== undefined
            ? parsed.accountNumber || null
            : target.accountNumber,
        accountHolder:
          parsed.accountHolder !== undefined
            ? parsed.accountHolder || null
            : target.accountHolder,
        updatedAt: new Date(),
      })
      .where(eq(userTable.id, target.id));

    if (newPasswordHash) {
      const [credAccount] = await tx
        .select({ id: accountTable.id })
        .from(accountTable)
        .where(
          and(
            eq(accountTable.userId, target.id),
            eq(accountTable.providerId, "credential")
          )
        )
        .limit(1);

      if (credAccount) {
        await tx
          .update(accountTable)
          .set({ password: newPasswordHash, updatedAt: new Date() })
          .where(eq(accountTable.id, credAccount.id));
      } else {
        await tx.insert(accountTable).values({
          id: `acc-${target.id}`,
          accountId: target.id,
          providerId: "credential",
          userId: target.id,
          password: newPasswordHash,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
    }

    await recordAuditLog(tx, {
      action: "UPDATE_OWN_PROFILE",
      entityType: "USER",
      entityId: target.id,
      actor: { username: targetUsername, name: parsed.name ?? target.name },
      details: {
        message: `Pengguna @${targetUsername} memperbarui profil pribadi.`,
        passwordChanged: hasNewPassword,
      },
      ipAddress,
    });
  });

  const updated = await hydrateUserById(target.id);
  if (!updated) {
    throw new ApiError(404, "NOT_FOUND", "Pengguna tidak ditemukan.");
  }
  return updated;
}
