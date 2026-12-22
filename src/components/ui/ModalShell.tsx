"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  ModalSize,
  getModalSizeClass,
  isTopMostModal,
  registerOpenModal,
} from "@/lib/modal-size";

export type { ModalSize };

export interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: ModalSize;
  zIndex?: number;
}

/**
 * Accessible portal modal shell with fixed header, scrollable body,
 * sticky footer, stack-aware Escape dismissal, and mobile bottom-sheet behavior.
 */
export default function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = "md",
  zIndex = 50,
}: ModalShellProps) {
  const modalId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    return registerOpenModal(modalId);
  }, [modalId]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isTopMostModal(modalId)) {
        e.stopImmediatePropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [modalId, onClose]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  if (!mounted) return null;

  return createPortal(
    <div
      onSubmit={(e) => e.stopPropagation()}
      className="fixed inset-0 bg-ink/45 backdrop-blur-2xs flex items-end sm:items-center justify-center sm:p-6 animate-in fade-in duration-100"
      style={{ zIndex }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`bg-surface border-[1.5px] border-line-strong w-full max-w-[calc(100vw-1rem)] ${getModalSizeClass(size)} rounded-t-3xl sm:rounded-card shadow-2xl flex flex-col max-h-[92dvh] animate-in zoom-in-95 duration-100`}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-line shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-ink truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 rounded-lg text-ink-subtle hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-slate-100 bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] rounded-b-2xl flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
