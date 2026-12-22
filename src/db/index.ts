import { drizzle } from "drizzle-orm/pglite";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { resolveVisitorPg } from "./demo-sessions";

/**
 * Demo: setiap pengunjung punya database Postgres (PGlite) sendiri di memori.
 * Klien dibuat "malas": instance sebenarnya dicari lewat cookie sesi demo pada tiap query,
 * jadi seluruh layanan memakai `db` seperti Postgres biasa.
 */
const lazyClient = {
  async query(sqlText: string, params: unknown[], options?: unknown) {
    const pg = await resolveVisitorPg();
    return pg.query(sqlText, params, options as never);
  },
  async transaction<T>(callback: (tx: unknown) => Promise<T>) {
    const pg = await resolveVisitorPg();
    return pg.transaction(callback as never) as Promise<T>;
  },
};

export const db: PgliteDatabase<typeof schema> = drizzle(lazyClient as never, { schema });
export type Database = typeof db;
