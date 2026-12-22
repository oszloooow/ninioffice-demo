"use client";

import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type SortDirection = "asc" | "desc";

export interface ColumnDef<T> {
  key: string;
  label: string;
  sortable?: boolean;
  align?: "left" | "center" | "right";
  width?: string;
  className?: string;
  headerClassName?: string;
  sortValue?: (item: T) => string | number | boolean | Date | null | undefined;
  render?: (item: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  keyExtractor: (item: T, index: number) => string;
  defaultSortKey?: string;
  defaultSortDirection?: SortDirection;
  emptyMessage?: string;
  onRowClick?: (item: T) => void;
  rowClassName?: (item: T, index: number) => string;
  tableClassName?: string;
  containerClassName?: string;
  headerRowClassName?: string;
  footer?: React.ReactNode;
}

function getPropertyValue<T>(item: T, key: string): unknown {
  if (item && typeof item === "object") {
    return (item as Record<string, unknown>)[key];
  }
  return undefined;
}

/**
 * Reusable sortable data table with natural alphanumeric sorting and customizable rendering.
 */
export default function DataTable<T>({
  data,
  columns,
  keyExtractor,
  defaultSortKey,
  defaultSortDirection = "asc",
  emptyMessage = "Tidak ada data untuk ditampilkan",
  onRowClick,
  rowClassName,
  tableClassName = "w-full text-xs text-left text-ink border-collapse",
  containerClassName = "overflow-x-auto rounded-card border-[1.5px] border-line bg-surface",
  headerRowClassName = "bg-canvas border-b border-line text-ink-muted text-xs font-bold uppercase tracking-wider",
  footer,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | undefined>(defaultSortKey);
  const [sortDir, setSortDir] = useState<SortDirection>(defaultSortDirection);

  const handleHeaderClick = (column: ColumnDef<T>) => {
    if (!column.sortable) return;

    if (sortKey === column.key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(column.key);
      setSortDir("asc");
    }
  };

  const sortedData = useMemo(() => {
    if (!sortKey) return data;

    const column = columns.find((c) => c.key === sortKey);
    if (!column || !column.sortable) return data;

    return [...data].sort((a, b) => {
      const rawA = column.sortValue
        ? column.sortValue(a)
        : getPropertyValue(a, sortKey);
      const rawB = column.sortValue
        ? column.sortValue(b)
        : getPropertyValue(b, sortKey);

      const valA = rawA === null || rawA === undefined ? "" : rawA;
      const valB = rawB === null || rawB === undefined ? "" : rawB;

      let comparison = 0;

      if (typeof valA === "number" && typeof valB === "number") {
        comparison = valA - valB;
      } else if (valA instanceof Date && valB instanceof Date) {
        comparison = valA.getTime() - valB.getTime();
      } else {
        comparison = String(valA).localeCompare(String(valB), undefined, {
          numeric: true,
          sensitivity: "base",
        });
      }

      return sortDir === "asc" ? comparison : -comparison;
    });
  }, [data, columns, sortKey, sortDir]);

  return (
    <div className={containerClassName}>
      <table className={tableClassName}>
        <thead>
          <tr className={headerRowClassName}>
            {columns.map((col) => {
              const isSorted = sortKey === col.key;
              const alignClass =
                col.align === "center"
                  ? "text-center"
                  : col.align === "right"
                    ? "text-right"
                    : "text-left";

              return (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={`px-4 py-3 select-none ${alignClass} ${
                    col.sortable
                      ? "cursor-pointer hover:bg-slate-100 transition-colors"
                      : ""
                  } ${col.headerClassName || ""}`}
                  onClick={() => handleHeaderClick(col)}
                >
                  <div
                    className={`inline-flex items-center gap-1.5 ${
                      col.align === "right"
                        ? "justify-end"
                        : col.align === "center"
                          ? "justify-center"
                          : "justify-start"
                    }`}
                  >
                    <span>{col.label}</span>
                    {col.sortable && (
                      <span className="shrink-0 text-ink-subtle">
                        {isSorted ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="w-3.5 h-3.5 text-accent-strong font-bold" />
                          ) : (
                            <ArrowDown className="w-3.5 h-3.5 text-accent-strong font-bold" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-ink-subtle opacity-60" />
                        )}
                      </span>
                    )}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sortedData.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-4 py-8 text-center text-ink-subtle italic"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            sortedData.map((item, index) => {
              const key = keyExtractor(item, index);
              const customClass = rowClassName ? rowClassName(item, index) : "";
              const clickableClass = onRowClick
                ? "cursor-pointer hover:bg-canvas/80 transition-colors"
                : "hover:bg-canvas/50";

              return (
                <tr
                  key={key}
                  className={`${clickableClass} ${customClass}`}
                  onClick={() => onRowClick && onRowClick(item)}
                >
                  {columns.map((col) => {
                    const alignClass =
                      col.align === "center"
                        ? "text-center"
                        : col.align === "right"
                          ? "text-right"
                          : "text-left";
                    const cellValue = getPropertyValue(item, col.key);

                    return (
                      <td
                        key={col.key}
                        className={`px-4 py-3 ${alignClass} ${
                          col.className || ""
                        }`}
                      >
                        {col.render
                          ? col.render(item, index)
                          : cellValue !== null && cellValue !== undefined
                            ? String(cellValue)
                            : "-"}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
        {footer && <tfoot>{footer}</tfoot>}
      </table>
    </div>
  );
}
