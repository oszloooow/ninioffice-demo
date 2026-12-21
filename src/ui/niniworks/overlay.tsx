"use client";

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useBackClose } from "./back-close";
import { cn } from "./cn";

/** "kiosk": satu layar tanpa pindah alamat; Back menutup panel yang terbuka. */
export type ShellProfile = "web" | "kiosk";
export const ShellProfileContext = createContext<ShellProfile>("web");

/** Dikirim saat dialog modal dibuka atau ditutup, supaya toast ikut naik ke atasnya. */
export const DIALOG_EVENT = "nw-dialog";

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

function announce(el: HTMLDialogElement, isOpen: boolean) {
  window.dispatchEvent(new CustomEvent(DIALOG_EVENT, { detail: { el, open: isOpen } }));
}

function Dialog({
  open,
  onClose,
  place,
  label,
  className,
  children,
  locked,
  describedBy,
  backCloses,
  backKeep,
  onForcedClose,
}: {
  open: boolean;
  onClose: () => void;
  place: Placement;
  /** Dipanggil saat browser menutup paksa dialog yang harus tetap terbuka. Bawaan: `onClose`. */
  onForcedClose?: () => void;
  locked?: boolean;
  /** Back menutup dialog. Bawaan: ya di profil kiosk, tidak di web. */
  backCloses?: boolean;
  backKeep?: () => boolean;
  describedBy?: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const profile = useContext(ShellProfileContext);
  useBackClose(
    open && (backCloses ?? profile === "kiosk"),
    onClose,
    backKeep ?? (() => Boolean(locked)),
  );

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      announce(d, true);
    }
    if (!open && d.open) d.close();
  }, [open]);

  // Dilepas dari DOM saat terbuka: tidak ada event close, jadi umumkan dari sini.
  useEffect(() => {
    const d = ref.current;
    return () => {
      if (d) announce(d, false);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Back Android (cancel dua kali) atau close() menutup tanpa bisa ditolak.
      // Kalau sedang terkunci, buka lagi supaya cocok dengan `open` di pemanggil.
      onClose={(e) => {
        announce(e.currentTarget, false);
        if (!open) return;
        if (locked || backKeep?.()) {
          e.currentTarget.showModal();
          announce(e.currentTarget, true);
          // Isian belum disimpan: tanya dulu, jangan hanya membuka lagi.
          if (!locked) (onForcedClose ?? onClose)();
        } else onClose();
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

function CloseButton({ onClose, disabled }: { onClose: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClose}
      disabled={disabled}
      aria-label="Tutup"
      className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-subtle hover:bg-canvas hover:text-ink disabled:opacity-40"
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
  closeDisabled,
  describedBy,
  backCloses,
  backKeep,
  onForcedClose,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  backCloses?: boolean;
  backKeep?: () => boolean;
  onForcedClose?: () => void;
  /** Kunci dialog: tombol Tutup mati dan penutupan paksa dibatalkan. */
  closeDisabled?: boolean;
  /** id elemen yang menjelaskan isi dialog, untuk pembaca layar. */
  describedBy?: string;
  description?: string;
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      place="center"
      label={title}
      locked={closeDisabled}
      describedBy={describedBy}
      backCloses={backCloses}
      backKeep={backKeep}
      onForcedClose={onForcedClose}
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink">{title}</h2>
            {description && (
              <p className="mt-1 text-sm text-ink-muted">{description}</p>
            )}
          </div>
          <CloseButton onClose={onClose} disabled={closeDisabled} />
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
  footer,
  closeDisabled,
  describedBy,
  backCloses,
  backKeep,
  onForcedClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: "bottom" | "right" | "left";
  footer?: ReactNode;
  closeDisabled?: boolean;
  describedBy?: string;
  backCloses?: boolean;
  backKeep?: () => boolean;
  onForcedClose?: () => void;
  children?: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      place={side}
      label={title}
      locked={closeDisabled}
      describedBy={describedBy}
      backCloses={backCloses}
      backKeep={backKeep}
      onForcedClose={onForcedClose}
    >
      <div className="p-5 sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <CloseButton onClose={onClose} disabled={closeDisabled} />
        </div>
        <div className="min-w-0">{children}</div>
        {footer && (
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {footer}
          </div>
        )}
      </div>
    </Dialog>
  );
}
