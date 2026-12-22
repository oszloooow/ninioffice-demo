import { ImageResponse } from "next/og";
import { nwTokens } from "@/ui/niniworks/tokens";

export const runtime = "edge";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "NiniOffice — Portal Keuangan, Proyek & Operasional";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          backgroundColor: nwTokens.canvas,
          color: nwTokens.ink,
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              backgroundColor: nwTokens.accentStrong,
              color: nwTokens.onAccent,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 36,
              fontWeight: 800,
            }}
          >
            N
          </div>
          <div style={{ fontSize: 32, fontWeight: 800 }}>NiniOffice</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 58, fontWeight: 800, lineHeight: 1.1 }}>
            Portal Keuangan, Proyek & Operasional
          </div>
          <div style={{ fontSize: 28, color: nwTokens.inkMuted }}>
            Rekap PO, Pengajuan Dana, Invoicing, Kas Kecil, Jurnal & Dokumen
          </div>
        </div>

        <div style={{ fontSize: 22, color: nwTokens.accentStrong, fontWeight: 700 }}>
          Niniworks
        </div>
      </div>
    ),
    { ...size }
  );
}
