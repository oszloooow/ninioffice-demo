"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  FolderKanban,
  Package,
  PlusCircle,
  Search,
  Users,
  X,
} from "lucide-react";
import type { DebtCodeDTO } from "@/services/master/debt-code-service";
import type { ProjectItemDTO } from "@/services/projects/po-service";

export interface ProjectComboboxProps {
  value: string;
  onChange: (val: string) => void;
  projects: readonly ProjectItemDTO[];
  debtCodes?: readonly DebtCodeDTO[];
  category?: string;
  customCode?: string;
  onCustomCodeChange?: (val: string) => void;
  className?: string;
  multiPo?: boolean;
  selectedPoKeys?: string[];
  onTogglePoKey?: (poKey: string, primaryProjectCode: string) => void;
  onRemovePoKey?: (poKey: string) => void;
  isDebtOnly?: boolean;
}

/**
 * Searchable combobox for picking a project code, PO group (multi-PO mode),
 * or debt/receivable tracking code.
 */
export default function ProjectCombobox({
  value,
  onChange,
  projects,
  debtCodes = [],
  category,
  customCode = "",
  onCustomCodeChange,
  className = "",
  multiPo = false,
  selectedPoKeys = [],
  onTogglePoKey,
  onRemovePoKey,
  isDebtOnly = false,
}: ProjectComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
    setSearchQuery("");
  }, [isOpen]);

  const selectedDisplay = useMemo(() => {
    if (!value) return null;
    if (value === "__CUSTOM__") {
      return {
        code: customCode ? customCode.toUpperCase() : "KODE MANUAL",
        title: "Ketik Kode Sendiri",
        type: "custom" as const,
      };
    }

    const foundProj = projects.find((p) => p.code === value);
    if (foundProj) {
      const groupKey =
        (foundProj.poNumber || "").trim() ||
        (foundProj.parentGroupId || "").trim();
      const siblings = groupKey
        ? projects.filter(
            (p) =>
              ((p.poNumber || "").trim() &&
                (p.poNumber || "").trim() ===
                  (foundProj.poNumber || "").trim()) ||
              ((p.parentGroupId || "").trim() &&
                (p.parentGroupId || "").trim() ===
                  (foundProj.parentGroupId || "").trim())
          )
        : [foundProj];
      const isMulti = siblings.length > 1;

      return {
        code: foundProj.code,
        title: foundProj.name || "(Tanpa Nama)",
        po: foundProj.poNumber
          ? isMulti
            ? `PO ${foundProj.poNumber} (${siblings.length} Item)`
            : `PO ${foundProj.poNumber}`
          : "",
        plant: foundProj.plant || "",
        hasDp: foundProj.hasDp,
        type: "project" as const,
      };
    }

    const foundDebt = debtCodes.find((d) => d.code === value);
    if (foundDebt) {
      return {
        code: foundDebt.code,
        title: foundDebt.ownerName || foundDebt.type,
        type: "debt" as const,
      };
    }

    return {
      code: value,
      title: "",
      type: "unknown" as const,
    };
  }, [value, customCode, projects, debtCodes]);

  const poGroups = useMemo(() => {
    if (category !== "PEMBELIAN_PO_PROJECT") return [];
    const map = new Map<string, ProjectItemDTO[]>();

    for (const p of projects) {
      if (!p.name && !p.poNumber) continue;
      const key =
        (p.poNumber || "").trim() || (p.parentGroupId || "").trim() || p.code;
      const list = map.get(key) || [];
      list.push(p);
      map.set(key, list);
    }

    const groups: Array<{
      key: string;
      poNumber: string;
      clientName: string;
      plant: string;
      items: ProjectItemDTO[];
      totalItems: number;
      unpurchasedCount: number;
      hasDp: boolean;
      primaryProjectCode: string;
      isFullyBought: boolean;
    }> = [];

    map.forEach((items, key) => {
      const unpurchased = items.filter((item) => {
        if (item.operationalStatus === "DIBATALKAN") return false;
        return (
          item.operationalStatus === "PO_BARU" ||
          item.hasDp ||
          (item.operationalStatus === "SUDAH_DIBELI" && item.buyTotal === 0)
        );
      });
      const primary = unpurchased[0] || items[0]!;
      const first = items[0]!;

      groups.push({
        key,
        poNumber: (first.poNumber || "").trim() || primary.code,
        clientName: first.clientName || "",
        plant: first.plant || "",
        items,
        totalItems: items.length,
        unpurchasedCount: unpurchased.length,
        hasDp: items.some((it) => it.hasDp),
        primaryProjectCode: primary.code,
        isFullyBought: unpurchased.length === 0,
      });
    });

    groups.sort((a, b) => {
      if (a.unpurchasedCount > 0 && b.unpurchasedCount === 0) return -1;
      if (a.unpurchasedCount === 0 && b.unpurchasedCount > 0) return 1;
      return a.poNumber.localeCompare(b.poNumber);
    });

    return groups;
  }, [category, projects]);

  const filteredPoGroups = useMemo(() => {
    if (category !== "PEMBELIAN_PO_PROJECT") return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return poGroups;
    return poGroups.filter(
      (g) =>
        g.poNumber.toLowerCase().includes(q) ||
        g.clientName.toLowerCase().includes(q) ||
        g.plant.toLowerCase().includes(q) ||
        g.items.some(
          (i) =>
            i.code.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
        )
    );
  }, [category, poGroups, searchQuery]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => Boolean(p.name || p.poNumber || p.code));
    if (!q) return list;
    return list.filter((p) =>
      `${p.code} ${p.poNumber || ""} ${p.name} ${p.plant || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [projects, searchQuery]);

  const filteredDebtCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return debtCodes;
    return debtCodes.filter((d) =>
      `${d.code} ${d.ownerName} ${d.type} ${d.accountCode || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [debtCodes, searchQuery]);

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      <Button variant="unstyled"
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="w-full min-h-[38px] px-3 py-2 text-left text-xs bg-white border border-slate-300 rounded-xl hover:border-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-accent transition flex items-center justify-between gap-2 cursor-pointer shadow-2xs"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {multiPo && selectedPoKeys.length > 0 ? (
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="px-1.5 py-0.5 rounded font-mono font-bold text-[10px] bg-blue-100 text-blue-800 border border-accent/30 shrink-0">
                {selectedPoKeys.length} PO Terpilih
              </span>
              <span className="text-ink-muted truncate font-medium">
                Klik untuk menambah atau mengubah PO
              </span>
            </div>
          ) : selectedDisplay ? (
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span
                className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] shrink-0 ${
                  selectedDisplay.type === "project"
                    ? "bg-accent-soft text-accent-strong border border-accent/30"
                    : selectedDisplay.type === "debt"
                      ? "bg-purple-50 text-purple-700 border border-purple-200"
                      : "bg-slate-100 text-slate-700 border border-line"
                }`}
              >
                {selectedDisplay.code}
              </span>
              {"hasDp" in selectedDisplay && selectedDisplay.hasDp && (
                <span className="px-1.5 py-0.5 rounded font-mono font-bold text-[9px] bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                  [DP]
                </span>
              )}
              <span className="truncate text-ink font-medium">
                {selectedDisplay.type === "project" && selectedDisplay.po && (
                  <span className="text-ink-muted mr-1">
                    {selectedDisplay.po} -
                  </span>
                )}
                {selectedDisplay.title}
              </span>
            </div>
          ) : (
            <span className="text-ink-subtle truncate">
              {multiPo
                ? "-- Pilih PO (Multi-PO) --"
                : isDebtOnly
                  ? "-- Pilih Kode Hutang / Piutang --"
                  : "-- Tanpa Kode (Operasional) --"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 text-ink-subtle">
          {(value || (multiPo && selectedPoKeys.length > 0)) && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                if (multiPo && onRemovePoKey) {
                  selectedPoKeys.forEach((k) => onRemovePoKey(k));
                }
                onChange("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.stopPropagation();
                  if (multiPo && onRemovePoKey) {
                    selectedPoKeys.forEach((k) => onRemovePoKey(k));
                  }
                  onChange("");
                }
              }}
              className="p-1 hover:text-ink-muted rounded-sm cursor-pointer"
              title="Kosongkan pilihan"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </div>
      </Button>

      {multiPo && selectedPoKeys.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
          {selectedPoKeys.map((poKey) => {
            const matchedProj = projects.find(
              (p) =>
                (p.poNumber && p.poNumber.trim() === poKey) ||
                (p.parentGroupId && p.parentGroupId.trim() === poKey) ||
                p.code === poKey
            );
            const poLabel = matchedProj?.poNumber
              ? `PO ${matchedProj.poNumber}`
              : poKey;
            return (
              <span
                key={poKey}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-accent-soft border border-accent/30 text-blue-900 text-[11px] font-semibold"
              >
                <span>
                  {poLabel}
                  {matchedProj?.plant ? ` (${matchedProj.plant})` : ""}
                </span>
                {onRemovePoKey && (
                  <Button variant="unstyled"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemovePoKey(poKey);
                    }}
                    className="p-0.5 hover:bg-blue-200 text-accent-strong hover:text-blue-900 rounded-full cursor-pointer transition"
                    title={`Hapus ${poLabel}`}
                  >
                    <X className="w-3 h-3" />
                  </Button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-line rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-canvas flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-ink-subtle shrink-0 ml-1" />
            <Input unstyled
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode (A..), no PO, atau nama barang..."
              className="w-full text-xs bg-transparent border-0 focus:outline-hidden text-ink placeholder-slate-400"
            />
            {searchQuery && (
              <Button variant="unstyled"
                type="button"
                onClick={() => setSearchQuery("")}
                className="p-0.5 text-ink-subtle hover:text-ink-muted cursor-pointer"
              >
                <X className="w-3 h-3" />
              </Button>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs">
            {category === "PEMBELIAN_PO_PROJECT" && !isDebtOnly && (
              <div>
                <div className="px-3 py-1.5 bg-canvas text-[10px] font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-3 h-3" />
                  <span>Kelompok Purchase Order ({filteredPoGroups.length})</span>
                </div>
                {filteredPoGroups.map((g) => {
                  const isSelected = multiPo
                    ? selectedPoKeys.includes(g.key)
                    : g.items.some((i) => i.code === value);
                  return (
                    <Button variant="unstyled"
                      key={g.key}
                      type="button"
                      onClick={() => {
                        if (multiPo && onTogglePoKey) {
                          onTogglePoKey(g.key, g.primaryProjectCode);
                        } else {
                          onChange(g.primaryProjectCode);
                          setIsOpen(false);
                        }
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-accent-soft cursor-pointer ${
                        isSelected ? "bg-accent-soft/70" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-ink">
                          PO {g.poNumber} ({g.totalItems} Item)
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          {g.clientName} {g.plant ? `· ${g.plant}` : ""}
                        </div>
                      </div>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-accent-strong shrink-0" />
                      )}
                    </Button>
                  );
                })}
              </div>
            )}

            {!isDebtOnly && category !== "PEMBELIAN_PO_PROJECT" && (
              <div>
                <div className="px-3 py-1.5 bg-canvas text-[10px] font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                  <FolderKanban className="w-3 h-3" />
                  <span>Item Proyek ({filteredProjects.length})</span>
                </div>
                {filteredProjects.map((p) => {
                  const isSelected = value === p.code;
                  return (
                    <Button variant="unstyled"
                      key={p.code}
                      type="button"
                      onClick={() => {
                        onChange(p.code);
                        setIsOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-accent-soft cursor-pointer ${
                        isSelected ? "bg-accent-soft/70" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-accent-strong">
                            {p.code}
                          </span>
                          {p.poNumber && (
                            <span className="text-[10px] font-mono text-ink-muted">
                              PO {p.poNumber}
                            </span>
                          )}
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-ink-muted">
                            {p.statusLabel}
                          </span>
                        </div>
                        <div className="text-slate-700 truncate">{p.name}</div>
                      </div>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-accent-strong shrink-0" />
                      )}
                    </Button>
                  );
                })}
              </div>
            )}

            {filteredDebtCodes.length > 0 && (
              <div>
                <div className="px-3 py-1.5 bg-canvas text-[10px] font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="w-3 h-3" />
                  <span>Kode Hutang / Piutang ({filteredDebtCodes.length})</span>
                </div>
                {filteredDebtCodes.map((d) => {
                  const isSelected = value === d.code;
                  return (
                    <Button variant="unstyled"
                      key={d.code}
                      type="button"
                      onClick={() => {
                        onChange(d.code);
                        setIsOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-purple-50 cursor-pointer ${
                        isSelected ? "bg-purple-50/70" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-purple-700 mr-2">
                          {d.code}
                        </span>
                        <span className="text-slate-700">{d.ownerName}</span>
                      </div>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                      )}
                    </Button>
                  );
                })}
              </div>
            )}

            {onCustomCodeChange && !multiPo && (
              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  onChange("__CUSTOM__");
                  setIsOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-accent-strong font-semibold hover:bg-accent-soft flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Ketik Kode Manual</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {value === "__CUSTOM__" && onCustomCodeChange && (
        <Input unstyled
          type="text"
          value={customCode}
          onChange={(e) => onCustomCodeChange(e.target.value.toUpperCase())}
          placeholder="Masukkan kode manual..."
          className="mt-1.5 w-full px-3 py-1.5 text-xs font-mono border border-blue-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-blue-500"
        />
      )}
    </div>
  );
}
