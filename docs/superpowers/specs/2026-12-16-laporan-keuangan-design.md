# Desain: Laporan Keuangan NiniOffice (Laba Rugi, Neraca, Piutang dan Utang)

Status: disetujui pemilik dan sudah dikerjakan di branch `laporan-keuangan` (belum di-deploy).

## Kenapa

Menu Laporan baru menunjukkan arus kas. Pengunjung demo tidak bisa melihat untung rugi, posisi keuangan, atau siapa yang belum membayar. Targetnya susunan laporan yang setara dengan SGI Finance, dengan data contoh.

## Basis pencatatan: akrual

Pendapatan diakui saat pekerjaan sudah dikerjakan, beban diakui saat terjadi, bukan saat uang berpindah. Tab Arus Kas tetap berbasis kas dan diberi keterangan begitu, supaya angkanya tidak disamakan dengan Laba Rugi.

## Susunan laporan: mengacu pada PSAK 118

PSAK 118 (Penyajian dan Pengungkapan dalam Laporan Keuangan) berlaku 1 Januari 2027 dan menggantikan PSAK 201. Ia mengatur penyajian, bukan pengakuan, jadi aturan akrual di atas tetap.

Laba Rugi:

```
OPERASI
  Pendapatan proyek
  Pendapatan usaha lain
  Beban (per kategori)
= LABA OPERASI
INVESTASI
  Pendapatan bunga dan investasi
= LABA SEBELUM PENDANAAN DAN PAJAK
PENDANAAN
  Beban bunga pinjaman
= LABA SEBELUM PAJAK
  Pajak penghasilan (belum dicatat)
= LABA BERSIH
```

- Baris yang nilainya nol tetap ditampilkan subtotalnya, supaya susunannya terlihat.
- `CostCategory.section`: `operasi` (bawaan) atau `pendanaan`.
- Kas masuk manual memilih jenis: usaha lain (bawaan) atau bunga dan investasi.
- Neraca diberi judul "Laporan Posisi Keuangan (Neraca)".
- Tiap laporan menampilkan kolom pembanding: bulan sebelumnya untuk Laba Rugi, akhir bulan sebelumnya untuk Neraca.

Ini demo yang mengacu pada PSAK 118, bukan laporan yang diklaim patuh. Laporan perubahan ekuitas, laporan arus kas formal, catatan atas laporan keuangan, dan ukuran kinerja tetapan manajemen belum dibuat.

## Target dan bukan target

Masuk:
- Laba Rugi per bulan dan tahun berjalan.
- Neraca per tanggal.
- Daftar piutang dan utang beserta umurnya.
- Uang muka pelanggan sebagai kewajiban, dengan aksi "Akui Pendapatan".
- Pencatatan utang ke pemasok (sekarang belum ada datanya).
- Cetak A4 untuk Laba Rugi dan Neraca.

Tidak masuk: beban dibayar di muka (mis. sewa setahun), aset tetap dan penyusutan, pinjaman bank, pajak, buku besar, tutup buku, pengaturan akun (COA), ekspor Excel.

Tidak boleh: staf melihat istilah debit, kredit, atau kode akun. Data SGI atau klien mana pun tidak dipakai.

## Pendekatan

| Cara | Untung | Rugi |
|---|---|---|
| Rumus langsung per laporan | paling cepat dibuat | tiap laporan menghitung sendiri, gampang tidak cocok |
| **Jurnal otomatis yang dihitung saat dibuka (dipilih)** | satu sumber untuk semua laporan, neraca bisa diuji seimbang, tidak ada data ganda | perlu satu modul hitung baru |
| Jurnal dan COA tersimpan seperti SGI | paling lengkap | terlalu besar untuk demo tanpa database |

## Sumber angka

Satu fungsi murni `deriveJournal(state)` di `src/lib/accounting.ts` mengubah catatan yang sudah ada menjadi baris jurnal. Jurnal tidak disimpan.

| Kejadian | Bertambah | Lawannya |
|---|---|---|
| Saldo awal rekening | Kas dan Bank | Modal Awal |
| Invoice pekerjaan diterbitkan | Piutang Usaha | Pendapatan Proyek |
| Invoice uang muka (DP) diterbitkan | Piutang Usaha | Uang Muka Pelanggan (kewajiban) |
| Pekerjaan dari DP diakui | Uang Muka Pelanggan berkurang | Pendapatan Proyek |
| Invoice dibayar | Kas dan Bank | Piutang Usaha berkurang |
| Kas masuk manual | Kas dan Bank | Pendapatan Lain |
| Kas keluar manual atau pencairan pengajuan | Beban (per kategori) | Kas dan Bank berkurang |
| Tagihan pemasok dicatat | Beban (per kategori) | Utang Usaha |
| Tagihan pemasok dibayar | Utang Usaha berkurang | Kas dan Bank berkurang |
| Transfer antar rekening | tidak muncul di laporan | |

