"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  ChevronDown,
  Clock,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  User as UserIcon,
  Users,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useUser } from "@/components/providers/UserProvider";
import {
  SIDEBAR_NAV_ITEMS,
  deriveCompanyShortName,
  isNavRouteActive,
} from "./Sidebar";

function LiveClock() {
  const [timeStr, setTimeStr] = useState<string>("");

  useEffect(() => {
    function updateClock() {
      const now = new Date();
      const days = [
        "Minggu",
        "Senin",
        "Selasa",
        "Rabu",
        "Kamis",
        "Jumat",
        "Sabtu",
      ];
      const months = [
        "Januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember",
      ];
      const dayName = days[now.getDay()];
      const day = String(now.getDate()).padStart(2, "0");
      const monthName = months[now.getMonth()];
      const year = now.getFullYear();
      const hours = String(now.getHours()).padStart(2, "0");
      const minutes = String(now.getMinutes()).padStart(2, "0");
      const seconds = String(now.getSeconds()).padStart(2, "0");
      setTimeStr(
        `${dayName}, ${day} ${monthName} ${year} · ${hours}:${minutes}:${seconds} WIB`
      );
    }
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <span className="font-mono tracking-tight whitespace-nowrap">
      {timeStr || "Memuat waktu..."}
    </span>
  );
}

export interface HeaderProps {
  theme: "light" | "dark";
  sidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  onOpenGlobalSearch: () => void;
  onOpenProfileModal: (tab: "profile" | "password") => void;
}

/**
 * Top navigation header displaying company branding, dark/light toggle,
 * session refresh, user profile menu, and Better Auth sign-out.
 */
export default function Header({
  theme,
  sidebarCollapsed,
  onToggleSidebarCollapse,
  onToggleTheme,
  onOpenMobileMenu,
  onOpenGlobalSearch,
  onOpenProfileModal,
}: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    roleCodes,
    isSuperOrDev,
    hasPermission,
    companyConfig,
    refreshSession,
  } = useUser();

  const [showDropdown, setShowDropdown] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const companyShortName = deriveCompanyShortName(companyConfig.name);
  const currentNavItem = SIDEBAR_NAV_ITEMS.find((item) =>
    isNavRouteActive(pathname, item.href)
  );
  const hasNoRoleYet = roleCodes.length === 0 && !isSuperOrDev;
  const pageTitle = hasNoRoleYet
    ? "Menunggu Assign Role"
    : currentNavItem?.label || "Portal";

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleRefreshSession() {
    setRefreshing(true);
    try {
      await refreshSession();
      router.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    setShowDropdown(false);
    try {
      await authClient.signOut();
    } catch {
      // Redirect to login even if signOut request returned non-2xx
    } finally {
      router.push("/login");
      router.refresh();
      setSigningOut(false);
    }
  }

  const displayEmail = user.email && !user.email.endsWith("@local.internal")
    ? user.email
    : "";

  const canSeeCompany = hasPermission("company.read");
  const canSeeUsers = hasPermission("users.read");
  const canSeeRoles = hasPermission("roles.read");
  const canSeeSettings = hasPermission("settings.read");
  const hasAnySystemQuickLink =
    canSeeCompany || canSeeUsers || canSeeRoles || canSeeSettings;

  return (
    <header className="min-h-14 sm:min-h-16 pt-[env(safe-area-inset-top)] bg-surface border-b border-line px-3.5 sm:px-7 flex items-center justify-between gap-2 no-print sticky top-0 z-30">
      {/* Left: Fixed-Anchor Sidebar Toggle (Desktop & Mobile) + Page Title */}
      <div className="flex flex-1 items-center gap-2.5 min-w-0">
        <Button variant="unstyled"
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="md:hidden inline-flex items-center justify-center w-10 h-10 -ml-1 rounded-control text-ink-muted hover:text-ink active:bg-soft hover:bg-soft transition cursor-pointer shrink-0 touch-manipulation"
        >
          <Menu className="w-5 h-5" />
        </Button>

        <Button variant="unstyled"
          type="button"
          onClick={onToggleSidebarCollapse}
          aria-label={sidebarCollapsed ? "Perluas sidebar" : "Kecilkan sidebar"}
          title={sidebarCollapsed ? "Perluas sidebar" : "Kecilkan sidebar"}
          className="hidden md:inline-flex items-center justify-center w-9 h-9 -ml-1.5 rounded-control text-ink-muted hover:text-ink hover:bg-soft border border-transparent hover:border-line transition cursor-pointer shrink-0 touch-manipulation"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </Button>

        {/* Mobile Brand */}
        <div className="md:hidden flex items-center gap-2 min-w-0">
          {companyConfig.logoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={companyConfig.logoUrl}
              alt={companyConfig.name}
              className="w-7 h-7 rounded-control object-contain border border-line bg-surface shrink-0"
            />
          ) : (
            <div className="w-7 h-7 rounded-control bg-accent-strong text-on-accent flex items-center justify-center text-xs font-black shrink-0">
              N
            </div>
          )}
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-extrabold text-ink leading-tight truncate">
              {companyShortName || "NiniOffice"}
            </span>
            <span className="text-[9px] font-semibold text-ink-muted leading-none truncate">
              {companyConfig.name || "Perusahaan"}
            </span>
          </div>
        </div>

        {/* Desktop Route Title */}
        <div className="hidden md:flex flex-col min-w-0">
          <strong className="text-xs sm:text-sm font-bold text-ink truncate">
            {pageTitle}
          </strong>
          <span className="text-[10px] text-ink-subtle font-medium truncate">
            {companyConfig.name || `Portal ${companyShortName}`}
          </span>
        </div>
      </div>

      {/* Right: Quick Search + Theme Toggle + Refresh + User Menu */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2 relative" ref={dropdownRef}>
        <Button variant="unstyled"
          type="button"
          onClick={onOpenGlobalSearch}
          aria-label="Cari cepat (Ctrl+K)"
          title="Cari Cepat PO, Item, Invoice, Pengajuan (Ctrl+K)"
          className="inline-flex items-center gap-2 min-h-10 px-2.5 sm:px-3 py-1.5 rounded-control bg-canvas hover:bg-soft text-ink-muted border border-line text-xs transition cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline text-[11px] font-medium text-ink-muted">
            Cari PO, Item, Invoice...
          </span>
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-surface border border-line text-[10px] font-mono font-bold text-ink-muted">
            Ctrl+K
          </kbd>
        </Button>

        <Button variant="unstyled"
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === "dark"
              ? "Ganti ke Mode Terang"
              : "Ganti ke Mode Gelap"
          }
          title={
            theme === "dark"
              ? "Ganti ke Mode Terang (Light Mode)"
              : "Ganti ke Mode Gelap (Dark Mode)"
          }
          className="p-2 text-ink-muted hover:text-ink hover:bg-soft rounded-control transition cursor-pointer"
        >
          {theme === "dark" ? (
            <Sun className="w-4 h-4 text-warning" />
          ) : (
            <Moon className="w-4 h-4 text-ink-muted" />
          )}
        </Button>

        <Button variant="unstyled"
          type="button"
          onClick={handleRefreshSession}
          disabled={refreshing}
          aria-label="Sinkronkan sesi dan data"
          title="Sinkronkan Sesi & Data"
          className="p-2 text-ink-muted hover:text-accent-strong hover:bg-soft rounded-control cursor-pointer transition disabled:opacity-50"
        >
          <RefreshCw
            className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
          />
        </Button>

        <Button variant="unstyled"
          type="button"
          onClick={() => setShowDropdown((v) => !v)}
          disabled={signingOut}
          className="flex items-center gap-1.5 sm:gap-2.5 px-2 sm:px-3 py-1.5 rounded-control bg-canvas hover:bg-soft border border-line transition cursor-pointer text-left group"
          title="Klik untuk membuka menu profil & akun"
        >
          <div className="w-8 h-8 rounded-control bg-accent-strong text-on-accent flex items-center justify-center text-xs font-black shrink-0 uppercase group-hover:bg-accent-strong-hover">
            {user.name.charAt(0) || "U"}
          </div>
          <div className="hidden sm:flex flex-col min-w-0 text-left">
            <div className="flex items-center gap-1.5 leading-none">
              <span className="text-xs font-extrabold text-ink dark:text-slate-100 truncate max-w-[110px] sm:max-w-none">
                {user.name}
              </span>
              <span className="text-[10px] font-bold text-accent-strong dark:text-blue-400">
                ({roleCodes[0] || "User"})
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1 mt-0.5 text-[10px] text-ink-muted dark:text-ink-subtle font-medium">
              <Clock className="w-3 h-3 text-blue-500 shrink-0" />
              <LiveClock />
            </div>
          </div>
          <ChevronDown
            className={`w-3.5 h-3.5 text-ink-subtle group-hover:text-ink-muted dark:group-hover:text-slate-200 transition duration-150 ${
              showDropdown ? "rotate-180" : ""
            }`}
          />
        </Button>

        {showDropdown && (
          <div className="absolute right-0 top-full mt-2 w-72 sm:w-76 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-line/80 dark:border-slate-800 p-2 z-50 text-xs animate-in fade-in slide-in-from-top-2 duration-150">
            {/* User Summary */}
            <div className="p-3 rounded-xl bg-canvas dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 mb-1 space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-accent-strong text-white flex items-center justify-center text-sm font-black shrink-0 uppercase shadow-xs">
                  {user.name.charAt(0) || "U"}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-ink dark:text-slate-100 text-xs truncate">
                    {user.name}
                  </div>
                  <div className="text-[10px] text-ink-subtle font-mono truncate">
                    @{user.username}
                    {displayEmail ? ` · ${displayEmail}` : ""}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-line/60 dark:border-slate-700/60">
                {roleCodes.length > 0 ? (
                  roleCodes.map((r) => (
                    <span
                      key={r}
                      className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-accent-soft dark:bg-blue-950/60 text-accent-strong dark:text-blue-300 border border-accent/30/60 dark:border-blue-800 leading-tight"
                    >
                      {r}
                    </span>
                  ))
                ) : (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200 leading-tight">
                    Belum Ada Role
                  </span>
                )}
                {user.emailVerified ? (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 leading-tight">
                    Email Verified
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 leading-tight">
                    Belum Verifikasi Email
                  </span>
                )}
              </div>
            </div>

            {/* Self-service Profile Actions */}
            <div className="space-y-0.5 py-1">
              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  setShowDropdown(false);
                  onOpenProfileModal("profile");
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-accent-soft dark:hover:bg-slate-800 hover:text-accent-strong dark:hover:text-blue-400 font-medium transition cursor-pointer text-left"
              >
                <UserIcon className="w-4 h-4 text-ink-subtle" />
                <span>Profil &amp; Rekening Saya</span>
              </Button>

              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  setShowDropdown(false);
                  onOpenProfileModal("password");
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-accent-soft dark:hover:bg-slate-800 hover:text-accent-strong dark:hover:text-blue-400 font-medium transition cursor-pointer text-left"
              >
                <KeyRound className="w-4 h-4 text-ink-subtle" />
                <span>Ganti Password</span>
              </Button>
            </div>

            {/* RBAC-filtered Admin Shortcuts */}
            {hasAnySystemQuickLink && (
              <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5">
                <div className="px-3 py-1 text-[10px] font-bold text-ink-subtle uppercase tracking-wider">
                  Pusat Kontrol
                </div>
                {canSeeCompany && (
                  <Link
                    href="/company"
                    onClick={() => setShowDropdown(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition"
                  >
                    <Building2 className="w-4 h-4 text-ink-subtle" />
                    <span>Profil &amp; Legalitas PT</span>
                  </Link>
                )}
                {canSeeUsers && (
                  <Link
                    href="/users"
                    onClick={() => setShowDropdown(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition"
                  >
                    <Users className="w-4 h-4 text-ink-subtle" />
                    <span>Manajemen User</span>
                  </Link>
                )}
                {canSeeRoles && (
                  <Link
                    href="/roles"
                    onClick={() => setShowDropdown(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition"
                  >
                    <ShieldCheck className="w-4 h-4 text-ink-subtle" />
                    <span>Manajemen Role &amp; RBAC</span>
                  </Link>
                )}
                {canSeeSettings && (
                  <Link
                    href="/settings"
                    onClick={() => setShowDropdown(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition"
                  >
                    <Settings className="w-4 h-4 text-ink-subtle" />
                    <span>Pengaturan Sistem</span>
                  </Link>
                )}
              </div>
            )}

            {/* Sign Out */}
            <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
              <Button variant="unstyled"
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold transition cursor-pointer text-left disabled:opacity-50"
              >
                <LogOut className="w-4 h-4 text-rose-500" />
                <span>{signingOut ? "Keluar..." : "Keluar / Logout"}</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
