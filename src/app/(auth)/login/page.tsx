import React, { Suspense } from "react";
import { db } from "@/db";
import { companyInfo } from "@/db/schema";
import LoginForm, { type LoginCompanyBrand } from "./login-form";

export const dynamic = "force-dynamic";

const DEFAULT_BRAND: LoginCompanyBrand = {
  name: "Portal Perusahaan",
  subtitle: "General Contractor & Supplier Portal",
  logoUrl: "",
  nib: "",
  npwp: "",
};

async function loadPublicCompanyBrand(): Promise<LoginCompanyBrand> {
  try {
    const [row] = await db
      .select({
        name: companyInfo.name,
        subtitle: companyInfo.subtitle,
        logoUrl: companyInfo.logoUrl,
        nib: companyInfo.nib,
        npwp: companyInfo.npwp,
      })
      .from(companyInfo)
      .limit(1);

    if (!row) {
      return DEFAULT_BRAND;
    }

    return {
      name: row.name || DEFAULT_BRAND.name,
      subtitle: row.subtitle ?? DEFAULT_BRAND.subtitle,
      logoUrl: row.logoUrl ?? "",
      nib: row.nib ?? "",
      npwp: row.npwp ?? "",
    };
  } catch {
    return DEFAULT_BRAND;
  }
}

export default async function LoginPage() {
  const company = await loadPublicCompanyBrand();

  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-canvas flex items-center justify-center p-4 text-xs text-ink-muted">
          Memuat halaman masuk...
        </main>
      }
    >
      <LoginForm company={company} />
    </Suspense>
  );
}
