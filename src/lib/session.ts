import { headers } from "next/headers";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  permissions as permissionsTable,
  rolePermissions,
  roles as rolesTable,
  user as userTable,
  userRoles,
} from "@/db/schema";
import { auth, maskInternalEmail } from "@/lib/auth";
import { PERMISSIONS_CATALOG } from "@/lib/permissions-catalog";

export interface SessionUser {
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
}

export interface SessionContext {
  user: SessionUser;
  roleCodes: string[];
  permissions: Set<string>;
  isSuperOrDev: boolean;
}

export interface SerializedSessionContext {
  user: SessionUser;
  roleCodes: string[];
  permissions: string[];
  isSuperOrDev: boolean;
}

async function resolveHeaders(requestHeaders?: Headers): Promise<Headers | null> {
  if (requestHeaders) {
    return requestHeaders;
  }
  try {
    return await headers();
  } catch {
    return null;
  }
}

/**
 * Resolves the active Better Auth session, verifies the PostgreSQL user row is still active,
 * hydrates assigned RBAC roles and effective permissions from the database, and masks internal emails.
 */
export async function getServerSessionContext(
  requestHeaders?: Headers
): Promise<SessionContext | null> {
  const resolvedHeaders = await resolveHeaders(requestHeaders);
  if (!resolvedHeaders) {
    return null;
  }

  let sessionResult: Awaited<ReturnType<typeof auth.api.getSession>>;
  try {
    sessionResult = await auth.api.getSession({ headers: resolvedHeaders });
  } catch {
    return null;
  }

  const sessionUserId = sessionResult?.user?.id;
  if (!sessionUserId) {
    return null;
  }

  const [dbUser] = await db
    .select({
      id: userTable.id,
      username: userTable.username,
      displayUsername: userTable.displayUsername,
      name: userTable.name,
      email: userTable.email,
      emailVerified: userTable.emailVerified,
      title: userTable.title,
      phone: userTable.phone,
      bankName: userTable.bankName,
      accountNumber: userTable.accountNumber,
      accountHolder: userTable.accountHolder,
      active: userTable.active,
      isSystemDeveloper: userTable.isSystemDeveloper,
    })
    .from(userTable)
    .where(eq(userTable.id, sessionUserId))
    .limit(1);

  if (!dbUser || dbUser.active !== true) {
    return null;
  }

  const assignedRoleRows = await db
    .select({
      roleId: rolesTable.id,
      roleCode: rolesTable.code,
    })
    .from(userRoles)
    .innerJoin(rolesTable, eq(userRoles.roleId, rolesTable.id))
    .where(eq(userRoles.userId, dbUser.id));

  const roleIds = Array.from(new Set(assignedRoleRows.map((r) => r.roleId)));
  const roleCodes = Array.from(new Set(assignedRoleRows.map((r) => r.roleCode)));

  const isSuperOrDev =
    roleCodes.includes("SUPERADMIN") ||
    roleCodes.includes("DEVELOPER") ||
    dbUser.isSystemDeveloper === true;

  const grantedPermissions = new Set<string>();
  if (roleIds.length > 0) {
    const rpRows = await db
      .select({ code: permissionsTable.code })
      .from(rolePermissions)
      .innerJoin(
        permissionsTable,
        eq(rolePermissions.permissionId, permissionsTable.id)
      )
      .where(inArray(rolePermissions.roleId, roleIds));

    for (const row of rpRows) {
      grantedPermissions.add(row.code);
    }
  }

  if (isSuperOrDev) {
    for (const perm of PERMISSIONS_CATALOG) {
      grantedPermissions.add(perm.code);
    }
  }

  const normalizedUsername = dbUser.username ?? "";

  return {
    user: {
      id: dbUser.id,
      username: normalizedUsername,
      displayUsername: dbUser.displayUsername ?? normalizedUsername,
      name: dbUser.name,
      email: maskInternalEmail(dbUser.email),
      emailVerified: Boolean(dbUser.emailVerified),
      title: dbUser.title ?? null,
      phone: dbUser.phone ?? null,
      bankName: dbUser.bankName ?? null,
      accountNumber: dbUser.accountNumber ?? null,
      accountHolder: dbUser.accountHolder ?? null,
      active: dbUser.active,
      isSystemDeveloper: dbUser.isSystemDeveloper,
    },
    roleCodes,
    permissions: grantedPermissions,
    isSuperOrDev,
  };
}

/**
 * Serializes a server SessionContext into a JSON-safe payload for client hydration and `/api/me`.
 */
export function serializeSessionContext(
  ctx: SessionContext
): SerializedSessionContext {
  return {
    user: ctx.user,
    roleCodes: ctx.roleCodes,
    permissions: Array.from(ctx.permissions).sort(),
    isSuperOrDev: ctx.isSuperOrDev,
  };
}

/**
 * Extracts the client IP address from forwarded request headers when available.
 */
export async function getRequestIp(
  requestHeaders?: Headers
): Promise<string | null> {
  const resolvedHeaders = await resolveHeaders(requestHeaders);
  if (!resolvedHeaders) {
    return null;
  }
  const forwarded = resolvedHeaders.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = resolvedHeaders.get("x-real-ip")?.trim();
  return realIp || null;
}
