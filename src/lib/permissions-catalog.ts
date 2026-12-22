/** Granular permission entry persisted to the `permissions` RBAC catalog table. */
export interface PermissionDefinition {
  code: string;
  module: string;
  label: string;
  description: string;
  isSensitive: boolean;
}

/** System role preset seeded into `roles` and `role_permissions`. */
export interface SystemRolePreset {
  code: string;
  name: string;
  description: string;
  isSystem: true;
  badgeColor: string;
  permissions: readonly string[];
}

/**
 * Complete 19-module RBAC permission catalog matching Spec §7.2 and `AGENTS.md` §3.5.
 */
export const PERMISSIONS_CATALOG: readonly PermissionDefinition[] = [
  // 1. dashboard
  {
    code: "dashboard.read",
    module: "dashboard",
    label: "Lihat Dashboard",
    description: "Melihat ringkasan KPI, grafik keuangan, dan alert operasional di Dashboard.",
    isSensitive: false,
  },

  // 2. projects
  {
    code: "projects.read",
    module: "projects",
    label: "Lihat Project & PO",
    description: "Melihat daftar Purchase Order, item proyek, detail dossier, dan margin.",
    isSensitive: false,
  },
  {
    code: "projects.create",
    module: "projects",
    label: "Tambah Project & PO",
    description: "Membuat Purchase Order baru dan menambahkan item proyek baru.",
    isSensitive: false,
  },
  {
    code: "projects.update",
    module: "projects",
    label: "Ubah Project & PO",
    description: "Memperbarui data pembelian, pengiriman, status plant/QC, dan prorasi modal.",
    isSensitive: false,
  },
  {
    code: "projects.delete",
    module: "projects",
    label: "Hapus Project & PO",
    description: "Menghapus baris proyek atau Purchase Order secara permanen.",
    isSensitive: true,
  },

  // 3. approvals
  {
    code: "approvals.read",
    module: "approvals",
    label: "Lihat Pengajuan Dana",
    description: "Melihat daftar pengajuan dana dan rincian item terkait.",
    isSensitive: false,
  },
  {
    code: "approvals.create",
    module: "approvals",
    label: "Buat Pengajuan Dana",
    description: "Mengajukan permohonan dana pembelian barang, ongkos kirim, atau operasional.",
    isSensitive: false,
  },
  {
    code: "approvals.decide",
    module: "approvals",
    label: "Setujui / Tolak Pengajuan",
    description: "Menyetujui atau menolak pengajuan dana serta memposting jurnal pembelian.",
    isSensitive: false,
  },
  {
    code: "approvals.delete",
    module: "approvals",
    label: "Hapus Pengajuan Dana",
    description: "Menghapus catatan pengajuan dana secara permanen.",
    isSensitive: true,
  },

  // 4. invoicing
  {
    code: "invoicing.read",
    module: "invoicing",
    label: "Lihat Invoicing PO",
    description: "Melihat antrean PO siap tagih dan daftar PO yang sudah diterbitkan invoice.",
    isSensitive: false,
  },
  {
    code: "invoicing.issue",
    module: "invoicing",
    label: "Terbitkan Invoice & Faktur",
    description: "Menginput nomor invoice, faktur pajak Coretax, dan memicu jurnal estafet modal.",
    isSensitive: false,
  },

  // 5. disbursements
  {
    code: "disbursements.read",
    module: "disbursements",
    label: "Lihat Pencairan Project",
    description: "Melihat antrean PO menunggu pencairan dan riwayat batch pencairan bank.",
    isSensitive: false,
  },
  {
    code: "disbursements.execute",
    module: "disbursements",
    label: "Eksekusi Pencairan Project",
    description: "Memproses pencairan batch PO masuk rekening dan menjurnal realisasi HPP.",
    isSensitive: false,
  },
  {
    code: "disbursements.delete",
    module: "disbursements",
    label: "Hapus Riwayat Pencairan",
    description: "Menghapus catatan batch pencairan yang sudah diproses.",
    isSensitive: true,
  },

  // 6. documents
  {
    code: "documents.read",
    module: "documents",
    label: "Lihat Arsip Dokumen",
    description: "Melihat dan mengunduh berkas digital proyek serta dokumen legalitas.",
    isSensitive: false,
  },
  {
    code: "documents.create",
    module: "documents",
    label: "Unggah Dokumen Proyek",
    description: "Mengunggah dan mendaftarkan berkas digital proyek baru.",
    isSensitive: false,
  },
  {
    code: "documents.update",
    module: "documents",
    label: "Ubah Metadata Dokumen",
    description: "Memperbarui judul, kategori, atau catatan berkas digital proyek.",
    isSensitive: false,
  },
  {
    code: "documents.delete",
    module: "documents",
    label: "Hapus Dokumen Proyek",
    description: "Menghapus berkas digital proyek secara permanen.",
    isSensitive: true,
  },

  // 7. document_generator
  {
    code: "document_generator.read",
    module: "document_generator",
    label: "Lihat Generator Dokumen",
    description: "Melihat daftar BAST/SJ, Faktur/Kwitansi, dan Quotation tersimpan.",
    isSensitive: false,
  },
  {
    code: "document_generator.create",
    module: "document_generator",
    label: "Buat Dokumen Resmi",
    description: "Membuat dan menyimpan dokumen BAST/SJ, Faktur/Kwitansi, atau Quotation.",
    isSensitive: false,
  },
  {
    code: "document_generator.update",
    module: "document_generator",
    label: "Ubah Dokumen Resmi",
    description: "Mengubah konten dokumen BAST/SJ, Faktur/Kwitansi, atau Quotation tersimpan.",
    isSensitive: false,
  },
  {
    code: "document_generator.delete",
    module: "document_generator",
    label: "Hapus Dokumen Resmi",
    description: "Menghapus arsip dokumen tergenerate secara permanen.",
    isSensitive: true,
  },

  // 8. journal
  {
    code: "journal.read",
    module: "journal",
    label: "Lihat Jurnal Umum",
    description: "Melihat daftar transaksi buku jurnal umum dan detail akun debit/kredit.",
    isSensitive: false,
  },
  {
    code: "journal.create",
    module: "journal",
    label: "Buat Jurnal Umum",
    description: "Mencatat entri transaksi jurnal umum baru.",
    isSensitive: false,
  },
  {
    code: "journal.update",
    module: "journal",
    label: "Edit Jurnal Umum",
    description: "Mengubah entri jurnal umum yang telah tercatat (akses sensitif Owner/Superadmin).",
    isSensitive: true,
  },
  {
    code: "journal.delete",
    module: "journal",
    label: "Hapus Jurnal Umum",
    description: "Menghapus entri jurnal umum secara permanen.",
    isSensitive: true,
  },

  // 9. accounts
  {
    code: "accounts.read",
    module: "accounts",
    label: "Lihat Daftar Akun (COA)",
    description: "Melihat Chart of Accounts dan saldo awal pembukuan.",
    isSensitive: false,
  },
  {
    code: "accounts.create",
    module: "accounts",
    label: "Tambah Akun COA",
    description: "Menambahkan kode akun baru ke Chart of Accounts.",
    isSensitive: false,
  },
  {
    code: "accounts.update",
    module: "accounts",
    label: "Ubah Akun COA",
    description: "Memperbarui nama, kategori, atau saldo awal akun COA.",
    isSensitive: false,
  },
  {
    code: "accounts.delete",
    module: "accounts",
    label: "Hapus Akun COA",
    description: "Menghapus akun dari Chart of Accounts secara permanen.",
    isSensitive: true,
  },

  // 10. petty_cash
  {
    code: "petty_cash.read",
    module: "petty_cash",
    label: "Lihat Kas Kecil",
    description: "Melihat mutasi pengeluaran dan saldo Kas Kecil.",
    isSensitive: false,
  },
  {
    code: "petty_cash.create",
    module: "petty_cash",
    label: "Catat Kas Kecil",
    description: "Mencatat transaksi pengeluaran Kas Kecil baru beserta jurnalnya.",
    isSensitive: false,
  },
  {
    code: "petty_cash.delete",
    module: "petty_cash",
    label: "Hapus Kas Kecil",
    description: "Menghapus transaksi pengeluaran Kas Kecil secara permanen.",
    isSensitive: true,
  },

  // 11. reports
  {
    code: "reports.read",
    module: "reports",
    label: "Lihat Laporan Keuangan",
    description: "Melihat dan mengekspor Neraca, Laba Rugi, Buku Besar, dan Rekap Hutang/Piutang.",
    isSensitive: false,
  },

  // 12. tax
  {
    code: "tax.read",
    module: "tax",
    label: "Lihat Kalkulator Pajak",
    description: "Melihat rekap kewajiban PPN bulanan, pajak masukan, dan status masa pajak.",
    isSensitive: false,
  },
  {
    code: "tax.update",
    module: "tax",
    label: "Ubah Status Masa Pajak",
    description: "Memperbarui pajak masukan, nomor NTPN, dan status pembayaran PPN bulanan.",
    isSensitive: false,
  },

  // 13. periods
  {
    code: "periods.read",
    module: "periods",
    label: "Lihat Periode Tutup Buku",
    description: "Melihat riwayat periode akuntansi yang telah ditutup maupun dibuka kembali.",
    isSensitive: false,
  },
  {
    code: "periods.close",
    module: "periods",
    label: "Tutup Buku Periode",
    description: "Menutup periode akuntansi bulanan/tahunan dan mengunci mutasi jurnal.",
    isSensitive: true,
  },
  {
    code: "periods.reopen",
    module: "periods",
    label: "Buka Kembali Periode",
    description: "Membuka kembali periode akuntansi yang sebelumnya telah ditutup.",
    isSensitive: true,
  },

  // 14. master
  {
    code: "master.read",
    module: "master",
    label: "Lihat Master Data",
    description: "Melihat data Supplier, Klien, Plant, Bank, Kurir, PIC, dan Kode Hutang/Piutang.",
    isSensitive: false,
  },
  {
    code: "master.create",
    module: "master",
    label: "Tambah Master Data",
    description: "Menambahkan entri Master Data, kontak PIC, atau kode hutang/piutang baru.",
    isSensitive: false,
  },
  {
    code: "master.update",
    module: "master",
    label: "Ubah Master Data",
    description: "Memperbarui entri Master Data, kontak PIC, atau kode hutang/piutang.",
    isSensitive: false,
  },
  {
    code: "master.delete",
    module: "master",
    label: "Hapus Master Data",
    description: "Menghapus entri Master Data, kontak PIC, atau kode hutang/piutang secara permanen.",
    isSensitive: true,
  },

  // 15. company
  {
    code: "company.read",
    module: "company",
    label: "Lihat Profil & Config PT",
    description: "Melihat profil perusahaan, legalitas PT, dan konfigurasi SaaS tenant.",
    isSensitive: false,
  },
  {
    code: "company.update",
    module: "company",
    label: "Ubah Profil & Config PT",
    description: "Mengubah profil PT, dokumen legalitas, stempel/TTD, dan konfigurasi SaaS.",
    isSensitive: true,
  },

  // 16. users
  {
    code: "users.read",
    module: "users",
    label: "Lihat Manajemen User",
    description: "Melihat daftar akun pengguna dan role yang ditetapkan.",
    isSensitive: false,
  },
  {
    code: "users.manage",
    module: "users",
    label: "Kelola User & Role Akun",
    description: "Membuat, mengubah, menonaktifkan, atau menghapus akun pengguna serta menetapkan role.",
    isSensitive: true,
  },

  // 17. roles
  {
    code: "roles.read",
    module: "roles",
    label: "Lihat Role & Matrix RBAC",
    description: "Melihat daftar role dan matriks permission akses sistem.",
    isSensitive: false,
  },
  {
    code: "roles.manage",
    module: "roles",
    label: "Kelola Role & Permission",
    description: "Membuat, mengubah, menghapus role kustom dan mendelegasikan permission sensitif.",
    isSensitive: true,
  },

  // 18. settings
  {
    code: "settings.read",
    module: "settings",
    label: "Lihat Pengaturan Sistem",
    description: "Mengakses halaman Pengaturan Sistem, status backup, dan kontrol administrasi.",
    isSensitive: false,
  },
  {
    code: "backup.manage",
    module: "settings",
    label: "Kelola Cloud Backup",
    description: "Menghubungkan Google Drive dan mengeksekusi backup database terenkripsi.",
    isSensitive: true,
  },

  // 19. audit
  {
    code: "audit.read",
    module: "audit",
    label: "Lihat Audit Log",
    description: "Melihat riwayat audit trail aktivitas pengguna dan perubahan data.",
    isSensitive: false,
  },
] as const;

