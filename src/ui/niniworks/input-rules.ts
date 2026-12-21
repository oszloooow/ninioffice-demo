/** Aturan isian murni (tanpa React), gaya id-ID: titik ribuan, koma desimal. */

/**
 * "Rp 1.500.000,00" -> 1500000. Rupiah selalu bulat; sen dibuang. null jika kosong.
 * Tempelan format Inggris ("1,500,000.00", "1500000.00") juga dikenali.
 */
export function parseMoney(raw: string, opts?: { allowNegative?: boolean }): number | null {
  const angka = raw.replace(/^\D+/, "");
  // Koma sebagai ribuan (kelompok tepat 3 angka), atau satu titik diikuti 1-2 angka sen.
  const inggris = /^\d{1,3}(,\d{3})+(\.\d*)?\D*$/.test(angka) || /^\d+\.\d{1,2}\D*$/.test(angka);
  const digits = angka.split(inggris ? "." : ",")[0].replace(/\D/g, "");
  if (!digits) return null;
  const value = Number(digits);
  // Minus hanya dihitung bila ada di depan angka ("Rp 5.000,-" bukan minus).
  return opts?.allowNegative && value !== 0 && /^\D*-/.test(raw) ? -value : value;
}

/**
 * "1.234,5" -> 1234.5. Tanpa koma, satu titik dibaca desimal ("1.5"), kecuali
 * berpola ribuan ("1.500"). Minus di depan hanya dihitung bila `allowNegative`. null jika kosong.
 */
export function parseDecimal(raw: string, opts?: { allowNegative?: boolean }): number | null {
  const value = parseUnsignedDecimal(raw);
  return value !== null && value !== 0 && opts?.allowNegative && /^\D*-/.test(raw) ? -value : value;
}

function parseUnsignedDecimal(raw: string): number | null {
  let parts = raw.split(",");
  if (parts.length === 1) {
    const titik = raw.split(".");
    if (titik.length === 2) {
      const [depan, belakang] = titik.map((t) => t.replace(/\D/g, ""));
      if (belakang.length !== 3 || Number(depan) === 0) parts = titik;
    }
  }
  const [bulat, ...sisa] = parts;
  const int = bulat.replace(/\D/g, "");
  const frac = sisa.join("").replace(/\D/g, "");
  return int || frac ? Number(`${int || "0"}.${frac || "0"}`) : null;
}

export function normalizeEmail(s: string): string {
  return s.trim().toLowerCase();
}

/** "0812-3456-789" / "+62 812 ..." -> "628123456789". null jika bukan nomor HP Indonesia. */
export function normalizePhone(s: string): string | null {
  if (/[^\d\s+().-]/.test(s)) return null;
  // Buang awalan 62 dan/atau 0, termasuk salah tulis "+62 0812".
  const lokal = s.replace(/\D/g, "").replace(/^(62)?0?/, "");
  return /^8\d{7,11}$/.test(lokal) ? `62${lokal}` : null;
}

/** Ambil 6 angka pertama, supaya tempelan "12 34-56" tetap masuk. */
export function sanitizeOtp(s: string): string {
  return s.replace(/\D/g, "").slice(0, 6);
}

/**
 * Saring ketikan isian angka: hanya angka, titik, koma, dan (bila boleh) satu minus di depan.
 * Kursor digeser sebanyak karakter yang dibuang di depannya, supaya tidak melompat ke akhir.
 */
export function sanitizeNumberTyping(raw: string, caret: number, allowNegative: boolean): { text: string; caret: number } {
  const keep = (s: string, start: boolean) => {
    const body = s.replace(/[^\d.,]/g, "");
    return allowNegative && start && /^\s*-/.test(s) ? `-${body}` : body;
  };
  return { text: keep(raw, true), caret: keep(raw.slice(0, caret), true).length };
}

/** Balik tanda teks isian: "1500" <-> "-1500"; kosong menjadi "-" supaya angka bisa diketik sesudahnya. */
export function toggleSign(text: string): string {
  return text.startsWith("-") ? text.slice(1) : `-${text}`;
}
