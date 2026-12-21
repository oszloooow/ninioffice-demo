"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./cn";

export interface Crumb {
  label: string;
  href?: string;
}

/**
 * Hanya untuk halaman berkedalaman dua atau lebih. Item terakhir bukan link.
 * Di HP diganti tombol kembali ke halaman induk.
 */
export function Breadcrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  if (items.length < 2) return null;
  const parent = items[items.length - 2];

  return (
    <div className={cn("no-print mb-4 min-w-0", className)}>
      {parent.href && (
      <Link
        href={parent.href}
        className="-ml-2 inline-flex min-h-11 max-w-full items-center gap-1 rounded-control px-2 text-sm font-semibold text-ink-muted hover:bg-soft hover:text-ink md:hidden"
        aria-label={`Kembali ke ${parent.label}`}
      >
        <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
        <span className="truncate">{parent.label}</span>
      </Link>
      )}

      <nav aria-label="Breadcrumb" className="hidden md:block">
        <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          {items.map((item, i) => {
            const last = i === items.length - 1;
            return (
              <li key={`${i}-${item.label}`} className="flex min-w-0 items-center gap-1">
                {last || !item.href ? (
                  <span
                    aria-current={last ? "page" : undefined}
                    className={cn("truncate px-1", last ? "font-bold text-ink" : "text-ink-muted")}
                  >
                    {item.label}
                  </span>
                ) : (
                  <Link
                    href={item.href}
                    className="inline-flex min-h-11 items-center rounded-control px-1 font-semibold text-ink-muted hover:text-ink hover:underline"
                  >
                    {item.label}
                  </Link>
                )}
                {!last && <ChevronRight className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />}
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
