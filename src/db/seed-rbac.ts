import { eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { permissions, rolePermissions, roles } from "@/db/schema";
import {
  PERMISSIONS_CATALOG,
  SYSTEM_ROLE_PRESETS,
} from "@/lib/permissions-catalog";

export interface SeedRbacResult {
  permissionsCount: number;
  rolesCount: number;
}

/**
 * Idempotently syncs the 19-module permissions catalog and ensures all 7 system preset roles exist
 * with their baseline grants inside a transaction. Never overwrites custom non-system roles or
 * custom permission edits on existing operational roles.
 */
export async function seedRbac(database?: Database): Promise<SeedRbacResult> {
  const targetDb = database ?? (await import("@/db")).db;

  return targetDb.transaction(async (tx) => {
    const upsertedPerms = await tx
      .insert(permissions)
      .values(
        PERMISSIONS_CATALOG.map((p) => ({
          id: `perm-${p.code}`,
          code: p.code,
          module: p.module,
          label: p.label,
          description: p.description,
          isSensitive: p.isSensitive,
        }))
      )
      .onConflictDoUpdate({
        target: permissions.code,
        set: {
          module: sql`excluded.module`,
          label: sql`excluded.label`,
          description: sql`excluded.description`,
          isSensitive: sql`excluded.is_sensitive`,
        },
      })
      .returning({ id: permissions.id, code: permissions.code });

    const permIdByCode = new Map(upsertedPerms.map((p) => [p.code, p.id]));

    const existingRoles = await tx
      .select({ id: roles.id, code: roles.code })
      .from(roles);
    const existingRoleIdByCode = new Map(
      existingRoles.map((r) => [r.code, r.id])
    );

    for (const preset of SYSTEM_ROLE_PRESETS) {
      let roleId = existingRoleIdByCode.get(preset.code);
      let isNewRole = false;

      if (!roleId) {
        const [inserted] = await tx
          .insert(roles)
          .values({
            id: `role-${preset.code.toLowerCase()}`,
            code: preset.code,
            name: preset.name,
            description: preset.description,
            isSystem: true,
            badgeColor: preset.badgeColor,
          })
          .onConflictDoUpdate({
            target: roles.code,
            set: {
              name: sql`excluded.name`,
              description: sql`excluded.description`,
              isSystem: true,
              badgeColor: sql`excluded.badge_color`,
              updatedAt: new Date(),
            },
          })
          .returning({ id: roles.id });

        roleId = inserted.id;
        isNewRole = true;
      } else {
        await tx
          .update(roles)
          .set({
            name: preset.name,
            description: preset.description,
            isSystem: true,
            badgeColor: preset.badgeColor,
            updatedAt: new Date(),
          })
          .where(eq(roles.id, roleId));
      }

      const existingGrants = isNewRole
        ? []
        : await tx
            .select({ permissionId: rolePermissions.permissionId })
            .from(rolePermissions)
            .where(eq(rolePermissions.roleId, roleId))
            .limit(1);

      const isFullAccessSystemRole =
        preset.code === "DEVELOPER" || preset.code === "SUPERADMIN";

      if (isNewRole || existingGrants.length === 0 || isFullAccessSystemRole) {
        const grantRows = preset.permissions
          .map((permCode) => {
            const permissionId = permIdByCode.get(permCode);
            return permissionId ? { roleId, permissionId } : null;
          })
          .filter((row): row is { roleId: string; permissionId: string } => row !== null);

        if (grantRows.length > 0) {
          await tx
            .insert(rolePermissions)
            .values(grantRows)
            .onConflictDoNothing();
        }
      }
    }

    return {
      permissionsCount: upsertedPerms.length,
      rolesCount: SYSTEM_ROLE_PRESETS.length,
    };
  });
}