/**
 * High-privilege permissions kept OFF by default on non-SUPERADMIN/DEVELOPER preset roles.
 * Owner/Superadmin can explicitly delegate these to custom roles via `/roles`.
 */
export const SENSITIVE_PERMISSION_CODES: ReadonlySet<string> = new Set(
  PERMISSIONS_CATALOG.filter((p) => p.isSensitive).map((p) => p.code)
);

const ALL_PERMISSION_CODES: readonly string[] = PERMISSIONS_CATALOG.map(
  (p) => p.code
);

/**
 * The 7 system preset roles matching operational workflows (`AGENTS.md` §3.5 & Spec §7.2).
 */
export const SYSTEM_ROLE_PRESETS: readonly SystemRolePreset[] = [
  {
    code: "DEVELOPER",
    name: "System Developer",
    description:
      "Akses sistem penuh untuk engineering, maintenance, dan pemulihan darurat.",
    isSystem: true,
    badgeColor: "bg-slate-800 text-white border-slate-700",
    permissions: ALL_PERMISSION_CODES,
  },
  {
    code: "SUPERADMIN",
    name: "Superadmin (Owner / Direktur)",
    description:
      "Akses penuh semua menu, atur role user, profil & legalitas PT, approval, dan laporan.",
    isSystem: true,
    badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200",
    permissions: ALL_PERMISSION_CODES,
  },
  {
    code: "FINANCE",
    name: "Finance, Accounting & Tax",
    description:
      "Jurnal Umum, COA, Rekap Piutang, Neraca, Laba Rugi, Buku Besar, & upload Bukti Transfer.",
    isSystem: true,
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
    permissions: [
      "dashboard.read",
      "projects.read",
      "projects.create",
      "projects.update",
      "approvals.read",
      "approvals.create",
      "approvals.decide",
      "invoicing.read",
      "invoicing.issue",
      "disbursements.read",
      "disbursements.execute",
      "documents.read",
      "documents.create",
      "documents.update",
      "document_generator.read",
      "document_generator.create",
      "document_generator.update",
      "journal.read",
      "journal.create",
      "accounts.read",
      "accounts.create",
      "accounts.update",
      "petty_cash.read",
      "petty_cash.create",
      "reports.read",
      "tax.read",
      "tax.update",
      "periods.read",
      "master.read",
      "master.create",
      "master.update",
    ],
  },
  {
    code: "APPROVER",
    name: "Manager / Approver",
    description:
      "Review & setujui pengajuan dana serta pantau progres & margin seluruh project.",
    isSystem: true,
    badgeColor: "bg-blue-100 text-blue-800 border-blue-200",
    permissions: [
      "dashboard.read",
      "projects.read",
      "projects.update",
      "approvals.read",
      "approvals.create",
      "approvals.decide",
      "invoicing.read",
      "invoicing.issue",
      "disbursements.read",
      "disbursements.execute",
      "documents.read",
      "documents.create",
      "documents.update",
      "document_generator.read",
      "document_generator.create",
      "document_generator.update",
      "petty_cash.read",
    ],
  },
  {
    code: "INPUTTER",
    name: "Admin / General Inputter",
    description:
      "Input Project/PO, Harga Beli, update fase & dokumen proyek, serta buat Pengajuan.",
    isSystem: true,
    badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
    permissions: [
      "dashboard.read",
      "projects.read",
      "projects.create",
      "projects.update",
      "approvals.read",
      "approvals.create",
      "invoicing.read",
      "invoicing.issue",
      "disbursements.read",
      "disbursements.execute",
      "documents.read",
      "documents.create",
      "documents.update",
      "document_generator.read",
      "document_generator.create",
      "document_generator.update",
      "master.read",
      "master.create",
      "master.update",
    ],
  },
  {
    code: "PROCUREMENT",
    name: "Purchasing & Import",
    description:
      "Fokus pembelian barang lokal/impor, Supplier, Harga Beli, Marking Code, & Katalog.",
    isSystem: true,
    badgeColor: "bg-purple-100 text-purple-800 border-purple-200",
    permissions: [
      "dashboard.read",
      "projects.read",
      "projects.create",
      "projects.update",
      "approvals.read",
      "approvals.create",
      "disbursements.read",
      "disbursements.execute",
      "documents.read",
      "documents.create",
      "documents.update",
      "document_generator.read",
      "document_generator.create",
      "document_generator.update",
      "master.read",
      "master.create",
      "master.update",
    ],
  },
  {
    code: "LOGISTICS",
    name: "Warehouse & Logistics",
    description:
      "Fokus pengiriman ke Plant, upload SJ & BAST Cap Plant, QC gudang, & Biaya Kirim.",
    isSystem: true,
    badgeColor: "bg-cyan-100 text-cyan-800 border-cyan-200",
    permissions: [
      "dashboard.read",
      "projects.read",
      "projects.update",
      "approvals.read",
      "approvals.create",
      "documents.read",
      "documents.create",
      "documents.update",
      "document_generator.read",
      "document_generator.create",
      "document_generator.update",
    ],
  },
] as const;
