import { hashScryptPassword } from "@/lib/password";
import type { Database } from "@/db";
import {
  account as accountTable,
  accounts,
  companyInfo,
  debtCodes,
  masterData,
  picContacts,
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
  ["1", "ASET", "NERACA", "ASET", true, "DEBIT"],
  ["1-1000", "Kas Kecil", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1-1100", "Bank Operasional", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1-1200", "Piutang Usaha", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1-1300", "Persediaan Barang Dagang", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1-1400", "Uang Muka Pembelian", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1-1500", "PPN Masukan", "NERACA", "ASET LANCAR", false, "DEBIT"],
  ["1-2000", "Peralatan Kantor", "NERACA", "ASET TETAP", false, "DEBIT"],
  ["2", "KEWAJIBAN", "NERACA", "KEWAJIBAN", true, "CREDIT"],
  ["2-1000", "Hutang Usaha", "NERACA", "KEWAJIBAN LANCAR", false, "CREDIT"],
  ["2-1100", "PPN Keluaran", "NERACA", "KEWAJIBAN LANCAR", false, "CREDIT"],
  ["2-1200", "Hutang Pajak", "NERACA", "KEWAJIBAN LANCAR", false, "CREDIT"],
  ["3", "EKUITAS", "NERACA", "EKUITAS", true, "CREDIT"],
  ["3-1000", "Modal Disetor", "NERACA", "EKUITAS", false, "CREDIT"],
  ["3-2000", "Laba Ditahan", "NERACA", "EKUITAS", false, "CREDIT"],
  ["4", "PENDAPATAN", "LABA RUGI", "PENDAPATAN", true, "CREDIT"],
  ["4-1000", "Penjualan Barang", "LABA RUGI", "PENDAPATAN", false, "CREDIT"],
  ["4-2000", "Pendapatan Jasa", "LABA RUGI", "PENDAPATAN", false, "CREDIT"],
  ["5", "HARGA POKOK", "LABA RUGI", "HPP", true, "DEBIT"],
  ["5-1000", "Harga Pokok Penjualan", "LABA RUGI", "HPP", false, "DEBIT"],
  ["5-2000", "Ongkos Kirim Pembelian", "LABA RUGI", "HPP", false, "DEBIT"],
  ["6", "BEBAN OPERASIONAL", "LABA RUGI", "BEBAN", true, "DEBIT"],
  ["6-1000", "Beban Gaji", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["6-1100", "Beban Sewa", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["6-1200", "Beban Listrik, Air, dan Internet", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["6-1300", "Beban Transportasi", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["6-1400", "Beban Perlengkapan Kantor", "LABA RUGI", "BEBAN", false, "DEBIT"],
  ["6-1500", "Beban Lain-lain", "LABA RUGI", "BEBAN", false, "DEBIT"],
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

  void masterData;
  void picContacts;
  void debtCodes;
}
