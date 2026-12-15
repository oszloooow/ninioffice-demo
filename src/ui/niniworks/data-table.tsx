"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Rows3,
  SearchX,
} from "lucide-react";
import { cn } from "./cn";
import { Disclosure } from "./accordion";
import { SearchInput } from "./form";
import { EmptyState } from "./states";
import {
  filterRows,
  nextSort,
  pageList,
  paginate,
  sortRows,
  type Cell,
  type SortDir,
} from "./table-logic";

export interface ColumnDef<T> {
  key: string;
  header: string;
  /** Prioritas tampilan: 1 selalu tampil (utama di kartu HP), 2 mulai tablet (md), 3 hanya layar lebar (xl, karena sidebar memakan ruang di lg). */
  priority?: 1 | 2 | 3;
  align?: "left" | "right" | "center";
  /** Nilai mentah untuk sort dan pencarian multi-kolom. */
  accessor?: (row: T) => Cell;
  /** Tampilan sel kustom (badge, rupiah, aksi, dsb.). */
  cell?: (row: T) => ReactNode;
  sortable?: boolean;
  searchable?: boolean;
  /** Lebar opsional pada tabel desktop, mis. "w-36". */
  widthClassName?: string;
}

export type TableDensity = "nyaman" | "rapat";

const priorityHeaderCls: Record<1 | 2 | 3, string> = {
  1: "",
  2: "hidden md:table-cell",
  3: "hidden xl:table-cell",
};

const alignCls = {
  left: "text-left",
  right: "text-right",
  center: "text-center",
};

