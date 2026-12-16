"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Plus, Wallet } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  FormGrid,
  Input,
  Modal,
  MoneyInput,
  PageHeader,
  Select,
  formatRupiah,
  formatTanggal,
  useToast,
  type ColumnDef,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import {
  getActiveAccounts,
  getActiveCategories,
  type CashEntry,
} from "@/lib/demo-store";
import { can, getRoleLabel } from "@/lib/rbac";

export default function KasPage() {
  const { state, recordCashEntry, transferCash } = useDemoStore();
  const { toast: push } = useToast();

  const activeAccounts = useMemo(() => getActiveAccounts(state), [state]);
  const activeCategories = useMemo(() => getActiveCategories(state), [state]);
  const canMutate = can(state.role, "kas:mutate");

  const [entryOpen, setEntryOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  // Entry form
  const [entryType, setEntryType] = useState<"masuk" | "keluar">("keluar");
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState(activeCategories[0]?.id ?? "");
  const [projectId, setProjectId] = useState("");
  const [incomeKind, setIncomeKind] = useState<"usaha_lain" | "investasi">("usaha_lain");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState<number | null>(null);

  // Transfer form
  const [fromAccountId, setFromAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(
    activeAccounts[2]?.id ?? activeAccounts[1]?.id ?? "",
  );
  const [transferAmount, setTransferAmount] = useState<number | null>(null);
  const [transferDesc, setTransferDesc] = useState("");

  function handleSaveEntry() {
    const res = recordCashEntry({
      type: entryType,
      accountId,
      categoryId: entryType === "keluar" ? categoryId : undefined,
      projectId: projectId || undefined,
      incomeKind: entryType === "masuk" ? incomeKind : undefined,
      description,
      amount: amount ?? 0,
    });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal mencatat kas", description: res.error });
      return;
    }
    push({
      tone: "success",
      title: `Kas ${entryType} tercatat`,
      description: "Saldo rekening & Laporan Arus Kas otomatis diperbarui.",
    });
    setEntryOpen(false);
    setDescription("");
    setAmount(null);
  }

  function handleSaveTransfer() {
    const res = transferCash({
      fromAccountId,
      toAccountId,
      amount: transferAmount ?? 0,
      description: transferDesc,
    });
    if (!res.ok) {
      push({ tone: "danger", title: "Transfer gagal", description: res.error });
      return;
    }
    push({
      tone: "success",
      title: "Transfer antar rekening berhasil",
      description: "Saldo kedua rekening langsung diperbarui.",
    });
    setTransferOpen(false);
    setTransferAmount(null);
    setTransferDesc("");
  }

  const columns: ColumnDef<CashEntry>[] = [
    {
      key: "description",
      header: "Transaksi",
      priority: 1,
      accessor: (e) => `${e.date} ${e.description} ${e.refCode ?? ""}`,
      cell: (e) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink">{e.description}</p>
          <p className="text-xs text-ink-subtle">
            {formatTanggal(e.date)}
            {e.refCode ? ` · Ref: ${e.refCode}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "account",
      header: "Rekening",
      priority: 2,
      accessor: (e) => state.accounts.find((a) => a.id === e.accountId)?.name ?? "-",
      cell: (e) => {
        const from = state.accounts.find((a) => a.id === e.accountId)?.name ?? "-";
        const to = e.toAccountId
          ? state.accounts.find((a) => a.id === e.toAccountId)?.name
          : null;
        return (
          <span className="text-xs font-medium text-ink-muted">
            {to ? `${from} → ${to}` : from}
          </span>
        );
      },
    },
    {
      key: "actor",
      header: "Dicatat Oleh",
      priority: 3,
      accessor: (e) => getRoleLabel(e.actorRole),
      cell: (e) => (
        <span className="text-xs text-ink-subtle">{getRoleLabel(e.actorRole)}</span>
      ),
    },
    {
      key: "type",
      header: "Jenis",
      priority: 1,
      accessor: (e) => e.type,
      cell: (e) => (
        <Badge
          tone={
            e.type === "masuk"
              ? "success"
              : e.type === "keluar"
                ? "danger"
                : "info"
          }
          className="capitalize"
        >
          {e.type}
        </Badge>
      ),
    },
    {
      key: "amount",
      header: "Nominal",
      priority: 1,
      align: "right",
      accessor: (e) => e.amount,
      cell: (e) => (
        <span
          className={
            e.type === "masuk"
              ? "font-bold tabular-nums text-success"
              : e.type === "keluar"
                ? "font-bold tabular-nums text-danger"
                : "font-bold tabular-nums text-info"
          }
        >
          {e.type === "masuk" ? "+" : e.type === "keluar" ? "-" : ""}
          {formatRupiah(e.amount)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kas & Rekening"
        description="Pantau saldo bank operasional & petty cash. Setiap pencairan pengajuan dan invoice lunas otomatis tercatat di sini."
        actions={
          canMutate ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setFromAccountId(activeAccounts[0]?.id ?? "");
                  setToAccountId(activeAccounts[2]?.id ?? activeAccounts[1]?.id ?? "");
                  setTransferOpen(true);
                }}
              >
                <ArrowLeftRight className="h-4 w-4" aria-hidden />
                <span>Transfer</span>
              </Button>
              <Button
                onClick={() => {
                  setAccountId(activeAccounts[0]?.id ?? "");
                  setCategoryId(activeCategories[0]?.id ?? "");
                  setIncomeKind("usaha_lain");
                  setEntryOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden />
                <span>Catat Kas</span>
              </Button>
            </>
          ) : (
            <Badge tone="neutral">Mode Lihat (Khusus Owner / Admin Keuangan)</Badge>
          )
        }
      />

      {/* Kartu Saldo Rekening */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {activeAccounts.map((acc) => (
          <Card key={acc.id} className="flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">{acc.name}</p>
                <p className="truncate text-xs text-ink-subtle">{acc.accountNumber}</p>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-strong">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <div className="flex items-end justify-between gap-2">
              <p className="whitespace-nowrap text-[clamp(1.1rem,1.4vw,1.35rem)] font-extrabold tabular-nums text-ink">
                {formatRupiah(acc.balance)}
              </p>
              <Badge tone={acc.type === "bank" ? "info" : "accent"}>
                {acc.type === "bank" ? "Bank" : "Petty Cash"}
              </Badge>
            </div>
          </Card>
        ))}
      </div>

      {/* Tabel Mutasi */}
      <DataTable
        rows={state.cashEntries}
        columns={columns}
        rowKey={(e) => e.id}
        searchPlaceholder="Cari keterangan, rekening, nomor referensi..."
      />

      {/* Modal Catat Kas */}
      <Modal
        open={entryOpen}
        onClose={() => setEntryOpen(false)}
        title="Catat Kas Masuk / Keluar"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEntryOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleSaveEntry}>Simpan Mutasi</Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormGrid>
            <Select
              label="Jenis Mutasi"
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as "masuk" | "keluar")}
            >
              <option value="keluar">Kas Keluar</option>
              <option value="masuk">Kas Masuk</option>
            </Select>
            <Select
              label="Rekening / Kas"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatRupiah(acc.balance)})
                </option>
              ))}
            </Select>
          </FormGrid>

          <Input
            label="Keterangan"
            required
            placeholder="Contoh: Pembelian ATK & tinta printer kantor"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <MoneyInput
            label="Nominal"
            required
            value={amount}
            onValueChange={setAmount}
          />

          <FormGrid>
            {entryType === "masuk" && (
              <Select
                label="Jenis Pendapatan"
                value={incomeKind}
                onChange={(e) => setIncomeKind(e.target.value as "usaha_lain" | "investasi")}
              >
                <option value="usaha_lain">Usaha lain</option>
                <option value="investasi">Bunga dan investasi</option>
              </Select>
            )}
            {entryType === "keluar" && (
              <Select
                label="Kategori Biaya"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
            <Select
              label="Kaitkan Proyek (Opsional)"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">Umum / Non-Proyek</option>
              {state.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </Select>
          </FormGrid>
        </div>
      </Modal>

      {/* Modal Transfer */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer Antar Rekening"
        description="Memindahkan saldo antar rekening internal tanpa menggandakan catatan arus kas."
        footer={
          <>
            <Button variant="secondary" onClick={() => setTransferOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleSaveTransfer}>Proses Transfer</Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormGrid>
            <Select
              label="Dari Rekening"
              value={fromAccountId}
              onChange={(e) => setFromAccountId(e.target.value)}
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatRupiah(acc.balance)})
                </option>
              ))}
            </Select>
            <Select
              label="Ke Rekening"
              value={toAccountId}
              onChange={(e) => setToAccountId(e.target.value)}
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatRupiah(acc.balance)})
                </option>
              ))}
            </Select>
          </FormGrid>

          <MoneyInput
            label="Nominal Transfer"
            required
            value={transferAmount}
            onValueChange={setTransferAmount}
          />
          <Input
            label="Catatan"
            placeholder="Contoh: Isi ulang kas kecil mingguan"
            value={transferDesc}
            onChange={(e) => setTransferDesc(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
