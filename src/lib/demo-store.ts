import { can, getRoleLabel, type OfficeRole } from "./rbac";

export const DEMO_STORAGE_KEY = "ninioffice_demo_state_v2";

export interface CompanyProfile {
  name: string;
  address: string;
  phone: string;
  email: string;
  bankInfo: string;
}

export interface CashAccount {
  id: string;
  name: string;
  type: "bank" | "kas_kecil";
  accountNumber: string;
  balance: number;
  openingBalance: number;
  openingDate: string;
  isActive: boolean;
}

export interface CostCategory {
  id: string;
  name: string;
  group: "proyek" | "operasional" | "umum";
  section: "operasi" | "pendanaan";
  isActive: boolean;
}

export interface Client {
  id: string;
  name: string;
  sector: string;
  contactRole: string;
  phone: string;
  address: string;
  isActive: boolean;
}

export type ProjectStatus = "aktif" | "selesai" | "ditunda";

export interface Project {
  id: string;
  code: string;
  name: string;
  clientId: string;
  contractValue: number;
  status: ProjectStatus;
  startDate: string;
  dueDate: string;
}

export type FundRequestStatus =
  | "menunggu"
  | "disetujui"
  | "dicairkan"
  | "ditolak";

export interface FundRequest {
  id: string;
  code: string;
  date: string;
  projectId: string;
  categoryId: string;
  title: string;
  notes: string;
  amount: number;
  status: FundRequestStatus;
  requestedBy: OfficeRole;
  reviewedBy?: OfficeRole;
  disbursedAccountId?: string;
  disbursedAt?: string;
  rejectReason?: string;
}

export interface InvoiceItem {
  description: string;
  qty: number;
  unitPrice: number;
}

export type InvoiceStatus = "belum_lunas" | "lunas";

export interface Invoice {
  id: string;
  number: string;
  date: string;
  dueDate: string;
  clientId: string;
  projectId: string;
  title: string;
  items: InvoiceItem[];
  amount: number;
  status: InvoiceStatus;
  kind: "pekerjaan" | "uang_muka";
  recognitions: { date: string; amount: number }[];
  paidAccountId?: string;
  paidAt?: string;
}

export interface VendorBill {
  id: string;
  number: string;
  date: string;
  dueDate: string;
  vendorName: string;
  categoryId: string;
  projectId?: string;
  description: string;
  amount: number;
  status: InvoiceStatus;
  paidAccountId?: string;
  paidAt?: string;
}

export type CashEntryType = "masuk" | "keluar" | "transfer";

export interface CashEntry {
  id: string;
  date: string;
  type: CashEntryType;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  projectId?: string;
  description: string;
  amount: number;
  refType?: "pengajuan" | "tagihan" | "utang" | "manual" | "transfer";
  incomeKind?: "usaha_lain" | "investasi";
  refCode?: string;
  actorRole: OfficeRole;
}

export interface ActivityItem {
  id: string;
  timestamp: string;
  actorRole: OfficeRole;
  module: "pengajuan" | "tagihan" | "kas" | "proyek" | "master";
  summary: string;
}

export interface DemoState {
  role: OfficeRole;
  accentColor: string;
  company: CompanyProfile;
  accounts: CashAccount[];
  categories: CostCategory[];
  clients: Client[];
  projects: Project[];
  requests: FundRequest[];
  invoices: Invoice[];
  vendorBills: VendorBill[];
  cashEntries: CashEntry[];
  activities: ActivityItem[];
}

