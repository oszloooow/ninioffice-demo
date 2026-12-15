"use client";

import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  FileCheck2,
  FileText,
  Plus,
  Printer,
  Wallet,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  PageHeader,
  StatCard,
  formatRupiah,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import {
  getActiveAccounts,
  getActiveProjectsCount,
  getPendingRequestsCount,
  getPendingRequestsTotal,
  getTotalCash,
  getUnpaidInvoicesTotal,
} from "@/lib/demo-store";
import { can, getRoleLabel } from "@/lib/rbac";

const MODULE_TONE = {
  pengajuan: "warning",
  tagihan: "info",
  kas: "success",
  proyek: "accent",
  master: "neutral",
} as const;

export default function BerandaPage() {
  const { state } = useDemoStore();

  const totalCash = getTotalCash(state);
  const unpaidTotal = getUnpaidInvoicesTotal(state);
  const unpaidCount = state.invoices.filter((i) => i.status === "belum_lunas").length;
  const pendingCount = getPendingRequestsCount(state);
  const pendingTotal = getPendingRequestsTotal(state);
  const activeProjects = getActiveProjectsCount(state);
  const activeAccounts = getActiveAccounts(state);
  const recentActivities = state.activities.slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Beranda Operasional"
        description={`${state.company.name} · Masuk sebagai ${getRoleLabel(state.role)}. Semua angka terhubung otomatis antar modul.`}
        actions={
          <Link href="/pengajuan">
            <Button>
              <Plus className="h-4 w-4" aria-hidden />
              <span>Ajukan Dana</span>
            </Button>
          </Link>
        }
      />

      {/* 4 StatCard Utama */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Kas & Bank"
          value={formatRupiah(totalCash)}
          hint={`${activeAccounts.length} rekening & kas aktif`}
          icon={<Wallet />}
          tone="success"
        />
        <StatCard
          label="Tagihan Belum Lunas"
          value={formatRupiah(unpaidTotal)}
          hint={`${unpaidCount} invoice menunggu pembayaran`}
          icon={<FileText />}
          tone="info"
        />
        <StatCard
          label="Pengajuan Menunggu"
          value={`${pendingCount} pengajuan`}
          hint={`Total ${formatRupiah(pendingTotal)}`}
          icon={<FileCheck2 />}
          tone="warning"
        />
        <StatCard
          label="Proyek Aktif"
          value={`${activeProjects} proyek`}
          hint={`Dari ${state.projects.length} total kontrak`}
          icon={<Briefcase />}
          tone="accent"
        />
      </div>

      {/* Pintasan Aksi Cepat */}
      <Card>
        <CardHeader
          title="Pintasan Aksi Cepat"
          description="Coba ubah peran di kanan atas untuk melihat perbedaan hak akses di tiap tombol."
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/pengajuan"
            className="flex items-center justify-between gap-3 rounded-control border border-line bg-canvas/60 p-3.5 transition-colors hover:border-accent-line hover:bg-accent-soft/50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-warning-soft text-warning">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">Ajukan / Approval</p>
                <p className="truncate text-xs text-ink-muted">Permintaan &amp; cairkan dana</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-ink-subtle" />
          </Link>

          <Link
            href="/tagihan"
            className="flex items-center justify-between gap-3 rounded-control border border-line bg-canvas/60 p-3.5 transition-colors hover:border-accent-line hover:bg-accent-soft/50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-info-soft text-info">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">Tagihan &amp; Invoice</p>
                <p className="truncate text-xs text-ink-muted">
                  {can(state.role, "tagihan:create") ? "Buat & cetak A4" : "Lihat & cetak A4"}
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-ink-subtle" />
          </Link>

          <Link
            href="/kas"
            className="flex items-center justify-between gap-3 rounded-control border border-line bg-canvas/60 p-3.5 transition-colors hover:border-accent-line hover:bg-accent-soft/50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-success-soft text-success">
                <Wallet className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">Kas &amp; Petty Cash</p>
                <p className="truncate text-xs text-ink-muted">Mutasi &amp; transfer rekening</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-ink-subtle" />
          </Link>

          <Link
            href="/dokumen"
            className="flex items-center justify-between gap-3 rounded-control border border-line bg-canvas/60 p-3.5 transition-colors hover:border-accent-line hover:bg-accent-soft/50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-strong">
                <Printer className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">Cetak Dokumen A4</p>
                <p className="truncate text-xs text-ink-muted">Kwitansi, BA &amp; Surat Tugas</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-ink-subtle" />
          </Link>
        </div>
      </Card>

      {/* Saldo Rekening & Aktivitas Terbaru */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Posisi Rekening & Kas Kecil"
            description="Saldo otomatis berubah saat pencairan dana atau pelunasan invoice."
            actions={
              <Link href="/kas">
                <Button variant="ghost" size="sm">
                  Kelola Kas
                </Button>
              </Link>
            }
          />
          <div className="space-y-3">
            {activeAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between gap-3 rounded-control border border-line bg-canvas/50 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-bold text-ink">{acc.name}</p>
                    <Badge tone={acc.type === "bank" ? "info" : "accent"}>
                      {acc.type === "bank" ? "Bank" : "Kas Kecil"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-subtle">
                    {acc.accountNumber}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-bold tabular-nums text-ink sm:text-base">
                  {formatRupiah(acc.balance)}
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="5 Aktivitas Terbaru"
            description="Jejak otomatis dari setiap aksi di seluruh modul."
          />
          <div className="divide-y divide-line">
            {recentActivities.map((act) => (
              <div
                key={act.id}
                className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{act.summary}</p>
                  <p className="mt-1 text-xs text-ink-subtle">
                    Oleh <strong className="font-semibold text-ink-muted">{getRoleLabel(act.actorRole)}</strong>
                  </p>
                </div>
                <Badge tone={MODULE_TONE[act.module]} className="shrink-0 capitalize">
                  {act.module}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
