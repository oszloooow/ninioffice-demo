"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  PanelLeft,
} from "lucide-react";
import { cn } from "./cn";
import { Drawer } from "./overlay";
import { BrandFooter } from "./brand-footer";

export interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: ReactNode;
  /** Tandai true agar muncul di bottom bar HP (maks 4 item). */
  primary?: boolean;
}

const COOKIE_NAME = "nw_sidebar_collapsed";

function readCollapsedCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.includes(`${COOKIE_NAME}=1`);
}

function writeCollapsedCookie(collapsed: boolean) {
  if (typeof document === "undefined") return;
  document.cookie = `${COOKIE_NAME}=${collapsed ? "1" : "0"}; path=/; max-age=31536000; SameSite=Lax`;
}

function isRouteActive(pathname: string, href: string): boolean {
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  const cleanHref = href.replace(/\/+$/, "") || "/";
  if (cleanHref === "/") return cleanPath === "/";
  return cleanPath === cleanHref || cleanPath.startsWith(`${cleanHref}/`);
}

/**
 * Kerangka utama Niniworks:
 * - Desktop (>=1024px): sidebar kiri 264px, bisa di-collapse jadi rail 76px (disimpan di cookie).
 * - Tablet (768–1023px): rail ikon 76px, bisa dibuka penuh sementara lewat drawer kiri.
 * - HP (<768px): bottom bar 4 menu utama + tombol "Lainnya" membuka drawer bawah.
 * Tanpa scroll horizontal di semua ukuran layar.
 */
export function AppShell({
  appName,
  appSubtitle,
  logoSrc = "/brand/niniworks-logo.png",
  navItems,
  topRight,
  userBadge,
  children,
}: {
  appName: string;
  appSubtitle?: string;
  logoSrc?: string;
  navItems: NavItem[];
  topRight?: ReactNode;
  userBadge?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/";
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [tabletMenuOpen, setTabletMenuOpen] = useState(false);

  useEffect(() => {
    setCollapsed(readCollapsedCookie());
  }, []);

  function toggleCollapse() {
    const next = !collapsed;
    setCollapsed(next);
    writeCollapsedCookie(next);
  }

  const primaryMobile = navItems.filter((i) => i.primary).slice(0, 4);
  const bottomItems =
    primaryMobile.length > 0 ? primaryMobile : navItems.slice(0, 4);
  const bottomKeys = new Set(bottomItems.map((i) => i.key));
  const extraItems = navItems.filter((i) => !bottomKeys.has(i.key));
  const hasMore = extraItems.length > 0 || Boolean(userBadge);

  return (
    <div className="flex min-h-dvh w-full max-w-full bg-canvas text-ink">
      {/* Sidebar Desktop (>=1024px) & Rail Tablet (768–1023px) */}
      <aside
        aria-label="Navigasi utama"
        className={cn(
          "no-print hidden shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200 md:sticky md:top-0 md:flex md:h-dvh",
          collapsed ? "md:w-[76px]" : "md:w-[76px] lg:w-[264px]",
        )}
      >
        {/* Header Brand */}
        <div className="flex h-16 items-center justify-between gap-2 border-b border-line px-3.5">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 overflow-hidden"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent-soft">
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

          {/* Toggle collapse di Desktop */}
          <button
            type="button"
            onClick={toggleCollapse}
            aria-label={collapsed ? "Perlebar sidebar" : "Ciutkan sidebar"}
            title={collapsed ? "Perlebar sidebar" : "Ciutkan sidebar"}
            className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-subtle hover:bg-canvas hover:text-ink lg:inline-flex"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>

          {/* Buka panel penuh sementara di Tablet */}
          <button
            type="button"
            onClick={() => setTabletMenuOpen(true)}
            aria-label="Buka menu lengkap"
            title="Buka menu lengkap"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-subtle hover:bg-canvas hover:text-ink lg:hidden"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        </div>

        {/* Daftar Menu */}
        <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {navItems.map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                title={item.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-control px-3 text-sm font-semibold transition-colors",
                  collapsed
                    ? "justify-center"
                    : "justify-center lg:justify-start",
                  active
                    ? "bg-accent-soft text-accent-strong"
                    : "text-ink-muted hover:bg-canvas hover:text-ink",
                )}
              >
                <span className="shrink-0 [&>svg]:h-5 [&>svg]:w-5">
                  {item.icon}
                </span>
                <span
                  className={cn(
                    "truncate",
                    collapsed ? "hidden" : "hidden lg:inline",
                  )}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Bawah Sidebar: User + Watermark Niniworks */}
        <div className="border-t border-line p-2.5">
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
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur md:h-16 md:px-6">
          <div className="flex min-w-0 items-center gap-2.5 md:hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-accent-soft">
              <img
                src={logoSrc}
                alt={appName}
                className="h-4 w-auto object-contain"
              />
            </div>
            <span className="truncate text-sm font-bold text-ink">
              {appName}
            </span>
          </div>
          <div className="hidden md:block" />
          <div className="flex min-w-0 items-center gap-2">{topRight}</div>
        </header>

        {/* Konten Halaman */}
        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-10 md:pt-7">
          {children}
        </main>
      </div>

      {/* Bottom Bar HP (<768px) */}
      <nav
        aria-label="Navigasi bawah"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-stretch">
          {bottomItems.map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-colors",
                  active ? "text-accent-strong" : "text-ink-subtle",
                )}
              >
                <span className="[&>svg]:h-5 [&>svg]:w-5">{item.icon}</span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
          {hasMore && (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold text-ink-subtle",
                moreOpen && "text-accent-strong",
              )}
            >
              <MoreHorizontal className="h-5 w-5" />
              <span>Lainnya</span>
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
        <div className="space-y-1">
          {navItems.map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  "flex min-h-12 items-center gap-3 rounded-control px-3.5 text-sm font-semibold",
                  active
                    ? "bg-accent-soft text-accent-strong"
                    : "text-ink hover:bg-canvas",
                )}
              >
                <span className="shrink-0 [&>svg]:h-5 [&>svg]:w-5">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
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
        <div className="space-y-1">
          {navItems.map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => setTabletMenuOpen(false)}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-control px-3.5 text-sm font-semibold",
                  active
                    ? "bg-accent-soft text-accent-strong"
                    : "text-ink hover:bg-canvas",
                )}
              >
                <span className="shrink-0 [&>svg]:h-5 [&>svg]:w-5">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
        {userBadge && <div className="mt-4 border-t border-line pt-4">{userBadge}</div>}
        <BrandFooter className="mt-4" />
      </Drawer>
    </div>
  );
}
