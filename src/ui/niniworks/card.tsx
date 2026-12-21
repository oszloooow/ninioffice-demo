import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "./cn";

export function Card({
  className,
  padded = true,
  children,
}: {
  className?: string;
  padded?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-card border-[1.5px] border-line-strong bg-canvas",
        padded && "p-4 sm:p-6",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-bold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const statTones = {
  accent: "bg-accent-soft text-accent-strong",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "accent",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: keyof typeof statTones;
}) {
  return (
    <Card className="flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-medium text-ink-muted">
          {label}
        </p>
        {icon && (
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-control [&>svg]:h-4.5 [&>svg]:w-4.5",
              statTones[tone],
            )}
          >
            {icon}
          </div>
        )}
      </div>
      <div className="min-w-0">
        <p className="whitespace-nowrap text-[clamp(1.1rem,1.4vw,1.35rem)] font-bold leading-tight tracking-tight tabular-nums text-ink">
          {value}
        </p>
        {hint && (
          <p className="mt-1 truncate text-xs text-ink-subtle" title={typeof hint === "string" ? hint : undefined}>
            {hint}
          </p>
        )}
      </div>
    </Card>
  );
}

export function cardButtonClass(
  opts?: { padded?: boolean; selected?: boolean },
  className?: string,
) {
  const padded = opts?.padded ?? true;
  const selected = Boolean(opts?.selected);
  return cn(
    "nw-card-btn min-w-0 w-full rounded-card border-[1.5px] border-line-strong bg-surface text-left transition-colors hover:bg-soft disabled:pointer-events-none disabled:opacity-50",
    padded && "p-4 sm:p-5",
    selected && "border-accent bg-accent-soft",
    className,
  );
}

export interface InteractiveCardProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  padded?: boolean;
  selected?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Kartu yang bisa diklik atau dipilih (mis. katalog kasir/produk) dengan aksesibilitas `<button>`
 * asli, tanpa perlu menulis `<button>` mentah di layar.
 */
export function InteractiveCard({
  padded = true,
  selected,
  className,
  type = "button",
  ...props
}: InteractiveCardProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cardButtonClass({ padded, selected }, className)}
      {...props}
    />
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-ink-muted sm:text-base">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
