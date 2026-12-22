import { asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  permissions as permissionsTable,
  rolePermissions,
  roles as rolesTable,
  userRoles,
} from "@/db/schema";
import {
  PERMISSIONS_CATALOG,
  SENSITIVE_PERMISSION_CODES,
  SYSTEM_ROLE_PRESETS,
} from "@/lib/permissions-catalog";
import { ApiError } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { recordAuditLog } from "@/services/admin/audit-service";

export const DEFAULT_CUSTOM_ROLE_BADGE =
  "bg-slate-100 text-slate-800 border-slate-200";

const IMMUTABLE_SYSTEM_ROLE_CODES = new Set(["SUPERADMIN", "DEVELOPER"]);
const CATALOG_ORDER = new Map(
  PERMISSIONS_CATALOG.map((item, idx) => [item.code, idx])
);
const SYSTEM_ROLE_ORDER = new Map(
  SYSTEM_ROLE_PRESETS.map((preset, idx) => [preset.code, idx])
);

export interface PermissionDTO {
  id: string;
  code: string;
  module: string;
  label: string;
  description: string;
  isSensitive: boolean;
}

export interface RoleWithPermissionsDTO {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isLocked: boolean;
  badgeColor: string;
  permissions: string[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export const createRoleSchema = z.object({
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/[\s-]+/g, "_"))
    .refine(
      (v) => /^[A-Z][A-Z0-9_]{1,49}$/.test(v),
      "Kode role harus 2-50 karakter, diawali huruf kapital, dan hanya berisi A-Z, 0-9, atau underscore."
    ),
  name: z
    .string()
    .trim()
    .min(2, "Nama role minimal 2 karakter.")
    .max(100, "Nama role maksimal 100 karakter."),
  description: z.string().trim().max(500).optional().nullable(),
  badgeColor: z.string().trim().max(120).optional().nullable(),
  permissionCodes: z.array(z.string().trim().min(1)).default([]),
});

export const updateRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama role minimal 2 karakter.")
    .max(100, "Nama role maksimal 100 karakter.")
    .optional(),
  description: z.string().trim().max(500).optional().nullable(),
  badgeColor: z.string().trim().max(120).optional().nullable(),
  permissionCodes: z.array(z.string().trim().min(1)).optional(),
});

export type CreateRoleInput = z.input<typeof createRoleSchema>;
export type UpdateRoleInput = z.input<typeof updateRoleSchema>;

function assertSuperOrDevActor(actor: SessionContext): void {
  if (!actor.isSuperOrDev) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: hanya Superadmin atau Developer yang dapat mengelola role dan permission."
    );
  }
}

function isLockedRoleCode(code: string): boolean {
  return IMMUTABLE_SYSTEM_ROLE_CODES.has(code.trim().toUpperCase());
}

/**
 * Lists all seeded RBAC permissions sorted in catalog workflow order.
 */
export async function listPermissions(): Promise<PermissionDTO[]> {
  const rows = await db
    .select({
      id: permissionsTable.id,
      code: permissionsTable.code,
      module: permissionsTable.module,
      label: permissionsTable.label,
      description: permissionsTable.description,
      isSensitive: permissionsTable.isSensitive,
    })
    .from(permissionsTable)
    .orderBy(asc(permissionsTable.module), asc(permissionsTable.code));

  return rows.sort((a, b) => {
    const idxA = CATALOG_ORDER.get(a.code) ?? Number.MAX_SAFE_INTEGER;
    const idxB = CATALOG_ORDER.get(b.code) ?? Number.MAX_SAFE_INTEGER;
    if (idxA !== idxB) return idxA - idxB;
    return a.code.localeCompare(b.code);
  });
}

async function hydrateRoleById(
  roleId: string
): Promise<RoleWithPermissionsDTO | null> {
  const [role] = await db
    .select()
    .from(rolesTable)
    .where(eq(rolesTable.id, roleId))
    .limit(1);

  if (!role) {
    return null;
  }

  const rpRows = await db
    .select({ code: permissionsTable.code })
    .from(rolePermissions)
    .innerJoin(
      permissionsTable,
      eq(rolePermissions.permissionId, permissionsTable.id)
    )
    .where(eq(rolePermissions.roleId, role.id));

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(userRoles)
    .where(eq(userRoles.roleId, role.id));

  const isLocked = isLockedRoleCode(role.code);
  const permSet = new Set(rpRows.map((r) => r.code));
  if (isLocked) {
    for (const item of PERMISSIONS_CATALOG) {
      permSet.add(item.code);
    }
  }

  return {
    id: role.id,
    code: role.code,
    name: role.name,
    description: role.description ?? null,
    isSystem: role.isSystem,
    isLocked,
    badgeColor: role.badgeColor || DEFAULT_CUSTOM_ROLE_BADGE,
    permissions: Array.from(permSet).sort(),
    userCount: countRow?.total ?? 0,
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
  };
}