/**
 * Tabel standar Niniworks:
 * - Multi-field search, sorting (asc/desc), pagination di semua ukuran layar.
 * - Wadah >=672px: tabel rapi tanpa scroll horizontal, opsi kepadatan nyaman/rapat.
 * - Wadah <672px (HP, tablet tegak): tiap baris otomatis jadi kartu; kolom prioritas 1 di atas, sisanya di accordion Detail.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  searchPlaceholder = "Cari data...",
  defaultPageSize = 10,
  pageSizeOptions = [10, 25, 50],
  defaultDensity = "nyaman",
  allowDensityToggle = true,
  toolbarExtra,
  emptyTitle = "Belum ada data",
  emptyDescription = "Data yang ditambahkan akan tampil di sini.",
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  rowKey: (row: T) => string;
  searchPlaceholder?: string;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  defaultDensity?: TableDensity;
  allowDensityToggle?: boolean;
  toolbarExtra?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string | null; dir: SortDir }>({
    key: null,
    dir: "asc",
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [density, setDensity] = useState<TableDensity>(defaultDensity);

  const searchableGetters = useMemo(
    () =>
      columns
        .filter((c) => c.searchable !== false && c.accessor)
        .map((c) => c.accessor!),
    [columns],
  );

  const sortableCols = useMemo(
    () => columns.filter((c) => c.sortable !== false && c.accessor),
    [columns],
  );

  const processed = useMemo(() => {
    const filtered = filterRows(rows, query, searchableGetters);
    const sortCol = sort.key
      ? columns.find((c) => c.key === sort.key && c.accessor)
      : null;
    const sorted = sortCol?.accessor
      ? sortRows(filtered, sortCol.accessor, sort.dir)
      : filtered;
    return paginate(sorted, page, pageSize);
  }, [rows, query, searchableGetters, sort, columns, page, pageSize]);

  const primaryCols = useMemo(
    () => columns.filter((c) => (c.priority ?? 1) === 1),
    [columns],
  );
  const detailCols = useMemo(
    () => columns.filter((c) => (c.priority ?? 1) > 1),
    [columns],
  );

  const cellPad = density === "rapat" ? "px-3 py-2 text-xs" : "px-4 py-3.5 text-sm";

  function handleQuery(v: string) {
    setQuery(v);
    setPage(1);
  }

  function handleSort(key: string) {
    setSort((prev) => nextSort(prev, key));
    setPage(1);
  }

  function renderCell(col: ColumnDef<T>, row: T): ReactNode {
    if (col.cell) return col.cell(row);
    const v = col.accessor?.(row);
    return v === null || v === undefined || v === "" ? "-" : String(v);
  }

  return (
    <div className="@container min-w-0 space-y-4">
      {/* Toolbar: Cari, Sort HP, Kepadatan Desktop, Ekstra */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={query}
          onChange={handleQuery}
          placeholder={searchPlaceholder}
          className="w-full sm:max-w-sm"
        />

        <div className="flex flex-wrap items-center gap-2">
          {/* Urutkan di HP */}
          {sortableCols.length > 0 && (
            <div className="flex min-w-0 max-w-full flex-1 items-center gap-1.5 sm:w-64 sm:flex-none @2xl:hidden">
              <label htmlFor="nw-mobile-sort" className="sr-only">
                Urutkan
              </label>
              <select
                id="nw-mobile-sort"
                value={sort.key ? `${sort.key}:${sort.dir}` : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    setSort({ key: null, dir: "asc" });
                  } else {
                    const [k, d] = val.split(":");
                    setSort({ key: k, dir: (d as SortDir) || "asc" });
                  }
                  setPage(1);
                }}
                className="min-h-11 w-full min-w-0 rounded-control border border-line-strong bg-surface px-3 text-sm font-medium text-ink"
              >
                <option value="">Urutkan: Bawaan</option>
                {sortableCols.map((c) => (
                  <optgroup key={c.key} label={c.header}>
                    <option value={`${c.key}:asc`}>{c.header} (A–Z / Kecil)</option>
                    <option value={`${c.key}:desc`}>{c.header} (Z–A / Besar)</option>
                  </optgroup>
                ))}
              </select>
            </div>
          )}

          {/* Toggle Kepadatan Desktop */}
          {allowDensityToggle && (
            <button
              type="button"
              onClick={() =>
                setDensity((d) => (d === "nyaman" ? "rapat" : "nyaman"))
              }
              title="Ubah kepadatan baris tabel"
              className="hidden min-h-11 items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 text-xs font-semibold text-ink-muted hover:bg-canvas hover:text-ink @2xl:inline-flex"
            >
              <Rows3 className="h-3.5 w-3.5" aria-hidden />
              <span>{density === "nyaman" ? "Nyaman" : "Rapat"}</span>
            </button>
          )}

          {toolbarExtra}
        </div>
      </div>

      {/* Keadaan Kosong */}
      {processed.total === 0 ? (
        <div className="rounded-card border border-line bg-surface shadow-card">
          <EmptyState
            icon={<SearchX />}
            title={query ? "Data tidak ditemukan" : emptyTitle}
            description={
              query
                ? `Tidak ada hasil yang cocok untuk "${query}". Coba kata kunci lain.`
                : emptyDescription
            }
          />
        </div>
      ) : (
        <>
          {/* Tampilan kartu (wadah <672px) */}
          <div className="space-y-3 @2xl:hidden">
            {processed.rows.map((row) => (
              <article
                key={rowKey(row)}
                className="min-w-0 rounded-card border border-line bg-surface p-4 shadow-card"
              >
                <div className="space-y-2">
                  {primaryCols.map((col, idx) => col.key === "aksi" ? (
                    <div key={col.key} className="border-t border-line pt-3">
                      {renderCell(col, row)}
                    </div>
                  ) : (
                    <div
                      key={col.key}
                      className={cn(
                        "flex items-start justify-between gap-3",
                        idx === 0 && "border-b border-line pb-2",
                      )}
                    >
                      <span className="shrink-0 text-xs font-medium text-ink-subtle">
                        {col.header}
                      </span>
                      <div
                        className={cn(
                          "min-w-0 break-words text-right text-sm text-ink",
                          idx === 0 && "font-bold",
                        )}
                      >
                        {renderCell(col, row)}
                      </div>
                    </div>
                  ))}
                </div>

                {detailCols.length > 0 && (
                  <Disclosure
                    title={
                      <span className="text-xs font-semibold text-accent-strong">
                        Detail lainnya ({detailCols.length})
                      </span>
                    }
                    className="mt-2 border-t border-line pt-1"
                    triggerClassName="min-h-10"
                  >
                    <dl className="space-y-2 pb-1 pt-1">
                      {detailCols.map((col) => (
                        <div
                          key={col.key}
                          className="flex items-start justify-between gap-3 text-xs"
                        >
                          <dt className="shrink-0 font-medium text-ink-subtle">
                            {col.header}
                          </dt>
                          <dd className="min-w-0 break-words text-right font-medium text-ink">
                            {renderCell(col, row)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </Disclosure>
                )}
              </article>
            ))}
          </div>

          {/* Tampilan tabel (wadah >=672px); scroll hanya cadangan kalau data ekstrem */}
          <div className="hidden overflow-x-auto rounded-card border border-line bg-surface shadow-card @2xl:block">
            <table className="w-full table-auto border-collapse">
              <thead>
                <tr className="border-b border-line bg-canvas/70">
                  {columns.map((col) => {
                    const prio = col.priority ?? 1;
                    const canSort = col.sortable !== false && Boolean(col.accessor);
                    const isSorted = sort.key === col.key;
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        className={cn(
                          "px-4 py-3 text-xs font-bold uppercase tracking-wide text-ink-subtle",
                          priorityHeaderCls[prio],
                          alignCls[col.align ?? "left"],
                          col.widthClassName,
                        )}
                      >
                        {canSort ? (
                          <button
                            type="button"
                            onClick={() => handleSort(col.key)}
                            className={cn(
                              "inline-flex items-center gap-1.5 hover:text-ink",
                              col.align === "right" && "flex-row-reverse",
                            )}
                          >
                            <span>{col.header}</span>
                            {isSorted ? (
                              sort.dir === "asc" ? (
                                <ArrowUp className="h-3.5 w-3.5 text-accent-strong" />
                              ) : (
                                <ArrowDown className="h-3.5 w-3.5 text-accent-strong" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />
                            )}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {processed.rows.map((row) => (
                  <tr
                    key={rowKey(row)}
                    className="transition-colors hover:bg-canvas/50"
                  >
                    {columns.map((col) => {
                      const prio = col.priority ?? 1;
                      return (
                        <td
                          key={col.key}
                          className={cn(
                            cellPad,
                            "min-w-0 break-words text-ink",
                            priorityHeaderCls[prio],
                            alignCls[col.align ?? "left"],
                          )}
                        >
                          {renderCell(col, row)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span className="tabular-nums">
                Menampilkan <strong>{processed.from}</strong>–
                <strong>{processed.to}</strong> dari{" "}
                <strong>{processed.total}</strong> data
              </span>
              <select
                aria-label="Baris per halaman"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="min-h-11 rounded-control border border-line-strong bg-surface px-2 text-xs font-semibold text-ink"
              >
                {pageSizeOptions.map((n) => (
                  <option key={n} value={n}>
                    {n} / hal
                  </option>
                ))}
              </select>
            </div>

            {processed.pageCount > 1 && (
              <nav
                aria-label="Navigasi halaman"
                className="flex flex-wrap items-center justify-center gap-1"
              >
                <button
                  type="button"
                  disabled={processed.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Halaman sebelumnya"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-line-strong bg-surface text-ink hover:bg-canvas disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                {pageList(processed.page, processed.pageCount).map((p, idx) =>
                  p === "…" ? (
                    <span
                      key={`e-${idx}`}
                      className="px-1.5 text-xs text-ink-subtle"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPage(p)}
                      aria-current={p === processed.page ? "page" : undefined}
                      className={cn(
                        "inline-flex h-11 min-w-11 items-center justify-center rounded-control px-2.5 text-xs font-semibold tabular-nums",
                        p === processed.page
                          ? "bg-accent-strong text-on-accent"
                          : "border border-line-strong bg-surface text-ink hover:bg-canvas",
                      )}
                    >
                      {p}
                    </button>
                  ),
                )}

                <button
                  type="button"
                  disabled={processed.page >= processed.pageCount}
                  onClick={() =>
                    setPage((p) => Math.min(processed.pageCount, p + 1))
                  }
                  aria-label="Halaman berikutnya"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-line-strong bg-surface text-ink hover:bg-canvas disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            )}
          </div>
        </>
      )}
    </div>
  );
}
