"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  PanelLeft,
  UserRound,
} from "lucide-react";
import { cn } from "./cn";
import { Breadcrumbs, type Crumb } from "./breadcrumbs";
import { Drawer, ShellProfileContext, type ShellProfile } from "./overlay";
import { BrandFooter } from "./brand-footer";
import { groupNav, matchNav, visibleNav } from "./nav-logic";
import {
  AccountMenu,
  CountBadge,
  NotificationMenu,
  type AppAccount,
  type AppNotification,
} from "./topbar-menus";

export interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: ReactNode;
  /** Tandai true agar muncul di bottom bar HP (maks 4 item). */
  primary?: boolean;
  /** Judul kelompok di sidebar. */
  group?: string;
  /** Angka di samping menu, mis. jumlah yang menunggu. */
  badge?: number;
  /** Menu disembunyikan kecuali `can(permission)` bernilai true. */
  permission?: string;
}

const COOKIE_NAME = "nw_sidebar_collapsed";

/** Tombol di bawah rail ikon. */
const railButton =
  "h-11 w-full items-center justify-center rounded-control text-ink-subtle hover:bg-soft hover:text-ink";

function readCollapsedCookie(): boolean {
  if (typeof document === "undefined") return true;
  if (document.cookie.includes(`${COOKIE_NAME}=0`)) return false;
  return true;
}

function writeCollapsedCookie(collapsed: boolean) {
  if (typeof document === "undefined") return;
  document.cookie = `${COOKIE_NAME}=${collapsed ? "1" : "0"}; path=/; max-age=31536000; SameSite=Lax`;
}

/** Nama link ber-badge: label lalu angka, juga saat labelnya tidak tampil. */
function linkName(item: NavItem): string | undefined {
  return item.badge ? `${item.label} ${item.badge}` : undefined;
}

/**
 * Kerangka utama Niniworks:
 * - Desktop (>=1024px): sidebar kiri 264px, bisa di-collapse jadi rail 76px (disimpan di cookie).
 * - Tablet (768–1023px): rail ikon 76px, bisa dibuka penuh sementara lewat drawer kiri.
 *   Di rail (juga saat diciutkan) `userBadge` dibuka lewat tombol "Akun", jadi Keluar selalu terjangkau.
 * - HP (<768px): bottom bar 4 menu utama + tombol "Lainnya" membuka drawer bawah.
 * Topbar: judul halaman di kiri; notifikasi dan menu akun di kanan.
 * Tanpa scroll horizontal di semua ukuran layar.
 */
