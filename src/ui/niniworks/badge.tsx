import type { ReactNode } from "react";
import { cn } from "./cn";

export type BadgeTone =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info";

const tones: Record<BadgeTone, { box: string; dot: string }> = {
  neutral: { box: "bg-canvas text-ink-muted ring-line", dot: "bg-ink-subtle" },
  accent: { box: "bg-accent-soft text-accent-strong ring-accent-line", dot: "bg-accent" },
  success: { box: "bg-success-soft text-success ring-success/20", dot: "bg-success" },
  warning: { box: "bg-warning-soft text-warning ring-warning/20", dot: "bg-warning" },
  danger: { box: "bg-danger-soft text-danger ring-danger/20", dot: "bg-danger" },
  info: { box: "bg-info-soft text-info ring-info/20", dot: "bg-info" },
};

export function Badge({
  tone = "neutral",
  dot = false,
  className,
  children,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = tones[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset",
        t.box,
        className,
      )}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} aria-hidden />}
      {children}
    </span>
  );
}