export interface MutationResult {
  state: DemoState;
  error?: string;
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function addActivity(
  state: DemoState,
  module: ActivityItem["module"],
  summary: string,
): ActivityItem[] {
  const entry: ActivityItem = {
    id: makeId("act"),
    timestamp: new Date().toISOString(),
    actorRole: state.role,
    module,
    summary,
  };
  return [entry, ...state.activities].slice(0, 30);
}

export function createInitialState(): DemoState {
  return {
    role: "owner",
    accentColor: "var(--nw-preset-orange)",
    company: {
      name: "PT Nini Karya Mandiri",
      address: "Jl. Kemang Raya No. 48, Jakarta Selatan 12730",
      phone: "(021) 5550-1920",
      email: "administrasi@ninikarya.example",
      bankInfo: "Bank Mandiri 124-00-8812345-0 a.n. PT Nini Karya Mandiri",
    },
    accounts: [
      {
        id: "acc-ops",
        name: "Rekening Operasional Utama",
        type: "bank",
        accountNumber: "Mandiri · 124-00-8812345-0",
        balance: 185_000_000,
        openingBalance: 151_750_000,
        openingDate: "2026-10-31",
        isActive: true,
      },
      {
        id: "acc-proj",
        name: "Rekening Giro Proyek",
        type: "bank",
        accountNumber: "BCA · 521-098-4410",
        balance: 92_500_000,
        openingBalance: 66_000_000,
        openingDate: "2026-10-31",
        isActive: true,
      },
      {
        id: "acc-petty",
        name: "Kas Kecil Kantor (Petty Cash)",
        type: "kas_kecil",
        accountNumber: "Brankas Kasir Kantor",
        balance: 12_750_000,
        openingBalance: 8_150_000,
        openingDate: "2026-10-31",
        isActive: true,
      },
      {
        id: "acc-old",
        name: "Rekening Escrow Lama",
        type: "bank",
        accountNumber: "BNI · 009-112-8871",
        balance: 0,
        openingBalance: 0,
        openingDate: "2026-10-31",
        isActive: false,
      },
    ],
    categories: [
      {
        id: "cat-material",
        name: "Material & Perlengkapan Proyek",
        group: "proyek",
        section: "operasi",
        isActive: true,
      },
      {
        id: "cat-subkon",
        name: "Jasa Subkontraktor & Teknisi",
        group: "proyek",
        section: "operasi",
        isActive: true,
      },
      {
        id: "cat-transport",
        name: "Transportasi, BBM & Kirim Barang",
        group: "operasional",
        section: "operasi",
        isActive: true,
      },
      {
        id: "cat-konsumsi",
        name: "Akomodasi & Konsumsi Tim Lapangan",
        group: "operasional",
        section: "operasi",
        isActive: true,
      },
      {
        id: "cat-kantor",
        name: "Operasional Kantor & Utilitas",
        group: "umum",
        section: "operasi",
        isActive: true,
      },
      {
        id: "cat-legacy",
        name: "Biaya Promosi Cetak (Nonaktif)",
        group: "umum",
        section: "operasi",
        isActive: false,
      },
    ],
    clients: [
      {
        id: "cli-nusantara",
        name: "PT Nusantara Logistik",
        sector: "Logistik & Pergudangan",
        contactRole: "Procurement Manager",
        phone: "021-8891-4020",
        address: "Kawasan Industri MM2100, Cikarang Barat, Bekasi",
        isActive: true,
      },
      {
        id: "cli-graha",
        name: "CV Graha Sentosa",
        sector: "Konstruksi & Interior",
        contactRole: "Admin Proyek",
        phone: "022-7201-9910",
        address: "Jl. Soekarno-Hatta No. 214, Bandung",
        isActive: true,
      },
      {
        id: "cli-pangan",
        name: "PT Pangan Segar Sejahtera",
        sector: "Distribusi F&B",
        contactRole: "Finance Controller",
        phone: "031-8432-5510",
        address: "Jl. Rungkut Industri III No. 19, Surabaya",
        isActive: true,
      },
      {
        id: "cli-energi",
        name: "PT Energi Hijau Mandiri",
        sector: "Utilitas & Panel Surya",
        contactRole: "Operations Lead",
        phone: "021-7918-3302",
        address: "Jl. TB Simatupang Kav. 18, Jakarta Selatan",
        isActive: true,
      },
      {
        id: "cli-arsip",
        name: "CV Mitra Lama (Nonaktif)",
        sector: "Trading Umum",
        contactRole: "Admin Pembelian",
        phone: "021-5550-0011",
        address: "Jl. Gajah Mada No. 12, Jakarta Barat",
        isActive: false,
      },
    ],
    projects: [
      {
        id: "prj-001",
        code: "PRJ-2026-01",
        name: "Renovasi Gudang & Jaringan Cikarang",
        clientId: "cli-nusantara",
        contractValue: 240_000_000,
        status: "aktif",
        startDate: "2026-10-01",
        dueDate: "2027-01-31",
      },
      {
        id: "prj-002",
        code: "PRJ-2026-02",
        name: "Pengadaan & Instalasi Panel Kantor Bandung",
        clientId: "cli-graha",
        contractValue: 135_000_000,
        status: "aktif",
        startDate: "2026-11-05",
        dueDate: "2027-02-15",
      },
      {
        id: "prj-003",
        code: "PRJ-2026-03",
        name: "Pemeliharaan Cold Storage Surabaya",
        clientId: "cli-pangan",
        contractValue: 96_000_000,
        status: "aktif",
        startDate: "2026-11-15",
        dueDate: "2027-03-01",
      },
      {
        id: "prj-004",
        code: "PRJ-2026-04",
        name: "Audit & Kalibrasi Inverter Tahap 1",
        clientId: "cli-energi",
        contractValue: 68_000_000,
        status: "selesai",
        startDate: "2026-08-10",
        dueDate: "2026-11-20",
      },
    ],
    requests: [
      {
        id: "req-001",
        code: "PJD-2612-001",
        date: "2026-12-14",
        projectId: "prj-001",
        categoryId: "cat-material",
        title: "Pembelian Kabel Tray & Conduit Tahap 2",
        notes: "Dibutuhkan untuk area loading dock sebelum inspeksi Jumat.",
        amount: 14_500_000,
        status: "menunggu",
        requestedBy: "staf_operasional",
      },
      {
        id: "req-002",
        code: "PJD-2612-002",
        date: "2026-12-13",
        projectId: "prj-002",
        categoryId: "cat-transport",
        title: "Sewa Armada Kirim Panel & BBM Tol",
        notes: "Pengiriman dari gudang Jakarta ke lokasi proyek Bandung.",
        amount: 4_250_000,
        status: "menunggu",
        requestedBy: "project_manager",
      },
      {
        id: "req-003",
        code: "PJD-2612-003",
        date: "2026-12-12",
        projectId: "prj-003",
        categoryId: "cat-subkon",
        title: "DP Teknisi Pendingin & Kalibrasi Sensor",
        notes: "Sudah diverifikasi Project Manager, menunggu pencairan kas.",
        amount: 11_000_000,
        status: "disetujui",
        requestedBy: "staf_operasional",
        reviewedBy: "project_manager",
      },
      {
        id: "req-004",
        code: "PJD-2612-004",
        date: "2026-12-09",
        projectId: "prj-001",
        categoryId: "cat-konsumsi",
        title: "Akomodasi & Konsumsi Tim Lapangan Minggu 2",
        notes: "Tim 6 personel selama 5 hari kerja di Cikarang.",
        amount: 5_400_000,
        status: "dicairkan",
        requestedBy: "staf_operasional",
        reviewedBy: "owner",
        disbursedAccountId: "acc-petty",
        disbursedAt: "2026-12-10",
      },
      {
        id: "req-005",
        code: "PJD-2612-005",
        date: "2026-12-07",
        projectId: "prj-002",
        categoryId: "cat-material",
        title: "Cadangan Lampu Sorot Tambahan (Duplikat)",
        notes: "Pengajuan dobel dengan PO minggu sebelumnya.",
        amount: 3_800_000,
        status: "ditolak",
        requestedBy: "staf_operasional",
        reviewedBy: "admin_keuangan",
        rejectReason: "Sudah termasuk dalam pengadaan termin 1.",
      },
    ],
    invoices: [
      {
        id: "inv-001",
        number: "INV/NKM/2026/12-001",
        date: "2026-12-02",
        dueDate: "2026-12-18",
        clientId: "cli-nusantara",
        projectId: "prj-001",
        title: "Termin 2 — Pekerjaan Jaringan & Gudang Cikarang",
        items: [
          {
            description: "Instalasi Panel & Kabel Tray Area Utama",
            qty: 1,
            unitPrice: 48_000_000,
          },
          {
            description: "Pengujian & Sertifikasi Beban Listrik",
            qty: 1,
            unitPrice: 12_000_000,
          },
        ],
        amount: 60_000_000,
        status: "belum_lunas",
        kind: "pekerjaan",
        recognitions: [],
      },
      {
        id: "inv-002",
        number: "INV/NKM/2026/12-002",
        date: "2026-12-08",
        dueDate: "2026-12-23",
        clientId: "cli-graha",
        projectId: "prj-002",
        title: "Termin 1 (DP 40%) — Instalasi Panel Bandung",
        items: [
          {
            description: "Pengadaan Box Panel & MCB Industri",
            qty: 4,
            unitPrice: 11_000_000,
          },
          {
            description: "Mobilisasi & Persiapan Lokasi",
            qty: 1,
            unitPrice: 10_000_000,
          },
        ],
        amount: 54_000_000,
        status: "belum_lunas",
        kind: "uang_muka",
        recognitions: [],
      },
      {
        id: "inv-003",
        number: "INV/NKM/2026/12-003",
        date: "2026-12-10",
        dueDate: "2026-12-28",
        clientId: "cli-pangan",
        projectId: "prj-003",
        title: "Tagihan Pemeliharaan Bulanan Desember",
        items: [
          {
            description: "Preventive Maintenance Unit Chiller (3 Unit)",
            qty: 3,
            unitPrice: 8_000_000,
          },
        ],
        amount: 24_000_000,
        status: "belum_lunas",
        kind: "pekerjaan",
        recognitions: [],
      },
      {
        id: "inv-004",
        number: "INV/NKM/2026/11-014",
        date: "2026-11-12",
        dueDate: "2026-11-26",
        clientId: "cli-nusantara",
        projectId: "prj-001",
        title: "Termin 1 (DP 35%) — Renovasi Gudang Cikarang",
        items: [
          {
            description: "Uang Muka Pekerjaan Renovasi & Jaringan",
            qty: 1,
            unitPrice: 84_000_000,
          },
        ],
        amount: 84_000_000,
        status: "lunas",
        kind: "uang_muka",
        recognitions: [{ date: "2026-11-30", amount: 33_600_000 }],
        paidAccountId: "acc-ops",
        paidAt: "2026-11-21",
      },
      {
        id: "inv-005",
        number: "INV/NKM/2026/11-018",
        date: "2026-11-18",
        dueDate: "2026-12-02",
        clientId: "cli-energi",
        projectId: "prj-004",
        title: "Pelunasan — Audit & Kalibrasi Inverter Tahap 1",
        items: [
          {
            description: "Jasa Audit & Kalibrasi 12 Unit Inverter",
            qty: 12,
            unitPrice: 3_500_000,
          },
          {
            description: "Laporan Teknis & Berita Acara Serah Terima",
            qty: 1,
            unitPrice: 6_000_000,
          },
        ],
        amount: 48_000_000,
        status: "lunas",
        kind: "pekerjaan",
        recognitions: [],
        paidAccountId: "acc-proj",
        paidAt: "2026-11-29",
      },
    ],
    vendorBills: [
      {
        id: "vb-001",
        number: "TGH-2612-001",
        date: "2026-12-11",
        dueDate: "2026-12-25",
        vendorName: "Pemasok Material",
        categoryId: "cat-material",
        projectId: "prj-001",
        description: "Material kabel dan conduit proyek Cikarang",
        amount: 18_000_000,
        status: "belum_lunas",
      },
    ],
    cashEntries: [
      {
        id: "csh-001",
        date: "2026-12-10",
        type: "keluar",
        accountId: "acc-petty",
        categoryId: "cat-konsumsi",
        projectId: "prj-001",
        description: "Pencairan PJD-2612-004: Akomodasi & Konsumsi Tim Lapangan",
        amount: 5_400_000,
        refType: "pengajuan",
        refCode: "PJD-2612-004",
        actorRole: "admin_keuangan",
      },
      {
        id: "csh-002",
        date: "2026-12-06",
        type: "transfer",
        accountId: "acc-ops",
        toAccountId: "acc-petty",
        description: "Isi ulang Kas Kecil Kantor Desember",
        amount: 10_000_000,
        refType: "transfer",
        actorRole: "admin_keuangan",
      },
      {
        id: "csh-003",
        date: "2026-12-04",
        type: "keluar",
        accountId: "acc-ops",
        categoryId: "cat-kantor",
        description: "Listrik, Internet Fiber & Sewa Ruang Kantor Desember",
        amount: 8_750_000,
        refType: "manual",
        actorRole: "admin_keuangan",
      },
      {
        id: "csh-004",
        date: "2026-12-01",
        type: "keluar",
        accountId: "acc-proj",
        categoryId: "cat-material",
        projectId: "prj-002",
        description: "Pembelian Material Box Panel & Busbar Proyek Bandung",
        amount: 21_500_000,
        refType: "manual",
        actorRole: "owner",
      },
      {
        id: "csh-005",
        date: "2026-11-29",
        type: "masuk",
        accountId: "acc-proj",
        projectId: "prj-004",
        description: "Pelunasan Invoice INV/NKM/2026/11-018 (PT Energi Hijau Mandiri)",
        amount: 48_000_000,
        refType: "tagihan",
        refCode: "INV/NKM/2026/11-018",
        actorRole: "admin_keuangan",
      },
      {
        id: "csh-006",
        date: "2026-11-25",
        type: "keluar",
        accountId: "acc-ops",
        categoryId: "cat-subkon",
        projectId: "prj-001",
        description: "Termin 1 Subkontraktor Instalasi Gudang Cikarang",
        amount: 32_000_000,
        refType: "manual",
        actorRole: "owner",
      },
      {
        id: "csh-007",
        date: "2026-11-21",
        type: "masuk",
        accountId: "acc-ops",
        projectId: "prj-001",
        description: "Pelunasan Invoice INV/NKM/2026/11-014 (PT Nusantara Logistik)",
        amount: 84_000_000,
        refType: "tagihan",
        refCode: "INV/NKM/2026/11-014",
        actorRole: "admin_keuangan",
      },
    ],
    activities: [
      {
        id: "act-1",
        timestamp: "2026-12-14T09:15:00.000Z",
        actorRole: "staf_operasional",
        module: "pengajuan",
        summary: "Mengajukan dana PJD-2612-001 sebesar Rp 14.500.000",
      },
      {
        id: "act-2",
        timestamp: "2026-12-13T14:30:00.000Z",
        actorRole: "project_manager",
        module: "pengajuan",
        summary: "Menyetujui pengajuan PJD-2612-003 (siap dicairkan)",
      },
      {
        id: "act-3",
        timestamp: "2026-12-10T11:00:00.000Z",
        actorRole: "admin_keuangan",
        module: "kas",
        summary: "Mencairkan PJD-2612-004 dari Kas Kecil sebesar Rp 5.400.000",
      },
      {
        id: "act-4",
        timestamp: "2026-12-10T08:45:00.000Z",
        actorRole: "admin_keuangan",
        module: "tagihan",
        summary: "Menerbitkan invoice INV/NKM/2026/12-003 untuk PT Pangan Segar Sejahtera",
      },
      {
        id: "act-5",
        timestamp: "2026-11-29T16:10:00.000Z",
        actorRole: "admin_keuangan",
        module: "tagihan",
        summary: "Menandai lunas INV/NKM/2026/11-018 (+Rp 48.000.000 ke Rekening Giro Proyek)",
      },
    ],
  };
}

// ---------- Selectors ----------

export function getActiveAccounts(state: DemoState): CashAccount[] {
  return state.accounts.filter((a) => a.isActive);
}

export function getActiveCategories(state: DemoState): CostCategory[] {
  return state.categories.filter((c) => c.isActive);
}

export function getActiveClients(state: DemoState): Client[] {
  return state.clients.filter((c) => c.isActive);
}

/** Termasuk rekening nonaktif: menonaktifkan tidak menghilangkan uangnya (sama dengan Neraca). */
export function getTotalCash(state: DemoState): number {
  return state.accounts.reduce((sum, a) => sum + a.balance, 0);
}

export function getUnpaidInvoicesTotal(state: DemoState): number {
  return state.invoices
    .filter((i) => i.status === "belum_lunas")
    .reduce((sum, i) => sum + i.amount, 0);
}

export function getPendingRequestsCount(state: DemoState): number {
  return state.requests.filter(
    (r) => r.status === "menunggu" || r.status === "disetujui",
  ).length;
}

export function getPendingRequestsTotal(state: DemoState): number {
  return state.requests
    .filter((r) => r.status === "menunggu" || r.status === "disetujui")
    .reduce((sum, r) => sum + r.amount, 0);
}

export function getActiveProjectsCount(state: DemoState): number {
  return state.projects.filter((p) => p.status === "aktif").length;
}

export function getProjectRealization(state: DemoState, projectId: string): number {
  return state.cashEntries
    .filter((e) => e.type === "keluar" && e.projectId === projectId)
    .reduce((sum, e) => sum + e.amount, 0);
}

/** Biaya proyek secara akrual: kas keluar ditambah utang pemasok yang belum dibayar. */
export function getProjectCost(state: DemoState, projectId: string): number {
  return state.vendorBills
    .filter((b) => b.status === "belum_lunas" && b.projectId === projectId)
    .reduce((sum, b) => sum + b.amount, getProjectRealization(state, projectId));
}

export function getProjectIncome(state: DemoState, projectId: string): number {
  return state.cashEntries
    .filter((e) => e.type === "masuk" && e.projectId === projectId)
    .reduce((sum, e) => sum + e.amount, 0);
}

export function getCashflowSummary(state: DemoState): {
  totalIn: number;
  totalOut: number;
  netCashflow: number;
} {
  let totalIn = 0;
  let totalOut = 0;
  for (const e of state.cashEntries) {
    if (e.type === "masuk") totalIn += e.amount;
    else if (e.type === "keluar") totalOut += e.amount;
  }
  return { totalIn, totalOut, netCashflow: totalIn - totalOut };
}

// ---------- Mutations ----------

export function submitFundRequest(
  state: DemoState,
  input: {
    projectId: string;
    categoryId: string;
    title: string;
    notes: string;
    amount: number;
  },
): MutationResult {
  if (!can(state.role, "pengajuan:create")) {
    return { state, error: `Peran ${getRoleLabel(state.role)} tidak diizinkan mengajukan dana.` };
  }
  const title = input.title.trim();
  const amount = Math.round(input.amount);
  if (!title) return { state, error: "Keperluan pengajuan wajib diisi." };
  if (amount <= 0) return { state, error: "Nominal pengajuan harus lebih dari Rp 0." };

  const seq = String(state.requests.length + 1).padStart(3, "0");
  const code = `PJD-2612-${seq}`;
  const req: FundRequest = {
    id: makeId("req"),
    code,
    date: todayIso(),
    projectId: input.projectId,
    categoryId: input.categoryId,
    title,
    notes: input.notes.trim(),
    amount,
    status: "menunggu",
    requestedBy: state.role,
  };

  return {
    state: {
      ...state,
      requests: [req, ...state.requests],
      activities: addActivity(
        state,
        "pengajuan",
        `Mengajukan dana ${code} (${title})`,
      ),
    },
  };
}

export function approveFundRequest(state: DemoState, id: string): MutationResult {
  if (!can(state.role, "pengajuan:approve")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak memiliki izin menyetujui pengajuan.`,
    };
  }
  const target = state.requests.find((r) => r.id === id);
  if (!target) return { state, error: "Pengajuan tidak ditemukan." };
  if (target.status !== "menunggu") {
    return { state, error: "Hanya pengajuan berstatus Menunggu yang dapat disetujui." };
  }

  return {
    state: {
      ...state,
      requests: state.requests.map((r) =>
        r.id === id ? { ...r, status: "disetujui", reviewedBy: state.role } : r,
      ),
      activities: addActivity(
        state,
        "pengajuan",
        `Menyetujui pengajuan ${target.code} (siap dicairkan)`,
      ),
    },
  };
}

export function rejectFundRequest(
  state: DemoState,
  id: string,
  reason: string,
): MutationResult {
  if (!can(state.role, "pengajuan:reject")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak memiliki izin menolak pengajuan.`,
    };
  }
  const target = state.requests.find((r) => r.id === id);
  if (!target) return { state, error: "Pengajuan tidak ditemukan." };
  if (target.status !== "menunggu" && target.status !== "disetujui") {
    return { state, error: "Pengajuan ini tidak dapat ditolak lagi." };
  }

