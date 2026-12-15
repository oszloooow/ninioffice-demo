"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "./cn";

type Placement = "center" | "bottom" | "right" | "left";

const placement: Record<Placement, string> = {
  // Di HP jadi lembar dari bawah, mulai md jadi dialog di tengah.
  center:
    "nw-anim-up m-0 mt-auto w-full max-w-none rounded-t-modal md:m-auto md:max-w-lg md:rounded-modal",
  bottom:
    "nw-anim-up m-0 mt-auto w-full max-w-none rounded-t-modal md:mx-auto md:max-w-xl",
  right:
    "nw-anim-right m-0 ml-auto h-dvh max-h-none w-full max-w-sm rounded-l-modal",
  left: "nw-anim-right m-0 mr-auto h-dvh max-h-none w-full max-w-sm rounded-r-modal",
};

function Dialog({
  open,
  onClose,
  place,
  label,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  place: Placement;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        "max-h-[92dvh] overflow-y-auto bg-surface p-0 text-ink shadow-pop backdrop:bg-ink/40 backdrop:backdrop-blur-[2px]",
        placement[place],
        className,
      )}
    >
      {open && children}
    </dialog>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Tutup"
      className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-subtle hover:bg-canvas hover:text-ink"
    >
      <X className="h-5 w-5" />
    </button>
  );
}

/** Dialog. Di HP tampil sebagai lembar dari bawah. */
export function Modal({
  open,
  onClose,
  title,
  description,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={onClose} place="center" label={title}>
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink">{title}</h2>
            {description && (
              <p className="mt-1 text-sm text-ink-muted">{description}</p>
            )}
          </div>
          <CloseButton onClose={onClose} />
        </div>
        {children && <div className="min-w-0 text-sm text-ink-muted">{children}</div>}
        {footer && (
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {footer}
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** Panel geser: dari bawah, kanan, atau kiri. */
export function Drawer({
  open,
  onClose,
  title,
  side = "right",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: "bottom" | "right" | "left";
  children?: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={onClose} place={side} label={title}>
      <div className="p-5 sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <CloseButton onClose={onClose} />
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </Dialog>
  );
}
