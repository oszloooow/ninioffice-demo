import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { user as userTable, userRoles, roles } from "@/db/schema";
import { PERMISSIONS_CATALOG } from "@/lib/permissions-catalog";
import type { SessionContext } from "@/lib/session";
import { createMasterItem } from "@/services/master/master-service";
import { upsertPurchaseOrderWithItems } from "@/services/projects/po-service";
import { createApproval, decideApproval } from "@/services/approvals/approval-service";
import { createPettyCashExpense } from "@/services/accounting/petty-cash-service";
import { issuePoInvoice } from "@/services/invoicing/invoicing-service";
import { executeBatchDisbursement } from "@/services/disbursements/disbursement-service";
import { upsertDebtCode } from "@/services/master/debt-code-service";
import { createPicContact } from "@/services/master/pic-service";
import { closePeriod } from "@/services/accounting/period-service";
import { createJournal } from "@/services/accounting/journal-service";

function iso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

async function actorFor(db: Database, username: string): Promise<SessionContext> {
  const [u] = await db.select().from(userTable).where(eq(userTable.username, username));
  const rs = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, u.id));
  return {
    user: {
      id: u.id,
      username: u.username ?? username,
      displayUsername: u.displayUsername ?? username,
      name: u.name,
      email: "",
      emailVerified: true,
      title: u.title,
      phone: u.phone,
      bankName: u.bankName,
      accountNumber: u.accountNumber,
      accountHolder: u.accountHolder,
      active: true,
      isSystemDeveloper: false,
    },
    roleCodes: rs.map((r) => r.code),
    permissions: new Set(PERMISSIONS_CATALOG.map((p) => p.code)),
    isSuperOrDev: true,
  };
}