  return {
    state: {
      ...state,
      requests: state.requests.map((r) =>
        r.id === id
          ? {
              ...r,
              status: "ditolak",
              reviewedBy: state.role,
              rejectReason: reason.trim() || "Ditolak oleh pemeriksa.",
            }
          : r,
      ),
      activities: addActivity(
        state,
        "pengajuan",
        `Menolak pengajuan ${target.code}`,
      ),
    },
  };
}

export function disburseFundRequest(
  state: DemoState,
  id: string,
  accountId: string,
): MutationResult {
  if (!can(state.role, "pengajuan:disburse")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak diizinkan mencairkan dana.`,
    };
  }
  const target = state.requests.find((r) => r.id === id);
  if (!target) return { state, error: "Pengajuan tidak ditemukan." };
  if (target.status !== "disetujui" && target.status !== "menunggu") {
    return { state, error: "Pengajuan ini sudah diproses." };
  }

  const account = state.accounts.find((a) => a.id === accountId && a.isActive);
  if (!account) return { state, error: "Rekening sumber tidak ditemukan atau nonaktif." };
  if (account.balance < target.amount) {
    return {
      state,
      error: `Saldo ${account.name} tidak mencukupi untuk pencairan ini.`,
    };
  }

  const today = todayIso();
  const entry: CashEntry = {
    id: makeId("csh"),
    date: today,
    type: "keluar",
    accountId: account.id,
    categoryId: target.categoryId,
    projectId: target.projectId,
    description: `Pencairan ${target.code}: ${target.title}`,
    amount: target.amount,
    refType: "pengajuan",
    refCode: target.code,
    actorRole: state.role,
  };

  return {
    state: {
      ...state,
      requests: state.requests.map((r) =>
        r.id === id
          ? {
              ...r,
              status: "dicairkan",
              reviewedBy: r.reviewedBy ?? state.role,
              disbursedAccountId: account.id,
              disbursedAt: today,
            }
          : r,
      ),
      accounts: state.accounts.map((a) =>
        a.id === account.id ? { ...a, balance: a.balance - target.amount } : a,
      ),
      cashEntries: [entry, ...state.cashEntries],
      activities: addActivity(
        state,
        "kas",
        `Mencairkan ${target.code} dari ${account.name}`,
      ),
    },
  };
}

export function createInvoice(
  state: DemoState,
  input: {
    clientId: string;
    projectId: string;
    title: string;
    dueDate: string;
    items: InvoiceItem[];
    kind?: Invoice["kind"];
  },
): MutationResult {
  if (!can(state.role, "tagihan:create")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak diizinkan membuat tagihan.`,
    };
  }
  const title = input.title.trim();
  const validItems = input.items.filter(
    (it) => it.description.trim() && it.qty > 0 && it.unitPrice > 0,
  );
  if (!title) return { state, error: "Judul tagihan wajib diisi." };
  if (validItems.length === 0) {
    return { state, error: "Minimal harus ada 1 rincian item tagihan." };
  }

  const amount = validItems.reduce(
    (sum, it) => sum + Math.round(it.qty * it.unitPrice),
    0,
  );
  const seq = String(state.invoices.length + 1).padStart(3, "0");
  const number = `INV/NKM/2026/12-${seq}`;

  const inv: Invoice = {
    id: makeId("inv"),
    number,
    date: todayIso(),
    dueDate: input.dueDate || todayIso(),
    clientId: input.clientId,
    projectId: input.projectId,
    title,
    items: validItems.map((it) => ({
      description: it.description.trim(),
      qty: Math.round(it.qty),
      unitPrice: Math.round(it.unitPrice),
    })),
    amount,
    status: "belum_lunas",
    kind: input.kind ?? "pekerjaan",
    recognitions: [],
  };

  return {
    state: {
      ...state,
      invoices: [inv, ...state.invoices],
      activities: addActivity(
        state,
        "tagihan",
        `Menerbitkan invoice ${number} (${title})`,
      ),
    },
  };
}

