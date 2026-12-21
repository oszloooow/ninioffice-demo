import type { Metadata } from "next";

/** Domain milik Niniworks (sama dengan aturan BrandFooter). Domain klien tidak membawa kredit. */
function isNiniworksHost(baseUrl: string): boolean {
  const h = new URL(baseUrl).hostname.toLowerCase();
  return h === "niniworks.com" || h.endsWith(".niniworks.com");
}

/**
 * Metadata standar Niniworks: judul, favicon oranye, gambar pratinjau 1200x630.
 * Deskripsi bawaan menyebut Niniworks hanya di domain niniworks.com; di domain klien cukup nama aplikasi.
 */
export function ninimetadata({
  appName,
  baseUrl,
  description: custom,
}: {
  appName: string;
  baseUrl: string;
  /** Deskripsi sendiri. Kosong: bawaan menurut domain. */
  description?: string;
}): Metadata {
  const description = custom ?? (isNiniworksHost(baseUrl) ? `${appName}, dibuat oleh Niniworks.` : appName);
  const image = {
    url: "/brand/og-image.png",
    width: 1200,
    height: 630,
    alt: appName,
  };
  return {
    metadataBase: new URL(baseUrl),
    title: appName,
    description,
    icons: { icon: "/icon.png", apple: "/apple-icon.png" },
    openGraph: {
      type: "website",
      url: baseUrl,
      siteName: appName,
      title: appName,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: appName,
      description,
      images: [image.url],
    },
  };
}
