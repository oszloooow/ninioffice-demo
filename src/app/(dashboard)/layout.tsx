import React from "react";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import type { BankOption } from "@/components/admin/UserProfileModal";
import DashboardShell from "@/components/layout/DashboardShell";
import {
  UserProvider,
  type CompanyRuntimeConfig,
} from "@/components/providers/UserProvider";
import { db } from "@/db";
import { companyInfo, masterData } from "@/db/schema";
import {
  getServerSessionContext,
  serializeSessionContext,
} from "@/lib/session";
import { resolveCompanyTheme } from "@/lib/theme-presets";
import { getNavQueueCounts } from "@/services/dashboard/nav-badge-service";

export const dynamic = "force-dynamic";

const DEFAULT_COMPANY_CONFIG: CompanyRuntimeConfig = {
  name: "Portal Perusahaan",
  subtitle: "General Contractor & Supplier Portal",
  logoUrl: null,
  periodYear: 2026,
  themePalette: "NAVY",
  customPrimaryColor: null,
  customSidebarColor: null,
  platformFeeEnabled: true,
  platformFeeLabel: "PaDi UMKM",
  platformFeeRate: 0.015,
  clientLocationLabel: "Plant",
  defaultClientCategory: "SBI",
  legacyCutoffDate: null,
  featureFlags: {},
};

async function loadPublicCompanyConfig(): Promise<CompanyRuntimeConfig> {
  try {
    const [row] = await db
      .select({
        name: companyInfo.name,
        subtitle: companyInfo.subtitle,
        logoUrl: companyInfo.logoUrl,
        periodYear: companyInfo.periodYear,
        themePalette: companyInfo.themePalette,
        customPrimaryColor: companyInfo.customPrimaryColor,
        customSidebarColor: companyInfo.customSidebarColor,
        platformFeeEnabled: companyInfo.platformFeeEnabled,
        platformFeeLabel: companyInfo.platformFeeLabel,
        platformFeeRate: companyInfo.platformFeeRate,
        clientLocationLabel: companyInfo.clientLocationLabel,
        defaultClientCategory: companyInfo.defaultClientCategory,
        legacyCutoffDate: companyInfo.legacyCutoffDate,
        featureFlags: companyInfo.featureFlags,
      })
      .from(companyInfo)
      .limit(1);

    if (!row) {
      return DEFAULT_COMPANY_CONFIG;
    }

    const parsedFeeRate = Number(row.platformFeeRate ?? 0.015);
    return {
      name: row.name || DEFAULT_COMPANY_CONFIG.name,
      subtitle: row.subtitle ?? DEFAULT_COMPANY_CONFIG.subtitle,
      logoUrl: row.logoUrl ?? null,
      periodYear: row.periodYear ?? DEFAULT_COMPANY_CONFIG.periodYear,
      themePalette: row.themePalette || "NAVY",
      customPrimaryColor: row.customPrimaryColor ?? null,
      customSidebarColor: row.customSidebarColor ?? null,
      platformFeeEnabled: Boolean(row.platformFeeEnabled ?? true),
      platformFeeLabel:
        row.platformFeeLabel ?? DEFAULT_COMPANY_CONFIG.platformFeeLabel,
      platformFeeRate: Number.isFinite(parsedFeeRate) ? parsedFeeRate : 0.015,
      clientLocationLabel:
        row.clientLocationLabel ?? DEFAULT_COMPANY_CONFIG.clientLocationLabel,
      defaultClientCategory:
        row.defaultClientCategory ??
        DEFAULT_COMPANY_CONFIG.defaultClientCategory,
      legacyCutoffDate: row.legacyCutoffDate ?? null,
      featureFlags:
        row.featureFlags && typeof row.featureFlags === "object"
          ? row.featureFlags
          : {},
    };
  } catch {
    return DEFAULT_COMPANY_CONFIG;
  }
}

async function loadActiveBankOptions(): Promise<BankOption[]> {
  try {
    return await db
      .select({
        id: masterData.id,
        name: masterData.name,
        code: masterData.code,
      })
      .from(masterData)
      .where(and(eq(masterData.kind, "BANK"), eq(masterData.active, true)))
      .orderBy(asc(masterData.name));
  } catch {
    return [];
  }
}

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSessionContext();
  if (!session) {
    redirect("/login");
  }

  const [companyConfig, banks, initialNavBadges] = await Promise.all([
    loadPublicCompanyConfig(),
    loadActiveBankOptions(),
    getNavQueueCounts(session),
  ]);

  const themeTokens = resolveCompanyTheme(companyConfig);

  return (
    <div style={themeTokens.cssVariables as React.CSSProperties}>
      <UserProvider
        initialSession={serializeSessionContext(session)}
        companyConfig={companyConfig}
        initialNavBadges={initialNavBadges}
      >
        <DashboardShell banks={banks}>{children}</DashboardShell>
      </UserProvider>
    </div>
  );
}
