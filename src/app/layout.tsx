import type { Metadata } from "next";
import { jakarta } from "@/ui/niniworks/fonts";
import { readGaya } from "@/ui/niniworks/gaya";
import { ToastProvider } from "@/ui/niniworks/toast";
import { DemoStoreProvider } from "@/lib/demo-context";
import { OfficeShell } from "@/components/office-shell";
import nini from "../../nini.json";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://office.niniworks.com"),
  title: "NiniOffice — Kas, Approval & Tagihan Kantor | Niniworks",
  description:
    "Demo interaktif NiniOffice: kontrol kas kantor, approval pencairan dana, invoicing A4, proyek, dan generator dokumen resmi tanpa ribet.",
  openGraph: {
    type: "website",
    url: "https://office.niniworks.com",
    siteName: "NiniOffice · Niniworks",
    title: "NiniOffice — Kas, Approval & Tagihan Kantor",
    description:
      "Coba langsung alur pengajuan dana, approval, petty cash, invoice A4, dan laporan arus kas otomatis.",
    images: [
      {
        url: "/brand/og-image.png",
        width: 1200,
        height: 630,
        alt: "NiniOffice — Kas, Approval & Tagihan Kantor",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NiniOffice — Kas, Approval & Tagihan Kantor",
    description:
      "Kontrol kas kantor, approval pencairan dana, invoicing A4, dan laporan otomatis tanpa ribet.",
    images: ["/brand/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" data-gaya={readGaya(nini)} className={`${jakarta.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <ToastProvider>
          <DemoStoreProvider>
            <OfficeShell>{children}</OfficeShell>
          </DemoStoreProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
