export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
  disabled?: boolean;
}

export function normalizeComboboxText(text: string): string {
  return text.toLowerCase().trim().replace(/\s+/g, " ");
}

/**
 * Saring pilihan berdasarkan semua kata kunci (AND) pada `label`, `sublabel`, dan `keywords`.
 */
export function filterComboboxOptions(
  options: readonly ComboboxOption[],
  query: string,
  limit = 60,
): { items: ComboboxOption[]; total: number } {
  const tokens = normalizeComboboxText(query).split(" ").filter(Boolean);
  const matched =
    tokens.length === 0
      ? options
      : options.filter((o) => {
          const hay = normalizeComboboxText(`${o.label} ${o.sublabel ?? ""} ${o.keywords ?? ""}`);
          return tokens.every((t) => hay.includes(t));
        });
  return {
    items: matched.slice(0, Math.max(0, limit)),
    total: matched.length,
  };
}

/**
 * Tombol "+ Tambah" tampil hanya bila `onCreate` tersedia, teks tidak kosong, dan belum ada
 * pilihan dengan label sama persis (tanpa membedakan huruf besar/kecil atau spasi ganda).
 */
export function canCreateComboboxOption(
  options: readonly ComboboxOption[],
  query: string,
  hasOnCreate: boolean,
): boolean {
  if (!hasOnCreate) return false;
  const normalized = normalizeComboboxText(query);
  if (!normalized) return false;
  return !options.some((o) => normalizeComboboxText(o.label) === normalized);
}
