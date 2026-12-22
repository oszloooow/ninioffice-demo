"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Banknote,
  BookMarked,
  Building2,
  CheckSquare,
  Database,
  FileBarChart2,
  FileSpreadsheet,
  FolderKanban,
  FolderOpen,
  LayoutDashboard,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { BrandFooter } from "@/ui/niniworks/brand-footer";

export type NavGroupId = "ops" | "finance" | "system";

export interface NavGroupDefinition {
  id: NavGroupId;
  label: string;
}

export interface SidebarNavItem {
  id: string;
  label: string;
  shortLabel?: string;
  href: string;
  permissionCode: string;
  icon: LucideIcon;
  group: NavGroupId;
  badgeKey?: "pendingApprovals" | "readyToInvoice" | "undisbursedInvoiced";
}

export const NAV_GROUPS: readonly NavGroupDefinition[] = [
  { id: "ops", label: "Operasional & Proyek" },
  { id: "finance", label: "Keuangan & Akuntansi" },
  { id: "system", label: "Pusat Kontrol & Sistem" },
] as const;

export const SIDEBAR_NAV_ITEMS: readonly SidebarNavItem[] = [
  // Operasional & Proyek (Urutan Kronologis Siklus PO)
  {
    id: "dashboard",
    label: "Dashboard",
    shortLabel: "Home",
    href: "/",
    permissionCode: "dashboard.read",
    icon: LayoutDashboard,
    group: "ops",
  },
  {
    id: "projects",
    label: "Rekap PO",
    shortLabel: "Rekap PO",
    href: "/projects",
    permissionCode: "projects.read",
    icon: FolderKanban,
    group: "ops",
  },
  {
    id: "approvals",
    label: "Pengajuan",
    shortLabel: "Pengajuan",
    href: "/approvals",
    permissionCode: "approvals.read",
    icon: CheckSquare,
    group: "ops",
    badgeKey: "pendingApprovals",
  },
  {
    id: "invoicing",
    label: "Invoicing PO",
    shortLabel: "Invoicing",
    href: "/invoicing",
    permissionCode: "invoicing.read",
    icon: ReceiptText,
    group: "ops",
    badgeKey: "readyToInvoice",
  },
  {
    id: "disbursements",
    label: "Pencairan Project",
    shortLabel: "Pencairan",
    href: "/disbursements",
    permissionCode: "disbursements.read",
    icon: Banknote,
    group: "ops",
    badgeKey: "undisbursedInvoiced",
  },
  {
    id: "document-generator",
    label: "Generator Dokumen",
    shortLabel: "Generator",
    href: "/document-generator",
    permissionCode: "document_generator.read",
    icon: FileSpreadsheet,
    group: "ops",
  },
  {
    id: "documents",
    label: "Arsip Dokumen Proyek",
    shortLabel: "Arsip",
    href: "/documents",
    permissionCode: "documents.read",
    icon: FolderOpen,
    group: "ops",
  },

  // Keuangan & Akuntansi
  {
    id: "petty-cash",
    label: "Kas Kecil",
    href: "/petty-cash",
    permissionCode: "petty_cash.read",
    icon: Wallet,
    group: "finance",
  },
  {
    id: "journal",
    label: "Buku Jurnal Umum",
    href: "/journal",
    permissionCode: "journal.read",
    icon: ArrowLeftRight,
    group: "finance",
  },
  {
    id: "reports",
    label: "Laporan Keuangan",
    href: "/reports",
    permissionCode: "reports.read",
    icon: FileBarChart2,
    group: "finance",
  },
  {
    id: "accounts",
    label: "Daftar Akun (COA)",
    href: "/accounts",
    permissionCode: "accounts.read",
    icon: BookMarked,
    group: "finance",
  },

  // Pusat Kontrol & Sistem
  {
    id: "master",
    label: "Master Data",
    href: "/master",
    permissionCode: "master.read",
    icon: Database,
    group: "system",
  },
  {
    id: "company",
    label: "Profil & Legalitas PT",
    href: "/company",
    permissionCode: "company.read",
    icon: Building2,
    group: "system",
  },
  {
    id: "users",
    label: "Manajemen User",
    href: "/users",
    permissionCode: "users.read",
    icon: Users,
    group: "system",
  },
  {
    id: "roles",
    label: "Manajemen Role & RBAC",
    href: "/roles",
    permissionCode: "roles.read",
    icon: ShieldCheck,
    group: "system",
  },
  {
    id: "settings",
    label: "Pengaturan Sistem",
    href: "/settings",
    permissionCode: "settings.read",
    icon: Settings,
    group: "system",
  },
] as const;

/**
 * Derives a compact acronym (up to 4 characters) from a company legal name.
 */
export function deriveCompanyShortName(name?: string | null): string {
  if (!name || !name.trim()) return "PT";
  const cleaned = name
    .replace(/^(PT|CV|UD)\.?\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return "PT";
  return cleaned
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 4);
}

/**
 * Determines whether a sidebar route matches the active pathname.
 */
export function isNavRouteActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

/**
 * Responsive collapsible desktop sidebar and mobile slide-over navigation drawer,
 * filtered dynamically by the active user's RBAC permissions.
 */
