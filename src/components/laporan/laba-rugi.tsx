"use client";

import { useState } from "react";
import { Card, CardHeader, Select } from "@/ui/niniworks";
import { deriveJournal, incomeStatement, latestPeriod } from "@/lib/accounting";
import { useDemoStore } from "@/lib/demo-context";
import { todayIso } from "@/lib/demo-store";
import { monthLabel, endOfMonth, previousMonth } from "./period";
import { StatementFootnote, StatementHead, StatementRow, StatementSection } from "./statement-row";

export function LabaRugi() {
  const { state } = useDemoStore();
  const today = todayIso();
  const [picked, setPicked] = useState("");

  const months = [
    ...new Set(
      deriveJournal(state)
        .filter((l) => l.credit !== "modal_awal" && l.date <= today)
        .map((l) => l.date.slice(0, 7)),
    ),
  ].sort().reverse();
  const years = [...new Set(months.map((m) => m.slice(0, 4)))];
  const period = picked || latestPeriod(state, today);

  // "2026-12" = satu bulan, "2026" = satu tahun (sampai hari ini bila masih berjalan).
  const yearly = period.length === 4;
  let range: [string, string];
  let compareRange: [string, string];
  let label: string;
  let compareLabel: string;
  if (yearly) {
    const end = period === today.slice(0, 4) ? today : `${period}-12-31`;
    const prev = String(Number(period) - 1);
    range = [`${period}-01-01`, end];
    compareRange = [`${prev}-01-01`, `${prev}${end.slice(4)}`];
    label = `Tahun ${period}`;
    compareLabel = `Tahun ${prev}`;
  } else {
    const prev = previousMonth(period);
    range = [`${period}-01`, endOfMonth(period)];
    compareRange = [`${prev}-01`, endOfMonth(prev)];
    label = monthLabel(period, "short");
    compareLabel = monthLabel(prev, "short");
  }

  const now = incomeStatement(state, ...range);
  const before = incomeStatement(state, ...compareRange);
  const row = (key: keyof typeof now & keyof typeof before) => ({
    value: now[key] as number,
    compare: before[key] as number,
    compareLabel,
  });

  const expenses = new Map(
    [...before.bebanOperasi, ...now.bebanOperasi].map((b) => [b.categoryId, b.name]),
  );
  const amountOf = (s: typeof now, id?: string) =>
    s.bebanOperasi.find((b) => b.categoryId === id)?.total ?? 0;

  return (
    <Card className="@container">
      <CardHeader
        title="Laporan Laba Rugi"
        description={`${label}, dibandingkan dengan ${compareLabel}`}
        actions={
          <Select
            aria-label="Periode"
            wrapperClassName="no-print"
            value={period}
            onChange={(e) => setPicked(e.target.value)}
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
            {years.map((y) => (
              <option key={y} value={y}>
                Tahun {y}
              </option>
            ))}
          </Select>
        }
      />
      <StatementHead current={label} compare={compareLabel} />

      <StatementSection title="Operasi" />
      <StatementRow label="Pendapatan proyek" {...row("pendapatanProyek")} />
      <StatementRow label="Pendapatan usaha lain" {...row("pendapatanUsahaLain")} />
      {[...expenses].map(([id, name]) => (
        <StatementRow
          key={id ?? "lain"}
          label={`Beban ${name}`}
          value={-amountOf(now, id) || 0}
          compare={-amountOf(before, id) || 0}
          compareLabel={compareLabel}
        />
      ))}
      <StatementRow level="subtotal" label="Laba Operasi" {...row("labaOperasi")} />

      <StatementSection title="Investasi" />
      <StatementRow label="Pendapatan bunga dan investasi" {...row("pendapatanInvestasi")} />
      <StatementRow level="subtotal" label="Laba Sebelum Pendanaan dan Pajak" {...row("labaSebelumPendanaanPajak")} />

      <StatementSection title="Pendanaan" />
      <StatementRow
        label="Beban bunga pinjaman"
        value={-now.bebanPendanaan || 0}
        compare={-before.bebanPendanaan || 0}
        compareLabel={compareLabel}
      />
      <StatementRow level="subtotal" label="Laba Sebelum Pajak" {...row("labaSebelumPajak")} />
      <StatementRow label="Pajak penghasilan (belum dicatat)" {...row("pajak")} />
      <StatementRow level="total" label="Laba Bersih" {...row("labaBersih")} />
      <StatementFootnote />
    </Card>
  );
}
