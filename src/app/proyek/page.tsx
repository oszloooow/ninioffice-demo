"use client";

import { useMemo, useState } from "react";
import { Briefcase, Plus, TrendingDown, Wallet } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  FormGrid,
  Input,
  Modal,
  MoneyInput,
  PageHeader,
  Select,
  StatCard,
  formatRupiah,
  formatTanggal,
  useToast,
  type BadgeTone,
  type ColumnDef,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import {
  getActiveClients,
  getProjectRealization,
  type Project,
  type ProjectStatus,
} from "@/lib/demo-store";
import { can } from "@/lib/rbac";

const STATUS_META: Record<ProjectStatus, { label: string; tone: BadgeTone }> = {
  aktif: { label: "Aktif", tone: "success" },
  selesai: { label: "Selesai", tone: "info" },
  ditunda: { label: "Ditunda", tone: "warning" },
};

export default function ProyekPage() {
  const { state, createProject, updateProjectStatus } = useDemoStore();
  const { toast: push } = useToast();

  const activeClients = useMemo(() => getActiveClients(state), [state]);
  const canManage = can(state.role, "proyek:manage");

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState(activeClients[0]?.id ?? "");
  const [contractValue, setContractValue] = useState<number | null>(null);
  const [startDate, setStartDate] = useState("2026-12-15");
  const [dueDate, setDueDate] = useState("2027-03-15");

  const summary = useMemo(() => {
    const activeCount = state.projects.filter((p) => p.status === "aktif").length;
    const totalContract = state.projects.reduce((s, p) => s + p.contractValue, 0);
    const totalOut = state.projects.reduce(
      (s, p) => s + getProjectRealization(state, p.id),
      0,
    );
    return { activeCount, totalContract, totalOut };
  }, [state]);

  function openCreate() {
    setName("");
    setClientId(activeClients[0]?.id ?? "");
    setContractValue(null);
    setCreateOpen(true);
  }

  function handleCreate() {
    const res = createProject({
      name,
      clientId,
      contractValue: contractValue ?? 0,
      startDate,
      dueDate,
    });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal menambah proyek", description: res.error });
      return;
    }
    push({
      tone: "success",
      title: "Proyek ditambahkan",
      description: "Proyek langsung tersedia di form Pengajuan, Tagihan, dan Laporan.",
    });
    setCreateOpen(false);
  }

  function handleStatusChange(project: Project, next: ProjectStatus) {
    const res = updateProjectStatus(project.id, next);
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal mengubah status", description: res.error });
      return;
    }
    push({
      tone: "info",
      title: `${project.code} → ${STATUS_META[next].label}`,
    });
  }

  const columns: ColumnDef<Project>[] = [
    {
      key: "name",
      header: "Proyek",
      priority: 1,
      accessor: (p) => `${p.code} ${p.name}`,
      cell: (p) => (
        <div className="min-w-0">
          <p className="font-bold text-ink">{p.name}</p>
          <p className="text-xs text-ink-subtle">{p.code}</p>
        </div>
      ),
    },
    {
      key: "client",
      header: "Klien",
      priority: 2,
      accessor: (p) => state.clients.find((c) => c.id === p.clientId)?.name ?? "-",
      cell: (p) => (
        <span className="text-sm font-medium text-ink-muted">
          {state.clients.find((c) => c.id === p.clientId)?.name ?? "-"}
        </span>
      ),
    },
    {
      key: "period",
      header: "Jadwal",
      priority: 3,
      accessor: (p) => p.dueDate,
      cell: (p) => (
        <span className="text-xs text-ink-subtle">
          {formatTanggal(p.startDate)} – {formatTanggal(p.dueDate)}
        </span>
      ),
    },
    {
      key: "contract",
      header: "Nilai Kontrak",
      priority: 1,
      align: "right",
      accessor: (p) => p.contractValue,
      cell: (p) => (
        <span className="font-bold tabular-nums text-ink">
          {formatRupiah(p.contractValue)}
        </span>
      ),
    },
    {
      key: "realization",
      header: "Realisasi & Sisa",
      priority: 2,
      align: "right",
      accessor: (p) => getProjectRealization(state, p.id),
      cell: (p) => {
        const used = getProjectRealization(state, p.id);
        const remaining = p.contractValue - used;
        return (
          <div className="text-right">
            <p className="text-xs font-semibold tabular-nums text-danger">
              Keluar: {formatRupiah(used)}
            </p>
            <p className="text-xs tabular-nums text-ink-subtle">
              Sisa: {formatRupiah(remaining)}
            </p>
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      priority: 1,
      accessor: (p) => STATUS_META[p.status].label,
      cell: (p) =>
        canManage ? (
          <select
            aria-label={`Status ${p.code}`}
            value={p.status}
            onChange={(e) =>
              handleStatusChange(p, e.target.value as ProjectStatus)
            }
            className="min-h-11 rounded-control border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink"
          >
            <option value="aktif">Aktif</option>
            <option value="ditunda">Ditunda</option>
            <option value="selesai">Selesai</option>
          </select>
        ) : (
          <Badge tone={STATUS_META[p.status].tone} dot>
            {STATUS_META[p.status].label}
          </Badge>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daftar Proyek & Kontrak"
        description="Pantau nilai kontrak, realisasi biaya keluar dari pencairan kas, dan sisa anggaran tiap proyek."
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden />
              <span>Tambah Proyek</span>
            </Button>
          ) : (
            <Badge tone="neutral">Mode Lihat</Badge>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Proyek Aktif"
          value={`${summary.activeCount} proyek`}
          hint={`Dari ${state.projects.length} total kontrak`}
          icon={<Briefcase />}
          tone="accent"
        />
        <StatCard
          label="Total Nilai Kontrak"
          value={formatRupiah(summary.totalContract)}
          icon={<Wallet />}
          tone="info"
        />
        <StatCard
          label="Total Realisasi Keluar"
          value={formatRupiah(summary.totalOut)}
          icon={<TrendingDown />}
          tone="warning"
        />
      </div>

      <DataTable
        rows={state.projects}
        columns={columns}
        rowKey={(p) => p.id}
        searchPlaceholder="Cari kode proyek, nama proyek, atau klien..."
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tambah Proyek Baru"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleCreate}>Simpan Proyek</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Nama Proyek"
            required
            placeholder="Contoh: Pemeliharaan Jaringan Kantor Pusat"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Select
            label="Klien"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          >
            {activeClients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <MoneyInput
            label="Nilai Kontrak"
            required
            value={contractValue}
            onValueChange={setContractValue}
          />
          <FormGrid>
            <Input
              label="Tanggal Mulai"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              label="Target Selesai"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </FormGrid>
        </div>
      </Modal>
    </div>
  );
}
