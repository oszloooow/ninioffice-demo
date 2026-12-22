"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal, X } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import {
  isNavRouteActive,
  NAV_GROUPS,
  SIDEBAR_NAV_ITEMS,
  type SidebarNavItem,
} from "./Sidebar";

const PREFERRED_PRIMARY_IDS = [
  "dashboard",
  "projects",
  "approvals",
  "petty-cash",
] as const;

/**
 * Ergonomic mobile bottom navigation bar with up to 4 primary role-permitted slots
 * (defaulting to Home, Rekap PO, Pengajuan, Kas Kecil with automatic fallback)
 * and a slide-up "Lainnya" bottom sheet for remaining menus.
 */
export default function MobileBottomNav() {
  const pathname = usePathname();
  const { hasPermission, navBadges } = useUser();
  const [moreOpen, setMoreOpen] = useState(false);

  const visibleMenu = useMemo(
    () =>
      SIDEBAR_NAV_ITEMS.filter((item) => hasPermission(item.permissionCode)),
    [hasPermission]
  );

  const { primaryItems, moreItems } = useMemo(() => {
    const byId = new Map<string, SidebarNavItem>();
    for (const item of visibleMenu) byId.set(item.id, item);

    const primary: SidebarNavItem[] = [];
    const primarySet = new Set<string>();

    for (const id of PREFERRED_PRIMARY_IDS) {
      const found = byId.get(id);
      if (found) {
        primary.push(found);
        primarySet.add(found.id);
      }
    }

    if (primary.length < 4) {
      for (const item of visibleMenu) {
        if (primary.length >= 4) break;
        if (!primarySet.has(item.id)) {
          primary.push(item);
          primarySet.add(item.id);
        }
      }
    }

    const more = visibleMenu.filter((item) => !primarySet.has(item.id));
    return { primaryItems: primary, moreItems: more };
  }, [visibleMenu]);

  if (visibleMenu.length === 0) return null;

  const isMoreActive = moreItems.some((m) => isNavRouteActive(pathname, m.href));
  const moreBadgeTotal = moreItems.reduce((sum, item) => {
    if (!item.badgeKey) return sum;
    return sum + (navBadges[item.badgeKey] || 0);
  }, 0);

  return (
    <>
      <nav
        aria-label="Navigasi Cepat Mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 bg-surface border-t border-line z-40 px-2 py-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around shadow-md no-print"
      >
        {primaryItems.map((item) => {
          const Icon = item.icon;
          const isActive = isNavRouteActive(pathname, item.href);
          const badgeCount = item.badgeKey ? navBadges[item.badgeKey] : 0;

          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => setMoreOpen(false)}
              className={`relative flex flex-col items-center justify-center px-2.5 py-1.5 rounded-control text-[10px] font-bold transition flex-1 max-w-[78px] ${
                isActive
                  ? "bg-accent-soft text-accent-strong font-extrabold"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span className="truncate">
                {item.shortLabel || item.label.split(" ")[0]}
              </span>
              {badgeCount > 0 && (
                <span className="absolute top-1 right-2.5 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] flex items-center justify-center font-extrabold">
                  {badgeCount > 99 ? "99+" : badgeCount}
                </span>
              )}
            </Link>
          );
        })}

        {moreItems.length > 0 && (
          <Button variant="unstyled"
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            style={
              isMoreActive || moreOpen
                ? {
                    color: "var(--color-accent-strong)",
                    backgroundColor: "var(--color-accent-soft)",
                  }
                : undefined
            }
            className={`relative flex flex-col items-center justify-center px-2.5 py-1.5 rounded-xl text-[10px] font-bold transition flex-1 max-w-[78px] cursor-pointer ${
              isMoreActive || moreOpen
                ? "font-extrabold shadow-2xs"
                : "text-ink-muted dark:text-ink-subtle"
            }`}
          >
            <MoreHorizontal className="w-5 h-5 mb-0.5" />
            <span className="truncate">Lainnya</span>
            {moreBadgeTotal > 0 && (
              <span className="absolute top-1 right-2.5 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] flex items-center justify-center font-extrabold">
                {moreBadgeTotal > 99 ? "99+" : moreBadgeTotal}
              </span>
            )}
          </Button>
        )}
      </nav>

      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col justify-end no-print">
          <div
            className="fixed inset-0"
            onClick={() => setMoreOpen(false)}
          />
          <div className="relative bg-white dark:bg-slate-900 border-t border-line dark:border-slate-800 rounded-t-3xl p-5 pb-[max(5.5rem,calc(4.5rem+env(safe-area-inset-bottom)))] shadow-2xl max-h-[80dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs font-black uppercase tracking-wider text-ink-muted dark:text-ink-subtle">
                Menu Lainnya
              </span>
              <Button variant="unstyled"
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Tutup menu lainnya"
                className="p-1.5 rounded-lg text-ink-muted hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="space-y-4 mt-4">
              {NAV_GROUPS.map((group) => {
                const items = moreItems.filter((m) => m.group === group.id);
                if (items.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-2">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-ink-subtle">
                      {group.label}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const active = isNavRouteActive(pathname, item.href);
                        const badgeCount = item.badgeKey
                          ? navBadges[item.badgeKey]
                          : 0;
                        return (
                          <Link
                            key={item.id}
                            href={item.href}
                            onClick={() => setMoreOpen(false)}
                            className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-semibold transition ${
                              active
                                ? "bg-accent-soft border-accent/30 text-accent-strong font-bold"
                                : "bg-canvas/70 dark:bg-slate-800/60 border-line dark:border-slate-700 text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate flex-1">{item.label}</span>
                            {badgeCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-none">
                                {badgeCount > 99 ? "99+" : badgeCount}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
