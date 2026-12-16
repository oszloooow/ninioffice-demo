"use client";

import { Lock, Printer } from "lucide-react";
import { Button, Card, EmptyState, PageHeader, Tabs, type TabItem } from "@/ui/niniworks";
import { ArusKas } from "@/components/laporan/arus-kas";
import { LabaRugi } from "@/components/laporan/laba-rugi";
import { Neraca } from "@/components/laporan/neraca";
import { PiutangUtang } from "@/components/laporan/piutang-utang";
import { useDemoStore } from "@/lib/demo-context";
import { can } from "@/lib/rbac";

export default function LaporanPage() {
  const { state } = useDemoStore();

  if (!can(state.role, "laporan:view")) {
    return (
      <Card>
        <EmptyState
          icon={<Lock />}
          title="Peran ini tidak bisa melihat laporan"
          description="Ganti peran demo ke Owner, Admin Keuangan, atau Project Manager untuk melihat laporan."
        />
      </Card>
    );
  }

  const tabs: TabItem[] = [{ id: "kas", label: <span className="whitespace-nowrap">Arus Kas</span>, content: <ArusKas /> }];
  if (can(state.role, "keuangan:view")) {
    tabs.push(
      { id: "laba-rugi", label: <span className="whitespace-nowrap">Laba Rugi</span>, content: <LabaRugi /> },
      { id: "neraca", label: <span className="whitespace-nowrap">Neraca</span>, content: <Neraca /> },
      { id: "piutang-utang", label: <span className="whitespace-nowrap">Piutang & Utang</span>, content: <PiutangUtang /> },
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Keuangan"
        description="Arus kas, untung rugi, dan posisi keuangan dari catatan harian."
        actions={
          <Button variant="secondary" className="no-print" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden />
            <span>Cetak Laporan</span>
          </Button>
        }
      />
      {/* key: ganti peran mengulang tab, supaya tidak menunjuk tab yang sudah hilang. */}
      <Tabs key={state.role} tabs={tabs} />
    </div>
  );
}
