# Niniworks Office (demo)

Demo interaktif **office.niniworks.com**: klon 1:1 fitur dan UI portal keuangan dan operasional (PO, proyek, pengajuan dana, invoicing, pencairan, kas kecil, jurnal, laporan, dokumen) dengan standar Niniworks. Tidak berisi data atau nama klien.

## Cara kerja demo

- **Demo Hub** di `/` (tanpa login): pilih peran (Owner, Finance, Approver, Admin Umum, Purchasing, Gudang), lalu masuk otomatis lewat `GET /demo/enter?target=<peran>`.
- **Data terisolasi per pengunjung**: tiap browser punya database Postgres sendiri (PGlite, WASM, di memori) dengan skema Drizzle yang sama dengan aplikasi aslinya. Data awal dibuat sekali (`src/db/seed-demo.ts`, `src/db/seed-operasional.ts`) lalu disalin ke tiap pengunjung.
- Batas: `DEMO_MAX_SESSIONS` (bawaan 12 sesi aktif, yang tertua dibuang) dan `DEMO_SESSION_TTL_MINUTES` (bawaan 45 menit tidak aktif). Server restart menghapus semua data.
- Tombol **Reset** (bar demo) memanggil `POST /api/demo/reset`.
- Gateway nyata dimatikan saat `DEMO_MODE=true`: email tidak dikirim (kode OTP tampil di layar), unggahan hanya ke disk lokal dengan batas 5 MB, backup Google Drive dan login Google ditolak.
- `noindex, nofollow` di metadata dan `robots.txt`.
- Kata sandi demo (`demo1234`) memang publik; akun hanya ada di database pengunjung itu sendiri.

## Menjalankan

```bash
npm install
cp .env.example .env.local   # isi BETTER_AUTH_SECRET
npm run dev
```

Produksi (output standalone):

```bash
npm run build
cp -r public .next/standalone/ && mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/
cd .next/standalone && DEMO_MODE=true PORT=3010 HOSTNAME=127.0.0.1 node server.js
```

`drizzle/` harus ikut terkirim ke server (dibaca saat membuat template database).

## Pemeriksaan

```bash
npx tsc --noEmit && npx vitest run && npx eslint src tests
bash ../niniworks-standards/scripts/nini-check
```