export function markInvoicePaid(
  state: DemoState,
  id: string,
  accountId: string,
): MutationResult {
  if (!can(state.role, "tagihan:mark_paid")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak diizinkan menandai invoice lunas.`,
    };
  }
  const inv = state.invoices.find((i) => i.id === id);
  if (!inv) return { state, error: "Invoice tidak ditemukan." };
  if (inv.status === "lunas") return { state, error: "Invoice sudah lunas." };

  const account = state.accounts.find((a) => a.id === accountId && a.isActive);
  if (!account) return { state, error: "Rekening tujuan tidak ditemukan atau nonaktif." };

  const clientName =
    state.clients.find((c) => c.id === inv.clientId)?.name ?? "Klien";
  const today = todayIso();

  const entry: CashEntry = {
    id: makeId("csh"),
    date: today,
    type: "masuk",
    accountId: account.id,
    projectId: inv.projectId,
    description: `Pelunasan Invoice ${inv.number} (${clientName})`,
    amount: inv.amount,
    refType: "tagihan",
    refCode: inv.number,
    actorRole: state.role,
  };

  return {
    state: {
      ...state,
      invoices: state.invoices.map((i) =>
        i.id === id
          ? { ...i, status: "lunas", paidAccountId: account.id, paidAt: today }
          : i,
      ),
      accounts: state.accounts.map((a) =>
        a.id === account.id ? { ...a, balance: a.balance + inv.amount } : a,
      ),
      cashEntries: [entry, ...state.cashEntries],
      activities: addActivity(
        state,
        "tagihan",
        `Menandai lunas ${inv.number} masuk ke ${account.name}`,
      ),
    },
  };
}

export function recordCashEntry(
  state: DemoState,
  input: {
    type: "masuk" | "keluar";
    accountId: string;
    categoryId?: string;
    projectId?: string;
    description: string;
    amount: number;
    incomeKind?: CashEntry["incomeKind"];
  },
): MutationResult {
  if (!can(state.role, "kas:mutate")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak diizinkan mencatat mutasi kas.`,
    };
  }
  const description = input.description.trim();
  const amount = Math.round(input.amount);
  if (!description) return { state, error: "Keterangan transaksi wajib diisi." };
  if (amount <= 0) return { state, error: "Nominal harus lebih dari Rp 0." };

  const account = state.accounts.find(
    (a) => a.id === input.accountId && a.isActive,
  );
  if (!account) return { state, error: "Rekening tidak ditemukan atau nonaktif." };
  if (input.type === "keluar" && account.balance < amount) {
    return { state, error: `Saldo ${account.name} tidak mencukupi.` };
  }

  const entry: CashEntry = {
    id: makeId("csh"),
    date: todayIso(),
    type: input.type,
    accountId: account.id,
    categoryId: input.categoryId || undefined,
    projectId: input.projectId || undefined,
    description,
    amount,
    refType: "manual",
    incomeKind: input.type === "masuk" ? (input.incomeKind ?? "usaha_lain") : undefined,
    actorRole: state.role,
  };

  return {
    state: {
      ...state,
      accounts: state.accounts.map((a) =>
        a.id === account.id
          ? {
              ...a,
              balance:
                input.type === "masuk" ? a.balance + amount : a.balance - amount,
            }
          : a,
      ),
      cashEntries: [entry, ...state.cashEntries],
      activities: addActivity(
        state,
        "kas",
        `Mencatat kas ${input.type} di ${account.name}: ${description}`,
      ),
    },
  };
}

