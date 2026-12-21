// Mata uang disusun sendiri: Intl style "currency" berbeda antar mesin (Safari/WebKit menulis
// "Rp1.500.000" tanpa spasi, Node "Rp 1.500.000"), dan selisih itu merusak hidrasi.
const rupiahAngka = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const angka = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });

/** 1500000 -> "Rp 1.500.000" */
export function formatRupiah(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  // Setengah dibulatkan menjauhi nol di kedua tanda (Math.round(-1.5) = -1 tidak simetris).
  const abs = rupiahAngka.format(Math.round(Math.abs(n)));
  return `${n < 0 && abs !== "0" ? "-" : ""}Rp ${abs}`;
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

/**
 * Teks tanggal berjam tanpa zona ("2026-12-03T23:30" atau "2026-12-03 23:30:00") dibaca sebagai WIB,
 * bukan zona browser/server. Teks berzona, tanggal saja, angka, dan Date tidak diubah.
 */
export function toDateWib(value: DateInput): Date {
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/.exec(value.trim());
    if (m) return new Date(`${m[1]}T${m[2]}+07:00`);
  }
  return new Date(value);
}

/** Tanggal WIB: "15 Des 2026" (pendek) atau "15 Desember 2026" (panjang). */
export function formatTanggal(
  value: DateInput | null | undefined,
  gaya: "pendek" | "panjang" = "pendek",
): string {
  if (value === null || value === undefined || value === "") return "-";
  const d = toDateWib(value);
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
  const d = toDateWib(value);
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