export function AppShell({
  appName,
  appSubtitle,
  logoSrc = "/brand/niniworks-logo.png",
  navItems,
  topRight,
  userBadge,
  pageTitle,
  can = () => false,
  notifications,
  account,
  breadcrumbs,
  profile = "web",
  children,
}: {
  appName: string;
  appSubtitle?: string;
  logoSrc?: string;
  navItems: NavItem[];
  topRight?: ReactNode;
  userBadge?: ReactNode;
  /** Bawaan: label menu yang sedang aktif. */
  pageTitle?: string;
  /** Tanpa `can`, semua menu ber-`permission` disembunyikan. */
  can?: (permission: string) => boolean;
  notifications?: AppNotification[];
  account?: AppAccount;
  /** Jalur halaman; tampil bila ada dua item atau lebih. Tidak dipakai di profil kiosk. */
  breadcrumbs?: Crumb[];
  /** "kiosk": satu layar tanpa breadcrumb; tombol Back menutup panel yang terbuka. */
  profile?: ShellProfile;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/";
  const [collapsed, setCollapsed] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [tabletMenuOpen, setTabletMenuOpen] = useState(false);
  const [hoveredTip, setHoveredTip] = useState<{ label: string; top: number } | null>(null);

  useEffect(() => {
    setCollapsed(readCollapsedCookie());
  }, []);

  function toggleCollapse() {
    const next = !collapsed;
    setCollapsed(next);
    writeCollapsedCookie(next);
  }

  const items = visibleNav(navItems, can);
  const groups = groupNav(items);
  // Satu menu aktif: href cocok terpanjang ("/data/arsip" mengalahkan "/data/").
  const current = matchNav(items, pathname);
  const title = pageTitle ?? current?.label;
  const primaryMobile = items.filter((i) => i.primary).slice(0, 4);
  const bottomItems =
    primaryMobile.length > 0 ? primaryMobile : items.slice(0, 4);
  const bottomKeys = new Set(bottomItems.map((i) => i.key));
  const extraItems = items.filter((i) => !bottomKeys.has(i.key));
  const extraBadge = extraItems.reduce((sum, i) => sum + (i.badge ?? 0), 0);
  const hasMore = extraItems.length > 0 || Boolean(userBadge);

  /** Daftar menu di dalam drawer (HP dan tablet). */
  function drawerMenu(close: () => void) {
    return (
      <div className="space-y-1">
        {groups.map((group, index) => (
          <div key={group.label ?? ""} className="space-y-1">
            {group.label ? (
              <p className="px-3.5 pt-2 text-[11px] font-bold uppercase tracking-wide text-ink-subtle">
                {group.label}
              </p>
            ) : (
              index > 0 && <div className="mx-3.5 border-t border-line pt-1" />
            )}
            {group.items.map((item) => {
              const active = item.key === current?.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={close}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "nw-menu nw-menu-wide flex min-h-12 items-center gap-3 px-3.5 pr-7 text-sm font-semibold",
                    !active && "text-ink hover:bg-soft",
                  )}
                >
                  <span className="shrink-0 [&>svg]:h-5 [&>svg]:w-5">{item.icon}</span>
                  <span className="min-w-0 truncate">{item.label}</span>
                  <CountBadge count={item.badge} className="ml-auto" />
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    );
  }

  return (
    <ShellProfileContext.Provider value={profile}>
    <div className="flex min-h-dvh w-full max-w-full bg-canvas text-ink">
      {/* Sidebar Desktop (>=1024px) & Rail Tablet (768–1023px) */}
      <aside
        aria-label="Navigasi utama"
        className={cn(
          "no-print relative z-30 hidden shrink-0 flex-col border-r-[1.5px] border-line-strong bg-canvas transition-[width] duration-200 md:sticky md:top-0 md:flex md:h-dvh",
          collapsed ? "md:w-[76px]" : "md:w-[76px] lg:w-[264px]",
        )}
      >
        {/* Header Brand: selalu h-16 sejajar topbar */}
        <div
          className={cn(
            "flex h-16 items-center justify-center gap-2 border-b-[1.5px] border-line-strong px-3.5",
            !collapsed && "lg:justify-between",
          )}
        >
          {/* Lebar minimum 44px hanya di rail; saat lebar, nama panjang harus bisa menyusut. */}
          <Link
            href="/"
            className={cn(
              "flex min-h-11 items-center gap-2.5 overflow-hidden",
              collapsed ? "min-w-11" : "min-w-11 lg:min-w-0",
            )}
          >
            <div
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent-soft",
                collapsed ? "mx-auto" : "max-lg:mx-auto",
              )}
            >
              <img
                src={logoSrc}
                alt={appName}
                className="h-5 w-auto object-contain"
              />
            </div>
            <div
              className={cn(
                "min-w-0",
                collapsed ? "hidden" : "hidden lg:block",
              )}
            >
              <p className="truncate text-sm font-bold leading-tight text-ink">
                {appName}
              </p>
              {appSubtitle && (
                <p className="truncate text-[11px] text-ink-subtle">
                  {appSubtitle}
                </p>
              )}
            </div>
          </Link>
        </div>

        {/* Tombol collapse/expand menempel di sisi kanan atas garis sidebar (posisi tetap) */}
        <button
          type="button"
          onClick={() => {
            setHoveredTip(null);
            toggleCollapse();
          }}
          onMouseEnter={(e) => {
            if (!collapsed) return;
            const r = e.currentTarget.getBoundingClientRect();
            setHoveredTip({ label: "Perlebar sidebar", top: r.top + r.height / 2 });
          }}
          onMouseLeave={() => setHoveredTip(null)}
          aria-label={collapsed ? "Perlebar sidebar" : "Ciutkan sidebar"}
          title={collapsed ? "Perlebar sidebar" : "Ciutkan sidebar"}
          className="absolute -right-3.5 top-[18px] z-20 hidden h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-line-strong bg-surface text-ink hover:bg-accent-soft hover:text-accent-strong lg:inline-flex"
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>

        {/* Daftar Menu */}
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2.5">
          {groups.map((group, index) => (
            <div key={group.label ?? ""} className="space-y-0.5">
              {/* Rail ikon: garis pemisah menggantikan judul grup. */}
              {index > 0 && (
                <div
                  className={cn(
                    "mx-2 border-t border-line pt-1",
                    group.label && !collapsed && "lg:hidden",
                  )}
                />
              )}
              {group.label && (
                <p
                  className={cn(
                    "truncate px-3 pt-2 text-[11px] font-bold uppercase tracking-wide text-ink-subtle",
                    collapsed ? "hidden" : "hidden lg:block",
                  )}
                >
                  {group.label}
                </p>
              )}
              {group.items.map((item) => {
                const active = item.key === current?.key;
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    title={item.label}
                    aria-label={linkName(item)}
                    aria-current={active ? "page" : undefined}
                    onMouseEnter={(e) => {
                      if (!collapsed) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      setHoveredTip({ label: item.label, top: r.top + r.height / 2 });
                    }}
                    onMouseLeave={() => setHoveredTip(null)}
                    onFocus={(e) => {
                      if (!collapsed) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      setHoveredTip({ label: item.label, top: r.top + r.height / 2 });
                    }}
                    onBlur={() => setHoveredTip(null)}
                    className={cn(
                      "nw-menu flex min-h-11 items-center gap-3 px-3 text-sm font-semibold transition-colors",
                      collapsed
                        ? "justify-center"
                        : "nw-menu-lg-wide justify-center lg:justify-start lg:pr-6",
                      !active && "text-ink-muted hover:bg-soft hover:text-ink",
                    )}
                  >
                    <span className="shrink-0 [&>svg]:h-5 [&>svg]:w-5">
                      {item.icon}
                    </span>
                    <span
                      className={cn(
                        "min-w-0 truncate",
                        collapsed ? "hidden" : "hidden lg:inline",
                      )}
                    >
                      {item.label}
                    </span>
                    <CountBadge
                      count={item.badge}
                      className={cn(
                        "absolute bottom-0 right-0",
                        !collapsed && "lg:static lg:ml-auto",
                      )}
                    />
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bawah Sidebar: User + Watermark Niniworks */}
        <div className="border-t-[1.5px] border-line-strong p-2.5">
          {/* Buka panel penuh sementara di Tablet */}
          <button
            type="button"
            onClick={() => setTabletMenuOpen(true)}
            aria-label="Buka menu lengkap"
            title="Buka menu lengkap"
            className={cn(railButton, "flex lg:hidden")}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          {/* Di rail `userBadge` tidak muat; dibuka lewat drawer supaya Keluar tetap terjangkau. */}
          {userBadge && (
            <button
              type="button"
              onClick={() => setTabletMenuOpen(true)}
              aria-label="Akun"
              title="Akun"
              className={cn(railButton, "flex", !collapsed && "lg:hidden")}
            >
              <UserRound className="h-5 w-5" />
            </button>
          )}
          {userBadge && (
            <div
              className={cn(
                "mb-1.5",
                collapsed ? "hidden" : "hidden lg:block",
              )}
            >
              {userBadge}
            </div>
          )}
          <BrandFooter compact={collapsed} className="hidden lg:flex" />
          <BrandFooter compact className="flex lg:hidden" />
        </div>
      </aside>

      {/* Kolom Utama */}
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        {/* Top Bar Ringkas (HP & kanan atas desktop) */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b-[1.5px] border-line-strong bg-canvas/90 px-4 backdrop-blur md:h-16 md:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-accent-soft md:hidden">
              <img
                src={logoSrc}
                alt={appName}
                className="h-4 w-auto object-contain"
              />
            </div>
            <p
              className={cn(
                "truncate text-sm font-bold text-ink md:text-lg",
                !title && "md:hidden",
              )}
            >
              {title ?? appName}
            </p>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            {topRight}
            {notifications && <NotificationMenu items={notifications} />}
            {account && <AccountMenu {...account} />}
          </div>
        </header>

        {/* Konten Halaman */}
        <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col px-4 pb-24 pt-5 sm:px-6 md:pb-10 md:pt-7">
          {profile !== "kiosk" && breadcrumbs && <Breadcrumbs items={breadcrumbs} />}
          {children}
        </main>
      </div>

      {/* Bottom Bar HP (<768px) */}
      <nav
        aria-label="Navigasi bawah"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t-[1.5px] border-line-strong bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-stretch">
          {bottomItems.map((item) => {
            const active = item.key === current?.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-label={linkName(item)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "nw-menu mb-1 mt-0.5 flex min-h-[52px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-bold transition-colors",
                  !active && "text-ink-subtle",
                )}
              >
                <span className="relative [&>svg]:h-5 [&>svg]:w-5">
                  {item.icon}
                  <CountBadge count={item.badge} className="absolute -right-3 -top-1.5" />
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
          {hasMore && (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className={cn(
                "relative mb-1 mt-0.5 flex min-h-[52px] flex-col items-center justify-center gap-1 border-2 border-transparent px-1 text-[11px] font-bold text-ink-subtle",
                moreOpen && "text-accent-strong",
              )}
            >
              <MoreHorizontal className="h-5 w-5" />
              <span>Lainnya</span>
              <CountBadge count={extraBadge} className="absolute right-2 top-0.5" />
            </button>
          )}
        </div>
      </nav>

      {/* Drawer "Lainnya" di HP */}
      <Drawer
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Menu Lainnya"
        side="bottom"
      >
        {drawerMenu(() => setMoreOpen(false))}
        {userBadge && <div className="mt-4 border-t border-line pt-4">{userBadge}</div>}
        <BrandFooter className="mt-3" />
      </Drawer>

      {/* Drawer Penuh Sementara di Tablet */}
      <Drawer
        open={tabletMenuOpen}
        onClose={() => setTabletMenuOpen(false)}
        title={appName}
        side="left"
      >
        {drawerMenu(() => setTabletMenuOpen(false))}
        {userBadge && <div className="mt-4 border-t border-line pt-4">{userBadge}</div>}
        <BrandFooter className="mt-4" />
      </Drawer>
      {collapsed && hoveredTip && (
        <div
          role="tooltip"
          style={{ top: hoveredTip.top }}
          className="pointer-events-none fixed left-[84px] z-50 hidden -translate-y-1/2 whitespace-nowrap rounded-control border-[1.5px] border-line-strong bg-ink px-2.5 py-1 text-xs font-bold text-canvas lg:block"
        >
          {hoveredTip.label}
        </div>
      )}
    </div>
    </ShellProfileContext.Provider>
  );
}
