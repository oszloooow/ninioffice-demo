import type { ReactNode } from "react";
import { cn } from "./cn";

export type BadgeTone =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info";

// Satu warna per tone; latar, garis, dan tetesnya diatur gaya lewat .nw-status di tokens.css.
const tones: Record<BadgeTone, string> = {
  neutral: "[--nw-tone:var(--color-ink-subtle)]",
  accent: "[--nw-tone:var(--color-accent)]",
  success: "[--nw-tone:var(--color-success)]",
  warning: "[--nw-tone:var(--color-warning)]",
  danger: "[--nw-tone:var(--color-danger)]",
  info: "[--nw-tone:var(--color-info)]",
};

export function Badge({
  tone = "neutral",
  dot = true,
  className,
  children,
}: {
  tone?: BadgeTone;
  /** Tetes penanda status (hanya terlihat di gaya pro). Matikan untuk label biasa. */
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "nw-status inline-flex items-center gap-[7px] whitespace-nowrap px-2.5 py-1 text-xs font-bold",
        tones[tone],
        dot && "nw-status-dot",
        className,
      )}
    >
      {children}
    </span>
  );
}
