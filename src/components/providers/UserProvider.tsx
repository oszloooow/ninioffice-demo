"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import type {
  SerializedSessionContext,
  SessionUser,
} from "@/lib/session";
import type { NavQueueCounts } from "@/services/dashboard/nav-badge-service";

const DEFAULT_NAV_QUEUE_COUNTS: NavQueueCounts = {
  pendingApprovals: 0,
  readyToInvoice: 0,
  undisbursedInvoiced: 0,
};

export interface CompanyRuntimeConfig {
  name: string;
  subtitle: string | null;
  logoUrl: string | null;
  periodYear: number | null;
  themePalette: string;
  customPrimaryColor: string | null;
  customSidebarColor: string | null;
  platformFeeEnabled: boolean;
  platformFeeLabel: string;
  platformFeeRate: number;
  clientLocationLabel: string;
  defaultClientCategory: string;
  legacyCutoffDate: string | null;
  featureFlags: Record<string, boolean>;
}

export interface UserContextValue {
  user: SessionUser;
  roleCodes: string[];
  permissions: string[];
  isSuperOrDev: boolean;
  hasPermission: (code: string) => boolean;
  companyConfig: CompanyRuntimeConfig;
  navBadges: NavQueueCounts;
  refreshNavBadges: () => Promise<void>;
  refreshSession: () => Promise<void>;
  applySessionUpdate: (next: SerializedSessionContext) => void;
}

const UserContext = createContext<UserContextValue | null>(null);

export interface UserProviderProps {
  initialSession: SerializedSessionContext;
  companyConfig: CompanyRuntimeConfig;
  initialNavBadges?: NavQueueCounts;
  children: React.ReactNode;
}

/**
 * Provides authenticated user session, RBAC permission checks, queue badge counts,
 * and public-safe company runtime configuration to client components inside the dashboard layout.
 */
export function UserProvider({
  initialSession,
  companyConfig,
  initialNavBadges = DEFAULT_NAV_QUEUE_COUNTS,
  children,
}: UserProviderProps) {
  const [session, setSession] =
    useState<SerializedSessionContext>(initialSession);
  const [navBadges, setNavBadges] = useState<NavQueueCounts>(initialNavBadges);

  const refreshNavBadges = useCallback(async () => {
    try {
      const res = await fetch("/api/nav-badges", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ok?: boolean;
        counts?: NavQueueCounts;
      };
      if (json.ok && json.counts) {
        setNavBadges(json.counts);
      }
    } catch {
      // Non-blocking UI badge refresh
    }
  }, []);

  const permissionSet = useMemo(
    () => new Set(session.permissions),
    [session.permissions]
  );

  const hasPermission = useCallback(
    (code: string): boolean => {
      if (session.isSuperOrDev) return true;
      return permissionSet.has(code);
    },
    [session.isSuperOrDev, permissionSet]
  );

  const applySessionUpdate = useCallback((next: SerializedSessionContext) => {
    setSession(next);
  }, []);

  const refreshSession = useCallback(async () => {
    const res = await fetch("/api/me", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as {
      ok?: boolean;
      user?: SessionUser;
      roleCodes?: string[];
      permissions?: string[];
      isSuperOrDev?: boolean;
    };
    if (json.ok && json.user) {
      setSession({
        user: json.user,
        roleCodes: json.roleCodes ?? [],
        permissions: json.permissions ?? [],
        isSuperOrDev: Boolean(json.isSuperOrDev),
      });
    }
  }, []);

  const value = useMemo<UserContextValue>(
    () => ({
      user: session.user,
      roleCodes: session.roleCodes,
      permissions: session.permissions,
      isSuperOrDev: session.isSuperOrDev,
      hasPermission,
      companyConfig,
      navBadges,
      refreshNavBadges,
      refreshSession,
      applySessionUpdate,
    }),
    [
      session,
      hasPermission,
      companyConfig,
      navBadges,
      refreshNavBadges,
      refreshSession,
      applySessionUpdate,
    ]
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

/**
 * Returns the current authenticated user, RBAC helper, and company runtime config.
 */
export function useUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return ctx;
}
