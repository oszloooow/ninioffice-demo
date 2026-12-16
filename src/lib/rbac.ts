export type OfficeRole =
  | "owner"
  | "admin_keuangan"
  | "project_manager"
  | "staf_operasional";

export type OfficeAction =
  | "pengajuan:create"
  | "pengajuan:approve"
  | "pengajuan:reject"
  | "pengajuan:disburse"
  | "tagihan:create"
  | "tagihan:mark_paid"
  | "kas:mutate"
  | "proyek:manage"
  | "dokumen:generate"
  | "laporan:view"
  | "keuangan:view"
  | "master:manage";

export interface RoleOption {
  value: OfficeRole;
  label: string;
  description: string;
}

export const ROLE_OPTIONS: RoleOption[] = [
  {
    value: "owner",
    label: "Owner",
    description:
      "Akses penuh: setujui & cairkan dana, kelola tagihan, kas, proyek, laporan, dan master data.",
  },
  {
    value: "admin_keuangan",
    label: "Admin Keuangan",
    description:
      "Setujui & cairkan pengajuan dana, kelola invoice, kas/rekening, laporan, dan master data.",
  },
  {
    value: "project_manager",
    label: "Project Manager",
    description:
      "Ajukan dana, setujui/tolak pengajuan proyek (tanpa mencairkan), kelola proyek & cetak dokumen.",
  },
  {
    value: "staf_operasional",
    label: "Staf Operasional",
    description:
      "Ajukan permintaan dana operasional dan buat/cetak dokumen resmi.",
  },
];

const PERMISSIONS: Record<OfficeRole, ReadonlySet<OfficeAction>> = {
  owner: new Set<OfficeAction>([
    "pengajuan:create",
    "pengajuan:approve",
    "pengajuan:reject",
    "pengajuan:disburse",
    "tagihan:create",
    "tagihan:mark_paid",
    "kas:mutate",
    "proyek:manage",
    "dokumen:generate",
    "laporan:view",
    "keuangan:view",
    "master:manage",
  ]),
  admin_keuangan: new Set<OfficeAction>([
    "pengajuan:create",
    "pengajuan:approve",
    "pengajuan:reject",
    "pengajuan:disburse",
    "tagihan:create",
    "tagihan:mark_paid",
    "kas:mutate",
    "proyek:manage",
    "dokumen:generate",
    "laporan:view",
    "keuangan:view",
    "master:manage",
  ]),
  project_manager: new Set<OfficeAction>([
    "pengajuan:create",
    "pengajuan:approve",
    "pengajuan:reject",
    "proyek:manage",
    "dokumen:generate",
    "laporan:view",
  ]),
  staf_operasional: new Set<OfficeAction>([
    "pengajuan:create",
    "dokumen:generate",
  ]),
};

export function can(role: OfficeRole, action: OfficeAction): boolean {
  return PERMISSIONS[role]?.has(action) ?? false;
}

export function getRoleLabel(role: OfficeRole): string {
  return ROLE_OPTIONS.find((r) => r.value === role)?.label ?? role;
}
