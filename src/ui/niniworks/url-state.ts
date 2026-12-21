export type FormSurface = "modal" | "drawer" | "page";

/** Bentuk form menurut spec: sampai 5 field pop-up, 6–12 panel samping, lebih atau ada baris item halaman penuh. */
export function formSurface(fieldCount: number, hasLineItems: boolean): FormSurface {
  if (hasLineItems || fieldCount > 12) return "page";
  return fieldCount <= 5 ? "modal" : "drawer";
}

export interface ListState {
  search: string;
  sort: string | null;
  dir: "asc" | "desc";
  page: number;
  filters: Record<string, string>;
}

const FILTER_PREFIX = "f.";

export interface ListUrlOptions {
  /** Awalan nama parameter, supaya beberapa tabel di satu halaman tidak bentrok. */
  prefix?: string;
  /** Kunci urutan yang sah; yang lain dibuang. */
  sortKeys?: string[];
}

const name = (opts: ListUrlOptions | undefined, key: string) =>
  opts?.prefix ? `${opts.prefix}.${key}` : key;

/** Baca cari, urutan, halaman, dan filter dari alamat. Nilai rusak jatuh ke bawaan. */
export function readListState(q: URLSearchParams, opts?: ListUrlOptions): ListState {
  const page = Number.parseInt(q.get(name(opts, "page")) ?? "", 10);
  // Tanpa prototipe: kunci seperti __proto__ dari alamat tidak bisa mencemari objek.
  const filters: Record<string, string> = Object.create(null);
  const filterStart = name(opts, FILTER_PREFIX);
  for (const [key, value] of q) {
    if (key.startsWith(filterStart) && key.length > filterStart.length && value) {
      const k = key.slice(filterStart.length);
      if (k !== "__proto__") filters[k] = value;
    }
  }
  const sort = q.get(name(opts, "sort")) || null;
  const validSort = sort && (!opts?.sortKeys || opts.sortKeys.includes(sort)) ? sort : null;
  return {
    search: q.get(name(opts, "q")) ?? "",
    sort: validSort,
    dir: validSort && q.get(name(opts, "dir")) === "desc" ? "desc" : "asc",
    page: Number.isFinite(page) && page >= 1 ? page : 1,
    filters,
  };
}

/** Query string (tanpa "?") untuk keadaan daftar; nilai bawaan tidak ditulis. */
export function writeListState(state: ListState, opts?: ListUrlOptions): string {
  const q = new URLSearchParams();
  if (state.search) q.set(name(opts, "q"), state.search);
  if (state.sort) {
    q.set(name(opts, "sort"), state.sort);
    if (state.dir === "desc") q.set(name(opts, "dir"), "desc");
  }
  if (state.page > 1) q.set(name(opts, "page"), String(state.page));
  for (const [key, value] of Object.entries(state.filters)) {
    if (value) q.set(name(opts, FILTER_PREFIX) + key, value);
  }
  return q.toString();
}