/**
 * Lists all roles (system presets and custom roles) with their granted permission codes and assigned user counts.
 */
export async function listRolesWithPermissions(): Promise<
  RoleWithPermissionsDTO[]
> {
  const allRoles = await db
    .select()
    .from(rolesTable)
    .orderBy(asc(rolesTable.name));

  const rpRows = await db
    .select({
      roleId: rolePermissions.roleId,
      code: permissionsTable.code,
    })
    .from(rolePermissions)
    .innerJoin(
      permissionsTable,
      eq(rolePermissions.permissionId, permissionsTable.id)
    );

  const userCounts = await db
    .select({
      roleId: userRoles.roleId,
      total: sql<number>`count(*)::int`,
    })
    .from(userRoles)
    .groupBy(userRoles.roleId);

  const permsByRoleId = new Map<string, Set<string>>();
  for (const row of rpRows) {
    let set = permsByRoleId.get(row.roleId);
    if (!set) {
      set = new Set();
      permsByRoleId.set(row.roleId, set);
    }
    set.add(row.code);
  }

  const countByRoleId = new Map(userCounts.map((c) => [c.roleId, c.total]));

  const dtos = allRoles.map((role): RoleWithPermissionsDTO => {
    const isLocked = isLockedRoleCode(role.code);
    const permSet = new Set(permsByRoleId.get(role.id) ?? []);
    if (isLocked) {
      for (const item of PERMISSIONS_CATALOG) {
        permSet.add(item.code);
      }
    }

    return {
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description ?? null,
      isSystem: role.isSystem,
      isLocked,
      badgeColor: role.badgeColor || DEFAULT_CUSTOM_ROLE_BADGE,
      permissions: Array.from(permSet).sort(),
      userCount: countByRoleId.get(role.id) ?? 0,
      createdAt: role.createdAt.toISOString(),
      updatedAt: role.updatedAt.toISOString(),
    };
  });

  return dtos.sort((a, b) => {
    const sysA = SYSTEM_ROLE_ORDER.get(a.code) ?? Number.MAX_SAFE_INTEGER;
    const sysB = SYSTEM_ROLE_ORDER.get(b.code) ?? Number.MAX_SAFE_INTEGER;
    if (sysA !== sysB) return sysA - sysB;
    return a.name.localeCompare(b.name);
  });
}

async function resolvePermissionIds(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  permissionCodes: string[]
): Promise<{ uniqueCodes: string[]; permissionIds: string[] }> {
  const uniqueCodes = Array.from(new Set(permissionCodes));
  if (uniqueCodes.length === 0) {
    return { uniqueCodes: [], permissionIds: [] };
  }

  const rows = await tx
    .select({ id: permissionsTable.id, code: permissionsTable.code })
    .from(permissionsTable)
    .where(inArray(permissionsTable.code, uniqueCodes));

  const foundByCode = new Map(rows.map((r) => [r.code, r.id]));
  const missing = uniqueCodes.filter((code) => !foundByCode.has(code));
  if (missing.length > 0) {
    throw new ApiError(
      400,
      "INVALID_PERMISSION",
      `Kode permission tidak dikenali: ${missing.join(", ")}`
    );
  }

  return {
    uniqueCodes,
    permissionIds: uniqueCodes.map((code) => foundByCode.get(code)!),
  };
}

/**
 * Creates a new custom role with explicit permission grants (including optional delegated sensitive permissions).
 */
