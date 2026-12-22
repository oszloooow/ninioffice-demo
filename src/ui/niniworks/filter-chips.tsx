"use client";

import type { ReactNode } from "react";
import { buttonClass } from "./button";
import { cn } from "./cn";

export interface FilterChipOption<T extends string = string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  /** Angka kecil di samping label, mis. jumlah hasil. */
  count?: number;
  disabled?: boolean;
}

/**
 * Pilihan tunggal berbentuk chip untuk filter dan pengalih (kategori menu, sumber pesanan, metode bayar).
 * Berbeda dengan `Tabs`: tidak memuat panel, hanya mengubah nilai. Membungkus ke baris berikutnya,
 * tidak pernah scroll ke samping. `fill` membagi lebar sama rata (pengalih dua pilihan).
 */
export function FilterChips<T extends string = string>({
  options,
  value,
  onChange,
  label,
  fill = false,
  className,
}: {
  options: FilterChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Nama grup untuk pembaca layar. */
  label: string;
  fill?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={buttonClass(selected ? "primary" : "secondary", "sm", cn(fill && "min-w-0 flex-1"))}
          >
            {o.icon}
            <span className="min-w-0 truncate">{o.label}</span>
            {o.count !== undefined && (
              <span className="rounded-full bg-black/10 px-1.5 text-xs tabular-nums">{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
