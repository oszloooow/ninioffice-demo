# Niniworks UI: kontrak pemasangan

Berkas ini ikut terpasang di `src/ui/niniworks/README.md`. Baca sebelum memakai komponen.

## Pasang

1. `npx shadcn@latest add https://template.niniworks.com/r/niniworks-all.json` (atau item satuan: `niniworks-base`, `form-kit`, `feedback`, `app-shell`, `data-table`, `auth`, `pages`, `chart`, `report`, `email`, `auth-server`).
2. `src/app/globals.css`: GANTI seluruh isi bawaan create-next-app (variabel `:root`, `@theme inline`, blok `prefers-color-scheme: dark`, gaya `body`) dengan tiga baris ini saja; sisa isi bawaan menimpa token (latar, tinta, font) dan menyalakan mode gelap:
   ```css
   @import "tailwindcss";
   @import "../ui/niniworks/tokens.css";
   @import "../ui/niniworks/report/print.css";
   ```
3. `src/app/layout.tsx`: pasang `jakarta.variable` (dari `@/ui/niniworks/fonts`) pada `<html>`, dan bungkus isi dengan `ToastProvider`.
4. Ikon tab, ikon Apple, dan gambar pratinjau (`/icon.png`, `/apple-icon.png`, `/brand/og-image.png`) ikut terpasang sebagai rute di `src/app/icon.png/route.ts`, `src/app/apple-icon.png/route.ts`, `src/app/brand/og-image.png/route.ts`, serta logo `/brand/niniworks-logo*.png` (dipakai `BrandFooter` dan `AppShell`) di `src/app/brand/` (registry hanya membawa teks, jadi PNG dikirim sebagai base64 di `brand/assets.ts`). Pakai `ninimetadata()` dari `identity.ts` pada `metadata`. Kalau aplikasi sudah punya `icon.png` sendiri di `src/app`, atau berkas logo di `public/brand/` dengan nama yang sama (`niniworks-logo*.png`, `og-image.png`), hapus rute bawaan yang bentrok: berkas dan rute pada URL yang sama membuat build gagal atau saling menimpa.
5. Berkas `auth/server/*.template.ts` adalah contoh, bukan kode jadi: salin ke lokasinya lalu sesuaikan (urutan dan isi lengkap di kepala `actions.template.ts`): `db` ke `src/lib/db.ts`, `auth-core` ke `src/lib/auth-core.ts` (`ROLE_RANK`, `buildAuth`, tanpa server-only), `nini-auth` ke `src/lib/nini-auth.ts`, `actions` ke `src/app/auth-actions.ts` (termasuk `logout`), `session` ke `src/lib/session.ts` (`requireUser` + `safeNext`), `drizzle.config` ke `drizzle.config.ts`, `seed-admin` ke `scripts/seed-admin.ts` (jalankan `FIRST_ADMIN_EMAIL=... npx tsx --env-file=.env scripts/seed-admin.ts`). Karena contoh mengimpor `@/lib/*` yang belum ada, tambahkan `"**/*.template.ts"` ke `exclude` di `tsconfig.json` (atau hapus berkas contoh setelah disalin), kalau tidak `tsc` gagal.
6. Halaman auth yang wajib dibuat aplikasi: `/login`, `/lupa-password`, `/buat-password` (token dibaca dari fragmen `#token=` lewat `location.hash`, tidak pernah dari query), dan `/register` bila register dibuka. Register menautkan `/syarat` dan `/privasi` (ubah lewat `termsHref`/`privacyHref`): pakai `LegalScreen` dengan `TERMS_TEMPLATE`/`PRIVACY_TEMPLATE` dari `pages/legal-screen.tsx`, ganti SEMUA bagian bertanda `[ISI ...]` dengan isi yang benar untuk usaha Anda dan isi `updated`. Selama masih ada `[ISI`, halaman menampilkan peringatan "Templat belum diisi"; jangan buka register untuk umum sebelum itu. Templat bukan nasihat hukum. Salin `src/app/login`, `src/app/lupa-password`, `src/app/buat-password`, `src/app/register` dari repo niniworks-ui lalu ganti `demoAuth` dengan `authClient` aplikasi; link undangan dan reset dari server menunjuk ke `/buat-password#token=...`.

## Kontrak perilaku

