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
            ? "bg-soft/90 border border-line-strong shadow-2xs"
            : "bg-surface border-2 border-info shadow-xs ring-2 ring-accent"
        }`}
      >
        <div className="pl-2.5 pr-1 flex items-center gap-1 text-ink-subtle shrink-0 select-none">
          {isLocked ? (
            <span
              title={lockTooltip}
              className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-ink-muted bg-soft/80 px-1.5 py-0.5 rounded"
            >
              <Lock className="w-2.5 h-2.5 text-ink-muted" />
              <span>{badgeLabel}</span>
            </span>
          ) : (
            <span
              title={unlockTooltip}
              className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-accent-strong bg-info-soft px-1.5 py-0.5 rounded border border-info/30"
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
              ? "text-ink-muted cursor-not-allowed"
              : "text-ink"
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
              ? "text-ink-muted hover:text-accent-strong hover:bg-accent-soft border border-line bg-surface"
              : "text-accent-strong bg-accent-soft hover:bg-info-soft border border-info/30 shadow-2xs"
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
