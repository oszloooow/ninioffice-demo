"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckSquare,
  FolderKanban,
  Loader2,
  Package,
  ReceiptText,
  Search,
  X,
} from "lucide-react";
import { formatIDR } from "@/lib/accounting-math";
import type { GlobalSearchResultsDTO } from "@/services/dashboard/nav-badge-service";

export interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface FlatResultItem {
  key: string;
  groupLabel: string;
  title: string;
  subtitle: string;
  badge?: string;
  href: string;
  kind: "po" | "project" | "invoice" | "approval";
}

const EMPTY_RESULTS: GlobalSearchResultsDTO = {
  purchaseOrders: [],
  projects: [],
  invoices: [],
  approvals: [],
};

/**
 * Spotlight-style Cmd+K / Ctrl+K global quick search modal querying `/api/search`
 * with RBAC-filtered results and keyboard arrow/Enter navigation.
 */
export default function GlobalSearchModal({
  isOpen,
  onClose,
}: GlobalSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GlobalSearchResultsDTO>(EMPTY_RESULTS);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setQuery("");
    setResults(EMPTY_RESULTS);
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(EMPTY_RESULTS);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          results?: GlobalSearchResultsDTO;
        };
        if (json.ok && json.results) {
          setResults(json.results);
          setActiveIndex(0);
        }
      } catch {
        // Ignore aborted fetches
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, query]);

  const flatItems = useMemo<FlatResultItem[]>(() => {
    const list: FlatResultItem[] = [];
    for (const po of results.purchaseOrders) {
      list.push({
        key: `po-${po.id}`,
        groupLabel: "Purchase Order",
        title: `${po.id} · ${po.poNumber}`,
        subtitle: `${po.clientName}${po.plant ? ` · ${po.plant}` : ""}`,
        badge: po.disbursementStatus,
        href: po.href,
        kind: "po",
      });
    }
    for (const proj of results.projects) {
      list.push({
        key: `proj-${proj.code}`,
        groupLabel: "Item Proyek",
        title: `${proj.code} · ${proj.name}`,
        subtitle: [proj.poNumber, proj.trackingNumber]
          .filter(Boolean)
          .join(" · "),
        badge: proj.workStatus,
        href: proj.href,
        kind: "project",
      });
    }
    for (const inv of results.invoices) {
      list.push({
        key: `inv-${inv.poId}`,
        groupLabel: "Invoice PO",
        title: inv.invoiceNumber,
        subtitle: `${inv.poNumber} · ${inv.clientName}`,
        badge: inv.disbursementStatus,
        href: inv.href,
        kind: "invoice",
      });
    }
    for (const apr of results.approvals) {
      list.push({
        key: `apr-${apr.id}`,
        groupLabel: "Pengajuan Dana",
        title: apr.title,
        subtitle: `${apr.id} · ${formatIDR(apr.amount)}${apr.poNumber ? ` · ${apr.poNumber}` : ""}`,
        badge: apr.status.toUpperCase(),
        href: apr.href,
        kind: "approval",
      });
    }
    return list;
  }, [results]);

  if (!isOpen) return null;

  function handleSelect(item: FlatResultItem) {
    onClose();
    router.push(item.href);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatItems.length === 0 ? 0 : (prev + 1) % flatItems.length
      );
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatItems.length === 0
          ? 0
          : (prev - 1 + flatItems.length) % flatItems.length
      );
      return;
    }
    if (e.key === "Enter" && flatItems[activeIndex]) {
      e.preventDefault();
      handleSelect(flatItems[activeIndex]);
    }
  }

  function renderIcon(kind: FlatResultItem["kind"]) {
    if (kind === "po") return <FolderKanban className="w-4 h-4 text-accent-strong" />;
    if (kind === "project") return <Package className="w-4 h-4 text-cyan-600" />;
    if (kind === "invoice")
      return <ReceiptText className="w-4 h-4 text-emerald-600" />;
    return <CheckSquare className="w-4 h-4 text-amber-600" />;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-start justify-center pt-[10vh] px-4 no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-line dark:border-slate-700 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-line dark:border-slate-800">
          <Search className="w-4 h-4 text-ink-subtle shrink-0" />
          <Input unstyled
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari Nomor PO, Item Proyek, Invoice, Resi, atau Pengajuan..."
            className="flex-1 bg-transparent text-sm text-ink dark:text-slate-100 placeholder:text-ink-subtle focus:outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 text-accent-strong animate-spin" />}
          <Button variant="unstyled"
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian"
            className="p-1 rounded-lg text-ink-subtle hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {query.trim().length < 2 ? (
            <div className="py-8 text-center text-xs text-ink-subtle">
              Ketik minimal 2 karakter untuk mencari di seluruh modul yang Anda
              akses.
            </div>
          ) : !loading && flatItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted">
              Tidak ditemukan data yang cocok dengan &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <div className="space-y-1">
              {flatItems.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <Button variant="unstyled"
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(item)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition cursor-pointer ${
                      isSelected
                        ? "bg-accent-soft dark:bg-slate-800 text-ink dark:text-white"
                        : "hover:bg-canvas dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                      {renderIcon(item.kind)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
                          {item.groupLabel}
                        </span>
                        {item.badge && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-[9px] font-bold text-ink-muted dark:text-slate-300">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold truncate">
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <div className="text-[11px] text-ink-muted dark:text-ink-subtle truncate">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </Button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-2 bg-canvas dark:bg-slate-800/60 border-t border-line dark:border-slate-800 flex items-center justify-between text-[10px] text-ink-muted">
          <span>Gunakan panah atas/bawah &amp; Enter untuk membuka</span>
          <span>ESC untuk tutup</span>
        </div>
      </div>
    </div>
  );
}
