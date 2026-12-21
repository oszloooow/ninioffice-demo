"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "./cn";

/** Satu bagian yang bisa dibuka/ditutup. */
export function Disclosure({
  title,
  children,
  defaultOpen = false,
  open: openProp,
  onOpenChange,
  className,
  triggerClassName,
}: {
  title: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  triggerClassName?: string;
}) {
  const [inner, setInner] = useState(defaultOpen);
  const open = openProp ?? inner;
  const panelId = useId();

  function toggle() {
    const next = !open;
    if (openProp === undefined) setInner(next);
    onOpenChange?.(next);
  }

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-semibold text-ink",
          triggerClassName,
        )}
      >
        <span className="min-w-0">{title}</span>
        <ChevronDown
          aria-hidden
          className={cn(
            "h-4 w-4 shrink-0 text-ink-subtle transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>
      <div
        id={panelId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows] duration-200",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="min-h-0 min-w-0 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

export interface AccordionItem {
  id: string;
  title: ReactNode;
  content: ReactNode;
}

/** Daftar accordion. `multiple` mengizinkan beberapa terbuka sekaligus. */
export function Accordion({
  items,
  multiple = false,
  defaultOpenIds = [],
  className,
}: {
  items: AccordionItem[];
  multiple?: boolean;
  defaultOpenIds?: string[];
  className?: string;
}) {
  const [openIds, setOpenIds] = useState<string[]>(defaultOpenIds);

  function setOpen(id: string, open: boolean) {
    setOpenIds((prev) => {
      if (!open) return prev.filter((x) => x !== id);
      return multiple ? [...prev, id] : [id];
    });
  }

  return (
    <div
      className={cn(
        "divide-y divide-line overflow-hidden rounded-card border-[1.5px] border-line-strong bg-canvas",
        className,
      )}
    >
      {items.map((it) => (
        <Disclosure
          key={it.id}
          title={it.title}
          open={openIds.includes(it.id)}
          onOpenChange={(o) => setOpen(it.id, o)}
          className="px-4 sm:px-5"
        >
          <div className="pb-4 text-sm text-ink-muted">{it.content}</div>
        </Disclosure>
      ))}
    </div>
  );
}
