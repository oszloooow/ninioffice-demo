"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  FormGrid,
  Input,
  MoneyInput,
  PageHeader,
  Select,
  Switch,
  Tabs,
  formatRupiah,
  useToast,
  type ColumnDef,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import type { CashAccount, Client, CostCategory } from "@/lib/demo-store";
import { can } from "@/lib/rbac";

export default function MasterDataPage() {
  const {
    state,
    addCategory,
    toggleCategoryActive,
    addAccount,
    toggleAccountActive,
    addClient,
    toggleClientActive,
  } = useDemoStore();
  const { toast: push } = useToast();
  const canManage = can(state.role, "master:manage");

  // Quick-add Kategori
  const [catName, setCatName] = useState("");
  const [catGroup, setCatGroup] = useState<CostCategory["group"]>("operasional");
  const [catSection, setCatSection] = useState<CostCategory["section"]>("operasi");

  // Quick-add Rekening
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<CashAccount["type"]>("bank");
  const [accNum, setAccNum] = useState("");
  const [accBalance, setAccBalance] = useState<number | null>(0);

  // Quick-add Klien
  const [cliName, setCliName] = useState("");
  const [cliSector, setCliSector] = useState("");
  const [cliRole, setCliRole] = useState("");
  const [cliPhone, setCliPhone] = useState("");
  const [cliAddr, setCliAddr] = useState("");

  function handleAddCategory() {
    const res = addCategory({ name: catName, group: catGroup, section: catSection });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal menambah kategori", description: res.error });
      return;
    }
    push({ tone: "success", title: "Kategori ditambahkan", description: catName });
    setCatName("");
  }

  function handleAddAccount() {
    const res = addAccount({
      name: accName,
      type: accType,
      accountNumber: accNum,
      balance: accBalance ?? 0,
    });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal menambah rekening", description: res.error });
      return;
    }
    push({ tone: "success", title: "Rekening ditambahkan", description: accName });
    setAccName("");
    setAccNum("");
    setAccBalance(0);
  }

  function handleAddClient() {
    const res = addClient({
      name: cliName,
      sector: cliSector,
      contactRole: cliRole,
      phone: cliPhone,
      address: cliAddr,
    });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal menambah klien", description: res.error });
      return;
    }
    push({ tone: "success", title: "Klien ditambahkan", description: cliName });
    setCliName("");
    setCliSector("");
    setCliRole("");
    setCliPhone("");
    setCliAddr("");
  }

  const categoryCols: ColumnDef<CostCategory>[] = [
    {
      key: "name",
      header: "Nama Kategori",
      priority: 1,
      accessor: (c) => c.name,
      cell: (c) => <span className="font-semibold text-ink">{c.name}</span>,
    },
    {
      key: "group",
      header: "Kelompok",
      priority: 2,
      accessor: (c) => c.group,
      cell: (c) => (
        <div className="flex flex-wrap gap-1">
          <Badge tone="neutral" className="capitalize">
            {c.group}
          </Badge>
          {c.section === "pendanaan" && <Badge tone="info">Pendanaan</Badge>}
        </div>
      ),
    },
    {
      key: "active",
      header: "Status Aktif",
      priority: 1,
      align: "right",
      accessor: (c) => (c.isActive ? "Aktif" : "Nonaktif"),
      cell: (c) => (
        <div className="flex justify-end">
          <Switch
            checked={c.isActive}
            disabled={!canManage}
            label={c.isActive ? "Aktif" : "Nonaktif"}
            onCheckedChange={() => {
              const res = toggleCategoryActive(c.id);
              if (!res.ok) push({ tone: "danger", title: res.error ?? "Gagal" });
            }}
          />
        </div>
      ),
    },
  ];

  const accountCols: ColumnDef<CashAccount>[] = [
    {
      key: "name",
      header: "Rekening / Kas",
      priority: 1,
      accessor: (a) => `${a.name} ${a.accountNumber}`,
      cell: (a) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink">{a.name}</p>
          <p className="text-xs text-ink-subtle">{a.accountNumber}</p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Tipe",
      priority: 2,
      accessor: (a) => a.type,
      cell: (a) => (
        <Badge tone={a.type === "bank" ? "info" : "accent"}>
          {a.type === "bank" ? "Bank" : "Kas Kecil"}
        </Badge>
      ),
    },
    {
      key: "balance",
      header: "Saldo Saat Ini",
      priority: 1,
      align: "right",
      accessor: (a) => a.balance,
      cell: (a) => (
        <span className="font-bold tabular-nums text-ink">
          {formatRupiah(a.balance)}
        </span>
      ),
    },
    {
      key: "active",
      header: "Status Aktif",
      priority: 1,
      align: "right",
      accessor: (a) => (a.isActive ? "Aktif" : "Nonaktif"),
      cell: (a) => (
        <div className="flex justify-end">
          <Switch
            checked={a.isActive}
            disabled={!canManage}
            label={a.isActive ? "Aktif" : "Nonaktif"}
            onCheckedChange={() => {
              const res = toggleAccountActive(a.id);
              if (!res.ok) push({ tone: "danger", title: res.error ?? "Gagal" });
            }}
          />
        </div>
      ),
    },
  ];

  const clientCols: ColumnDef<Client>[] = [
    {
      key: "name",
      header: "Nama Klien",
      priority: 1,
      accessor: (c) => `${c.name} ${c.sector}`,
      cell: (c) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink">{c.name}</p>
          <p className="text-xs text-ink-subtle">{c.sector}</p>
        </div>
      ),
    },
    {
      key: "contact",
      header: "PIC & Kontak",
      priority: 2,
      accessor: (c) => `${c.contactRole} ${c.phone}`,
      cell: (c) => (
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink">{c.contactRole}</p>
          <p className="text-xs text-ink-subtle">{c.phone}</p>
        </div>
      ),
    },
    {
      key: "active",
      header: "Status Aktif",
      priority: 1,
      align: "right",
      accessor: (c) => (c.isActive ? "Aktif" : "Nonaktif"),
      cell: (c) => (
        <div className="flex justify-end">
          <Switch
            checked={c.isActive}
            disabled={!canManage}
            label={c.isActive ? "Aktif" : "Nonaktif"}
            onCheckedChange={() => {
              const res = toggleClientActive(c.id);
              if (!res.ok) push({ tone: "danger", title: res.error ?? "Gagal" });
            }}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Data"
        description="Kelola Kategori Biaya, Rekening/Kas, dan Daftar Klien. Item yang dinonaktifkan otomatis tersembunyi dari dropdown form baru tanpa menghapus riwayat lama."
        actions={
          !canManage ? (
            <Badge tone="neutral">Mode Lihat (Khusus Owner / Admin Keuangan)</Badge>
          ) : undefined
        }
      />

      <Tabs
        tabs={[
          {
            id: "kategori",
            label: `Kategori Biaya (${state.categories.length})`,
            content: (
              <div className="space-y-4">
                {canManage && (
                  <Card>
                    <CardHeader title="Tambah Kategori Cepat" />
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      <Input
                        label="Nama Kategori"
                        placeholder="Contoh: Perizinan & Legalitas"
                        value={catName}
                        onChange={(e) => setCatName(e.target.value)}
                        wrapperClassName="flex-1"
                      />
                      <Select
                        label="Kelompok"
                        value={catGroup}
                        onChange={(e) =>
                          setCatGroup(e.target.value as CostCategory["group"])
                        }
                        wrapperClassName="sm:w-44"
                      >
                        <option value="proyek">Proyek</option>
                        <option value="operasional">Operasional</option>
                        <option value="umum">Umum</option>
                      </Select>
                      <Select
                        label="Kelompok Laporan"
                        value={catSection}
                        onChange={(e) => setCatSection(e.target.value as CostCategory["section"])}
                        wrapperClassName="sm:w-44"
                      >
                        <option value="operasi">Operasi</option>
                        <option value="pendanaan">Pendanaan</option>
                      </Select>
                      <Button onClick={handleAddCategory}>
                        <Plus className="h-4 w-4" aria-hidden />
                        <span>Tambah</span>
                      </Button>
                    </div>
                  </Card>
                )}
                <DataTable
                  rows={state.categories}
                  columns={categoryCols}
                  rowKey={(c) => c.id}
                  searchPlaceholder="Cari kategori biaya..."
                />
              </div>
            ),
          },
          {
            id: "rekening",
            label: `Rekening & Kas (${state.accounts.length})`,
            content: (
              <div className="space-y-4">
                {canManage && (
                  <Card>
                    <CardHeader title="Tambah Rekening / Kas Cepat" />
                    <div className="space-y-3">
                      <FormGrid>
                        <Input
                          label="Nama Rekening / Kas"
                          placeholder="Contoh: Kas Cabang Bandung"
                          value={accName}
                          onChange={(e) => setAccName(e.target.value)}
                        />
                        <Select
                          label="Tipe"
                          value={accType}
                          onChange={(e) =>
                            setAccType(e.target.value as CashAccount["type"])
                          }
                        >
                          <option value="bank">Bank</option>
                          <option value="kas_kecil">Kas Kecil</option>
                        </Select>
                      </FormGrid>
                      <FormGrid>
                        <Input
                          label="No. Rekening / Lokasi"
                          placeholder="Contoh: BCA · 123-456-7890"
                          value={accNum}
                          onChange={(e) => setAccNum(e.target.value)}
                        />
                        <MoneyInput
                          label="Saldo Awal"
                          value={accBalance}
                          onValueChange={setAccBalance}
                        />
                      </FormGrid>
                      <div>
                        <Button onClick={handleAddAccount}>
                          <Plus className="h-4 w-4" aria-hidden />
                          <span>Tambah Rekening</span>
                        </Button>
                      </div>
                    </div>
                  </Card>
                )}
                <DataTable
                  rows={state.accounts}
                  columns={accountCols}
                  rowKey={(a) => a.id}
                  searchPlaceholder="Cari nama rekening atau nomor..."
                />
              </div>
            ),
          },
          {
            id: "klien",
            label: `Daftar Klien (${state.clients.length})`,
            content: (
              <div className="space-y-4">
                {canManage && (
                  <Card>
                    <CardHeader title="Tambah Klien Baru" />
                    <div className="space-y-3">
                      <FormGrid>
                        <Input
                          label="Nama Perusahaan / Klien"
                          placeholder="Contoh: PT Karya Logam Nusantara"
                          value={cliName}
                          onChange={(e) => setCliName(e.target.value)}
                        />
                        <Input
                          label="Bidang Usaha"
                          placeholder="Contoh: Manufaktur"
                          value={cliSector}
                          onChange={(e) => setCliSector(e.target.value)}
                        />
                      </FormGrid>
                      <FormGrid>
                        <Input
                          label="Jabatan PIC"
                          placeholder="Contoh: Procurement Manager"
                          value={cliRole}
                          onChange={(e) => setCliRole(e.target.value)}
                        />
                        <Input
                          label="Telepon"
                          placeholder="Contoh: 021-8890-1234"
                          value={cliPhone}
                          onChange={(e) => setCliPhone(e.target.value)}
                        />
                      </FormGrid>
                      <Input
                        label="Alamat"
                        placeholder="Alamat lengkap klien..."
                        value={cliAddr}
                        onChange={(e) => setCliAddr(e.target.value)}
                      />
                      <div>
                        <Button onClick={handleAddClient}>
                          <Plus className="h-4 w-4" aria-hidden />
                          <span>Tambah Klien</span>
                        </Button>
                      </div>
                    </div>
                  </Card>
                )}
                <DataTable
                  rows={state.clients}
                  columns={clientCols}
                  rowKey={(c) => c.id}
                  searchPlaceholder="Cari nama klien atau sektor..."
                />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
