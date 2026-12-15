"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import {
  Button,
  Card,
  CardHeader,
  FormGrid,
  Input,
  MoneyInput,
  PageHeader,
  Select,
  Textarea,
  formatRupiah,
  formatTanggal,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import { getRoleLabel } from "@/lib/rbac";

type DocType = "kwitansi" | "berita_acara" | "surat_tugas";

export default function DokumenPage() {
  const { state } = useDemoStore();

  const [docType, setDocType] = useState<DocType>("kwitansi");
  const [docNumber, setDocNumber] = useState("KWT/NKM/2026/12-008");
  const [docDate, setDocDate] = useState("2026-12-15");
  const [clientId, setClientId] = useState(state.clients[0]?.id ?? "");
  const [projectId, setProjectId] = useState(state.projects[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(15_000_000);
  const [subject, setSubject] = useState(
    "Pembayaran Termin Pekerjaan Instalasi & Pengujian Sistem",
  );
  const [details, setDetails] = useState(
    "Seluruh pekerjaan telah dilaksanakan sesuai spesifikasi teknis yang disepakati bersama dan berfungsi dengan baik.",
  );
  const [assigneeRole, setAssigneeRole] = useState(
    "Tim Teknisi & Project Manager",
  );
  const [location, setLocation] = useState("Kawasan Industri MM2100, Cikarang");

  const client = state.clients.find((c) => c.id === clientId);
  const project = state.projects.find((p) => p.id === projectId);

  function switchType(next: DocType) {
    setDocType(next);
    if (next === "kwitansi") {
      setDocNumber("KWT/NKM/2026/12-008");
      setSubject("Pembayaran Termin Pekerjaan Instalasi & Pengujian Sistem");
    } else if (next === "berita_acara") {
      setDocNumber("BAST/NKM/2026/12-004");
      setSubject("Berita Acara Serah Terima Pekerjaan Tahap 2");
    } else {
      setDocNumber("STG/NKM/2026/12-011");
      setSubject("Penugasan Inspeksi & Kalibrasi Perangkat Lapangan");
    }
  }

  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          title="Cetak Dokumen Resmi"
          description="Buat Kwitansi, Berita Acara, dan Surat Tugas siap cetak A4 tanpa watermark & tanpa navigasi."
          actions={
            <Button onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden />
              <span>Cetak / Simpan PDF (A4)</span>
            </Button>
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Panel Input (tidak ikut tercetak) */}
        <Card className="no-print xl:col-span-5">
          <CardHeader
            title="Isi Data Dokumen"
            description="Preview A4 di sebelah kanan langsung berubah secara real-time."
          />

          <div className="mb-4 flex flex-wrap gap-1.5 rounded-control bg-canvas p-1 ring-1 ring-inset ring-line">
            {(
              [
                { id: "kwitansi", label: "Kwitansi" },
                { id: "berita_acara", label: "Berita Acara" },
                { id: "surat_tugas", label: "Surat Tugas" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchType(tab.id)}
                className={
                  docType === tab.id
                    ? "min-h-11 flex-1 rounded-[10px] bg-surface px-3 text-xs font-bold text-accent-strong shadow-sm"
                    : "min-h-11 flex-1 rounded-[10px] px-3 text-xs font-semibold text-ink-muted hover:text-ink"
                }
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            <FormGrid>
              <Input
                label="Nomor Dokumen"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
              />
              <Input
                label="Tanggal"
                type="date"
                value={docDate}
                onChange={(e) => setDocDate(e.target.value)}
              />
            </FormGrid>

            <Select
              label="Klien / Pihak Terkait"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            >
              {state.clients
                .filter((c) => c.isActive)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>

            <Select
              label="Proyek Terkait"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {state.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </Select>

            {docType === "kwitansi" && (
              <MoneyInput
                label="Nominal Diterima"
                value={amount}
                onValueChange={setAmount}
              />
            )}

            {docType === "surat_tugas" && (
              <FormGrid>
                <Input
                  label="Petugas / Peran"
                  value={assigneeRole}
                  onChange={(e) => setAssigneeRole(e.target.value)}
                />
                <Input
                  label="Lokasi Tugas"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </FormGrid>
            )}

            <Input
              label="Perihal / Untuk Pembayaran"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />

            <Textarea
              label="Uraian / Catatan"
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          </div>
        </Card>

        {/* Live Preview A4 */}
        <div className="xl:col-span-7">
          <article className="print-sheet rounded-card border border-line bg-surface p-6 shadow-card sm:p-10">
            {/* Kop Perusahaan */}
            <div className="border-b-2 border-ink pb-4">
              <h2 className="text-lg font-extrabold text-ink">
                {state.company.name}
              </h2>
              <p className="text-xs text-ink-muted">{state.company.address}</p>
              <p className="text-xs text-ink-muted">
                Telp: {state.company.phone} · Email: {state.company.email}
              </p>
            </div>

            {/* Judul Dokumen */}
            <div className="my-6 text-center">
              <h3 className="text-xl font-extrabold uppercase tracking-wider text-ink">
                {docType === "kwitansi"
                  ? "Kwitansi Pembayaran"
                  : docType === "berita_acara"
                    ? "Berita Acara Serah Terima"
                    : "Surat Tugas Operasional"}
              </h3>
              <p className="mt-1 text-xs font-semibold text-ink-muted">
                No: {docNumber}
              </p>
            </div>

            {/* Isi Dokumen */}
            {docType === "kwitansi" && (
              <div className="space-y-4 text-sm text-ink">
                <div className="grid grid-cols-1 gap-2 rounded-control border border-line bg-canvas/60 p-4 sm:grid-cols-3">
                  <span className="text-xs font-semibold text-ink-subtle">
                    Telah Terima Dari
                  </span>
                  <span className="font-bold sm:col-span-2">
                    {client?.name ?? "-"}
                  </span>

                  <span className="text-xs font-semibold text-ink-subtle">
                    Uang Sejumlah
                  </span>
                  <span className="text-base font-extrabold tabular-nums text-accent-strong sm:col-span-2">
                    {formatRupiah(amount ?? 0)}
                  </span>

                  <span className="text-xs font-semibold text-ink-subtle">
                    Untuk Pembayaran
                  </span>
                  <span className="font-medium sm:col-span-2">{subject}</span>

                  <span className="text-xs font-semibold text-ink-subtle">
                    Proyek Referensi
                  </span>
                  <span className="text-xs text-ink-muted sm:col-span-2">
                    {project?.code} — {project?.name}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">{details}</p>
              </div>
            )}

            {docType === "berita_acara" && (
              <div className="space-y-4 text-sm leading-relaxed text-ink">
                <p>
                  Pada hari ini, tanggal{" "}
                  <strong>{formatTanggal(docDate)}</strong>, telah dilakukan
                  pemeriksaan dan serah terima pekerjaan terkait proyek{" "}
                  <strong>
                    {project?.name} ({project?.code})
                  </strong>{" "}
                  antara <strong>{state.company.name}</strong> (Pihak Pertama)
                  dengan <strong>{client?.name ?? "-"}</strong> (Pihak Kedua).
                </p>
                <div className="rounded-control border border-line bg-canvas/60 p-4">
                  <p className="text-xs font-bold uppercase text-ink-subtle">
                    Lingkup Pekerjaan
                  </p>
                  <p className="mt-1 font-semibold">{subject}</p>
                  <p className="mt-2 text-xs text-ink-muted">{details}</p>
                </div>
                <p className="text-xs text-ink-muted">
                  Demikian Berita Acara ini dibuat dengan sebenar-benarnya untuk
                  dipergunakan sebagaimana mestinya.
                </p>
              </div>
            )}

            {docType === "surat_tugas" && (
              <div className="space-y-4 text-sm leading-relaxed text-ink">
                <p>
                  Dengan ini manajemen <strong>{state.company.name}</strong>{" "}
                  menugaskan kepada:
                </p>
                <div className="grid grid-cols-1 gap-2 rounded-control border border-line bg-canvas/60 p-4 sm:grid-cols-3">
                  <span className="text-xs font-semibold text-ink-subtle">
                    Personel / Peran
                  </span>
                  <span className="font-bold sm:col-span-2">{assigneeRole}</span>

                  <span className="text-xs font-semibold text-ink-subtle">
                    Keperluan Tugas
                  </span>
                  <span className="font-medium sm:col-span-2">{subject}</span>

                  <span className="text-xs font-semibold text-ink-subtle">
                    Klien &amp; Lokasi
                  </span>
                  <span className="text-xs text-ink-muted sm:col-span-2">
                    {client?.name ?? "-"} · {location}
                  </span>

                  <span className="text-xs font-semibold text-ink-subtle">
                    Proyek
                  </span>
                  <span className="text-xs text-ink-muted sm:col-span-2">
                    {project?.code} — {project?.name}
                  </span>
                </div>
                <p className="text-xs text-ink-muted">{details}</p>
              </div>
            )}

            {/* Area Tanda Tangan */}
            <div className="mt-10 grid grid-cols-2 gap-6 pt-4 text-center text-xs">
              <div>
                <p className="text-ink-muted">
                  {docType === "berita_acara"
                    ? "Pihak Kedua (Klien)"
                    : "Mengetahui,"}
                </p>
                <p className="font-bold text-ink">
                  {docType === "berita_acara"
                    ? client?.name ?? "-"
                    : state.company.name}
                </p>
                <div className="mx-auto mt-14 w-40 border-t border-ink-subtle pt-1 font-semibold text-ink">
                  {docType === "berita_acara"
                    ? client?.contactRole ?? "Perwakilan Klien"
                    : "Owner / Direktur"}
                </div>
              </div>
              <div>
                <p className="text-ink-muted">
                  Jakarta, {formatTanggal(docDate)}
                </p>
                <p className="font-bold text-ink">{state.company.name}</p>
                <div className="mx-auto mt-14 w-40 border-t border-ink-subtle pt-1 font-semibold text-ink">
                  {getRoleLabel(state.role)}
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
