import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "soft" | "ghost" | "danger" | "unstyled";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control text-center font-bold leading-tight [&>svg]:shrink-0 transition-colors disabled:pointer-events-none disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  // Bayangan geser hanya di gaya fun (lihat .nw-btn-primary di tokens.css).
  primary:
    "nw-btn-primary border-[1.5px] border-line-strong bg-accent-strong text-on-accent hover:bg-accent-strong-hover",
  secondary:
    "border-[1.5px] border-line-strong bg-surface text-ink hover:bg-soft",
  // Hover menebalkan latar dan teks bersama, supaya teks tetap >= 4,5:1 (latar accent-line hanya 3,7:1).
  soft: "bg-accent-soft text-accent-strong hover:bg-accent-tint hover:text-accent-strong-hover",
  ghost: "text-ink-muted hover:bg-soft hover:text-ink",
  danger: "border-[1.5px] border-line-strong bg-danger text-white hover:bg-danger/90",
  unstyled: "",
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
  if (variant === "unstyled") return cn(className);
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
  ref?: Ref<HTMLButtonElement>;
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
  onClick,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      // Saat memuat tombol tidak di-disable: tombol yang di-disable melepas fokus ke body
      // (pembaca layar kehilangan tempat, fokus keluar dari dialog). Klik ditahan di onClick;
      // preventDefault juga membatalkan kirim form lewat Enter (klik buatan tombol bawaan form).
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, cn(loading && "cursor-default opacity-50", className))}
      onClick={(e) => {
        if (loading) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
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
