"use client";

import { useEffect, useState } from "react";
import { cn } from "./cn";

export type BrandFooterMode = "auto" | "always" | "never";

/** Tentukan apakah watermark Niniworks tampil untuk hostname & mode tertentu. */
export function shouldShowBrandFooter(
  hostname: string,
  mode: string = "auto",
): boolean {
  if (mode === "never") return false;
  if (mode === "always") return true;
  // Nama host boleh berakhiran titik (FQDN, "toko.niniworks.com.") dan berhuruf besar.
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "niniworks.com" ||
    h.endsWith(".niniworks.com")
  );
}

/**
 * Watermark halus di bawah sidebar dan halaman login.
 * Otomatis hilang saat klien beli putus pindah ke domain sendiri.
 * Selalu tersembunyi saat cetak (print:hidden).
 */
export function BrandFooter({
  variant = "light",
  compact = false,
  className,
}: {
  variant?: "light" | "dark";
  compact?: boolean;
  className?: string;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const mode = process.env.NEXT_PUBLIC_BRAND_FOOTER ?? "auto";
    setVisible(shouldShowBrandFooter(window.location.hostname, mode));
  }, []);

  if (!visible) return null;

  const logoSrc =
    variant === "dark"
      ? "/brand/niniworks-logo-white.png"
      : "/brand/niniworks-logo.png";

  return (
    <div
      className={cn(
        "no-print print:hidden flex select-none items-center justify-center gap-1.5 py-2 text-[11px] text-ink-subtle/80",
        className,
      )}
    >
      <img
        src={logoSrc}
        alt="Niniworks"
        className="h-3.5 w-auto shrink-0 opacity-75"
      />
      {!compact && <span className="truncate">Developed by Niniworks</span>}
    </div>
  );
}
