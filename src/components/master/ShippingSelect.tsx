"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  Truck,
  X,
} from "lucide-react";
import { isSafeAssetUrl } from "@/lib/asset-url";
import type { MasterDataDTO } from "@/services/master/master-service";

export interface ShippingSelectProps {
  value: string;
  onChange: (shippingName: string, trackingUrl?: string | null) => void;
  shippingItems?: readonly MasterDataDTO[];
  onQuickAdd?: (name: string) => Promise<MasterDataDTO | void>;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
}

function getSafeTrackingUrl(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.toLowerCase().startsWith("data:")) return null;
  return isSafeAssetUrl(trimmed) ? trimmed : null;
}

/**
 * Looks up the safe tracking portal URL for a given shipping courier name from active master items.
 */
export function lookupShippingTrackingUrl(
  shippingName: string,
  items: readonly MasterDataDTO[]
): string | null {
  const target = shippingName.trim().toLowerCase();
  if (!target) return null;
  const matched = items.find(
    (m) =>
      m.kind === "SHIPPING" &&
      m.active !== false &&
      m.name.trim().toLowerCase() === target
  );
  return getSafeTrackingUrl(matched?.trackingUrl);
}

/**
 * Searchable select backed by active `SHIPPING` master data items,
 * with safe tracking URL lookup and optional quick-add callback.
 */
