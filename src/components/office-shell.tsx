"use client";

import type { ReactNode } from "react";
import {
  BarChart3,
  Briefcase,
  Database,
  FileCheck2,
  FileText,
  Home,
  Printer,
  RotateCcw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  AppShell,
  Button,
  useToast,
  type NavItem,
} from "@/ui/niniworks";
import { ACCENT_PRESETS, useDemoStore } from "@/lib/demo-context";
import { getRoleLabel, ROLE_OPTIONS, type OfficeRole } from "@/lib/rbac";

const NAV_ITEMS: NavItem[] = [
  {
    key: "beranda",
    label: "Beranda",
    href: "/",
    icon: <Home />,
    primary: true,
  },
  {
    key: "pengajuan",
    label: "Pengajuan",
    href: "/pengajuan",
    icon: <FileCheck2 />,
    primary: true,
  },
  {
    key: "tagihan",
    label: "Tagihan",
    href: "/tagihan",
    icon: <FileText />,
    primary: true,
  },
  {
    key: "kas",
    label: "Kas",
    href: "/kas",
    icon: <Wallet />,
    primary: true,
  },
  {
    key: "proyek",
    label: "Proyek",
    href: "/proyek",
    icon: <Briefcase />,
  },
  {
    key: "dokumen",
    label: "Dokumen",
    href: "/dokumen",
    icon: <Printer />,
  },
  {
    key: "laporan",
    label: "Laporan",
    href: "/laporan",
    icon: <BarChart3 />,
  },
  {
    key: "master",
    label: "Master Data",
    href: "/master",
    icon: <Database />,
  },
];

export function OfficeShell({ children }: { children: ReactNode }) {
  const { state, setRole, setAccentColor, resetDemo } = useDemoStore();
  const { toast } = useToast();

  function handleRoleChange(next: OfficeRole) {
    setRole(next);
    toast({
      tone: "info",
      title: `Peran aktif: ${getRoleLabel(next)}`,
      description:
        ROLE_OPTIONS.find((r) => r.value === next)?.description ?? "",
    });
  }

  function handleReset() {
    resetDemo();
    toast({
      tone: "success",
      title: "Data demo direset",
      description: "Semua saldo, pengajuan, dan tagihan kembali ke kondisi awal.",
    });
  }

  const topRight = (
    <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
      {/* Accent Color Switcher (tampil di tablet/desktop, di HP juga ada di sidebar/drawer) */}
      <div
        className="hidden items-center gap-1 rounded-control border border-line bg-canvas px-2 py-1.5 sm:flex"
        aria-label="Pilih warna aksen demo"
      >
        {ACCENT_PRESETS.map((preset) => {
          const active = state.accentColor === preset.value;
          return (
            <Button
              key={preset.value}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAccentColor(preset.value)}
              title={`Aksen: ${preset.name}`}
              aria-label={`Aksen ${preset.name}`}
              className={`!h-6 !min-h-6 !w-6 !min-w-6 rounded-full !p-0 transition-transform hover:scale-110 ${
                active ? "ring-2 ring-ink ring-offset-2" : ""
              }`}
              style={{ backgroundColor: preset.value }}
            />
          );
        })}
      </div>

      {/* Role Switcher Instan */}
      <div className="flex min-w-0 items-center gap-1.5 rounded-control border border-line-strong bg-surface px-2 py-1">
        <ShieldCheck
          className="hidden h-4 w-4 shrink-0 text-accent-strong sm:block"
          aria-hidden
        />
        <label htmlFor="nw-role-switcher" className="sr-only">
          Pilih Peran Demo
        </label>
        <select
          id="nw-role-switcher"
          value={state.role}
          onChange={(e) => handleRoleChange(e.target.value as OfficeRole)}
          className="w-full min-w-0 max-w-[130px] truncate bg-transparent min-h-11 text-xs font-semibold text-ink focus:outline-none sm:max-w-[165px] sm:text-sm"
        >
          {ROLE_OPTIONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      {/* Reset Demo 1 Klik */}
      <Button
        variant="secondary"
        size="sm"
        onClick={handleReset}
        title="Reset semua data demo ke kondisi awal"
        aria-label="Reset Demo"
        className="min-w-11 px-2.5 sm:px-3"
      >
        <RotateCcw className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">Reset Demo</span>
      </Button>
    </div>
  );

  const userBadge = (
    <div className="rounded-control bg-canvas p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-ink">{getRoleLabel(state.role)}</span>
        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent-strong">
          Mode Demo
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-ink-subtle">
        Data tersimpan sementara di tab ini &amp; hilang otomatis saat tab ditutup.
      </p>
      <div className="mt-2 flex items-center gap-1.5 sm:hidden">
        <span className="text-[11px] font-medium text-ink-subtle">Aksen:</span>
        {ACCENT_PRESETS.map((preset) => (
          <Button
            key={preset.value}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAccentColor(preset.value)}
            aria-label={`Aksen ${preset.name}`}
            className={`!h-6 !min-h-6 !w-6 !min-w-6 rounded-full !p-0 ${
              state.accentColor === preset.value ? "ring-2 ring-ink ring-offset-2" : ""
            }`}
            style={{ backgroundColor: preset.value }}
          />
        ))}
      </div>
    </div>
  );

  return (
    <AppShell
      appName="NiniOffice"
      appSubtitle="Kas & Operasional Kantor"
      logoSrc="/brand/niniworks-logo-orange.png"
      navItems={NAV_ITEMS}
      topRight={topRight}
      userBadge={userBadge}
    >
      {children}
    </AppShell>
  );
}
