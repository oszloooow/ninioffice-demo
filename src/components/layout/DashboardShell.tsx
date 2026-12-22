"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import UserProfileModal, {
  type BankOption,
} from "@/components/admin/UserProfileModal";
import { useUser } from "@/components/providers/UserProvider";
import GlobalSearchModal from "./GlobalSearchModal";
import Header from "./Header";
import MobileBottomNav from "./MobileBottomNav";
import Sidebar from "./Sidebar";

export interface DashboardShellProps {
  banks?: BankOption[];
  children: React.ReactNode;
}

const THEME_STORAGE_KEY = "supersmart_theme";
const SIDEBAR_STORAGE_KEY = "supersmart_sidebar_collapsed";

/**
 * Authenticated application shell providing collapsible Sidebar, Header,
 * light/dark theme persistence, dynamic branding title/favicon, and UserProfileModal.
 */
export default function DashboardShell({
  banks = [],
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const {
    user,
    roleCodes,
    companyConfig,
    applySessionUpdate,
    refreshNavBadges,
  } = useUser();

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileInitialTab, setProfileInitialTab] = useState<
    "profile" | "password"
  >("profile");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    const initialTheme: "light" | "dark" =
      savedTheme === "dark" ? "dark" : "light";
    setTheme(initialTheme);
    document.documentElement.classList.toggle("dark", initialTheme === "dark");

    const savedCollapsed = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (savedCollapsed === "true") {
      setSidebarCollapsed(true);
    }
  }, []);

  useEffect(() => {
    setMobileDrawerOpen(false);
    void refreshNavBadges();
  }, [pathname, refreshNavBadges]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const companyName = companyConfig.name || "Perusahaan";
    document.title = `Super Smart Portal — ${companyName}`;

    if (companyConfig.logoUrl) {
      let link = document.querySelector(
        "link[rel*='icon']"
      ) as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.href = companyConfig.logoUrl;

      let appleLink = document.querySelector(
        "link[rel='apple-touch-icon']"
      ) as HTMLLinkElement | null;
      if (!appleLink) {
        appleLink = document.createElement("link");
        appleLink.rel = "apple-touch-icon";
        document.head.appendChild(appleLink);
      }
      appleLink.href = companyConfig.logoUrl;
    }
  }, [companyConfig.name, companyConfig.logoUrl]);

  function handleToggleTheme() {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    setTheme(next);
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
    document.documentElement.classList.toggle("dark", next === "dark");
  }

  function handleToggleCollapse() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      return next;
    });
  }

  function handleOpenProfileModal(tab: "profile" | "password") {
    setProfileInitialTab(tab);
    setProfileModalOpen(true);
  }

  return (
    <div className="min-h-[100dvh] flex flex-col md:flex-row bg-canvas text-ink">
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          theme={theme}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebarCollapse={handleToggleCollapse}
          onToggleTheme={handleToggleTheme}
          onOpenMobileMenu={() => setMobileDrawerOpen(true)}
          onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
          onOpenProfileModal={handleOpenProfileModal}
        />

        <main className="flex-1 p-3.5 sm:p-7 pb-24 md:pb-7 max-w-[1500px] w-full mx-auto">
          {children}
        </main>
      </div>

      <MobileBottomNav />

      <GlobalSearchModal
        isOpen={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
      />

      <UserProfileModal
        currentUser={user}
        roleCodes={roleCodes}
        isOpen={profileModalOpen}
        initialTab={profileInitialTab}
        banks={banks}
        onClose={() => setProfileModalOpen(false)}
        onUpdated={(updated) => {
          applySessionUpdate(updated);
        }}
      />
    </div>
  );
}
