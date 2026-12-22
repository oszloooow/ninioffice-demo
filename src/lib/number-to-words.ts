/**
 * Utility konversi nominal rupiah ke format kalimat Terbilang bahasa Indonesia.
 * Contoh: 1359750 -> "Satu Juta Tiga Ratus Lima Puluh Sembilan Ribu Tujuh Ratus Lima Puluh Rupiah"
 */

const SATUAN = [
  "",
  "Satu",
  "Dua",
  "Tiga",
  "Empat",
  "Lima",
  "Enam",
  "Tujuh",
  "Delapan",
  "Sembilan",
  "Sepuluh",
  "Sebelas",
];

function angkaKeKata(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return "";
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${angkaKeKata(n - 10)} Belas`;
  if (n < 100) {
    return `${angkaKeKata(Math.floor(n / 10))} Puluh ${angkaKeKata(n % 10)}`.trim();
  }
  if (n < 200) return `Seratus ${angkaKeKata(n - 100)}`.trim();
  if (n < 1000) {
    return `${angkaKeKata(Math.floor(n / 100))} Ratus ${angkaKeKata(n % 100)}`.trim();
  }
  if (n < 2000) return `Seribu ${angkaKeKata(n - 1000)}`.trim();
  if (n < 1000000) {
    return `${angkaKeKata(Math.floor(n / 1000))} Ribu ${angkaKeKata(n % 1000)}`.trim();
  }
  if (n < 1000000000) {
    return `${angkaKeKata(Math.floor(n / 1000000))} Juta ${angkaKeKata(n % 1000000)}`.trim();
  }
  if (n < 1000000000000) {
    return `${angkaKeKata(Math.floor(n / 1000000000))} Milyar ${angkaKeKata(n % 1000000000)}`.trim();
  }
  return `${angkaKeKata(Math.floor(n / 1000000000000))} Triliun ${angkaKeKata(n % 1000000000000)}`.trim();
}

export function terbilangRupiah(amount: number): string {
  const rounded = Math.round(Math.abs(Number(amount) || 0));
  if (rounded === 0) return "Nol Rupiah";
  const kata = angkaKeKata(rounded).replace(/\s+/g, " ").trim();
  return `${kata} Rupiah`;
}