export function transferCash(
  state: DemoState,
  input: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    description: string;
  },
): MutationResult {
  if (!can(state.role, "kas:mutate")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak diizinkan melakukan transfer kas.`,
    };
  }
  if (input.fromAccountId === input.toAccountId) {
    return { state, error: "Rekening asal dan tujuan tidak boleh sama." };
  }
  const amount = Math.round(input.amount);
  if (amount <= 0) return { state, error: "Nominal transfer harus lebih dari Rp 0." };

  const fromAcc = state.accounts.find(
    (a) => a.id === input.fromAccountId && a.isActive,
  );
  const toAcc = state.accounts.find(
    (a) => a.id === input.toAccountId && a.isActive,
  );
  if (!fromAcc || !toAcc) {
    return { state, error: "Rekening asal atau tujuan tidak aktif." };
  }
  if (fromAcc.balance < amount) {
    return { state, error: `Saldo ${fromAcc.name} tidak mencukupi.` };
  }

  const description =
    input.description.trim() || `Transfer dari ${fromAcc.name} ke ${toAcc.name}`;
  const entry: CashEntry = {
    id: makeId("csh"),
    date: todayIso(),
    type: "transfer",
    accountId: fromAcc.id,
    toAccountId: toAcc.id,
    description,
    amount,
    refType: "transfer",
    actorRole: state.role,
  };

  return {
    state: {
      ...state,
      accounts: state.accounts.map((a) => {
        if (a.id === fromAcc.id) return { ...a, balance: a.balance - amount };
        if (a.id === toAcc.id) return { ...a, balance: a.balance + amount };
        return a;
      }),
      cashEntries: [entry, ...state.cashEntries],
      activities: addActivity(
        state,
        "kas",
        `Transfer dari ${fromAcc.name} ke ${toAcc.name}`,
      ),
    },
  };
}

export function createProject(
  state: DemoState,
  input: {
    name: string;
    clientId: string;
    contractValue: number;
    startDate: string;
    dueDate: string;
  },
): MutationResult {
  if (!can(state.role, "proyek:manage")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak diizinkan menambah proyek.`,
    };
  }
  const name = input.name.trim();
  const contractValue = Math.round(input.contractValue);
  if (!name) return { state, error: "Nama proyek wajib diisi." };
  if (contractValue <= 0) {
    return { state, error: "Nilai kontrak harus lebih dari Rp 0." };
  }

  const seq = String(state.projects.length + 1).padStart(2, "0");
  const code = `PRJ-2026-${seq}`;
  const project: Project = {
    id: makeId("prj"),
    code,
    name,
    clientId: input.clientId,
    contractValue,
    status: "aktif",
    startDate: input.startDate || todayIso(),
    dueDate: input.dueDate || todayIso(),
  };

  return {
    state: {
      ...state,
      projects: [project, ...state.projects],
      activities: addActivity(state, "proyek", `Menambahkan proyek ${code}: ${name}`),
    },
  };
}

