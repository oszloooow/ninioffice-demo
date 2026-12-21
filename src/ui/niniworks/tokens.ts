/**
 * Konstanta warna resmi Niniworks dalam bentuk hex untuk konteks yang tidak bisa membaca
 * variabel CSS (mis. `opengraph-image.tsx`, `manifest.ts`, email, atau canvas).
 * Nilainya dijaga sama dengan `tokens.css` (diuji di `tests/tokens.test.ts`).
 */
export const nwTokens = {
  accent: "#ff6a00",
  accentStrong: "#c2410c",
  accentTint: "#ffe6d2",
  onAccent: "#ffffff",

  canvas: "#fbf8f3",
  surface: "#ffffff",
  soft: "#f3eee4",
  ink: "#1f1a14",
  inkMuted: "#736a5e",
  lineStrong: "#1f1a14",

  success: "#15803d",
  successSoft: "#dcfce7",
  warning: "#b45309",
  warningSoft: "#fef3c7",
  danger: "#b91c1c",
  dangerSoft: "#fee2e2",
  info: "#1d4ed8",
  infoSoft: "#dbeafe",

  series: [
    "#257de0",
    "#ed6700",
    "#00a380",
    "#c88000",
    "#e06797",
    "#008a17",
    "#6a4ce2",
    "#ec4647",
  ],
  seriesOther: "#988e7f",
} as const;
