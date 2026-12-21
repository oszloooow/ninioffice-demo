/**
 * Dua gaya Nini. Komponen dan props sama; bedanya hanya CSS lewat `data-gaya` di <html>:
 *   <html data-gaya={readGaya(nini)}>   // nini = isi nini.json
 */
export type Gaya = "pro" | "fun";

/** Baca gaya dari isi nini.json. Nilai kosong atau tak dikenal jadi "pro". */
export function readGaya(config: unknown): Gaya {
  return (config as { gaya?: unknown } | null | undefined)?.gaya === "fun" ? "fun" : "pro";
}
