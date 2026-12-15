"use client";

import { useMemo } from "react";
import { ArrowDownLeft, ArrowUpRight, Printer, Scale } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  PageHeader,
  StatCard,
  formatRupiah,
  type ColumnDef,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import {
  getCashflowSummary,
  getProjectIncome,
  getProjectRealization,
} from "@/lib/demo-store";

interface ProjectReportRow {
  id: string;
  code: string;
  name: string;
  clientName: string;
  contractValue: number;
  income: number;
  expense: number;
  net: number;
}

export default function LaporanPage() {
  const { state } = useDemoStore();
  const flow = useMemo(() => getCashflowSummary(state), [state]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of state.cashEntries) {
      if (e.type !== "keluar") continue;
      const catName =
        state.categories.find((c) => c.id === e.categoryId)?.name ??
        "Pengeluaran Lainnya";
      map.set(catName, (map.get(catName) ?? 0) + e.amount);
    }
    return Array.from(map.entries())
      .map(([name, total]) => ({
        name,
        total,
        pct: flow.totalOut > 0 ? Math.round((total / flow.totalOut) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [state.cashEntries, state.categories, flow.totalOut]);

  const projectRows = useMemo<ProjectReportRow[]>(() => {
    return state.projects.map((p) => {
      const income = getProjectIncome(state, p.id);
      const expense = getProjectRealization(state, p.id);
      return {
        id: p.id,
        code: p.code,
        name: p.name,
        clientName: state.clients.find((c) => c.id === p.clientId)?.name ?? "-",
        contractValue: p.contractValue,
        income,
        expense,
        net: income - expense,
      };
    });
  }, [state]);

  const columns: ColumnDef<ProjectReportRow>[] = [
    {
      key: "name",
      header: "Proyek",
      priority: 1,
      accessor: (r) => `${r.code} ${r.name} ${r.clientName}`,
      cell: (r) => (
        <div className="min-w-0">
          <p className="font-bold text-ink">{r.name}</p>
          <p className="text-xs text-ink-subtle">
            {r.code} · {r.clientName}
          </p>
        </div>
      ),
    },
    {
      key: "contractValue",
      header: "Nilai Kontrak",
      priority: 3,
      align: "right",
      accessor: (r) => r.contractValue,
      cell: (r) => (
        <span className="tabular-nums text-ink-muted">
          {formatRupiah(r.contractValue)}
        </span>
      ),
    },
    {
      key: "income",
      header: "Uang Masuk",
      priority: 2,
      align: "right",
      accessor: (r) => r.income,
      cell: (r) => (
        <span className="font-semibold tabular-nums text-success">
          {formatRupiah(r.income)}
        </span>
      ),
    },
    {
      key: "expense",
      header: "Uang Keluar",
      priority: 2,
      align: "right",
      accessor: (r) => r.expense,
      cell: (r) => (
        <span className="font-semibold tabular-nums text-danger">
          {formatRupiah(r.expense)}
        </span>
      ),
    },
    {
      key: "net",
      header: "Selisih Bersih",
      priority: 1,
      align: "right",
      accessor: (r) => r.net,
      cell: (r) => (
        <Badge tone={r.net >= 0 ? "success" : "danger"} className="tabular-nums">
          {r.net >= 0 ? "+" : ""}
          {formatRupiah(r.net)}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Arus Kas & Proyek"
        description="Ringkasan uang masuk, uang keluar, dan posisi bersih per proyek — dihitung otomatis tanpa ribet jurnal manual."
        actions={
          <Button variant="secondary" className="no-print" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden />
            <span>Cetak Laporan</span>
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Uang Masuk"
          value={formatRupiah(flow.totalIn)}
          hint="Dari invoice lunas & kas masuk"
          icon={<ArrowDownLeft />}
          tone="success"
        />
        <StatCard
          label="Total Uang Keluar"
          value={formatRupiah(flow.totalOut)}
          hint="Dari pencairan & biaya operasional"
          icon={<ArrowUpRight />}
          tone="danger"
        />
        <StatCard
          label="Arus Kas Bersih"
          value={formatRupiah(flow.netCashflow)}
          hint="Transfer internal tidak dihitung ganda"
          icon={<Scale />}
          tone={flow.netCashflow >= 0 ? "info" : "warning"}
        />
      </div>

      {/* Rekap Pengeluaran per Kategori */}
      <Card>
        <CardHeader
          title="Komposisi Pengeluaran per Kategori"
          description="Menunjukkan porsi biaya terbesar secara langsung."
        />
        <div className="space-y-3">
          {categoryBreakdown.map((item) => (
            <div key={item.name} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-semibold text-ink">{item.name}</span>
                <span className="shrink-0 font-bold tabular-nums text-ink">
                  {formatRupiah(item.total)}{" "}
                  <span className="text-xs font-medium text-ink-subtle">
                    ({item.pct}%)
                  </span>
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-canvas">
                <div
                  className="h-full rounded-full bg-accent-strong transition-all"
                  style={{ width: `${Math.max(4, item.pct)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Rekap per Proyek */}
      <Card>
        <CardHeader
          title="Rekap Keuangan per Proyek"
          description="Perbandingan nilai kontrak, pembayaran masuk, dan realisasi keluar."
        />
        <DataTable
          rows={projectRows}
          columns={columns}
          rowKey={(r) => r.id}
          searchPlaceholder="Cari nama atau kode proyek..."
          defaultPageSize={10}
        />
      </Card>
    </div>
  );
}
