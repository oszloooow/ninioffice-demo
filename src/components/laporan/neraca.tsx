"use client";

import { useState } from "react";
import { Badge, Card, CardHeader, Input, formatRupiah, formatTanggal } from "@/ui/niniworks";
import { balanceSheet } from "@/lib/accounting";
import { useDemoStore } from "@/lib/demo-context";
import { todayIso } from "@/lib/demo-store";
import { endOfMonth, previousMonth } from "./period";
import { StatementFootnote, StatementHead, StatementRow, StatementSection } from "./statement-row";

export function Neraca() {
  const { state } = useDemoStore();
  const today = todayIso();
  const [picked, setPicked] = useState("");
  const asOf = picked || today;
  const compareDate = endOfMonth(previousMonth(asOf.slice(0, 7)));

  const now = balanceSheet(state, asOf);
  const before = balanceSheet(state, compareDate);
  const compareLabel = formatTanggal(compareDate);
  const row = (key: keyof typeof now & keyof typeof before) => ({
    value: now[key] as number,
    compare: before[key] as number,
    compareLabel,
  });
  const accounts = new Map([...before.kas, ...now.kas].map((k) => [k.accountId, k.name]));
  const kasOf = (s: typeof now, id: string) => s.kas.find((k) => k.accountId === id)?.total ?? 0;

  return (
    <Card className="@container">
      <CardHeader
        title="Laporan Posisi Keuangan (Neraca)"
        description={`Per ${formatTanggal(asOf)}, dibandingkan dengan ${compareLabel}`}
        actions={
          <>
            <Badge tone={now.totalHarta === now.totalKewajibanModal ? "success" : "danger"} dot>
              {now.totalHarta === now.totalKewajibanModal ? "Seimbang" : "Tidak seimbang"}
            </Badge>
            <Input
              aria-label="Per tanggal"
              type="date"
              wrapperClassName="no-print"
              max={today}
              value={asOf}
              onChange={(e) => setPicked(e.target.value)}
            />
          </>
        }
      />
      <StatementHead current={formatTanggal(asOf)} compare={compareLabel} />

      <StatementSection title="Harta" />
      {[...accounts].map(([id, name]) => (
        <StatementRow key={id} label={name} value={kasOf(now, id)} compare={kasOf(before, id)} compareLabel={compareLabel} />
      ))}
      <StatementRow level="subtotal" label="Kas dan Bank" {...row("totalKas")} />
      <StatementRow label="Piutang usaha" {...row("piutang")} />
      <StatementRow level="total" label="Total Harta" {...row("totalHarta")} />

      <StatementSection title="Kewajiban" />
      <StatementRow label="Utang usaha" {...row("utangUsaha")} />
      <StatementRow label="Uang muka pelanggan" {...row("uangMuka")} />
      <StatementRow level="subtotal" label="Total Kewajiban" {...row("totalKewajiban")} />

      <StatementSection title="Modal" />
      <StatementRow label="Modal awal" {...row("modalAwal")} />
      <StatementRow label="Laba tahun-tahun sebelumnya" {...row("labaDitahan")} />
      <StatementRow label="Laba tahun berjalan" {...row("labaBerjalan")} />
      <StatementRow level="subtotal" label="Total Modal" {...row("totalModal")} />
      <StatementRow level="total" label="Total Kewajiban dan Modal" {...row("totalKewajibanModal")} />

      {asOf === today && now.komitmen > 0 && (
        <p className="mt-4 rounded-control bg-canvas px-3.5 py-2 text-sm text-ink-muted">
          Dana yang sudah disetujui, belum cair:{" "}
          <strong className="tabular-nums text-ink">{formatRupiah(now.komitmen)}</strong>
        </p>
      )}
      <StatementFootnote />
    </Card>
  );
}
