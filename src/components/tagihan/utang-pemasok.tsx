"use client";

import { useState } from "react";
import { CheckCircle2, Plus } from "lucide-react";
import {
  ActionGroup,
  Badge,
  Button,
  DataTable,
  FormGrid,
  Input,
  Modal,
  MoneyInput,
  Select,
  formatRupiah,
  formatTanggal,
  useToast,
  type ColumnDef,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import { getActiveAccounts, getActiveCategories, todayIso, type VendorBill } from "@/lib/demo-store";
import { can } from "@/lib/rbac";

const daysFromToday = (n: number) => {
  const d = new Date(`${todayIso()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function UtangPemasok() {
  const { state, createVendorBill, payVendorBill } = useDemoStore();
  const { toast: push } = useToast();
  const canMutate = can(state.role, "kas:mutate");
  const accounts = getActiveAccounts(state);
  const categories = getActiveCategories(state);

  const [form, setForm] = useState<null | {
    vendorName: string;
    description: string;
    categoryId: string;
    projectId: string;
    date: string;
    dueDate: string;
    amount: number | null;
  }>(null);
  const [payTarget, setPayTarget] = useState<VendorBill | null>(null);
  const [accountId, setAccountId] = useState("");

  const set = (patch: Partial<NonNullable<typeof form>>) => setForm((f) => (f ? { ...f, ...patch } : f));

  function save() {
    if (!form) return;
    const res = createVendorBill({ ...form, amount: form.amount ?? 0 });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal mencatat utang", description: res.error });
      return;
    }
    push({ tone: "success", title: "Utang dicatat", description: form.vendorName });
    setForm(null);
  }

  function pay() {
    if (!payTarget) return;
    const res = payVendorBill(payTarget.id, accountId);
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal membayar", description: res.error });
      return;
    }
    push({ tone: "success", title: `${payTarget.number} lunas`, description: "Tercatat di Riwayat Kas." });
    setPayTarget(null);
  }

  const columns: ColumnDef<VendorBill>[] = [
    {
      key: "vendor",
      header: "Pemasok",
      priority: 1,
      accessor: (b) => `${b.vendorName} ${b.number} ${b.description}`,
      cell: (b) => (
        <div className="min-w-0">
          <p className="break-words font-bold text-ink">{b.vendorName}</p>
          <p className="break-words text-xs text-ink-subtle">
            {b.number} · {b.description}
          </p>
        </div>
      ),
    },
    {
      key: "dueDate",
      header: "Jatuh Tempo",
      priority: 3,
      accessor: (b) => b.dueDate,
      cell: (b) => <span className="text-xs text-ink-muted">{formatTanggal(b.dueDate)}</span>,
    },
    {
      key: "amount",
      header: "Nominal",
      priority: 1,
      align: "right",
      accessor: (b) => b.amount,
      cell: (b) => <span className="whitespace-nowrap font-bold tabular-nums text-ink">{formatRupiah(b.amount)}</span>,
    },
    {
      key: "status",
      header: "Status",
      priority: 1,
      accessor: (b) => (b.status === "lunas" ? "Lunas" : "Belum Lunas"),
      cell: (b) => (
        <Badge tone={b.status === "lunas" ? "success" : "warning"} dot>
          {b.status === "lunas" ? "Lunas" : "Belum Lunas"}
        </Badge>
      ),
    },
    {
      key: "aksi",
      header: "Aksi",
      priority: 1,
      sortable: false,
      searchable: false,
      align: "right",
      cell: (b) =>
        b.status === "belum_lunas" && canMutate ? (
          <ActionGroup>
            <Button
              size="sm"
              onClick={() => {
                setAccountId(accounts[0]?.id ?? "");
                setPayTarget(b);
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              <span>Bayar</span>
            </Button>
          </ActionGroup>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      {canMutate && (
        <div className="flex justify-end">
          <Button
            onClick={() =>
              setForm({
                vendorName: "",
                description: "",
                categoryId: categories[0]?.id ?? "",
                projectId: "",
                date: todayIso(),
                dueDate: daysFromToday(14),
                amount: null,
              })
            }
          >
            <Plus className="h-4 w-4" aria-hidden />
            <span>Catat Utang</span>
          </Button>
        </div>
      )}
      <DataTable
        rows={state.vendorBills}
        columns={columns}
        rowKey={(b) => b.id}
        searchPlaceholder="Cari pemasok atau nomor tagihan..."
        emptyTitle="Belum ada utang"
      />

      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title="Catat Utang Pemasok"
        footer={
          <>
            <Button variant="secondary" onClick={() => setForm(null)}>
              Batal
            </Button>
            <Button onClick={save}>Simpan Utang</Button>
          </>
        }
      >
        {form && (
          <div className="space-y-4">
            <Input label="Nama Pemasok" required value={form.vendorName} onChange={(e) => set({ vendorName: e.target.value })} />
            <Input label="Keterangan" required value={form.description} onChange={(e) => set({ description: e.target.value })} />
            <MoneyInput label="Nominal" required value={form.amount} onValueChange={(amount) => set({ amount })} />
            <FormGrid>
              <Input label="Tanggal Tagihan" type="date" max={todayIso()} value={form.date} onChange={(e) => set({ date: e.target.value })} />
              <Input label="Jatuh Tempo" type="date" min={form.date} value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
            </FormGrid>
            <FormGrid>
              <Select label="Kategori Biaya" value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select label="Proyek (Opsional)" value={form.projectId} onChange={(e) => set({ projectId: e.target.value })}>
                <option value="">Umum / Non-Proyek</option>
                {state.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </Select>
            </FormGrid>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Bayar Utang"
        description={payTarget ? `${payTarget.number}, ${formatRupiah(payTarget.amount)}` : ""}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayTarget(null)}>
              Batal
            </Button>
            <Button onClick={pay}>Bayar Sekarang</Button>
          </>
        }
      >
        <Select label="Bayar dari Rekening / Kas" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}, saldo {formatRupiah(a.balance)}
            </option>
          ))}
        </Select>
      </Modal>
    </div>
  );
}
