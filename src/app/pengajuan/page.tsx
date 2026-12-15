"use client";

import { useMemo, useState } from "react";
import { Banknote, Check, Plus, XCircle } from "lucide-react";
import {
  Badge,
  ActionGroup,
  Button,
  DataTable,
  FormGrid,
  Input,
  Modal,
  MoneyInput,
  PageHeader,
  Select,
  Textarea,
  formatRupiah,
  formatTanggal,
  useToast,
  type BadgeTone,
  type ColumnDef,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import {
  getActiveAccounts,
  getActiveCategories,
  type FundRequest,
  type FundRequestStatus,
} from "@/lib/demo-store";
import { can, getRoleLabel } from "@/lib/rbac";

const STATUS_META: Record<FundRequestStatus, { label: string; tone: BadgeTone }> = {
  menunggu: { label: "Menunggu", tone: "warning" },
  disetujui: { label: "Disetujui", tone: "info" },
  dicairkan: { label: "Dicairkan", tone: "success" },
  ditolak: { label: "Ditolak", tone: "danger" },
};

export default function PengajuanPage() {
  const {
    state,
    submitFundRequest,
    approveFundRequest,
    rejectFundRequest,
    disburseFundRequest,
    addCategory,
  } = useDemoStore();
  const { toast: push } = useToast();

  const activeProjects = useMemo(
    () => state.projects.filter((p) => p.status !== "selesai"),
    [state.projects],
  );
  const activeCategories = useMemo(() => getActiveCategories(state), [state]);
  const activeAccounts = useMemo(() => getActiveAccounts(state), [state]);

  const [statusFilter, setStatusFilter] = useState<FundRequestStatus | "semua">("semua");
  const [createOpen, setCreateOpen] = useState(false);
  const [disburseTarget, setDisburseTarget] = useState<FundRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<FundRequest | null>(null);

  // Create form state
  const [projectId, setProjectId] = useState(activeProjects[0]?.id ?? state.projects[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState(activeCategories[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [notes, setNotes] = useState("");

  // Quick-add kategori inline
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatName, setQuickCatName] = useState("");

  // Disburse & Reject state
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [rejectReason, setRejectReason] = useState("");

  const canApprove = can(state.role, "pengajuan:approve");
  const canReject = can(state.role, "pengajuan:reject");
  const canDisburse = can(state.role, "pengajuan:disburse");
  const canMaster = can(state.role, "master:manage");

  const filteredRequests = useMemo(() => {
    if (statusFilter === "semua") return state.requests;
    return state.requests.filter((r) => r.status === statusFilter);
  }, [state.requests, statusFilter]);

  function openCreate() {
    setProjectId(activeProjects[0]?.id ?? state.projects[0]?.id ?? "");
    setCategoryId(activeCategories[0]?.id ?? "");
    setTitle("");
    setAmount(null);
    setNotes("");
    setQuickCatOpen(false);
    setQuickCatName("");
    setCreateOpen(true);
  }

  function handleQuickAddCategory() {
    if (!quickCatName.trim()) return;
    const res = addCategory({ name: quickCatName.trim(), group: "operasional" });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal menambah kategori", description: res.error });
      return;
    }
    push({ tone: "success", title: "Kategori ditambahkan", description: quickCatName.trim() });
    setQuickCatName("");
    setQuickCatOpen(false);
  }

  function handleSubmit() {
    const res = submitFundRequest({
      projectId,
      categoryId,
      title,
      notes,
      amount: amount ?? 0,
    });
    if (!res.ok) {
      push({ tone: "danger", title: "Pengajuan gagal", description: res.error });
      return;
    }
    push({
      tone: "success",
      title: "Pengajuan dana terkirim",
      description: "Menunggu persetujuan dari Project Manager / Admin Keuangan / Owner.",
    });
    setCreateOpen(false);
  }

  function handleApprove(req: FundRequest) {
    const res = approveFundRequest(req.id);
    if (!res.ok) {
      push({ tone: "danger", title: "Tidak dapat menyetujui", description: res.error });
      return;
    }
    push({
      tone: "success",
      title: `${req.code} disetujui`,
      description: "Siap dicairkan oleh Owner atau Admin Keuangan.",
    });
  }

  function handleConfirmDisburse() {
    if (!disburseTarget) return;
    const res = disburseFundRequest(disburseTarget.id, accountId);
    if (!res.ok) {
      push({ tone: "danger", title: "Pencairan gagal", description: res.error });
      return;
    }
    push({
      tone: "success",
      title: `${disburseTarget.code} dicairkan`,
      description: "Saldo rekening otomatis berkurang & tercatat di Riwayat Kas.",
    });
    setDisburseTarget(null);
  }

  function handleConfirmReject() {
    if (!rejectTarget) return;
    const res = rejectFundRequest(rejectTarget.id, rejectReason);
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal menolak", description: res.error });
      return;
    }
    push({ tone: "info", title: `${rejectTarget.code} ditolak` });
    setRejectTarget(null);
    setRejectReason("");
  }

  const columns: ColumnDef<FundRequest>[] = [
    {
      key: "title",
      header: "Pengajuan",
      priority: 1,
      accessor: (r) => `${r.code} ${r.title}`,
      cell: (r) => (
        <div className="min-w-0">
          <p className="font-bold text-ink">{r.title}</p>
          <p className="text-xs text-ink-subtle">
            {r.code} · {formatTanggal(r.date)}
          </p>
        </div>
      ),
    },
    {
      key: "project",
      header: "Proyek & Kategori",
      priority: 2,
      accessor: (r) => {
        const p = state.projects.find((x) => x.id === r.projectId)?.name ?? "-";
        const c = state.categories.find((x) => x.id === r.categoryId)?.name ?? "-";
        return `${p} ${c}`;
      },
      cell: (r) => {
        const p = state.projects.find((x) => x.id === r.projectId);
        const c = state.categories.find((x) => x.id === r.categoryId);
        return (
          <div className="min-w-0">
            <p className="break-words font-medium text-ink">{p?.name ?? "-"}</p>
            <p className="break-words text-xs text-ink-subtle">{c?.name ?? "-"}</p>
          </div>
        );
      },
    },
    {
      key: "requestedBy",
      header: "Diajukan Oleh",
      priority: 3,
      accessor: (r) => getRoleLabel(r.requestedBy),
      cell: (r) => (
        <span className="text-xs font-medium text-ink-muted">
          {getRoleLabel(r.requestedBy)}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Nominal",
      priority: 1,
      align: "right",
      accessor: (r) => r.amount,
      cell: (r) => (
        <span className="whitespace-nowrap font-bold tabular-nums text-ink">
          {formatRupiah(r.amount)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      priority: 1,
      accessor: (r) => STATUS_META[r.status].label,
      cell: (r) => (
        <div className="flex flex-col items-end gap-1 @2xl:items-start">
          <Badge tone={STATUS_META[r.status].tone} dot>
            {STATUS_META[r.status].label}
          </Badge>
          {r.status === "dicairkan" && r.disbursedAccountId && (
            <span className="text-[11px] text-ink-subtle">
              via {state.accounts.find((a) => a.id === r.disbursedAccountId)?.name ?? "-"}
            </span>
          )}
          {r.status === "ditolak" && r.rejectReason && (
            <span className="text-[11px] text-danger">{r.rejectReason}</span>
          )}
        </div>
      ),
    },
    {
      key: "aksi",
      header: "Aksi",
      priority: 1,
      sortable: false,
      searchable: false,
      align: "right",
      cell: (r) => (
        <ActionGroup>
          {r.status === "menunggu" && canApprove && (
            <Button size="sm" variant="secondary" onClick={() => handleApprove(r)}>
              <Check className="h-3.5 w-3.5" aria-hidden />
              <span>Setujui</span>
            </Button>
          )}
          {(r.status === "disetujui" || r.status === "menunggu") && canDisburse && (
            <Button
              size="sm"
              onClick={() => {
                setAccountId(activeAccounts[0]?.id ?? "");
                setDisburseTarget(r);
              }}
            >
              <Banknote className="h-3.5 w-3.5" aria-hidden />
              <span>Cairkan</span>
            </Button>
          )}
          {(r.status === "menunggu" || r.status === "disetujui") && canReject && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setRejectReason("");
                setRejectTarget(r);
              }}
            >
              <XCircle className="h-3.5 w-3.5 text-danger" aria-hidden />
              <span className="text-danger">Tolak</span>
            </Button>
          )}
          {!canApprove && !canDisburse && r.status !== "dicairkan" && r.status !== "ditolak" && (
            <span className="text-xs text-ink-subtle">Menunggu pemeriksa</span>
          )}
        </ActionGroup>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengajuan & Approval Dana"
        description="Ajukan biaya operasional atau proyek. Saat dicairkan, saldo rekening & laporan otomatis terbarui."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden />
            <span>Ajukan Dana</span>
          </Button>
        }
      />

      {/* Filter Status */}
      <div className="flex flex-wrap gap-2">
        {(["semua", "menunggu", "disetujui", "dicairkan", "ditolak"] as const).map(
          (st) => {
            const active = statusFilter === st;
            const count =
              st === "semua"
                ? state.requests.length
                : state.requests.filter((r) => r.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={
                  active
                    ? "min-h-11 rounded-full bg-accent-strong px-3.5 text-xs font-bold text-on-accent"
                    : "min-h-11 rounded-full border border-line-strong bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:bg-canvas"
                }
              >
                {st === "semua" ? "Semua" : STATUS_META[st].label} ({count})
              </button>
            );
          },
        )}
      </div>

      <DataTable
        rows={filteredRequests}
        columns={columns}
        rowKey={(r) => r.id}
        searchPlaceholder="Cari kode, keperluan, proyek, kategori..."
        emptyTitle="Belum ada pengajuan dana"
        emptyDescription="Klik Ajukan Dana untuk membuat permintaan dana baru."
      />

      {/* Modal Ajukan Dana */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Ajukan Permintaan Dana"
        description={`Diajukan sebagai ${getRoleLabel(state.role)}.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleSubmit}>Kirim Pengajuan</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Keperluan / Judul Pengajuan"
            required
            placeholder="Contoh: Pembelian material kabel & konektor"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <FormGrid>
            <Select
              label="Proyek Terkait"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {state.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </Select>
            <div>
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
              {canMaster && (
                <button
                  type="button"
                  onClick={() => setQuickCatOpen((v) => !v)}
                  className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-accent-strong hover:underline"
                >
                  + Tambah kategori baru
                </button>
              )}
            </div>
          </FormGrid>

          {quickCatOpen && (
            <div className="flex gap-2 rounded-control border border-line bg-canvas p-3">
              <Input
                placeholder="Nama kategori baru..."
                value={quickCatName}
                onChange={(e) => setQuickCatName(e.target.value)}
                wrapperClassName="flex-1"
              />
              <Button size="sm" onClick={handleQuickAddCategory}>
                Simpan
              </Button>
            </div>
          )}

          <MoneyInput
            label="Nominal Pengajuan"
            required
            value={amount}
            onValueChange={setAmount}
            placeholder="0"
          />
          <Textarea
            label="Catatan Tambahan"
            rows={3}
            placeholder="Rincian singkat, vendor, atau tenggat kebutuhan..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </Modal>

      {/* Modal Cairkan Dana */}
      <Modal
        open={Boolean(disburseTarget)}
        onClose={() => setDisburseTarget(null)}
        title="Cairkan Dana Pengajuan"
        description={
          disburseTarget
            ? `${disburseTarget.code} — ${disburseTarget.title} (${formatRupiah(disburseTarget.amount)})`
            : ""
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDisburseTarget(null)}>
              Batal
            </Button>
            <Button onClick={handleConfirmDisburse}>Konfirmasi Cairkan</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Pilih Rekening / Kas Sumber"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            hint="Saldo rekening yang dipilih akan langsung berkurang & masuk Riwayat Kas."
          >
            {activeAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} — Saldo {formatRupiah(acc.balance)}
              </option>
            ))}
          </Select>
        </div>
      </Modal>

      {/* Modal Tolak */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Tolak Pengajuan Dana"
        description={rejectTarget ? `${rejectTarget.code} — ${rejectTarget.title}` : ""}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>
              Batal
            </Button>
            <Button variant="danger" onClick={handleConfirmReject}>
              Tolak Pengajuan
            </Button>
          </>
        }
      >
        <Textarea
          label="Alasan Penolakan"
          rows={3}
          placeholder="Contoh: Anggaran belum sesuai atau lampiran kurang lengkap"
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
        />
      </Modal>
    </div>
  );
}
