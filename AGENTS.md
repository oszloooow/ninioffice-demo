<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Aturan demo (office)

- Repo ini demo mandiri, klon 1:1 aplikasi keuangan klien. Dilarang memasukkan nama, data, atau rahasia klien, dan dilarang path atau symlink ke repo klien.
- Database hanya PGlite per pengunjung (`src/db/demo-sessions.ts`); tidak ada `DATABASE_URL` Postgres. Service tetap memakai `db` global yang me-resolve database pengunjung.
- Perubahan data awal ada di `src/db/seed-demo.ts` dan `src/db/seed-operasional.ts` (lewat service, bukan SQL langsung). Label seed memakai peran, bukan nama orang.
- Semua gateway luar (email, S3, backup, OAuth) harus tunduk pada `isDemoMode()` di `src/lib/demo-mode.ts`.
- Next `serverExternalPackages` wajib memuat `@electric-sql/pglite`.