export default function Sidebar({
  collapsed,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();
  const { hasPermission, companyConfig, navBadges } = useUser();

  const companyShortName = deriveCompanyShortName(companyConfig.name);
  const visibleMenu = SIDEBAR_NAV_ITEMS.filter((item) =>
    hasPermission(item.permissionCode)
  );

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onCloseMobile();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  function renderNavContent(isCollapsed: boolean, isMobile: boolean) {
    return (
      <>
        <div>
          {/* Brand Header */}
          <div
            className={`pt-1 pb-4 border-b border-line flex items-center ${
              isCollapsed ? "justify-center px-1" : "justify-between px-2"
            } gap-2`}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {companyConfig.logoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={companyConfig.logoUrl}
                  alt={companyConfig.name}
                  className="w-10 h-10 rounded-control object-contain bg-canvas border border-line p-1 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-control border-[1.5px] border-line-strong bg-accent-strong text-on-accent flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
              )}

              {!isCollapsed && (
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className="text-sm font-extrabold text-ink tracking-tight truncate">
                      {companyShortName || "NiniOffice"}
                    </span>
                  </div>
                  <div className="text-[11px] text-ink-muted truncate">
                    {companyConfig.name || "Perusahaan"}
                  </div>
                </div>
              )}
            </div>

            {isMobile && (
              <Button variant="unstyled"
                type="button"
                onClick={onCloseMobile}
                aria-label="Tutup menu"
                className="w-11 h-11 -mr-1 rounded-control text-ink-muted hover:text-ink hover:bg-soft transition flex items-center justify-center cursor-pointer shrink-0 touch-manipulation"
              >
                <X className="w-5 h-5" />
              </Button>
            )}
          </div>

          {/* Category Navigation */}
          <nav className="space-y-4 mt-4" aria-label="Navigasi Utama">
            {visibleMenu.length === 0 ? (
              <div className="px-3 py-4 text-xs text-ink-muted rounded-control border border-line bg-canvas">
                {isCollapsed
                  ? "-"
                  : "Belum ada menu yang diizinkan untuk akun Anda."}
              </div>
            ) : (
              NAV_GROUPS.map((group) => {
                const groupItems = visibleMenu.filter(
                  (item) => item.group === group.id
                );
                if (groupItems.length === 0) return null;

                return (
                  <div key={group.id} className="space-y-1">
                    {!isCollapsed && (
                      <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
                        {group.label}
                      </div>
                    )}
                    {groupItems.map((item) => {
                      const Icon = item.icon;
                      const active = isNavRouteActive(pathname, item.href);
                      const badgeCount = item.badgeKey
                        ? navBadges[item.badgeKey]
                        : 0;

                      return (
                        <Link
                          key={item.id}
                          href={item.href}
                          onClick={isMobile ? onCloseMobile : undefined}
                          title={
                            isCollapsed
                              ? badgeCount > 0
                                ? `${item.label} (${badgeCount})`
                                : item.label
                              : undefined
                          }
                          aria-current={active ? "page" : undefined}
                          className={`relative w-full min-h-10 flex items-center ${
                            isCollapsed ? "justify-center px-2" : "gap-2.5 px-3"
                          } py-2 rounded-control text-xs font-semibold transition ${
                            active
                              ? "bg-accent-soft text-accent-strong font-bold"
                              : "text-ink-muted hover:bg-soft hover:text-ink"
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? "text-accent-strong" : "text-ink-subtle"
                            }`}
                          />
                          {!isCollapsed && (
                            <>
                              <span className="truncate flex-1">
                                {item.label}
                              </span>
                              {badgeCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-danger text-white text-[10px] font-extrabold leading-none shrink-0">
                                  {badgeCount > 99 ? "99+" : badgeCount}
                                </span>
                              )}
                            </>
                          )}
                          {isCollapsed && badgeCount > 0 && (
                            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-danger" />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                );
              })
            )}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div
          className={`pt-4 mt-4 border-t border-line text-[11px] text-ink-muted leading-relaxed ${
            isCollapsed ? "px-1 text-center" : "px-2"
          }`}
        >
          {!isCollapsed ? (
            <>
              <div className="font-semibold text-ink truncate">
                {companyConfig.name}
              </div>
              {companyConfig.periodYear ? (
                <div className="mb-2">Tahun Buku {companyConfig.periodYear}</div>
              ) : null}
              <BrandFooter compact={false} />
            </>
          ) : (
            <BrandFooter compact={true} />
          )}
        </div>
      </>
    );
  }

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex shrink-0 flex-col justify-between no-print md:sticky md:top-0 md:h-[100dvh] md:overflow-y-auto overscroll-contain bg-surface border-r border-line text-ink transition-[width,padding] duration-200 ${
          collapsed ? "md:w-[76px] p-3" : "md:w-64 p-4"
        }`}
      >
        {renderNavContent(collapsed, false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Menu Navigasi"
        >
          <div
            className="fixed inset-0 bg-ink/40 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 w-72 max-w-[85vw] h-[100dvh] flex flex-col justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] overflow-y-auto overscroll-contain bg-surface border-r border-line text-ink shadow-xl drawer-slide-in"
            style={{
              WebkitOverflowScrolling: "touch",
            }}
          >
            {renderNavContent(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
