"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Loader2,
  Plus,
  Search,
  Store,
  X,
} from "lucide-react";
import type { MasterDataDTO } from "@/services/master/master-service";

export interface SupplierSelectProps {
  value: string;
  onChange: (supplierName: string) => void;
  suppliers?: readonly MasterDataDTO[];
  onQuickAdd?: (name: string) => Promise<MasterDataDTO | void>;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
}

/**
 * Searchable combobox backed by active `SUPPLIER` master data items,
 * with optional one-click quick-add callback.
 */
export default function SupplierSelect({
  value,
  onChange,
  suppliers,
  onQuickAdd,
  placeholder = "Pilih atau cari supplier...",
  className = "",
  disabled = false,
  required = false,
}: SupplierSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const [fetchedSuppliers, setFetchedSuppliers] = useState<MasterDataDTO[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (suppliers !== undefined) return;
    let active = true;
    fetch("/api/master?kind=SUPPLIER&activeOnly=true", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ok?: boolean; items?: MasterDataDTO[] } | null) => {
        if (active && json?.ok && Array.isArray(json.items)) {
          setFetchedSuppliers(json.items);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [suppliers]);

  const masterSuppliers = useMemo(() => {
    const source = suppliers ?? fetchedSuppliers;
    const names = new Set<string>();
    for (const item of source) {
      if (item.kind === "SUPPLIER" && item.active !== false && item.name.trim()) {
        names.add(item.name.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, "id"));
  }, [suppliers, fetchedSuppliers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return masterSuppliers;
    return masterSuppliers.filter((name) => name.toLowerCase().includes(q));
  }, [masterSuppliers, query]);

  const exactMatch = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return masterSuppliers.find((name) => name.toLowerCase() === q) || null;
  }, [masterSuppliers, query]);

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

  function handleSelect(name: string) {
    onChange(name);
    setIsOpen(false);
    setQuery("");
    setQuickAddError(null);
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation();
    onChange("");
    setQuery("");
  }

  async function handleQuickAdd(nameToAdd: string) {
    const trimmed = nameToAdd.trim();
    if (!trimmed || !onQuickAdd) return;

    setIsAdding(true);
    setQuickAddError(null);
    try {
      const created = await onQuickAdd(trimmed);
      if (created && suppliers === undefined) {
        setFetchedSuppliers((prev) => [...prev, created]);
      }
      onChange(created?.name || trimmed);
      setIsOpen(false);
      setQuery("");
    } catch (err: unknown) {
      setQuickAddError(
        err instanceof Error ? err.message : "Gagal menambahkan supplier."
      );
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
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
        className={`w-full min-h-[36px] px-3 py-1.5 text-xs rounded-xl border flex items-center justify-between transition ${
          disabled
            ? "bg-slate-100 border-line text-ink-subtle cursor-not-allowed"
            : isOpen
              ? "border-blue-500 ring-1 ring-blue-500 bg-white cursor-pointer"
              : "border-slate-300 bg-white hover:border-slate-400 cursor-pointer"
        } ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Store className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
          {value ? (
            <span className="font-semibold text-ink truncate">
              {value}
            </span>
          ) : (
            <span className="text-ink-subtle truncate">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-1">
          {value && !disabled && (
            <Button variant="unstyled"
              type="button"
              onClick={handleClear}
              className="p-0.5 text-ink-subtle hover:text-ink-muted rounded hover:bg-slate-100 cursor-pointer"
              title="Hapus pilihan"
              aria-label="Hapus pilihan supplier"
            >
              <X className="w-3 h-3" />
            </Button>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-ink-subtle transition-transform ${
              isOpen ? "rotate-180 text-accent-strong" : ""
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
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-line rounded-xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-100">
          <div className="p-2 border-b border-slate-100 bg-canvas flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
            <Input unstyled
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama supplier..."
              className="w-full bg-transparent text-xs text-ink placeholder-slate-400 focus:outline-hidden"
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
            {query && (
              <Button variant="unstyled"
                type="button"
                onClick={() => setQuery("")}
                className="text-ink-subtle hover:text-ink-muted p-0.5 cursor-pointer"
                aria-label="Reset pencarian"
              >
                <X className="w-3 h-3" />
              </Button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-50 text-xs">
            {filtered.length > 0 ? (
              filtered.map((name) => {
                const isSelected =
                  value.trim().toLowerCase() === name.trim().toLowerCase();
                return (
                  <Button variant="unstyled"
                    key={name}
                    type="button"
                    onClick={() => handleSelect(name)}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between hover:bg-accent-soft transition cursor-pointer ${
                      isSelected
                        ? "bg-accent-soft/70 font-bold text-accent-strong"
                        : "text-slate-700 font-medium"
                    }`}
                  >
                    <span className="truncate">{name}</span>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-accent-strong shrink-0" />
                    )}
                  </Button>
                );
              })
            ) : (
              <div className="p-3 text-center text-xs text-ink-muted">
                Tidak ada supplier yang cocok dengan &quot;
                <span className="font-semibold text-ink">{query}</span>
                &quot;
              </div>
            )}
          </div>

          {quickAddError && (
            <div className="px-3 py-1.5 text-[11px] bg-rose-50 text-rose-700 border-t border-rose-100">
              {quickAddError}
            </div>
          )}

          {onQuickAdd && query.trim() && !exactMatch && (
            <div className="p-2 border-t border-slate-100 bg-amber-50/70 flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1 text-[11px] text-amber-900 truncate">
                Belum terdaftar di Master
              </div>
              <Button variant="unstyled"
                type="button"
                disabled={isAdding}
                onClick={() => void handleQuickAdd(query)}
                className="px-2.5 py-1 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition inline-flex items-center gap-1 shrink-0 shadow-2xs cursor-pointer disabled:opacity-50"
              >
                {isAdding ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Plus className="w-3 h-3" />
                )}
                <span>Tambahkan &quot;{query.trim()}&quot;</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
