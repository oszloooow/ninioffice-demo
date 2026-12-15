import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "soft" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control text-center font-semibold leading-tight [&>svg]:shrink-0 transition-colors disabled:pointer-events-none disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-accent-strong text-on-accent shadow-sm hover:bg-accent-strong-hover",
  secondary:
    "border border-line-strong bg-surface text-ink hover:bg-canvas",
  soft: "bg-accent-soft text-accent-strong hover:bg-accent-line",
  ghost: "text-ink-muted hover:bg-canvas hover:text-ink",
  danger: "bg-danger text-white shadow-sm hover:bg-danger/90",
};

// Satu tinggi (44px) di semua layar. Label satu baris: wadahnya yang turun baris, bukan teksnya.
const sizes: Record<ButtonSize, string> = {
  sm: "min-h-11 px-4 text-sm",
  md: "min-h-11 px-4 text-sm",
  lg: "min-h-12 px-6 text-base",
};

/** Class tombol untuk elemen lain, mis. <Link className={buttonClass()} />. */
export function buttonClass(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  className?: string,
) {
  return cn(base, variants[variant], sizes[size], className);
}

/**
 * Kumpulan tombol aksi per baris data. Semua tombol sama lebar:
 * di HP dua kolom penuh (sisa ganjil melebar), di tabel ditumpuk selebar label terpanjang.
 */
export function ActionGroup({ children }: { children: ReactNode }) {
  return (
    <div className="grid w-full grid-cols-2 gap-2 @max-2xl:[&>:last-child:nth-child(odd)]:col-span-2 @2xl:ml-auto @2xl:w-max @2xl:grid-cols-1">
      {children}
    </div>
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  leftIcon,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : (
        leftIcon
      )}
      {children}
    </button>
  );
}
