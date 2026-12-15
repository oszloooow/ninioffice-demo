const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});
const angka = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });

/** 1500000 -> "Rp 1.500.000" */
export function formatRupiah(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  return rupiah.format(n).replace(/\u00a0/g, " ");
}

/** 1500000 -> "1.500.000" */
export function formatAngka(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  return angka.format(n);
}

/** "Rp 1.500.000" / "1.500.000" -> 1500000 (null jika kosong) */
export function parseAngka(raw: string): number | null {
  const digits = raw.replace(/[^\d]/g, "");
  return digits ? Number(digits) : null;
}

type DateInput = string | number | Date;

/** Tanggal WIB: "15 Des 2026" (pendek) atau "15 Desember 2026" (panjang). */
export function formatTanggal(
  value: DateInput | null | undefined,
  gaya: "pendek" | "panjang" = "pendek",
): string {
  if (value === null || value === undefined || value === "") return "-";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: gaya === "panjang" ? "long" : "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

/** "15 Des 2026, 14.30" (WIB) */
export function formatTanggalWaktu(value: DateInput | null | undefined): string {
  if (value === null || value === undefined || value === "") return "-";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
}
