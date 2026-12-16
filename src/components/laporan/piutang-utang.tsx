"use client";

import {
  Badge,
  Card,
  CardHeader,
  DataTable,
  formatRupiah,
  formatTanggal,
  type ColumnDef,
} from "@/ui/niniworks";
import { aging, type AgingRow } from "@/lib/accounting";
import { useDemoStore } from "@/lib/demo-context";
import { todayIso } from "@/lib/demo-store";

const ageLabel = (days: number) => (days === 0 ? "Belum jatuh tempo" : `Lewat ${days} hari`);

function columns(partyHeader: string): ColumnDef<AgingRow>[] {
  return [
    {
      key: "party",
      header: partyHeader,
      priority: 1,
      accessor: (r) => `${r.party} ${r.number}`,
      cell: (r) => (
        <div className="min-w-0">
          <p className="break-words font-bold text-ink">{r.party}</p>
          <p className="break-words text-xs text-ink-subtle">{r.number}</p>
        </div>
      ),
    },
    {
      key: "dueDate",
      header: "Jatuh Tempo",
      priority: 2,
      accessor: (r) => r.dueDate,
      cell: (r) => <span className="text-ink-muted">{formatTanggal(r.dueDate)}</span>,
    },
    {
      key: "daysLate",
      header: "Umur",
      priority: 1,
      accessor: (r) => r.daysLate,
      cell: (r) => (
        <Badge tone={r.daysLate === 0 ? "neutral" : r.daysLate > 30 ? "danger" : "warning"}>
          {ageLabel(r.daysLate)}
        </Badge>
      ),
    },
    {
      key: "amount",
      header: "Nominal",
      priority: 1,
      align: "right",
      accessor: (r) => r.amount,
      cell: (r) => <span className="font-bold tabular-nums text-ink">{formatRupiah(r.amount)}</span>,
    },
  ];
}

export function PiutangUtang() {
  const { state } = useDemoStore();
  const today = todayIso();
  const lists = [
    { kind: "piutang" as const, title: "Piutang (belum dibayar klien)", party: "Klien" },
    { kind: "utang" as const, title: "Utang (belum dibayar ke pemasok)", party: "Pemasok" },
  ];

  return (
    <div className="space-y-6">
      {lists.map((list) => {
        const data = aging(state, list.kind, today);
        const buckets = [
          ["Belum jatuh tempo", data.current],
          ["Lewat 1 sampai 30 hari", data.late1to30],
          ["Lewat lebih dari 30 hari", data.lateOver30],
        ] as const;
        return (
          <Card key={list.kind}>
            <CardHeader title={list.title} />
            <dl className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {buckets.map(([name, total]) => (
                <div key={name} className="rounded-control bg-canvas px-3.5 py-2">
                  <dt className="text-xs text-ink-muted">{name}</dt>
                  <dd className="text-sm font-bold tabular-nums text-ink">{formatRupiah(total)}</dd>
                </div>
              ))}
            </dl>
            <DataTable
              rows={data.rows}
              columns={columns(list.party)}
              rowKey={(r) => r.id}
              searchPlaceholder={`Cari ${list.party.toLowerCase()} atau nomor...`}
              emptyTitle={list.kind === "piutang" ? "Tidak ada piutang" : "Tidak ada utang"}
            />
          </Card>
        );
      })}
    </div>
  );
}