/** Data operasional contoh. Dibuat lewat layanan aplikasi supaya jurnal dan status konsisten. */
export async function seedOperasional(db: Database): Promise<void> {
  const owner = await actorFor(db, "owner");
  const approver = await actorFor(db, "approver");

  const master: Array<Parameters<typeof createMasterItem>[0]> = [
    { kind: "SUPPLIER", name: "Pemasok Elektrik Satu", phone: "021-5550201", address: "Kawasan Industri A, Bekasi", bankName: "Bank Contoh", accountNumber: "1110000001" },
    { kind: "SUPPLIER", name: "Pemasok Mekanik Dua", phone: "021-5550202", address: "Kawasan Industri B, Tangerang", bankName: "Bank Contoh", accountNumber: "1110000002" },
    { kind: "SUPPLIER", name: "Pemasok Safety Tiga", phone: "021-5550203", address: "Jl. Contoh No. 3, Jakarta", bankName: "Bank Contoh", accountNumber: "1110000003" },
    { kind: "CLIENT", name: "Klien Manufaktur A", address: "Kawasan Industri Timur" },
    { kind: "CLIENT", name: "Klien Energi B", address: "Kawasan Industri Barat" },
    { kind: "PLANT", name: "Plant Utara" },
    { kind: "PLANT", name: "Plant Selatan" },
    { kind: "SHIPPING", name: "Ekspedisi Cepat", trackingUrl: "https://contoh.example/lacak?resi=" },
    { kind: "SHIPPING", name: "Kurir Kargo Nusantara", trackingUrl: "https://contoh.example/kargo?resi=" },
    { kind: "UNIT", name: "EA" },
    { kind: "UNIT", name: "PCS" },
    { kind: "UNIT", name: "SET" },
    { kind: "BANK", name: "Bank Contoh" },
    { kind: "EXPENSE_CATEGORY", name: "Perlengkapan Kantor" },
    { kind: "EXPENSE_CATEGORY", name: "Transportasi" },
  ];
  for (const m of master) await createMasterItem(m, owner);

  const pos = [
    { no: "PO-DEMO-001", client: "Klien Manufaktur A", plant: "Plant Utara", ago: 70, items: [["Kabel Power 3x2.5mm", 120, "M", 18500, 14200, "Pemasok Elektrik Satu"], ["MCB 16A 1P", 40, "PCS", 64000, 47000, "Pemasok Elektrik Satu"]] },
    { no: "PO-DEMO-002", client: "Klien Energi B", plant: "Plant Selatan", ago: 55, items: [["Bearing 6205 ZZ", 60, "PCS", 38000, 27500, "Pemasok Mekanik Dua"], ["V-Belt B-52", 30, "PCS", 52000, 39000, "Pemasok Mekanik Dua"], ["Grease Pelumas 1kg", 24, "EA", 85000, 62000, "Pemasok Mekanik Dua"]] },
    { no: "PO-DEMO-003", client: "Klien Manufaktur A", plant: "Plant Utara", ago: 40, items: [["Sarung Tangan Safety", 200, "PCS", 14000, 9800, "Pemasok Safety Tiga"], ["Helm Safety Putih", 50, "EA", 72000, 51000, "Pemasok Safety Tiga"]] },
    { no: "PO-DEMO-004", client: "Klien Energi B", plant: "Plant Selatan", ago: 22, items: [["Kontaktor 25A", 12, "EA", 410000, 312000, "Pemasok Elektrik Satu"], ["Relay Thermal", 12, "EA", 295000, 221000, "Pemasok Elektrik Satu"]] },
    { no: "PO-DEMO-005", client: "Klien Manufaktur A", plant: "Plant Utara", ago: 9, items: [["Seal Mekanik 40mm", 20, "SET", 165000, 121000, "Pemasok Mekanik Dua"]] },
  ] as const;

  const created: Array<{ id: string; poNumber: string; codes: string[]; buyTotal: number; items: typeof pos[number]["items"] }> = [];
  for (const [idx, p] of pos.entries()) {
    const result = await upsertPurchaseOrderWithItems(
      {
        po: { poNumber: p.no, clientName: p.client, plant: p.plant, poDate: iso(p.ago), dueDate: iso(p.ago - 30), orderCategory: "BARANG", hasPpn: true, isPadi: false },
        items: p.items.map((it, n) => ({
          code: `DEMO-${idx + 1}${String.fromCharCode(65 + n)}`,
          name: it[0],
          qty: it[1],
          unit: it[2],
          poUnitPrice: it[3],
          // semua PO belum dibeli: modalnya diajukan lewat persetujuan.
          buyUnitPrice: 0,
          buyTotal: 0,
          supplierName: it[5],
        })),
      },
      owner
    );
    created.push({
      id: result.purchaseOrder.id,
      poNumber: p.no,
      codes: result.items.map((i) => i.code),
      buyTotal: p.items.reduce((a, it) => a + it[1] * it[4], 0),
      items: p.items,
    });
  }

  // Pengajuan dana modal beli: sebagian disetujui, satu menunggu, satu ditolak.
  const first = created[0];
  const reqs = [
    { po: created[0], decide: "approved" as const, ago: 65 },
    { po: created[1], decide: "approved" as const, ago: 50 },
    { po: created[2], decide: "approved" as const, ago: 36 },
    { po: created[3], decide: null, ago: 18 },
    { po: created[4], decide: "rejected" as const, ago: 6 },
  ];
  void first;
  for (const r of reqs) {
    const created1 = await createApproval(
      {
        date: iso(r.ago),
        title: `Modal beli ${r.po.poNumber}`,
        description: "Pembelian barang sesuai PO klien.",
        category: "MODAL_BELI",
        amount: r.po.buyTotal,
        poNumber: r.po.poNumber,
        projectCode: r.po.codes[0],
        vendorName: r.po.items[0][5],
        itemBreakdowns: r.po.items.map((it, n) => ({
          projectCode: r.po.codes[n],
          itemName: it[0],
          qty: it[1],
          unit: it[2],
          poUnitPrice: it[3],
          poTotal: it[1] * it[3],
          buyUnitPrice: it[4],
          buyTotal: it[1] * it[4],
          vendorName: it[5],
        })),
      },
      await actorFor(db, "admin")
    );
    if (r.decide) {
      await decideApproval(
        created1.id,
        {
          decision: r.decide,
          date: iso(r.ago - 1),
          reviewNotes: r.decide === "approved" ? "Disetujui sesuai PO." : "Harga beli perlu dinegosiasi ulang.",
        },
        approver
      );
    }
  }

  // Penagihan: PO 1 dan 2 sudah ditagih; PO 1 sudah dibayar klien (pencairan).
  for (const [n, po] of created.slice(0, 2).entries()) {
    await issuePoInvoice(
      po.id,
      { invoiceNumber: `INV/DEMO/${n + 1}/2026`, invoiceDate: iso(45 - n * 15) },
      await actorFor(db, "finance")
    );
  }
  await executeBatchDisbursement(
    { date: iso(20), bankAccount: "1112", items: [{ poId: created[0].id }], referenceNumber: "TRF-DEMO-001" },
    await actorFor(db, "finance")
  );

  const petty = [
    ["Beli kertas A4 dan tinta printer", 185000, "5160", 30],
    ["Tagihan internet kantor", 350000, "5120", 24],
    ["Konsumsi rapat bulanan", 240000, "5150", 12],
  ] as const;
  for (const [desc, amount, acc, ago] of petty) {
    await createPettyCashExpense({ date: iso(ago), description: desc, expenseAccount: acc, amount } as never, owner);
  }

  await createJournal({ date: iso(75), description: "Setoran modal awal", debitAccount: "1112", creditAccount: "3100", amount: 500000000 } as never, owner);
  await createJournal({ date: iso(74), description: "Pengisian kas kecil", debitAccount: "1111", creditAccount: "1112", amount: 5000000 } as never, owner);

  const pics = [
    { name: "PIC Pengadaan Utara", plant: "Plant Utara", company: "Klien Manufaktur A", role: "Pengadaan", phone: "0812-0000-0101", email: "pengadaan.utara@contoh.test" },
    { name: "PIC Gudang Utara", plant: "Plant Utara", company: "Klien Manufaktur A", role: "Penerima Barang", phone: "0812-0000-0102", email: "gudang.utara@contoh.test" },
    { name: "PIC Keuangan Selatan", plant: "Plant Selatan", company: "Klien Energi B", role: "Keuangan", phone: "0812-0000-0201", email: "keuangan.selatan@contoh.test" },
  ];
  for (const p of pics) await createPicContact(p as never, owner);

  await upsertDebtCode({ code: "HTG-PEMASOK-01", type: "HUTANG", ownerName: "Pemasok Elektrik Satu", openingBalance: 12500000, accountCode: "2100", notes: "Saldo awal hutang usaha" }, owner);
  await upsertDebtCode({ code: "HTG-PEMASOK-02", type: "HUTANG", ownerName: "Pemasok Mekanik Dua", openingBalance: 7800000, accountCode: "2100", notes: "Saldo awal hutang usaha" }, owner);
  await upsertDebtCode({ code: "PTG-KLIEN-01", type: "PIUTANG", ownerName: "Klien Manufaktur A", openingBalance: 20000000, accountCode: "1115", notes: "Saldo awal piutang" }, owner);

  // Tutup buku bulan pertama (bulan jurnal paling awal) sebagai contoh periode terkunci.
  const awal = new Date(iso(75));
  await closePeriod(
    { periodType: "MONTHLY", periodYear: awal.getFullYear(), periodMonth: awal.getMonth() + 1, notes: "Contoh tutup buku bulanan" },
    owner
  );
}
