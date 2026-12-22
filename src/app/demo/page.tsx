import type { Metadata } from "next";
import { Building2, FileText, Landmark, PackageCheck, ShieldCheck, Wallet } from "lucide-react";
import { Badge, Card, buttonClass } from "@/ui/niniworks";
import { DEMO_USERS } from "@/db/seed-demo";

export const metadata: Metadata = {
  title: "Demo Super Smart — Niniworks Office",
  robots: { index: false, follow: false },
};

const CARDS: Record<string, { icon: React.ReactNode; judul: string; deskripsi: string }> = {
  owner: {
    icon: <ShieldCheck className="h-5 w-5" aria-hidden />,
    judul: "Owner",
    deskripsi: "Dasbor, laporan keuangan, persetujuan, pengaturan perusahaan, dan manajemen pengguna.",
  },
  finance: {
    icon: <Landmark className="h-5 w-5" aria-hidden />,
    judul: "Finance",
    deskripsi: "Jurnal, bagan akun, penagihan, pencairan, pajak, dan tutup periode.",
  },
  approver: {
    icon: <Wallet className="h-5 w-5" aria-hidden />,
    judul: "Approver",
    deskripsi: "Menyetujui atau menolak pengajuan pembayaran dengan catatan.",
  },
  admin: {
    icon: <FileText className="h-5 w-5" aria-hidden />,
    judul: "Admin Umum",
    deskripsi: "Input PO dan proyek, dokumen, serta pembuat dokumen (penawaran, faktur, BAST).",
  },
  purchasing: {
    icon: <Building2 className="h-5 w-5" aria-hidden />,
    judul: "Purchasing & Import",
    deskripsi: "Data pembelian, pemasok, biaya impor, dan status pengadaan.",
  },
  gudang: {
    icon: <PackageCheck className="h-5 w-5" aria-hidden />,
    judul: "Gudang & Logistik",
    deskripsi: "Pengiriman, surat jalan, dan penerimaan barang.",
  },
};

export default function DemoHubPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-8 px-4 py-8 sm:py-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink-muted">Niniworks Office</p>
          <h1 className="text-2xl font-bold text-ink sm:text-3xl">Super Smart</h1>
        </div>
        <Badge tone="accent">Mode Demo Interaktif</Badge>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-bold text-ink sm:text-2xl">
          Coba alur keuangan dan operasional lengkap, tanpa login
        </h2>
        <p className="max-w-2xl text-ink-muted">
          Pilih peran di bawah. Anda masuk otomatis ke aplikasi yang sama dengan versi produksi, lengkap dengan
          data contoh PO, proyek, persetujuan, pencairan, dan jurnal.
        </p>
        <p className="rounded-control border border-line bg-soft px-4 py-3 text-sm text-ink-muted">
          Data percobaan hanya berlaku untuk browser Anda. Ubah, tambah, atau hapus sesuka hati; tidak
          memengaruhi pengunjung lain. Data dibersihkan otomatis bila tidak aktif.
        </p>
      </section>

      <section aria-label="Pilih peran" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {DEMO_USERS.map((u) => {
          const c = CARDS[u.username];
          return (
            <Card key={u.username} className="flex flex-col gap-3 p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-control bg-accent-soft text-accent-strong">
                  {c.icon}
                </span>
                <div>
                  <h3 className="font-bold text-ink">{c.judul}</h3>
                  <p className="text-xs text-ink-muted">{u.title}</p>
                </div>
              </div>
              <p className="flex-1 text-sm text-ink-muted">{c.deskripsi}</p>
              <a href={`/demo/enter?target=${u.username}`} className={buttonClass("primary", "md", "w-full")}>
                Masuk sebagai {c.judul}
              </a>
            </Card>
          );
        })}
      </section>

      <footer className="mt-auto text-sm text-ink-muted">
        Bagian dari seri demo Niniworks. Dokumen, email, dan penyimpanan file disimulasikan.
      </footer>
    </main>
  );
}