export default function ShippingSelect({
  value,
  onChange,
  shippingItems,
  onQuickAdd,
  placeholder = "Pilih atau cari ekspedisi / kurir...",
  className = "",
  disabled = false,
  required = false,
}: ShippingSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const [fetchedItems, setFetchedItems] = useState<MasterDataDTO[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (shippingItems !== undefined) return;
    let active = true;
    fetch("/api/master?kind=SHIPPING&activeOnly=true", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ok?: boolean; items?: MasterDataDTO[] } | null) => {
        if (active && json?.ok && Array.isArray(json.items)) {
          setFetchedItems(json.items);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [shippingItems]);

  const masterShippingList = useMemo(() => {
    const source = shippingItems ?? fetchedItems;
    const byName = new Map<string, MasterDataDTO>();
    for (const item of source) {
      if (item.kind === "SHIPPING" && item.active !== false && item.name.trim()) {
        const key = item.name.trim().toLowerCase();
        if (!byName.has(key)) {
          byName.set(key, item);
        }
      }
    }
    return Array.from(byName.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "id")
    );
  }, [shippingItems, fetchedItems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return masterShippingList;
    return masterShippingList.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.code ?? "").toLowerCase().includes(q)
    );
  }, [masterShippingList, query]);

  const exactMatch = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return (
      masterShippingList.find((item) => item.name.trim().toLowerCase() === q) ||
      null
    );
  }, [masterShippingList, query]);

  const activeTrackingUrl = useMemo(
    () => lookupShippingTrackingUrl(value, masterShippingList),
    [value, masterShippingList]
  );

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleOpen() {
    if (disabled) return;
    setQuery("");
    setQuickAddError(null);
    setIsOpen(true);
    setTimeout(() => inputRef.current?.focus(), 40);
  }

  function handleSelect(item: MasterDataDTO) {
    onChange(item.name.trim(), getSafeTrackingUrl(item.trackingUrl));
    setIsOpen(false);
    setQuery("");
    setQuickAddError(null);
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation();
    onChange("", null);
    setQuery("");
  }

  async function handleQuickAdd(nameToAdd: string) {
    const trimmed = nameToAdd.trim();
    if (!trimmed || !onQuickAdd) return;

    setIsAdding(true);
    setQuickAddError(null);
    try {
      const created = await onQuickAdd(trimmed);
      if (created && shippingItems === undefined) {
        setFetchedItems((prev) => [...prev, created]);
      }
      onChange(
        created?.name || trimmed,
        getSafeTrackingUrl(created?.trackingUrl)
      );
      setIsOpen(false);
      setQuery("");
    } catch (err: unknown) {
      setQuickAddError(
        err instanceof Error ? err.message : "Gagal menambahkan ekspedisi."
      );
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={handleOpen}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            handleOpen();
          }
        }}
        className={`w-full min-h-[36px] px-3 py-1.5 text-xs rounded-xl border flex items-center justify-between gap-2 transition-colors select-none ${
          disabled
            ? "bg-slate-100 text-ink-subtle border-line cursor-not-allowed"
            : isOpen
              ? "border-cyan-500 ring-1 ring-cyan-500 bg-white cursor-pointer"
              : "border-slate-300 hover:border-slate-400 bg-white text-ink cursor-pointer"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          <Truck className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
          {value ? (
            <span className="font-medium text-ink truncate">{value}</span>
          ) : (
            <span className="text-ink-subtle font-normal truncate">
              {placeholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTrackingUrl && (
            <a
              href={activeTrackingUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title="Buka portal tracking ekspedisi"
              aria-label="Buka portal tracking ekspedisi"
              className="p-0.5 text-cyan-600 hover:text-cyan-800 rounded hover:bg-cyan-50"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {value && !disabled && (
            <Button variant="unstyled"
              type="button"
              onClick={handleClear}
              className="p-0.5 text-ink-subtle hover:text-ink-muted rounded-md hover:bg-slate-100 cursor-pointer"
              title="Hapus pilihan"
              aria-label="Hapus pilihan ekspedisi"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-ink-subtle transition-transform ${
              isOpen ? "rotate-180 text-cyan-600" : ""
            }`}
          />
        </div>
      </div>

      {required && (
        <Input unstyled
          tabIndex={-1}
          autoComplete="off"
          style={{ opacity: 0, height: 0, width: 0, position: "absolute" }}
          value={value}
          onChange={() => {}}
          required={required}
        />
      )}

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-line rounded-xl shadow-xl z-50 overflow-hidden text-xs animate-in fade-in zoom-in-95 duration-100">
          <div className="p-2 border-b border-slate-100 bg-canvas/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input unstyled
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama ekspedisi..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-line rounded-lg focus:outline-hidden focus:ring-1 focus:ring-cyan-500 text-ink placeholder:text-ink-subtle"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setIsOpen(false);
                  } else if (e.key === "Enter" && query.trim()) {
                    e.preventDefault();
                    if (exactMatch) {
                      handleSelect(exactMatch);
                    } else if (filtered.length === 1) {
                      handleSelect(filtered[0]);
                    } else if (onQuickAdd) {
                      void handleQuickAdd(query);
                    }
                  }
                }}
              />
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-slate-50">
            {filtered.length > 0 ? (
              filtered.map((item) => {
                const isSelected =
                  item.name.trim().toLowerCase() === value.trim().toLowerCase();
                const safeUrl = getSafeTrackingUrl(item.trackingUrl);
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelect(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelect(item);
                      }
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-cyan-50/80 text-cyan-800 font-semibold"
                        : "hover:bg-canvas text-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Truck
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? "text-cyan-600" : "text-ink-subtle"
                        }`}
                      />
                      <span className="truncate">{item.name}</span>
                      {safeUrl && (
                        <span className="text-[10px] text-cyan-700 bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 rounded font-medium shrink-0">
                          Tracking Web
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                    )}
                  </div>
                );
              })
            ) : (
              <div className="px-3 py-3 text-center text-ink-subtle text-[11px]">
                Tidak ada ekspedisi bernama &quot;{query}&quot; di Master Data.
              </div>
            )}
          </div>

          {quickAddError && (
            <div className="px-3 py-1.5 text-[11px] bg-rose-50 text-rose-700 border-t border-rose-100">
              {quickAddError}
            </div>
          )}

          {onQuickAdd && query.trim() && !exactMatch && (
            <div className="p-2 border-t border-slate-100 bg-cyan-50/40">
              <Button variant="unstyled"
                type="button"
                onClick={() => void handleQuickAdd(query)}
                disabled={isAdding}
                className="w-full py-1.5 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isAdding ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menambahkan ke Master Data...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      Tambahkan &quot;{query.trim()}&quot; ke Master Ekspedisi
                    </span>
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
