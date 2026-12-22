"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { isTopMostModal, registerOpenModal } from "@/lib/modal-size";

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary" | "success" | "info";
  isAlert?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
  loading?: boolean;
}

/**
 * Stack-aware confirmation and alert dialog rendered in a document portal with variant styling.
 */
export default function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = "Lanjutkan",
  cancelLabel = "Batal",
  variant = "primary",
  isAlert = false,
  onConfirm,
  onCancel,
  loading = false,
}: ConfirmModalProps) {
  const modalId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    return registerOpenModal(modalId);
  }, [modalId, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !loading && isTopMostModal(modalId)) {
        e.stopImmediatePropagation();
        if (onCancel) onCancel();
        else onConfirm();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [modalId, isOpen, onCancel, onConfirm, loading]);

  if (!mounted || !isOpen) return null;

  function renderIcon() {
    switch (variant) {
      case "danger":
        return (
          <div className="w-10 h-10 rounded-full bg-danger-soft text-danger flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
        );
      case "warning":
        return (
          <div className="w-10 h-10 rounded-full bg-warning-soft text-warning flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        );
      case "success":
        return (
          <div className="w-10 h-10 rounded-full bg-success-soft text-success flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        );
      default:
        return (
          <div className="w-10 h-10 rounded-full bg-accent-soft text-accent-strong flex items-center justify-center shrink-0">
            <Info className="w-5 h-5" />
          </div>
        );
    }
  }

  function getConfirmButtonClass() {
    switch (variant) {
      case "danger":
        return "bg-danger hover:bg-danger/90 text-white border-[1.5px] border-line-strong";
      case "warning":
        return "bg-warning hover:bg-warning/90 text-white border-[1.5px] border-line-strong";
      case "success":
        return "bg-success hover:bg-success/90 text-white border-[1.5px] border-line-strong";
      default:
        return "bg-accent-strong hover:bg-accent-strong-hover text-on-accent border-[1.5px] border-line-strong";
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-70 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) {
          if (onCancel) onCancel();
          else onConfirm();
        }
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        className="bg-surface w-full max-w-md rounded-card shadow-2xl border-[1.5px] border-line-strong overflow-hidden animate-in zoom-in-95 duration-100"
      >
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3.5">
            {renderIcon()}
            <div className="min-w-0 flex-1 pt-0.5">
              <h3 className="text-base font-bold text-ink leading-tight">
                {title}
              </h3>
              <p className="text-xs text-ink-muted mt-1.5 leading-relaxed whitespace-pre-line">
                {message}
              </p>
            </div>
            {!loading && onCancel && (
              <Button variant="unstyled"
                type="button"
                onClick={onCancel}
                className="p-1 rounded-control text-ink-subtle hover:text-ink hover:bg-soft transition cursor-pointer shrink-0 -mr-1 -mt-1"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 bg-canvas border-t border-line flex items-center justify-end gap-2.5">
          {!isAlert && onCancel && (
            <Button variant="unstyled"
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="min-h-10 px-4 py-2 text-xs font-semibold text-ink hover:bg-soft border-[1.5px] border-line-strong rounded-control transition cursor-pointer disabled:opacity-50"
            >
              {cancelLabel}
            </Button>
          )}
          <Button variant="unstyled"
            type="button"
            onClick={() => onConfirm()}
            disabled={loading}
            className={`min-h-10 px-5 py-2 text-xs font-bold rounded-control transition cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60 ${getConfirmButtonClass()}`}
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{confirmLabel}</span>
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