- **Next 16 (`cacheComponents` aktif di app baru):** komponen klien tidak boleh memanggil `new Date()` saat render (prerender gagal dan tanggal membeku saat build). `periodRange(period, now)` di `report/excel.ts` menerima `now`: ambil tanggal sesudah mount (`useEffect`), seperti halaman demo laporan.
- **Overlay (Modal, Drawer, FormOverlay):** pindah halaman setelah simpan lakukan di dalam `onClose`, bukan di `onSubmit`. `onSubmit` berjalan sebelum riwayat panel dilepas; pindah halaman di sana bertabrakan dengan entri riwayat overlay. `onClose` dipanggil sesudah berhasil simpan, setelah riwayat dilepas.
- **`backCloses`:** tombol Kembali menutup overlay. Defaultnya hanya aktif untuk profil `kiosk`; profil lain harus menyalakannya sendiri lewat `backCloses`.
- **Keluar di `AppShell`:** pakai `account` (menu di topbar; kosongkan `onChangePassword` bila aplikasinya tidak memakai password sendiri) atau `userBadge`. Di rail tablet dan sidebar yang diciutkan, `userBadge` dibuka lewat tombol "Akun".
- **`MoneyInput` dan `DecimalInput`:** ketukan yang memberi fokus memilih semua angka, jadi ketikan baru mengganti nilai lama; ketukan berikutnya menaruh kursor.
- **`Badge`:** prop `dot` defaultnya `true` (tetes warna di depan teks, tanda status; hanya terlihat di gaya pro). Untuk label biasa yang bukan status (kategori, satuan, jumlah) pasang `dot={false}`, supaya tidak terbaca sebagai status.
- **Gaya `pro` / `fun`:** konsumen wajib memasang atribut `data-gaya` pada `<html>` (lihat `readGaya` di `gaya.ts`). Tanpa atribut itu token gaya tidak berlaku.
- **Izin di layar bukan keamanan:** menyembunyikan tombol atau menu (`can`, `visibleNav`, `UsersScreen`) hanya merapikan tampilan. Setiap server action dan route handler wajib mengecek izin lagi di server (`assertCanDeactivate`, `assertCanAssignRole`, `createAdminActions`). Jangan mengekspor `createAccount` dan `setActive` langsung sebagai server action.
- **Auth server:** `auth-server` ikut memasang `auth`, `niniworks-base`, dan `form-kit` (berbagi tipe `AuthClient`, aturan, dan `permissions.ts`), tetapi tidak halaman, grafik, atau laporan. pembatas percobaan bawaan hanya ada di memori. WAJIB pasang batas per IP di Nginx atau Cloudflare untuk semua jalur auth (`/login`, `/register`, `/lupa-password`, `/api/auth`) dan untuk setiap POST ber-header `Next-Action` di halaman mana pun (Next menerima server action yang dikirim ke halaman lain).
- **`BETTER_AUTH_SECRET`:** mengganti nilainya membatalkan semua OTP yang masih tertunda (kode disimpan ter-hash dengan rahasia ini); pengguna harus meminta kode baru. Pakai nilai acak 32+ karakter dan hanya di `.env`.
- **Berkas server-only:** `email/send.ts` (nodemailer) dan semua berkas di `auth/server/` tidak boleh diimpor dari komponen klien (`"use client"`). Impor hanya dari server action, route handler, atau komponen server.
- **Bahasa dan ukuran:** semua teks Bahasa Indonesia, kontrol setinggi 44px, tanpa scroll horizontal di 320 sampai 2560px.
- **Komponen tambahan v2:**
  - `Combobox` (alias `SearchableSelect`, item `form-kit`): pilihan cari multi-kata dengan `onCreate` untuk tambah cepat master data di tempat.
  - `InteractiveCard` / `cardButtonClass` (item `niniworks-base`): kartu pilihan berbasis `<button type="button">` (mis. katalog kasir).
  - `nwTokens` (item `niniworks-base`): konstanta hex resmi untuk `opengraph-image.tsx`, `manifest.ts`, dan canvas.
  - `DocumentSheet` (item `report`): lembar cetak resmi (invoice, nota, kwitansi, surat jalan) di atas kertas putih tinta hitam tanpa kredit Niniworks.
  - `NINI_KIT_VERSION` (item `niniworks-base`): versi salinan kit di `src/ui/niniworks/kit-version.ts`.
  - `src/ui/niniworks/auth/templates/*.template.ts(x)` (item `auth`): templat `auth-client` dan 4 halaman auth produksi (`/login`, `/lupa-password`, `/buat-password`, `/register`) siap pakai tanpa dependensi `toast`. Tambahkan `"**/*.template.tsx"` ke `exclude` di `tsconfig.json` (atau pakai `scripts/nini-create`).
  - Halaman HTML statis non-Next.js bisa memakai `https://template.niniworks.com/tokens.css` beserta `data-gaya="fun"` atau `data-gaya="pro"`.
