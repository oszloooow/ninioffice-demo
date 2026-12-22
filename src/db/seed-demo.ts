import { hashScryptPassword } from "@/lib/password";
import type { Database } from "@/db";
import {
  account as accountTable,
  accounts,
  companyInfo,
  roles,
  user as userTable,
  userRoles,
} from "@/db/schema";
import { seedRbac } from "@/db/seed-rbac";

/** Kata sandi akun demo (publik, hanya berlaku di sesi demo pengunjung). */
export const DEMO_PASSWORD = "demo1234";

export const DEMO_USERS = [
  { username: "owner", name: "Owner", title: "Direktur", role: "SUPERADMIN" },
  { username: "finance", name: "Finance", title: "Finance, Accounting & Tax", role: "FINANCE" },
  { username: "approver", name: "Approver", title: "Manager", role: "APPROVER" },
  { username: "admin", name: "Admin", title: "Admin Umum", role: "INPUTTER" },
  { username: "purchasing", name: "Purchasing", title: "Purchasing & Import", role: "PROCUREMENT" },
  { username: "gudang", name: "Gudang", title: "Warehouse & Logistik", role: "LOGISTICS" },
] as const;

const COA: Array<[string, string, string, string, boolean, "DEBIT" | "CREDIT"]> = [
  ["1000", "ASET", "NERACA", "ASET", true, "DEBIT"],
  ["1111", "Kas Kecil (Petty Cash)", "NERACA", "KAS DAN BANK", false, "DEBIT"],
  ["1112", "Bank Operasional", "NERACA", "KAS DAN BANK", false, "DEBIT"],
  ["1113", "Bank Cadangan", "NERACA", "KAS DAN BANK", false, "DEBIT"],
  ["1114", "Persediaan Barang Proyek", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1115", "Piutang Klien (PO Ditagih)", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1116", "Uang Muka Pembelian", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1201", "Peralatan Kantor", "NERACA", "ASET TETAP", false, "DEBIT"],
  ["2000", "KEWAJIBAN", "NERACA", "KEWAJIBAN", true, "CREDIT"],
  ["2100", "Hutang Usaha", "NERACA", "KEWAJIBAN LANCAR", false, "CREDIT"],
  ["2400", "Hutang Pajak (PPN dan PPh)", "NERACA", "KEWAJIBAN LANCAR", false, "CREDIT"],
  ["3000", "EKUITAS", "NERACA", "EKUITAS", true, "CREDIT"],
  ["3100", "Modal Disetor", "NERACA", "EKUITAS", false, "CREDIT"],
  ["3300", "Laba Ditahan", "NERACA", "EKUITAS", false, "CREDIT"],
  ["3400", "Laba Tahun Berjalan", "NERACA", "EKUITAS", false, "CREDIT"],
  ["4000", "PENDAPATAN", "LABA RUGI", "PENDAPATAN", true, "CREDIT"],
  ["4100", "Pendapatan Penjualan", "LABA RUGI", "PENDAPATAN", false, "CREDIT"],
  ["5000", "BEBAN DAN HARGA POKOK", "LABA RUGI", "BEBAN", true, "DEBIT"],
  ["5100", "Harga Pokok Pembelian (HPP)", "LABA RUGI", "HPP", false, "DEBIT"],
  ["5130", "Beban Operasional", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["5120", "Beban Listrik dan Internet", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["5150", "Beban Konsumsi", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["5160", "Beban ATK dan Perlengkapan", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["5170", "Pos Penampung Kas Kecil", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["5180", "Beban PPh", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["5200", "Beban Ongkos Kirim", "LABA RUGI", "HPP", false, "DEBIT"],
  ["5300", "Beban Biaya Platform", "LABA RUGI", "BEBAN", false, "DEBIT"],
];

/** Seed idempoten: izin dan role, profil perusahaan demo, akun per peran, COA, dan data master. */
export async function seedDemo(db: Database): Promise<void> {
  await seedRbac(db);

  await db
    .insert(companyInfo)
    .values({
      id: "main",
      name: "PT Demo Niniworks",
      subtitle: "Perusahaan contoh untuk demo Niniworks Office",
      city: "Jakarta",
      address: "Jl. Contoh Raya No. 1, Jakarta",
      phone: "021-5550100",
      email: "kontak@demo.niniworks.com",
      directorName: "Direktur Demo",
      directorTitle: "Direktur",
      npwp: "00.000.000.0-000.000",
      bankName: "Bank Contoh",
      bankAccountNumber: "0000000000",
      bankAccountHolder: "PT Demo Niniworks",
      letterheadHeaderUrl: "/templates/demo-kop-header.svg",
      letterheadFooterUrl: "/templates/demo-kop-footer.svg",
      stampUrl: "/templates/demo-stamp.svg",
      directorSignatureUrl: "/templates/demo-ttd.svg",
      sjSignatureUrl: "/templates/demo-ttd.svg",
      sjSignerName: "Penandatangan",
    })
    .onConflictDoNothing();

  await db
    .insert(accounts)
    .values(
      COA.map(([code, name, position, category, isHeader, normalBalance]) => ({
        code,
        name,
        position,
        category,
        isHeader,
        normalBalance,
      }))
    )
    .onConflictDoNothing();

  const roleRows = await db.select({ id: roles.id, code: roles.code }).from(roles);
  const roleId = new Map(roleRows.map((r) => [r.code, r.id]));
  const passwordHash = hashScryptPassword(DEMO_PASSWORD);

  for (const u of DEMO_USERS) {
    const id = `USR-DEMO-${u.username.toUpperCase()}`;
    await db
      .insert(userTable)
      .values({
        id,
        name: u.name,
        email: `${u.username}@local.internal`,
        emailVerified: true,
        username: u.username,
        displayUsername: u.username,
        title: u.title,
        active: true,
      })
      .onConflictDoNothing();
    await db
      .insert(accountTable)
      .values({ id: `acc-${id}`, accountId: id, providerId: "credential", userId: id, password: passwordHash })
      .onConflictDoNothing();
    const rid = roleId.get(u.role);
    if (rid) await db.insert(userRoles).values({ userId: id, roleId: rid }).onConflictDoNothing();
  }

  const { seedOperasional } = await import("./seed-operasional");
  await seedOperasional(db);
}
