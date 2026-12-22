"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { Loader2 } from "lucide-react";
import { cn } from "./cn";

export type ActionTone =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info";

const toneClasses: Record<ActionTone, string> = {
  neutral: "bg-soft text-ink hover:bg-line",
  accent:
    "bg-accent-soft text-accent-strong hover:bg-accent-tint hover:text-accent-strong-hover",
  success: "bg-success-soft text-success hover:bg-success/20",
  warning: "bg-warning-soft text-warning hover:bg-warning/20",
  danger: "bg-danger-soft text-danger hover:bg-danger/20",
  info: "bg-info-soft text-info hover:bg-info/20",
};

export interface ActionButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "title"> {
  /** Label singkat aksi; dipakai untuk aria-label dan tooltip saat hover/fokus. */
  label: string;
  /** Ikon tombol (mis. <Printer /> atau <CheckCircle2 />). */
  icon: ReactNode;
  tone?: ActionTone;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

interface TipPos {
  x: number;
  y: number;
  placement: "top" | "bottom";
}

/**
 * Tombol aksi ringkas berbasis ikon untuk baris tabel atau kartu data.
 * Menampilkan tooltip instan saat hover/fokus lewat portal agar tidak terpotong overflow tabel.
 */
export function ActionButton({
  label,
  icon,
  tone = "neutral",
  loading = false,
  className,
  disabled,
  type = "button",
  onClick,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  ref,
  ...props
}: ActionButtonProps) {
  const tipId = useId();
  const localRef = useRef<HTMLButtonElement | null>(null);
  const [pos, setPos] = useState<TipPos | null>(null);

  const setRefs = useCallback(
    (node: HTMLButtonElement | null) => {
      localRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref) {
        (ref as { current: HTMLButtonElement | null }).current = node;
      }
    },
    [ref],
  );

  const showTip = useCallback(() => {
    const el = localRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const placement: "top" | "bottom" = rect.top < 48 ? "bottom" : "top";
    const center = rect.left + rect.width / 2;
    const x = Math.min(Math.max(center, 16), window.innerWidth - 16);
    const y = placement === "top" ? rect.top - 8 : rect.bottom + 8;
    setPos({ x, y, placement });
  }, []);

  const hideTip = useCallback(() => setPos(null), []);

  useEffect(() => {
    if (!pos) return;
    const onScrollOrResize = () => setPos(null);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [pos]);

  return (
    <>
      <button
        ref={setRefs}
        type={type}
        disabled={disabled}
        aria-label={label}
        aria-describedby={pos ? tipId : undefined}
        aria-disabled={loading || undefined}
        aria-busy={loading || undefined}
        className={cn(
          "nw-action-btn inline-flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-[8px] transition-colors sm:h-9 sm:w-9 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 disabled:pointer-events-none disabled:opacity-45",
          toneClasses[tone],
          loading && "cursor-default opacity-50",
          className,
        )}
        onMouseEnter={(e) => {
          showTip();
          onMouseEnter?.(e);
        }}
        onMouseLeave={(e) => {
          hideTip();
          onMouseLeave?.(e);
        }}
        onFocus={(e) => {
          showTip();
          onFocus?.(e);
        }}
        onBlur={(e) => {
          hideTip();
          onBlur?.(e);
        }}
        onClick={(e) => {
          hideTip();
          if (loading) {
            e.preventDefault();
            return;
          }
          onClick?.(e);
        }}
        {...props}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      </button>
      {pos &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            id={tipId}
            role="tooltip"
            style={{
              left: pos.x,
              top: pos.y,
            }}
            className={cn(
              "nw-anim-fade pointer-events-none fixed z-50 -translate-x-1/2 whitespace-nowrap rounded-[6px] border border-line-strong bg-ink px-2.5 py-1 text-xs font-semibold leading-snug text-surface",
              pos.placement === "top" && "-translate-y-full",
            )}
          >
            {label}
          </span>,
          document.body,
        )}
    </>
  );
}
