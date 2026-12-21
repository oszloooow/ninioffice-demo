/**
 * Kamus teks Niniworks. Satu kata untuk satu arti:
 * - "Hapus": data hilang. "Batalkan": transaksi di-void, jejaknya tetap ada.
 * - Error: apa yang salah + cara memperbaiki.
 * - Teks kosong: sebut langkah berikutnya.
 */
export const copy = {
  save: "Simpan",
  cancel: "Batal",
  delete: "Hapus",
  void: "Batalkan",
  retry: "Coba lagi",
  // Teks baku saat galatnya tidak layak ditampilkan (galat teknis, jaringan, server).
  saveFailed: "Gagal menyimpan. Periksa koneksi lalu coba lagi.",
  actionFailed: "Gagal diproses. Periksa koneksi lalu coba lagi.",
  empty: (noun: string) =>
    `Belum ada ${noun}. Tambah ${noun} pertama lewat tombol Tambah.`,
  deleteConfirm: (name: string) =>
    `Hapus ${name}? Data ini hilang dan tidak bisa dikembalikan.`,
  voidConfirm: (name: string) =>
    `Batalkan ${name}? Transaksi ditandai batal dan tetap tercatat di riwayat.`,
} as const;

/** Galat yang pesannya ditulis untuk pengguna (bahasa sehari-hari, apa yang salah + cara memperbaiki). */
export class UserError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "UserError";
  }
}

// Pesan yang jelas teknis: jaringan, server Next, database, alamat dan port.
const TECHNICAL = /fetch|network|load failed|server components|digest|query|sql|econn|etimedout|enotfound|socket|stack|undefined|null|\bat\s|https?:\/\//i;

/**
 * Pesan galat untuk layar. `UserError` selalu tampil. `Error` biasa tampil bila pesannya
 * terlihat ditulis untuk pengguna (pendek, satu baris, tidak teknis). Selain itu (TypeError,
 * galat jaringan, galat server yang disamarkan Next, galat database): `fallback`.
 */
export function userMessage(err: unknown, fallback: string): string {
  if (err instanceof UserError) return err.message || fallback;
  if (!(err instanceof Error) || err.name !== "Error") return fallback;
  const m = err.message.trim();
  if (!m || m.length > 200 || /[\r\n]/.test(m) || TECHNICAL.test(m)) return fallback;
  return m;
}