Aturan:
- Rekening nonaktif tetap dihitung. Menonaktifkan rekening tidak boleh menghilangkan uang dari neraca.
- Pengajuan yang disetujui tapi belum cair bukan utang. Ditampilkan sebagai catatan "Dana yang sudah disetujui, belum cair" di bawah neraca.
- Invoice DP tidak menjadi pendapatan sampai diakui lewat "Akui Pendapatan" (nominal dan tanggal, boleh bertahap). Totalnya tidak boleh melebihi nilai invoice, dan tanggalnya tidak boleh sebelum tanggal invoice.
- Kas masuk manual selalu dianggap pendapatan lain. Setoran modal belum dibedakan.

## Perubahan data

- `CashAccount.openingBalance`: diisi di data contoh. Rekening baru memakai saldo yang diketik saat dibuat.
- `Invoice.kind`: `pekerjaan` (bawaan) atau `uang_muka`, dipilih di form Buat Invoice.
- `Invoice.recognitions`: daftar `{ date, amount }` untuk invoice uang muka.
- `VendorBill` baru: nomor, tanggal, jatuh tempo, nama pemasok, kategori, proyek (opsional), keterangan, nominal, status, rekening bayar, tanggal bayar.
- `CashEntry.refType` tambah `utang`, supaya pembayaran utang tidak dihitung sebagai beban dua kali.
- Kunci penyimpanan naik ke `ninioffice_demo_state_v2`, sehingga data lama di tab diganti data contoh baru.

Data contoh:
- Satu tagihan "Pemasok Material", 11 Des 2026, Rp 18.000.000, belum dibayar.
- `INV/NKM/2026/11-014` (Rp 84.000.000) dan `INV/NKM/2026/12-002` (Rp 54.000.000) ditandai uang muka. Dari yang pertama sudah diakui Rp 33.600.000 pada 30 Nov 2026.

## Tampilan

Menu Laporan mendapat empat tab:

```
[ Arus Kas ] [ Laba Rugi ] [ Neraca ] [ Piutang & Utang ]
```

- **Arus Kas:** isi halaman sekarang, ditambah keterangan bahwa ini berbasis kas.
- **Laba Rugi:** pilih bulan atau tahun berjalan. Pendapatan, beban per kategori, laba bersih.
- **Neraca:** pilih tanggal. Harta (kas per rekening, piutang), Kewajiban (utang usaha, uang muka pelanggan), Modal (modal awal, laba berjalan). Ada tanda "Seimbang".
- **Piutang & Utang:** dua daftar dengan kolom umur: belum jatuh tempo, lewat 1 sampai 30 hari, lewat lebih dari 30 hari.

Menu Tagihan mendapat tab **Utang Pemasok** untuk mencatat dan membayar tagihan. Invoice uang muka diberi label "DP" dan tombol **Akui Pendapatan** dengan sisa yang belum diakui.

Semua memakai komponen UI kit yang ada (`Tabs`, `Card`, `DataTable`, `Button`, `ActionGroup`). Di HP, laporan berupa daftar dua kolom (nama dan angka), bukan tabel lebar.

## Hak akses

Tidak ada peran baru, ada satu izin baru `keuangan:view`.

| Peran | Tab Arus Kas | Laba Rugi, Neraca, Piutang & Utang | Catat dan bayar utang |
|---|---|---|---|
| Owner, Admin Keuangan | ya | ya | ya (`kas:mutate`) |
| Project Manager | ya | tidak | tidak |
| Staf Operasional | tidak | tidak | tidak |

Catatan: halaman Laporan sekarang tidak memeriksa izin, jadi Staf Operasional masih bisa membukanya. Pemeriksaan `laporan:view` ikut dipasang.

## Angka acuan (dari data contoh, untuk test)

| Laba Rugi | Nov 2026 | Des 2026 | Jumlah |
|---|---|---|---|
| Pendapatan | 81.600.000 | 84.000.000 | 165.600.000 |
| Beban | 32.000.000 | 53.650.000 | 85.650.000 |
| Laba operasi | 49.600.000 | 30.350.000 | 79.950.000 |
| Laba bersih | 49.600.000 | 30.350.000 | 79.950.000 |

| Neraca | 30 Nov 2026 | 16 Des 2026 |
|---|---|---|
| Kas dan Bank | 325.900.000 | 290.250.000 |
| Piutang Usaha | 0 | 138.000.000 |
| **Total Harta** | **325.900.000** | **428.250.000** |
| Utang Usaha | 0 | 18.000.000 |
| Uang Muka Pelanggan | 50.400.000 | 104.400.000 |
| Modal Awal | 225.900.000 | 225.900.000 |
| Laba Berjalan | 49.600.000 | 79.950.000 |
| **Total Kewajiban dan Modal** | **325.900.000** | **428.250.000** |

## Pengujian

- Unit test: angka acuan di atas, beban kategori pendanaan tidak mengurangi laba operasi, neraca seimbang setelah tiap jenis transaksi, transfer tidak mengubah total, rekening nonaktif tetap terhitung, pembayaran utang tidak menambah beban, penerbitan DP tidak menambah pendapatan, pengakuan DP tidak boleh melebihi nilai invoice.
- `npm run test:ui`: empat tab dan form utang di semua ukuran layar, Chromium dan WebKit. Screenshot acuan diperbarui.

## Yang diserahkan ke pembuat

Susunan file komponen tab, format cetak A4, dan teks bantuan singkat di tiap laporan.
