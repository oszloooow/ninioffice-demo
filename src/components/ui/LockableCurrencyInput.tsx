"use client";

import { Button } from "@/ui/niniworks/button";
import React from "react";
import { Lock, Pencil, RotateCcw } from "lucide-react";
import CurrencyInput from "./CurrencyInput";

export interface LockableCurrencyInputProps {
  value: number | string | null | undefined;
  onChange: (val: number) => void;
  isLocked: boolean;
  onToggleLock: (locked: boolean) => void;
  onResetToAuto?: () => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  badgeLabel?: string;
  lockTooltip?: string;
  unlockTooltip?: string;
  disabled?: boolean;
}

/**
 * Currency input locked by default for auto-calculated values, with a toggle
 * button to switch between automatic calculation and manual override.
 */
export default function LockableCurrencyInput({
  value,
  onChange,
  isLocked,
  onToggleLock,
  onResetToAuto,
  placeholder = "Rp 0",
  className = "",
  inputClassName = "",
  badgeLabel = "Otomatis",
  lockTooltip = "Field ini dihitung otomatis. Klik ikon pensil untuk mengubah manual.",
  unlockTooltip = "Sedang dalam mode manual. Klik untuk mengunci & mengembalikan ke hitungan otomatis.",
  disabled = false,
}: LockableCurrencyInputProps) {
  return (
    <div className={`relative flex items-center gap-1.5 ${className}`}>
      <div
        className={`relative flex-1 flex items-center rounded-xl transition ${
          isLocked
            ? "bg-slate-100/90 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 shadow-2xs"
            : "bg-white dark:bg-slate-900 border-2 border-blue-500 shadow-xs ring-2 ring-blue-100 dark:ring-blue-900/40"
        }`}
      >
        <div className="pl-2.5 pr-1 flex items-center gap-1 text-ink-subtle shrink-0 select-none">
          {isLocked ? (
            <span
              title={lockTooltip}
              className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-ink-muted dark:text-ink-subtle bg-slate-200/80 dark:bg-slate-700/80 px-1.5 py-0.5 rounded"
            >
              <Lock className="w-2.5 h-2.5 text-ink-muted dark:text-slate-300" />
              <span>{badgeLabel}</span>
            </span>
          ) : (
            <span
              title={unlockTooltip}
              className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-accent-strong dark:text-blue-300 bg-blue-100 dark:bg-blue-950/80 px-1.5 py-0.5 rounded border border-blue-300 dark:border-blue-700"
            >
              <span>Manual</span>
            </span>
          )}
        </div>

        <CurrencyInput
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled || isLocked}
          className={`w-full py-1.5 px-2 bg-transparent text-xs font-mono font-bold focus:outline-none ${
            isLocked
              ? "text-slate-700 dark:text-slate-300 cursor-not-allowed"
              : "text-ink dark:text-white"
          } ${inputClassName}`}
        />
      </div>

      {!disabled && (
        <Button variant="unstyled"
          type="button"
          onClick={() => {
            if (isLocked) {
              onToggleLock(false);
            } else {
              onToggleLock(true);
              if (onResetToAuto) onResetToAuto();
            }
          }}
          title={
            isLocked
              ? "Klik untuk ubah manual (Unlock)"
              : "Kembalikan ke hitungan otomatis & Kunci"
          }
          className={`p-2 rounded-xl transition cursor-pointer shrink-0 active:scale-95 ${
            isLocked
              ? "text-ink-muted hover:text-accent-strong hover:bg-accent-soft dark:hover:bg-slate-800 border border-line dark:border-slate-700 bg-white dark:bg-slate-800"
              : "text-accent-strong bg-accent-soft hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900 border border-blue-300 dark:border-blue-700 shadow-2xs"
          }`}
        >
          {isLocked ? (
            <Pencil className="w-3.5 h-3.5" />
          ) : (
            <RotateCcw className="w-3.5 h-3.5" />
          )}
        </Button>
      )}
    </div>
  );
}
