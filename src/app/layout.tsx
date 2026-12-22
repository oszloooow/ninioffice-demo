import type { Metadata, Viewport } from "next";
import { jakarta } from "@/ui/niniworks/fonts";
import { readGaya } from "@/ui/niniworks/gaya";
import { ToastProvider } from "@/ui/niniworks/toast";
import { DemoBar } from "@/components/demo/DemoBar";
import nini from "../../nini.json";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.BETTER_AUTH_URL || "https://office.niniworks.com"
  ),
  title: "Super Smart — Portal Keuangan & Operasional (Demo)",
  robots: { index: false, follow: false },
  description:
    "Super Smart (Sistem Utama Pengelolaan, Evaluasi, Rekapitulasi, serta Monitoring Akuntansi, Rekening, dan Transaksi).",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Super Smart",
  },
  icons: {
    icon: "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect width=%22100%22 height=%22100%22 rx=%2220%22 fill=%22%230f172a%22/><path d=%22M25 50L45 70L75 30%22 stroke=%22%2338bdf8%22 stroke-width=%2210%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22 fill=%22none%22/></svg>",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      data-gaya={readGaya(nini)}
      className={jakarta.variable}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased selection:bg-accent-soft selection:text-accent-strong">
        <ToastProvider>{children}</ToastProvider>
        {process.env.DEMO_MODE === "true" && <DemoBar />}
      </body>
    </html>
  );
}