export async function createRole(
  input: CreateRoleInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<RoleWithPermissionsDTO> {
  assertSuperOrDevActor(actor);
  const parsed = createRoleSchema.parse(input);

  if (isLockedRoleCode(parsed.code)) {
    throw new ApiError(
      403,
      "RESERVED_ROLE_CODE",
      `Kode role '${parsed.code}' dicadangkan untuk sistem dan tidak dapat dibuat ulang.`
    );
  }

  const [existing] = await db
    .select({ id: rolesTable.id })
    .from(rolesTable)
    .where(eq(rolesTable.code, parsed.code))
    .limit(1);

  if (existing) {
    throw new ApiError(
      409,
      "CONFLICT",
      `Role dengan kode '${parsed.code}' sudah terdaftar.`
    );
  }

  const roleId = `role-${parsed.code.toLowerCase()}`;

  await db.transaction(async (tx) => {
    const { uniqueCodes, permissionIds } = await resolvePermissionIds(
      tx,
      parsed.permissionCodes
    );

    await tx.insert(rolesTable).values({
      id: roleId,
      code: parsed.code,
      name: parsed.name,
      description: parsed.description || null,
      isSystem: false,
      badgeColor: parsed.badgeColor || DEFAULT_CUSTOM_ROLE_BADGE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    if (permissionIds.length > 0) {
      await tx.insert(rolePermissions).values(
        permissionIds.map((permissionId) => ({
          roleId,
          permissionId,
        }))
      );
    }

    const sensitiveGranted = uniqueCodes.filter((code) =>
      SENSITIVE_PERMISSION_CODES.has(code)
    );

    await recordAuditLog(tx, {
      action: "CREATE_ROLE",
      entityType: "ROLE",
      entityId: roleId,
      actor: actor.user,
      details: {
        message: `Membuat role kustom ${parsed.code} (${parsed.name}) dengan ${uniqueCodes.length} izin.`,
        code: parsed.code,
        name: parsed.name,
        permissionCount: uniqueCodes.length,
        permissionCodes: uniqueCodes,
        sensitiveGranted,
      },
      ipAddress,
    });
  });

  const hydrated = await hydrateRoleById(roleId);
  if (!hydrated) {
    throw new ApiError(500, "INTERNAL_ERROR", "Gagal memuat role yang baru dibuat.");
  }
  return hydrated;
}

/**
 * Updates metadata and/or permission matrix for a non-SUPERADMIN/non-DEVELOPER role.
 */
export async function updateRole(
  roleId: string,
  input: UpdateRoleInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<RoleWithPermissionsDTO> {
  assertSuperOrDevActor(actor);
  const parsed = updateRoleSchema.parse(input);

  const existing = await hydrateRoleById(roleId);
  if (!existing) {
    throw new ApiError(404, "NOT_FOUND", "Role tidak ditemukan.");
  }

  if (isLockedRoleCode(existing.code)) {
    throw new ApiError(
      403,
      "IMMUTABLE_ROLE",
      `Role '${existing.code}' dikunci dengan akses penuh permanen untuk mencegah lockout sistem.`
    );
  }

  await db.transaction(async (tx) => {
    const roleUpdates: {
      name?: string;
      description?: string | null;
      badgeColor?: string;
      updatedAt: Date;
    } = {
      updatedAt: new Date(),
    };

    if (parsed.name !== undefined) {
      roleUpdates.name = parsed.name;
    }
    if (parsed.description !== undefined) {
      roleUpdates.description = parsed.description || null;
    }
    if (parsed.badgeColor !== undefined && parsed.badgeColor) {
      roleUpdates.badgeColor = parsed.badgeColor;
    }

    await tx
      .update(rolesTable)
      .set(roleUpdates)
      .where(eq(rolesTable.id, roleId));

    let afterPermissions = existing.permissions;
    if (parsed.permissionCodes !== undefined) {
      const { uniqueCodes, permissionIds } = await resolvePermissionIds(
        tx,
        parsed.permissionCodes
      );
      await tx
        .delete(rolePermissions)
        .where(eq(rolePermissions.roleId, roleId));

      if (permissionIds.length > 0) {
        await tx.insert(rolePermissions).values(
          permissionIds.map((permissionId) => ({
            roleId,
            permissionId,
          }))
        );
      }
      afterPermissions = uniqueCodes;
    }

    const sensitiveGranted = afterPermissions.filter((code) =>
      SENSITIVE_PERMISSION_CODES.has(code)
    );

    await recordAuditLog(tx, {
      action: "UPDATE_ROLE",
      entityType: "ROLE",
      entityId: roleId,
      actor: actor.user,
      details: {
        message: `Memperbarui role ${existing.code} (${parsed.name ?? existing.name}) dengan ${afterPermissions.length} izin.`,
        code: existing.code,
        beforePermissions: existing.permissions,
        afterPermissions,
        sensitiveGranted,
      },
      ipAddress,
    });
  });

  const hydrated = await hydrateRoleById(roleId);
  if (!hydrated) {
    throw new ApiError(404, "NOT_FOUND", "Role tidak ditemukan setelah diperbarui.");
  }
  return hydrated;
}

/**
 * Deletes a custom (non-system) role, cascading its role_permissions and user_roles links.
 */
export async function deleteRole(
  roleId: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{ ok: true; deletedId: string }> {
  assertSuperOrDevActor(actor);

  const existing = await hydrateRoleById(roleId);
  if (!existing) {
    throw new ApiError(404, "NOT_FOUND", "Role tidak ditemukan.");
  }

  if (existing.isSystem || isLockedRoleCode(existing.code)) {
    throw new ApiError(
      403,
      "SYSTEM_ROLE_IMMUTABLE",
      `Role sistem '${existing.code}' tidak dapat dihapus.`
    );
  }

  await db.transaction(async (tx) => {
    await tx.delete(rolesTable).where(eq(rolesTable.id, roleId));

    await recordAuditLog(tx, {
      action: "DELETE_ROLE",
      entityType: "ROLE",
      entityId: roleId,
      actor: actor.user,
      details: {
        message: `Menghapus role kustom ${existing.code} (${existing.name}).`,
        code: existing.code,
        name: existing.name,
        unassignedUserCount: existing.userCount,
      },
      ipAddress,
    });
  });

  return { ok: true, deletedId: roleId };
}