export function updateProjectStatus(
  state: DemoState,
  id: string,
  status: ProjectStatus,
): MutationResult {
  if (!can(state.role, "proyek:manage")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak diizinkan mengubah status proyek.`,
    };
  }
  const target = state.projects.find((p) => p.id === id);
  if (!target) return { state, error: "Proyek tidak ditemukan." };

  return {
    state: {
      ...state,
      projects: state.projects.map((p) => (p.id === id ? { ...p, status } : p)),
      activities: addActivity(
        state,
        "proyek",
        `Mengubah status ${target.code} menjadi ${status}`,
      ),
    },
  };
}

// ---------- Master Data CRUD + is_active ----------

export function addCategory(
  state: DemoState,
  input: {
    name: string;
    group: CostCategory["group"];
    section?: CostCategory["section"];
  },
): MutationResult {
  if (!can(state.role, "master:manage")) {
    return {
      state,
      error: `Peran ${getRoleLabel(state.role)} tidak diizinkan mengubah Master Data.`,
    };
  }
  const name = input.name.trim();
  if (!name) return { state, error: "Nama kategori wajib diisi." };
  const cat: CostCategory = {
    id: makeId("cat"),
    name,
    group: input.group,
    section: input.section ?? "operasi",
    isActive: true,
  };
  return {
    state: {
      ...state,
      categories: [cat, ...state.categories],
      activities: addActivity(state, "master", `Menambahkan kategori biaya: ${name}`),
    },
  };
}

export function toggleCategoryActive(state: DemoState, id: string): MutationResult {
  if (!can(state.role, "master:manage")) {
    return { state, error: "Tidak memiliki izin mengubah Master Data." };
  }
  return {
    state: {
      ...state,
      categories: state.categories.map((c) =>
        c.id === id ? { ...c, isActive: !c.isActive } : c,
      ),
    },
  };
}

export function addAccount(
  state: DemoState,
  input: {
    name: string;
    type: CashAccount["type"];
    accountNumber: string;
    balance: number;
  },
): MutationResult {
  if (!can(state.role, "master:manage")) {
    return { state, error: "Tidak memiliki izin mengubah Master Data." };
  }
  const name = input.name.trim();
  if (!name) return { state, error: "Nama rekening/kas wajib diisi." };
  const acc: CashAccount = {
    id: makeId("acc"),
    name,
    type: input.type,
    accountNumber: input.accountNumber.trim() || "-",
    balance: Math.max(0, Math.round(input.balance)),
    openingBalance: Math.max(0, Math.round(input.balance)),
    openingDate: todayIso(),
    isActive: true,
  };
  return {
    state: {
      ...state,
      accounts: [...state.accounts, acc],
      activities: addActivity(state, "master", `Menambahkan rekening/kas: ${name}`),
    },
  };
}

export function toggleAccountActive(state: DemoState, id: string): MutationResult {
  if (!can(state.role, "master:manage")) {
    return { state, error: "Tidak memiliki izin mengubah Master Data." };
  }
  return {
    state: {
      ...state,
      accounts: state.accounts.map((a) =>
        a.id === id ? { ...a, isActive: !a.isActive } : a,
      ),
    },
  };
}

export function addClient(
  state: DemoState,
  input: {
    name: string;
    sector: string;
    contactRole: string;
    phone: string;
    address: string;
  },
): MutationResult {
  if (!can(state.role, "master:manage")) {
    return { state, error: "Tidak memiliki izin mengubah Master Data." };
  }
  const name = input.name.trim();
  if (!name) return { state, error: "Nama klien wajib diisi." };
  const client: Client = {
    id: makeId("cli"),
    name,
    sector: input.sector.trim() || "Umum",
    contactRole: input.contactRole.trim() || "Admin Proyek",
    phone: input.phone.trim() || "-",
    address: input.address.trim() || "-",
    isActive: true,
  };
  return {
    state: {
      ...state,
      clients: [client, ...state.clients],
      activities: addActivity(state, "master", `Menambahkan klien: ${name}`),
    },
  };
}

export function toggleClientActive(state: DemoState, id: string): MutationResult {
  if (!can(state.role, "master:manage")) {
    return { state, error: "Tidak memiliki izin mengubah Master Data." };
  }
  return {
    state: {
      ...state,
      clients: state.clients.map((c) =>
        c.id === id ? { ...c, isActive: !c.isActive } : c,
      ),
    },
  };
}

// ---------- Utang pemasok dan uang muka ----------

export function createVendorBill(
  state: DemoState,
  input: {
    vendorName: string;
    categoryId: string;
    projectId?: string;
    description: string;
    date: string;
    dueDate: string;
    amount: number;
  },
): MutationResult {
  if (!can(state.role, "kas:mutate")) {
    return { state, error: `Peran ${getRoleLabel(state.role)} tidak diizinkan mencatat utang.` };
  }
  const vendorName = input.vendorName.trim();
  const description = input.description.trim();
  const amount = Math.round(input.amount);
  if (!vendorName) return { state, error: "Nama pemasok wajib diisi." };
  if (!description) return { state, error: "Keterangan wajib diisi." };
  if (!(amount > 0)) return { state, error: "Nominal harus lebih dari Rp 0." };
  if (!state.categories.some((c) => c.id === input.categoryId && c.isActive)) {
    return { state, error: "Pilih kategori biaya." };
  }
  if (!input.date || input.date > todayIso()) {
    return { state, error: "Tanggal tagihan tidak boleh di masa depan." };
  }
  if (!input.dueDate || input.dueDate < input.date) {
    return { state, error: "Jatuh tempo tidak boleh sebelum tanggal tagihan." };
  }
  const number = `TGH-${input.date.slice(2, 4)}${input.date.slice(5, 7)}-${String(state.vendorBills.length + 1).padStart(3, "0")}`;
  const bill: VendorBill = {
    id: makeId("vb"),
    number,
    date: input.date,
    dueDate: input.dueDate,
    vendorName,
    categoryId: input.categoryId,
    projectId: input.projectId || undefined,
    description,
    amount,
    status: "belum_lunas",
  };
  return {
    state: {
      ...state,
      vendorBills: [bill, ...state.vendorBills],
      activities: addActivity(state, "tagihan", `Mencatat utang ${number} ke ${vendorName}`),
    },
  };
}

export function payVendorBill(
  state: DemoState,
  id: string,
  accountId: string,
): MutationResult {
  if (!can(state.role, "kas:mutate")) {
    return { state, error: `Peran ${getRoleLabel(state.role)} tidak diizinkan membayar utang.` };
  }
  const bill = state.vendorBills.find((b) => b.id === id);
  if (!bill) return { state, error: "Tagihan pemasok tidak ditemukan." };
  if (bill.status === "lunas") return { state, error: "Tagihan sudah lunas." };
  const account = state.accounts.find((a) => a.id === accountId && a.isActive);
  if (!account) return { state, error: "Rekening tidak ditemukan atau nonaktif." };
  if (account.balance < bill.amount) {
    return { state, error: `Saldo ${account.name} tidak mencukupi.` };
  }
  const today = todayIso();
  const entry: CashEntry = {
    id: makeId("csh"),
    date: today,
    type: "keluar",
    accountId: account.id,
    categoryId: bill.categoryId,
    projectId: bill.projectId,
    description: `Bayar utang ${bill.number} (${bill.vendorName})`,
    amount: bill.amount,
    refType: "utang",
    refCode: bill.number,
    actorRole: state.role,
  };
  return {
    state: {
      ...state,
      vendorBills: state.vendorBills.map((b) =>
        b.id === id ? { ...b, status: "lunas", paidAccountId: account.id, paidAt: today } : b,
      ),
      accounts: state.accounts.map((a) =>
        a.id === account.id ? { ...a, balance: a.balance - bill.amount } : a,
      ),
      cashEntries: [entry, ...state.cashEntries],
      activities: addActivity(state, "kas", `Membayar utang ${bill.number} dari ${account.name}`),
    },
  };
}

export function recognizeRevenue(
  state: DemoState,
  invoiceId: string,
  input: { date: string; amount: number },
): MutationResult {
  if (!can(state.role, "tagihan:create")) {
    return { state, error: `Peran ${getRoleLabel(state.role)} tidak diizinkan mengakui pendapatan.` };
  }
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv || inv.kind !== "uang_muka") {
    return { state, error: "Hanya invoice uang muka yang bisa diakui bertahap." };
  }
  const amount = Math.round(input.amount);
  const remaining = inv.amount - inv.recognitions.reduce((n, r) => n + r.amount, 0);
  if (!(amount > 0)) return { state, error: "Nominal harus lebih dari Rp 0." };
  if (amount > remaining) return { state, error: "Nominal melebihi sisa uang muka." };
  if (!input.date || input.date < inv.date) {
    return { state, error: "Tanggal tidak boleh sebelum tanggal invoice." };
  }
  if (input.date > todayIso()) {
    return { state, error: "Tanggal tidak boleh di masa depan." };
  }
  return {
    state: {
      ...state,
      invoices: state.invoices.map((i) =>
        i.id === invoiceId
          ? { ...i, recognitions: [...i.recognitions, { date: input.date, amount }] }
          : i,
      ),
      activities: addActivity(state, "tagihan", `Mengakui pendapatan dari ${inv.number}`),
    },
  };
}

// ---------- sessionStorage helpers ----------

export function loadDemoState(): DemoState {
  if (typeof window === "undefined") return createInitialState();
  try {
    const raw = window.sessionStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    if (!parsed || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.projects)) {
      return createInitialState();
    }
    return {
      ...createInitialState(),
      ...parsed,
    };
  } catch {
    return createInitialState();
  }
}

export function saveDemoState(state: DemoState): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika sessionStorage penuh atau dibatasi browser
  }
}

export function clearDemoState(): DemoState {
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(DEMO_STORAGE_KEY);
    } catch {
      // Abaikan
    }
  }
  return createInitialState();
}
