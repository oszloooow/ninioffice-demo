import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

const forcedPg = new AsyncLocalStorage<PGlite>();

/** Jalankan fungsi dengan database tertentu (dipakai saat membangun template seed). */
export function runWithPg<T>(pg: PGlite, fn: () => Promise<T>): Promise<T> {
  return forcedPg.run(pg, fn);
}

export const DEMO_SID_COOKIE = "office_demo_sid";

const MAX_SESSIONS = Number(process.env.DEMO_MAX_SESSIONS ?? 12);
const TTL_MS = Number(process.env.DEMO_SESSION_TTL_MINUTES ?? 45) * 60_000;
const DATE_OID = 1082;

interface Entry {
  pg: PGlite;
  lastUsed: number;
}

interface Store {
  sessions: Map<string, Entry>;
  creating: Map<string, Promise<Entry>>;
  template?: Promise<Blob>;
  sweeper?: NodeJS.Timeout;
}

const g = globalThis as unknown as { __officeDemo?: Store };
const store: Store = (g.__officeDemo ??= { sessions: new Map(), creating: new Map() });

function newPg(loadDataDir?: Blob) {
  // DATE tetap berupa teks YYYY-MM-DD, sama seperti aplikasi asli.
  return new PGlite({ loadDataDir, parsers: { [DATE_OID]: (v: string) => v } });
}

/** Template: migrasi + seed dibuat sekali, lalu disalin cepat untuk tiap pengunjung. */
function getTemplate(): Promise<Blob> {
  store.template ??= (async () => {
    const pg = newPg();
    await pg.waitReady;
    const database = drizzle(pg, { schema });
    await migrate(database, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    const { seedDemo } = await import("./seed-demo");
    await runWithPg(pg, () => seedDemo(database as never));
    const dump = await pg.dumpDataDir("none");
    await pg.close();
    return dump as Blob;
  })();
  return store.template;
}

async function evictIfNeeded() {
  const now = Date.now();
  for (const [sid, e] of store.sessions) {
    if (now - e.lastUsed > TTL_MS) {
      store.sessions.delete(sid);
      void e.pg.close().catch(() => undefined);
    }
  }
  while (store.sessions.size >= MAX_SESSIONS) {
    let oldest: [string, Entry] | undefined;
    for (const kv of store.sessions) if (!oldest || kv[1].lastUsed < oldest[1].lastUsed) oldest = kv;
    if (!oldest) break;
    store.sessions.delete(oldest[0]);
    void oldest[1].pg.close().catch(() => undefined);
  }
}

function startSweeper() {
  if (store.sweeper) return;
  store.sweeper = setInterval(() => void evictIfNeeded(), 5 * 60_000);
  store.sweeper.unref?.();
}

export async function getPgForSid(sid: string): Promise<PGlite> {
  startSweeper();
  const hit = store.sessions.get(sid);
  if (hit) {
    hit.lastUsed = Date.now();
    return hit.pg;
  }
  let pending = store.creating.get(sid);
  if (!pending) {
    pending = (async () => {
      const template = await getTemplate();
      await evictIfNeeded();
      const pg = newPg(template);
      await pg.waitReady;
      const entry = { pg, lastUsed: Date.now() };
      store.sessions.set(sid, entry);
      return entry;
    })().finally(() => store.creating.delete(sid));
    store.creating.set(sid, pending);
  }
  return (await pending).pg;
}

/** Hapus data pengunjung: dibuat ulang dari template pada akses berikutnya. */
export async function resetSid(sid: string): Promise<void> {
  const e = store.sessions.get(sid);
  store.sessions.delete(sid);
  if (e) await e.pg.close().catch(() => undefined);
}

export async function resolveVisitorPg(): Promise<PGlite> {
  const forced = forcedPg.getStore();
  if (forced) return forced;
  let sid = "default";
  try {
    const { cookies } = await import("next/headers");
    sid = (await cookies()).get(DEMO_SID_COOKIE)?.value || "default";
  } catch {
    // di luar request (skrip, tes): pakai sesi "default"
  }
  return getPgForSid(sid);
}
