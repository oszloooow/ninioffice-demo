export type SortDir = "asc" | "desc";

export interface TableState {
  query: string;
  sortKey: string | null;
  sortDir: SortDir;
  page: number; // mulai dari 1
  pageSize: number;
}

export type Cell = string | number | null | undefined;

/** Huruf kecil, tanpa aksen, spasi dirapikan. */
export function normalizeText(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Cari di banyak kolom sekaligus. Setiap kata harus cocok di salah satu kolom
 * ("inv 0012 lunas" cocok jika tiap kata ada di baris itu).
 */
export function filterRows<T>(
  rows: T[],
  query: string,
  getters: ((row: T) => Cell)[],
): T[] {
  const tokens = normalizeText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || getters.length === 0) return rows;
  return rows.filter((row) => {
    const haystack = getters.map((g) => normalizeText(g(row)));
    return tokens.every((t) => haystack.some((h) => h.includes(t)));
  });
}

const collator = new Intl.Collator("id", { numeric: true, sensitivity: "base" });

/** Urutkan stabil. Nilai kosong selalu di akhir, apa pun arahnya. */
export function sortRows<T>(
  rows: T[],
  getter: (row: T) => Cell,
  dir: SortDir,
): T[] {
  const indexed = rows.map((row, i) => ({ row, i, v: getter(row) }));
  indexed.sort((a, b) => {
    const aEmpty = a.v === null || a.v === undefined || a.v === "";
    const bEmpty = b.v === null || b.v === undefined || b.v === "";
    if (aEmpty || bEmpty) {
      if (aEmpty && bEmpty) return a.i - b.i;
      return aEmpty ? 1 : -1;
    }
    let cmp: number;
    if (typeof a.v === "number" && typeof b.v === "number") cmp = a.v - b.v;
    else cmp = collator.compare(String(a.v), String(b.v));
    if (cmp === 0) return a.i - b.i;
    return dir === "asc" ? cmp : -cmp;
  });
  return indexed.map((x) => x.row);
}

export function paginate<T>(rows: T[], page: number, pageSize: number) {
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const start = (safePage - 1) * pageSize;
  return {
    rows: rows.slice(start, start + pageSize),
    page: safePage,
    pageCount,
    total,
    from: total === 0 ? 0 : start + 1,
    to: Math.min(total, start + pageSize),
  };
}

/** Daftar nomor halaman dengan elipsis, mis. [1,"…",4,5,6,"…",20]. */
export function pageList(
  page: number,
  pageCount: number,
  max = 7,
): (number | "…")[] {
  if (pageCount <= max) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const result: (number | "…")[] = [1];
  const innerSlots = max - 2;
  let start = Math.max(2, page - Math.floor((innerSlots - 2) / 2));
  let end = start + innerSlots - 3;
  if (end >= pageCount - 1) {
    end = pageCount - 1;
    start = end - (innerSlots - 3);
  }
  if (start > 2) result.push("…");
  else start = 2;
  for (let p = start; p <= end; p++) result.push(p);
  if (end < pageCount - 1) result.push("…");
  result.push(pageCount);
  return result;
}

/** Klik header: asc, lalu desc, lalu tanpa urutan. */
export function nextSort(
  current: { key: string | null; dir: SortDir },
  key: string,
): { key: string | null; dir: SortDir } {
  if (current.key !== key) return { key, dir: "asc" };
  if (current.dir === "asc") return { key, dir: "desc" };
  return { key: null, dir: "asc" };
}
