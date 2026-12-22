import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db, type Database } from "@/db";
import { auditLogs } from "@/db/schema";
import { safeJsonbValue } from "@/lib/jsonb";
import type { SessionContext } from "@/lib/session";

export type DbExecutor =
  | Database
  | Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface AuditLogEntry {
  action: string;
  entityType: string;
  entityId: string;
  actor: Pick<SessionContext["user"], "username" | "name">;
  details: Record<string, unknown> | string;
  ipAddress?: string | null;
}

export interface AuditLogDTO {
  id: string;
  timestamp: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  actorUsername: string;
  actorName: string;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
}

export interface AuditLogFilters {
  search?: string;
  action?: string;
  entityType?: string;
  actorUsername?: string;
  page?: number;
  pageSize?: number;
}

export interface AuditLogListResult {
  items: AuditLogDTO[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * Inserts a structured JSONB audit log entry inside the supplied database handle or active transaction.
 */
export async function recordAuditLog(
  txOrDb: DbExecutor,
  entry: AuditLogEntry
): Promise<void> {
  const sanitizedDetails = safeJsonbValue<Record<string, unknown>>(
    entry.details,
    { message: "" }
  );

  await txOrDb.insert(auditLogs).values({
    id: `AUDIT-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`,
    timestamp: new Date(),
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    actorUsername: entry.actor.username || "system",
    actorName: entry.actor.name || entry.actor.username || "System",
    details: sanitizedDetails,
    ipAddress: entry.ipAddress ?? null,
  });
}

/**
 * Queries paginated, filterable audit logs ordered newest-first.
 */
export async function listAuditLogs(
  filters?: AuditLogFilters
): Promise<AuditLogListResult> {
  const rawPage = Number(filters?.page ?? 1);
  const rawPageSize = Number(filters?.pageSize ?? 25);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const pageSize =
    Number.isFinite(rawPageSize) && rawPageSize >= 1
      ? Math.min(100, Math.floor(rawPageSize))
      : 25;

  const conditions: SQL[] = [];

  const actionFilter = filters?.action?.trim();
  if (actionFilter) {
    conditions.push(eq(auditLogs.action, actionFilter));
  }

  const entityTypeFilter = filters?.entityType?.trim();
  if (entityTypeFilter) {
    conditions.push(eq(auditLogs.entityType, entityTypeFilter));
  }

  const actorFilter = filters?.actorUsername?.trim();
  if (actorFilter) {
    conditions.push(eq(auditLogs.actorUsername, actorFilter));
  }

  const searchFilter = filters?.search?.trim();
  if (searchFilter) {
    const pattern = `%${searchFilter}%`;
    const searchCond = or(
      ilike(auditLogs.action, pattern),
      ilike(auditLogs.entityType, pattern),
      ilike(auditLogs.entityId, pattern),
      ilike(auditLogs.actorUsername, pattern),
      ilike(auditLogs.actorName, pattern),
      sql`CAST(${auditLogs.details} AS TEXT) ILIKE ${pattern}`
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(whereClause);

  const total = Number(countRow?.count ?? 0);

  const rows = await db
    .select()
    .from(auditLogs)
    .where(whereClause)
    .orderBy(desc(auditLogs.timestamp), desc(auditLogs.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const items: AuditLogDTO[] = rows.map((row) => ({
    id: row.id,
    timestamp: row.timestamp ? row.timestamp.toISOString() : new Date(0).toISOString(),
    action: row.action,
    entityType: row.entityType ?? null,
    entityId: row.entityId ?? null,
    actorUsername: row.actorUsername,
    actorName: row.actorName,
    details: row.details
      ? safeJsonbValue<Record<string, unknown>>(row.details, {})
      : null,
    ipAddress: row.ipAddress ?? null,
  }));

  return {
    items,
    total,
    page,
    pageSize,
  };
}
