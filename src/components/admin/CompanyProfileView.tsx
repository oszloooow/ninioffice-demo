"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  Edit3,
  ExternalLink,
  FileBadge2,
  FileText,
  Loader2,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
} from "lucide-react";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { InfoTip, readFileAsDataUrl } from "@/components/ui/InfoTip";
import PhoneInput from "@/components/ui/PhoneInput";
import { deriveCompanyShortName } from "@/components/layout/Sidebar";
import { isSafeAssetUrl } from "@/lib/asset-url";
import {
  THEME_PRESETS,
  ThemePaletteId,
  isValidHexColor,
  resolveCompanyTheme,
} from "@/lib/theme-presets";
import type {
  CompanyFeatureFlags,
  CompanyProfileDTO,
  LegalDocumentDTO,
} from "@/services/admin/company-service";

interface CompanyProfileViewProps {
  initialCompany: CompanyProfileDTO;
  canUpdate: boolean;
}

const DEFAULT_INVOICE_FORMAT = "{SEQ}/{PT}/{CLIENT}/{ROMAN_MONTH}/{YEAR}";
const ROMAN_MONTHS = [
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
  "XI",
  "XII",
];

function formatInvoicePreview(
  template: string,
  ptCode: string,
  clientCode: string
): string {
  const now = new Date();
  const year = now.getFullYear();
  const monthNum = now.getMonth() + 1;
  const month2d = String(monthNum).padStart(2, "0");
  const romanMonth = ROMAN_MONTHS[monthNum - 1] || "I";
  const seqNum = 101;

  let result = (template || DEFAULT_INVOICE_FORMAT).trim() || DEFAULT_INVOICE_FORMAT;
  result = result.replace(/{SEQ(\d+)}/g, (_, pad) =>
    String(seqNum).padStart(parseInt(pad, 10), "0")
  );
  return result
    .replace(/{SEQ}/g, String(seqNum))
    .replace(/{PT}/g, (ptCode || "PT").trim().toUpperCase())
    .replace(/{CLIENT}/g, (clientCode || "SBI").trim().toUpperCase())
    .replace(/{ROMAN_MONTH}/g, romanMonth)
    .replace(/{MONTH}/g, month2d)
    .replace(/{YEAR}/g, String(year));
}

function formatPercentFromRate(rate: number): string {
  const pct = Number((rate * 100).toFixed(4));
  return Number.isFinite(pct) ? String(pct) : "1.5";
}

export default function CompanyProfileView({
  initialCompany,
  canUpdate,
}: CompanyProfileViewProps) {
  const router = useRouter();
  const [company, setCompany] = useState<CompanyProfileDTO>(initialCompany);

  // Identitas Umum
  const [name, setName] = useState(initialCompany.name || "");
  const [subtitle, setSubtitle] = useState(initialCompany.subtitle || "");
  const [city, setCity] = useState(initialCompany.city || "");
  const [periodYear, setPeriodYear] = useState(
    String(initialCompany.periodYear || new Date().getFullYear())
  );
  const [logoUrl, setLogoUrl] = useState(initialCompany.logoUrl || "");
  const [address, setAddress] = useState(initialCompany.address || "");
  const [phone, setPhone] = useState(initialCompany.phone || "");
  const [email, setEmail] = useState(initialCompany.email || "");
  const [directorName, setDirectorName] = useState(
    initialCompany.directorName || ""
  );
  const [directorTitle, setDirectorTitle] = useState(
    initialCompany.directorTitle || "Direktur Utama"
  );

  // Legalitas Utama
  const [nib, setNib] = useState(initialCompany.nib || "");
  const [siup, setSiup] = useState(initialCompany.siup || "");
  const [sbu, setSbu] = useState(initialCompany.sbu || "");
  const [iujk, setIujk] = useState(initialCompany.iujk || "");
  const [npwp, setNpwp] = useState(initialCompany.npwp || "");
  const [pkp, setPkp] = useState(initialCompany.pkp || "");
  const [kbli, setKbli] = useState(initialCompany.kbli || "");

  // Identitas Visual & Skema Warna
  const [themePalette, setThemePalette] = useState<ThemePaletteId>(
    initialCompany.themePalette || "NAVY"
  );
  const [customPrimaryColor, setCustomPrimaryColor] = useState(
// nini-ignore: swatch preview pemilih warna tema perusahaan
    initialCompany.customPrimaryColor || "#2563eb"
  );
  const [customSidebarColor, setCustomSidebarColor] = useState(
// nini-ignore: swatch preview pemilih warna tema perusahaan
    initialCompany.customSidebarColor || "#10243a"
  );

  // Kop Surat, Footer, Bank & Format Nomor
  const [vendorNumber, setVendorNumber] = useState(
    initialCompany.vendorNumber || "5110187"
  );
  const [invoiceNumberFormat, setInvoiceNumberFormat] = useState(
    initialCompany.invoiceNumberFormat || DEFAULT_INVOICE_FORMAT
  );
  const [letterheadHeaderUrl, setLetterheadHeaderUrl] = useState(
    initialCompany.letterheadHeaderUrl || ""
  );
  const [letterheadFooterUrl, setLetterheadFooterUrl] = useState(
    initialCompany.letterheadFooterUrl || ""
  );
  const [stampUrl, setStampUrl] = useState(initialCompany.stampUrl || "");
  const [directorSignatureUrl, setDirectorSignatureUrl] = useState(
    initialCompany.directorSignatureUrl || ""
  );
  const [sjSignatureUrl, setSjSignatureUrl] = useState(
    initialCompany.sjSignatureUrl || ""
  );
  const [sjSignerName, setSjSignerName] = useState(
    initialCompany.sjSignerName || ""
  );
  const [bankName, setBankName] = useState(
    initialCompany.bankName || "Bank Mandiri"
  );
  const [bankAccountNumber, setBankAccountNumber] = useState(
    initialCompany.bankAccountNumber || ""
  );
  const [bankAccountHolder, setBankAccountHolder] = useState(
    initialCompany.bankAccountHolder || initialCompany.name || ""
  );

  // Konfigurasi Tenant / SaaS
  const [platformFeeEnabled, setPlatformFeeEnabled] = useState<boolean>(
    initialCompany.platformFeeEnabled
  );
  const [platformFeeLabel, setPlatformFeeLabel] = useState(
    initialCompany.platformFeeLabel || "PaDi UMKM"
  );
  const [platformFeeRatePct, setPlatformFeeRatePct] = useState(
    formatPercentFromRate(initialCompany.platformFeeRate)
  );
  const [clientLocationLabel, setClientLocationLabel] = useState(
    initialCompany.clientLocationLabel || "Plant"
  );
  const [defaultClientCategory, setDefaultClientCategory] = useState(
    initialCompany.defaultClientCategory || "SBI"
  );
  const [featureFlags, setFeatureFlags] = useState<CompanyFeatureFlags>(
    initialCompany.featureFlags
  );

  // Feedback & UI state
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Legal document modal/form
  const [showDocForm, setShowDocForm] = useState(false);
  const [docId, setDocId] = useState("");
  const [docType, setDocType] = useState("NIB");
  const [docNumber, setDocNumber] = useState("");
  const [issuedBy, setIssuedBy] = useState("");
  const [issuedDate, setIssuedDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [docFileUrl, setDocFileUrl] = useState("");
  const [docFileName, setDocFileName] = useState("");
  const [docNotes, setDocNotes] = useState("");
  const [docSubmitting, setDocSubmitting] = useState(false);

  // Delete Legal Doc confirmation
  const [deleteTarget, setDeleteTarget] = useState<LegalDocumentDTO | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  function syncFromCompanyDTO(next: CompanyProfileDTO) {
    setCompany(next);
    setName(next.name || "");
    setSubtitle(next.subtitle || "");
    setCity(next.city || "");
    setPeriodYear(String(next.periodYear || new Date().getFullYear()));
    setLogoUrl(next.logoUrl || "");
    setAddress(next.address || "");
    setPhone(next.phone || "");
    setEmail(next.email || "");
    setDirectorName(next.directorName || "");
    setDirectorTitle(next.directorTitle || "Direktur Utama");
    setNib(next.nib || "");
    setSiup(next.siup || "");
    setSbu(next.sbu || "");
    setIujk(next.iujk || "");
    setNpwp(next.npwp || "");
    setPkp(next.pkp || "");
    setKbli(next.kbli || "");
    setThemePalette(next.themePalette || "NAVY");
    if (next.customPrimaryColor) setCustomPrimaryColor(next.customPrimaryColor);
    if (next.customSidebarColor) setCustomSidebarColor(next.customSidebarColor);
    setVendorNumber(next.vendorNumber || "");
    setInvoiceNumberFormat(next.invoiceNumberFormat || DEFAULT_INVOICE_FORMAT);
    setLetterheadHeaderUrl(next.letterheadHeaderUrl || "");
    setLetterheadFooterUrl(next.letterheadFooterUrl || "");
    setStampUrl(next.stampUrl || "");
    setDirectorSignatureUrl(next.directorSignatureUrl || "");
    setSjSignatureUrl(next.sjSignatureUrl || "");
    setSjSignerName(next.sjSignerName || "");
    setBankName(next.bankName || "");
    setBankAccountNumber(next.bankAccountNumber || "");
    setBankAccountHolder(next.bankAccountHolder || "");
    setPlatformFeeEnabled(next.platformFeeEnabled);
    setPlatformFeeLabel(next.platformFeeLabel || "PaDi UMKM");
    setPlatformFeeRatePct(formatPercentFromRate(next.platformFeeRate));
    setClientLocationLabel(next.clientLocationLabel || "Plant");
    setDefaultClientCategory(next.defaultClientCategory || "SBI");
    setFeatureFlags(next.featureFlags);
  }

  async function handleImageAssetUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    const { dataUrl } = await readFileAsDataUrl(file);
    if (!isSafeAssetUrl(dataUrl, { allowPdfDataUri: false })) {
      setBanner({
        type: "error",
        text: "Format gambar tidak didukung. Gunakan file PNG, JPG, WEBP, atau GIF.",
      });
      return;
    }
    setter(dataUrl);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!canUpdate) return;
    setBanner(null);

    const parsedPct = Number(platformFeeRatePct.replace(",", ".").trim());
    if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setBanner({
        type: "error",
        text: "Tarif Platform Fee harus berupa persentase antara 0% sampai 100%.",
      });
      return;
    }

    if (themePalette === "CUSTOM") {
      if (
        !isValidHexColor(customPrimaryColor) ||
        !isValidHexColor(customSidebarColor)
      ) {
        setBanner({
          type: "error",
// nini-ignore: swatch preview pemilih warna tema perusahaan
          text: "Warna primer dan sidebar kustom harus berupa kode hex yang valid (contoh: #2563eb).",
        });
        return;
      }
    }

    const parsedYear = Number.parseInt(periodYear, 10);
    if (!Number.isFinite(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
      setBanner({
        type: "error",
        text: "Tahun buku harus di antara 2000 dan 2100.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/company", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          subtitle: subtitle.trim(),
          city: city.trim(),
          periodYear: parsedYear,
          logoUrl: logoUrl.trim(),
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
          directorName: directorName.trim(),
          directorTitle: directorTitle.trim(),
          nib: nib.trim(),
          siup: siup.trim(),
          sbu: sbu.trim(),
          iujk: iujk.trim(),
          npwp: npwp.trim(),
          pkp: pkp.trim(),
          kbli: kbli.trim(),
          themePalette,
          customPrimaryColor:
            themePalette === "CUSTOM" ? customPrimaryColor.trim() : null,
          customSidebarColor:
            themePalette === "CUSTOM" ? customSidebarColor.trim() : null,
          vendorNumber: vendorNumber.trim(),
          invoiceNumberFormat: invoiceNumberFormat.trim(),
          letterheadHeaderUrl: letterheadHeaderUrl.trim(),
          letterheadFooterUrl: letterheadFooterUrl.trim(),
          stampUrl: stampUrl.trim(),
          directorSignatureUrl: directorSignatureUrl.trim(),
          sjSignatureUrl: sjSignatureUrl.trim(),
          sjSignerName: sjSignerName.trim(),
          bankName: bankName.trim(),
          bankAccountNumber: bankAccountNumber.trim(),
          bankAccountHolder: bankAccountHolder.trim(),
          platformFeeEnabled,
          platformFeeLabel: platformFeeLabel.trim() || "PaDi UMKM",
          platformFeeRate: Number((parsedPct / 100).toFixed(6)),
          clientLocationLabel: clientLocationLabel.trim() || "Plant",
          defaultClientCategory: defaultClientCategory.trim() || "SBI",
          featureFlags,
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        company?: CompanyProfileDTO;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.company) {
        setBanner({
          type: "error",
          text: json.error || "Gagal menyimpan profil & konfigurasi PT.",
        });
        return;
      }

      syncFromCompanyDTO(json.company);
      setBanner({
        type: "success",
        text: "Profil, legalitas, dan konfigurasi SaaS PT berhasil disimpan.",
      });
      router.refresh();
    } catch {
      setBanner({
        type: "error",
        text: "Terjadi gangguan jaringan saat menyimpan konfigurasi PT.",
      });
    } finally {
      setSaving(false);
    }
  }

  function openNewDocForm() {
    setDocId("");
    setDocType("NIB");
    setDocNumber("");
    setIssuedBy("");
    setIssuedDate("");
    setExpiryDate("");
    setDocFileUrl("");
    setDocFileName("");
    setDocNotes("");
    setShowDocForm(true);
  }

  function openEditDocForm(doc: LegalDocumentDTO) {
    setDocId(doc.id);
    setDocType(doc.docType);
    setDocNumber(doc.docNumber);
    setIssuedBy(doc.issuedBy || "");
    setIssuedDate(doc.issuedDate || "");
    setExpiryDate(doc.expiryDate || "");
    setDocFileUrl(doc.fileUrl || "");
    setDocFileName(doc.fileName || "");
    setDocNotes(doc.notes || "");
    setShowDocForm(true);
  }

  async function handleSaveDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!canUpdate || !docNumber.trim()) return;
    setBanner(null);
    setDocSubmitting(true);

    try {
      const res = await fetch("/api/company", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "UPSERT_LEGAL_DOC",
          document: {
            id: docId || undefined,
            docType,
            docNumber: docNumber.trim(),
            issuedBy: issuedBy.trim(),
            issuedDate: issuedDate.trim(),
            expiryDate: expiryDate.trim(),
            fileUrl: docFileUrl,
            fileName: docFileName,
            notes: docNotes.trim(),
          },
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        company?: CompanyProfileDTO;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.company) {
        setBanner({
          type: "error",
          text: json.error || "Gagal menyimpan dokumen legalitas.",
        });
        return;
      }

      setCompany(json.company);
      setShowDocForm(false);
      setDocId("");
      setDocNumber("");
      setIssuedBy("");
      setIssuedDate("");
      setExpiryDate("");
      setDocFileUrl("");
      setDocFileName("");
      setDocNotes("");
      setBanner({
        type: "success",
        text: "Dokumen legalitas PT berhasil disimpan.",
      });
    } catch {
      setBanner({
        type: "error",
        text: "Terjadi gangguan jaringan saat menyimpan dokumen legalitas.",
      });
    } finally {
      setDocSubmitting(false);
    }
  }

  async function handleConfirmDeleteDoc() {
    if (!canUpdate || !deleteTarget) return;
    setDeletingDoc(true);
    setBanner(null);

    try {
      const res = await fetch("/api/company", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "DELETE_LEGAL_DOC",
          docId: deleteTarget.id,
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        company?: CompanyProfileDTO;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.company) {
        setBanner({
          type: "error",
          text: json.error || "Gagal menghapus dokumen legalitas.",
        });
        return;
      }

      setCompany(json.company);
      setDeleteTarget(null);
      setBanner({
        type: "success",
        text: "Dokumen legalitas PT berhasil dihapus.",
      });
    } catch {
      setBanner({
        type: "error",
        text: "Terjadi gangguan jaringan saat menghapus dokumen legalitas.",
      });
    } finally {
      setDeletingDoc(false);
    }
  }

  const docs: LegalDocumentDTO[] = company.legalDocuments || [];
  const shortName = deriveCompanyShortName(name || company.name);
  const previewTheme = resolveCompanyTheme({
    themePalette,
    customPrimaryColor,
    customSidebarColor,
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-ink">
            Profil, Legalitas &amp; Konfigurasi PT
          </h1>
          <InfoTip text="Data, logo, skema warna, dan konfigurasi SaaS PT di sini otomatis digunakan pada Header Portal, Faktur/Kwitansi, kalkulasi Platform Fee, dan label modul." />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              company.gdriveConfigured
                ? "bg-success-soft text-success border-success/30"
                : "bg-soft text-ink-muted border-line"
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
            <span>
              GDrive Backup:{" "}
              {company.gdriveConfigured ? "Terhubung" : "Belum Dikonfigurasi"}
            </span>
          </span>
        </div>
      </div>

      {!canUpdate && (
        <div className="p-3.5 rounded-xl bg-warning-soft border border-warning/30 text-warning text-xs flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-warning shrink-0" />
          <span>
            Mode Lihat Saja: Anda memiliki akses membaca profil perusahaan,
            tetapi memerlukan izin{" "}
            <code className="font-mono font-bold">company.update</code> untuk
            menyimpan perubahan.
          </span>
        </div>
      )}

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2.5 ${
            banner.type === "success"
              ? "bg-success-soft border-success/30 text-success"
              : "bg-danger-soft border-danger/30 text-danger"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-danger shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Main Profile & Config Form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-surface border border-line rounded-2xl p-4 sm:p-6 shadow-xs space-y-6"
      >
        {/* Logo & Identitas Utama */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-5 border-b border-line">
          <div className="w-20 h-20 rounded-2xl border border-line bg-canvas flex items-center justify-center overflow-hidden shrink-0">
            {logoUrl && isSafeAssetUrl(logoUrl, { allowPdfDataUri: false }) ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={logoUrl}
                alt="Logo PT"
                className="w-full h-full object-contain p-1.5"
              />
            ) : (
              <Building2 className="w-9 h-9 text-accent-strong" />
            )}
          </div>

          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="text-sm font-bold text-ink truncate">
              {name || "Nama PT Belum Diisi"}
            </div>
            <div className="text-xs text-ink-muted truncate">
              {subtitle || "Bidang usaha / sub-judul portal"}
            </div>
            {canUpdate && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="px-3 py-1.5 rounded-lg bg-accent-soft hover:bg-info-soft text-accent-strong font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Ganti Logo PT</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageAssetUpload(e, setLogoUrl)}
                    className="hidden"
                  />
                </label>
                {logoUrl && (
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => setLogoUrl("")}
                    className="px-2.5 py-1.5 rounded-lg text-xs text-danger hover:bg-danger-soft font-semibold cursor-pointer transition"
                  >
                    Hapus Logo
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 1. Identitas Umum & Penandatangan Laporan */}
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-subtle mb-3">
            1. Identitas Umum &amp; Penandatangan Laporan
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            <div className="min-w-0">
              <label className="block font-bold text-ink-muted mb-1">
                Nama Resmi PT
              </label>
              <Input unstyled
                type="text"
                required
                disabled={!canUpdate}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-bold disabled:bg-canvas"
              />
            </div>

            <div className="lg:col-span-2 min-w-0">
              <label className="block font-bold text-ink-muted mb-1">
                Bidang Usaha / Sub-Judul
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg disabled:bg-canvas"
              />
            </div>

            <div className="sm:col-span-2 min-w-0">
              <label className="block font-bold text-ink-muted mb-1">
                Alamat Kantor / Workshop
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg disabled:bg-canvas"
              />
            </div>

            <div className="min-w-0">
              <label className="block font-bold text-ink-muted mb-1">
                Kota &amp; Tahun Buku
              </label>
              <div className="grid grid-cols-2 gap-2">
                <Input unstyled
                  type="text"
                  disabled={!canUpdate}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Contoh: Cilacap"
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg disabled:bg-canvas"
                />
                <Input unstyled
                  type="number"
                  disabled={!canUpdate}
                  value={periodYear}
                  onChange={(e) => setPeriodYear(e.target.value)}
                  className="w-full min-w-0 px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-mono disabled:bg-canvas"
                />
              </div>
            </div>

            <div className="min-w-0">
              <label className="block font-bold text-ink-muted mb-1">
                Nama Direktur / Penandatangan
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={directorName}
                onChange={(e) => setDirectorName(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-semibold disabled:bg-canvas"
              />
            </div>

            <div className="min-w-0">
              <label className="block font-bold text-ink-muted mb-1">
                Jabatan Penandatangan
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={directorTitle}
                onChange={(e) => setDirectorTitle(e.target.value)}
                placeholder="Direktur Utama"
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg disabled:bg-canvas"
              />
            </div>

            <div className="min-w-0">
              <label className="block font-bold text-ink-muted mb-1">
                Email Resmi
              </label>
              <Input unstyled
                type="email"
                disabled={!canUpdate}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="finance@perusahaan.co.id"
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg disabled:bg-canvas"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 min-w-0">
              <label className="block font-bold text-ink-muted mb-1">
                Telepon / WhatsApp Resmi
              </label>
              <PhoneInput
                disabled={!canUpdate}
                value={phone}
                onChange={(val) => setPhone(val)}
              />
            </div>
          </div>
        </div>

        {/* 2. Data Legalitas Perusahaan */}
        <div className="pt-4 border-t border-line">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-subtle mb-3">
            2. Data Legalitas Perusahaan (NIB, SIUP, SBU, IUJK, NPWP, PKP, KBLI)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                NIB (Nomor Induk Berusaha)
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={nib}
                onChange={(e) => setNib(e.target.value)}
                placeholder="9120..."
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-mono font-bold disabled:bg-canvas"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                SIUP / Izin Usaha
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={siup}
                onChange={(e) => setSiup(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-mono disabled:bg-canvas"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                SBU Konstruksi
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={sbu}
                onChange={(e) => setSbu(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-mono disabled:bg-canvas"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                IUJK Konstruksi
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={iujk}
                onChange={(e) => setIujk(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-mono disabled:bg-canvas"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                NPWP Perusahaan
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={npwp}
                onChange={(e) => setNpwp(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-mono font-bold disabled:bg-canvas"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                No. Pengukuhan PKP
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={pkp}
                onChange={(e) => setPkp(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-mono disabled:bg-canvas"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-ink-muted mb-1">
                Kode KBLI
              </label>
              <Input unstyled
                type="text"
                disabled={!canUpdate}
                value={kbli}
                onChange={(e) => setKbli(e.target.value)}
                placeholder="Contoh: 41011, 46599"
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg disabled:bg-canvas"
              />
            </div>
          </div>
        </div>

        {/* 3. Identitas Visual & Skema Warna ERP */}
        <div className="pt-4 border-t border-line space-y-4">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-accent-strong" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              3. Identitas Visual &amp; Skema Warna ERP
            </h3>
            <InfoTip text="Sesuaikan warna navigasi dan tombol aplikasi dengan identitas korporat PT Anda. Perubahan warna langsung aktif di seluruh menu setelah disimpan." />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(
              Object.keys(THEME_PRESETS) as Exclude<ThemePaletteId, "CUSTOM">[]
            ).map((key) => {
              const preset = THEME_PRESETS[key];
              const isSelected = themePalette === key;
              return (
                <Button variant="unstyled"
                  key={key}
                  type="button"
                  disabled={!canUpdate}
                  onClick={() => setThemePalette(key)}
                  className={`text-left p-3.5 rounded-xl border-2 transition flex flex-col justify-between gap-3 ${
                    canUpdate ? "cursor-pointer" : "cursor-default"
                  } ${
                    isSelected
                      ? "border-info bg-accent-soft/40 shadow-xs"
                      : "border-line bg-surface hover:border-line-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-xs text-ink">
                      {preset.name}
                    </div>
                    {isSelected && (
                      <span className="w-5 h-5 rounded-full bg-accent-strong text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-ink-muted line-clamp-2">
                    {preset.description}
                  </div>
                  <div className="flex items-center gap-3 pt-1 border-t border-line">
                    <div className="flex items-center gap-1.5 text-[10px] text-ink-muted">
                      <span
                        className="w-4 h-4 rounded-full border border-line-strong/10 shrink-0"
                        style={{ backgroundColor: preset.sidebar }}
                      />
                      <span>Sidebar</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-ink-muted">
                      <span
                        className="w-4 h-4 rounded-full border border-line-strong/10 shrink-0"
                        style={{ backgroundColor: preset.primary }}
                      />
                      <span>Tombol</span>
                    </div>
                  </div>
                </Button>
              );
            })}

            <Button variant="unstyled"
              type="button"
              disabled={!canUpdate}
              onClick={() => setThemePalette("CUSTOM")}
              className={`text-left p-3.5 rounded-xl border-2 transition flex flex-col justify-between gap-3 ${
                canUpdate ? "cursor-pointer" : "cursor-default"
              } ${
                themePalette === "CUSTOM"
                  ? "border-info bg-accent-soft/40 shadow-xs"
                  : "border-line bg-surface hover:border-line-strong"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-ink">
                  Kustom Hex Warna
                </div>
                {themePalette === "CUSTOM" && (
                  <span className="w-5 h-5 rounded-full bg-accent-strong text-white flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                )}
              </div>
              <div className="text-[11px] text-ink-muted">
                Tentukan kode warna heksadesimal primer dan sidebar sendiri sesuai
                identitas PT.
              </div>
              <div className="flex items-center gap-3 pt-1 border-t border-line">
                <div className="flex items-center gap-1.5 text-[10px] text-ink-muted">
                  <span
                    className="w-4 h-4 rounded-full border border-line-strong/10 shrink-0"
                    style={{
                      backgroundColor: isValidHexColor(customSidebarColor)
                        ? customSidebarColor
// nini-ignore: swatch preview pemilih warna tema perusahaan
                        : "#10243a",
                    }}
                  />
                  <span>Sidebar</span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-ink-muted">
                  <span
                    className="w-4 h-4 rounded-full border border-line-strong/10 shrink-0"
                    style={{
                      backgroundColor: isValidHexColor(customPrimaryColor)
                        ? customPrimaryColor
// nini-ignore: swatch preview pemilih warna tema perusahaan
                        : "#2563eb",
                    }}
                  />
                  <span>Tombol</span>
                </div>
              </div>
            </Button>
          </div>

          {themePalette === "CUSTOM" && (
            <div className="p-4 rounded-xl bg-canvas border border-line grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-bold text-xs text-ink-muted mb-1.5">
                  Warna Primer / Tombol Aksi
                </label>
                <div className="flex items-center gap-2">
                  <Input unstyled
                    type="color"
                    disabled={!canUpdate}
                    value={
                      isValidHexColor(customPrimaryColor)
                        ? customPrimaryColor
// nini-ignore: swatch preview pemilih warna tema perusahaan
                        : "#2563eb"
                    }
                    onChange={(e) => setCustomPrimaryColor(e.target.value)}
                    className="w-9 h-9 p-0.5 rounded-lg border border-line-strong cursor-pointer bg-surface"
                  />
                  <Input unstyled
                    type="text"
                    disabled={!canUpdate}
                    value={customPrimaryColor}
                    onChange={(e) => setCustomPrimaryColor(e.target.value)}
// nini-ignore: swatch preview pemilih warna tema perusahaan
                    placeholder="#2563eb"
                    className="w-full px-3 py-2 text-xs font-mono border border-line-strong rounded-lg bg-surface"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-xs text-ink-muted mb-1.5">
                  Warna Latar Sidebar Desktop
                </label>
                <div className="flex items-center gap-2">
                  <Input unstyled
                    type="color"
                    disabled={!canUpdate}
                    value={
                      isValidHexColor(customSidebarColor)
                        ? customSidebarColor
// nini-ignore: swatch preview pemilih warna tema perusahaan
                        : "#10243a"
                    }
                    onChange={(e) => setCustomSidebarColor(e.target.value)}
                    className="w-9 h-9 p-0.5 rounded-lg border border-line-strong cursor-pointer bg-surface"
                  />
                  <Input unstyled
                    type="text"
                    disabled={!canUpdate}
                    value={customSidebarColor}
                    onChange={(e) => setCustomSidebarColor(e.target.value)}
// nini-ignore: swatch preview pemilih warna tema perusahaan
                    placeholder="#10243a"
                    className="w-full px-3 py-2 text-xs font-mono border border-line-strong rounded-lg bg-surface"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Live Visual Preview */}
          <div className="rounded-xl border border-line bg-canvas/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-bold text-ink">
                Pratinjau Langsung (Live Visual Preview)
              </div>
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-success-soft text-success text-[10px] font-extrabold">
                <ShieldCheck className="w-3.5 h-3.5 text-success" />
                <span>Kontras Teks Terjamin (WCAG 2.1)</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div
                className="p-3.5 rounded-xl flex flex-col justify-between gap-3 shadow-xs"
                style={{ backgroundColor: previewTheme.sidebar }}
              >
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-white/55">
                  Sidebar Menu
                </div>
                <div
                  className="px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-between"
                  style={{
                    backgroundColor: previewTheme.sidebarActive,
                    color: previewTheme.sidebarText,
                  }}
                >
                  <span>Dashboard Proyek</span>
                  <span className="px-1.5 py-0.5 text-[9px] font-black rounded-full bg-danger text-white">
                    12 PO
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface border border-line flex flex-col justify-between gap-3 shadow-xs">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-ink-subtle">
                  Tombol Utama (Action)
                </div>
                <Button variant="unstyled"
                  type="button"
                  tabIndex={-1}
                  className="w-full py-2 px-3 rounded-lg text-xs font-bold shadow-xs cursor-default"
                  style={{
                    backgroundColor: previewTheme.primary,
                    color: previewTheme.primaryText,
                  }}
                >
                  + Buat Pengajuan Baru
                </Button>
              </div>

              <div className="p-3.5 rounded-xl bg-surface border border-line flex flex-col justify-between gap-3 shadow-xs">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-ink-subtle">
                  Indikator Status (Badge)
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className="px-2.5 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                    style={{
                      backgroundColor: previewTheme.badgeBg,
                      color: previewTheme.badgeText,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: previewTheme.badgeText }}
                    />
                    <span>Aktif &amp; Berjalan</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Kop Surat, Footer, Bank & Format Dokumen Tagihan */}
        <div className="pt-4 border-t border-line space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent-strong" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              4. Kop Surat, Footer, Bank &amp; Format Dokumen Tagihan
            </h3>
            <InfoTip text="Digunakan pada Generator Dokumen (Faktur, Kwitansi, BAST, Surat Jalan, dan Quotation)." />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Vendor Number, Invoice Format & Bank */}
            <div className="space-y-3 p-4 rounded-xl bg-canvas border border-line">
              <div>
                <label className="block font-bold text-xs text-ink-muted mb-1">
                  Nomor Vendor Klien Default
                </label>
                <Input unstyled
                  type="text"
                  disabled={!canUpdate}
                  value={vendorNumber}
                  onChange={(e) => setVendorNumber(e.target.value)}
                  placeholder="Contoh: 5110187"
                  className="w-full px-3 py-2 text-xs font-mono border border-line-strong rounded-lg bg-surface"
                />
                <p className="text-[10px] text-ink-subtle mt-1">
                  Dicantumkan pada sudut kanan atas dokumen Kwitansi resmi (No.
                  Vendor).
                </p>
              </div>

              <div>
                <label className="block font-bold text-xs text-ink-muted mb-1">
                  Format Nomor Faktur &amp; Kwitansi
                </label>
                <Input unstyled
                  type="text"
                  disabled={!canUpdate}
                  value={invoiceNumberFormat}
                  onChange={(e) => setInvoiceNumberFormat(e.target.value)}
                  placeholder={DEFAULT_INVOICE_FORMAT}
                  className="w-full px-3 py-2 text-xs font-mono font-bold border border-line-strong rounded-lg bg-surface"
                />

                {canUpdate && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="text-[10px] text-ink-subtle font-semibold mr-1">
                      Sisipkan Tag:
                    </span>
                    {[
                      { tag: "{SEQ}", desc: "No Urut (101)" },
                      { tag: "{SEQ3}", desc: "No Urut 3 Digit (001)" },
                      { tag: "{PT}", desc: "Singkatan PT" },
                      { tag: "{CLIENT}", desc: "Kode Klien" },
                      { tag: "{ROMAN_MONTH}", desc: "Bulan Romawi" },
                      { tag: "{MONTH}", desc: "Bulan 2 Digit" },
                      { tag: "{YEAR}", desc: "Tahun" },
                    ].map((item) => (
                      <Button variant="unstyled"
                        key={item.tag}
                        type="button"
                        onClick={() => {
                          if (!invoiceNumberFormat.includes(item.tag)) {
                            setInvoiceNumberFormat((prev) =>
                              prev ? `${prev}/${item.tag}` : item.tag
                            );
                          }
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-surface border border-line-strong hover:bg-accent-soft hover:border-info/30 hover:text-accent-strong text-ink-muted cursor-pointer transition shadow-2xs"
                        title={item.desc}
                      >
                        {item.tag}
                      </Button>
                    ))}
                    <Button variant="unstyled"
                      type="button"
                      onClick={() =>
                        setInvoiceNumberFormat(DEFAULT_INVOICE_FORMAT)
                      }
                      className="px-2 py-0.5 rounded text-[10px] font-semibold text-ink-muted hover:text-ink cursor-pointer transition flex items-center gap-1 ml-auto"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset
                    </Button>
                  </div>
                )}

                <div className="mt-3 p-2.5 rounded-lg bg-accent-soft/70 border border-accent/30 flex items-center justify-between text-xs">
                  <span className="text-ink-muted font-semibold text-[11px]">
                    Contoh Hasil Nomor:
                  </span>
                  <span className="font-mono font-black text-info tracking-wide">
                    {formatInvoicePreview(
                      invoiceNumberFormat,
                      shortName,
                      defaultClientCategory || "SBI"
                    )}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-line/80 space-y-2">
                <label className="block font-bold text-xs text-ink">
                  Rekening Bank Tujuan Pembayaran (Transfer)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                      Nama Bank
                    </label>
                    <Input unstyled
                      type="text"
                      disabled={!canUpdate}
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="Contoh: Bank Mandiri"
                      className="w-full px-2.5 py-1.5 text-xs border border-line-strong rounded-lg bg-surface"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                      Nomor Rekening
                    </label>
                    <Input unstyled
                      type="text"
                      disabled={!canUpdate}
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder="Contoh: 139-00-1234567-8"
                      className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold border border-line-strong rounded-lg bg-surface"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                    Atas Nama Rekening
                  </label>
                  <Input unstyled
                    type="text"
                    disabled={!canUpdate}
                    value={bankAccountHolder}
                    onChange={(e) => setBankAccountHolder(e.target.value)}
                    placeholder="Contoh: PT DEMO NINIWORKS"
                    className="w-full px-2.5 py-1.5 text-xs border border-line-strong rounded-lg bg-surface"
                  />
                </div>
              </div>
            </div>

            {/* Banner Kop, Footer & SJ Signer */}
            <div className="space-y-3 p-4 rounded-xl bg-canvas border border-line">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-bold text-xs text-ink-muted">
                    Banner Kop Surat (Header Dokumen)
                  </label>
                  {canUpdate && (
                    <label className="text-[11px] font-bold text-accent-strong hover:text-info cursor-pointer flex items-center gap-1">
                      <Upload className="w-3 h-3" /> Ganti Gambar
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          handleImageAssetUpload(e, setLetterheadHeaderUrl)
                        }
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                <div className="w-full h-16 rounded-lg border border-line-strong bg-surface overflow-hidden flex items-center justify-center p-1">
                  {letterheadHeaderUrl &&
                  isSafeAssetUrl(letterheadHeaderUrl, {
                    allowPdfDataUri: false,
                  }) ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={letterheadHeaderUrl}
                      alt="Kop Surat"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-ink-subtle">
                      Belum ada Kop Surat
                    </span>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-bold text-xs text-ink-muted">
                    Banner Footer Surat (Bawah Dokumen)
                  </label>
                  {canUpdate && (
                    <label className="text-[11px] font-bold text-accent-strong hover:text-info cursor-pointer flex items-center gap-1">
                      <Upload className="w-3 h-3" /> Ganti Gambar
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          handleImageAssetUpload(e, setLetterheadFooterUrl)
                        }
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                <div className="w-full h-10 rounded-lg border border-line-strong bg-surface overflow-hidden flex items-center justify-center p-1">
                  {letterheadFooterUrl &&
                  isSafeAssetUrl(letterheadFooterUrl, {
                    allowPdfDataUri: false,
                  }) ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={letterheadFooterUrl}
                      alt="Footer Surat"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-ink-subtle">
                      Belum ada Footer Surat
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-ink-muted mb-0.5">
                  Penandatangan Default Surat Jalan (Hormat Kami)
                </label>
                <Input unstyled
                  type="text"
                  disabled={!canUpdate}
                  value={sjSignerName}
                  onChange={(e) => setSjSignerName(e.target.value)}
                  placeholder="Contoh: PENANDATANGAN"
                  className="w-full px-2.5 py-1.5 text-xs font-bold border border-line-strong rounded-lg bg-surface uppercase"
                />
              </div>
            </div>
          </div>

          {/* Cap & TTD Default */}
          <div className="p-4 rounded-xl bg-canvas border border-line space-y-3">
            <div className="font-bold text-xs text-ink">
              Cap / Stempel &amp; Tanda Tangan Default Dokumen (BAST, Surat Jalan,
              Faktur, Kwitansi &amp; Penawaran)
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                {
                  label: "Cap / Stempel Resmi PT",
                  url: stampUrl,
                  setter: setStampUrl,
                  defaultUrl: "/templates/demo-stamp.svg",
                  alt: "Cap Perusahaan",
                },
                {
                  label: "TTD Direktur / BAST & Invoice",
                  url: directorSignatureUrl,
                  setter: setDirectorSignatureUrl,
                  defaultUrl: "/templates/demo-ttd.svg",
                  alt: "TTD Direktur",
                },
                {
                  label: "TTD Logistik / Surat Jalan",
                  url: sjSignatureUrl,
                  setter: setSjSignatureUrl,
                  defaultUrl: "/templates/demo-ttd.svg",
                  alt: "TTD Surat Jalan",
                },
              ].map((asset) => (
                <div
                  key={asset.label}
                  className="p-3 rounded-xl border border-line bg-surface space-y-2"
                >
                  <div className="text-[11px] font-bold text-ink-muted leading-tight">
                    {asset.label}
                  </div>
                  <div className="h-16 rounded-lg border border-dashed border-line-strong bg-canvas flex items-center justify-center p-1.5 overflow-hidden">
                    {asset.url &&
                    isSafeAssetUrl(asset.url, { allowPdfDataUri: false }) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={asset.url}
                        alt={asset.alt}
                        className="h-full w-auto max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-ink-subtle">Kosong</span>
                    )}
                  </div>
                  {canUpdate && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label className="text-[11px] font-bold text-accent-strong hover:text-info cursor-pointer flex items-center gap-1">
                        <Upload className="w-3 h-3" />
                        <span>Unggah</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) =>
                            handleImageAssetUpload(e, asset.setter)
                          }
                          className="hidden"
                        />
                      </label>
                      <div className="flex items-center gap-2">
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => asset.setter(asset.defaultUrl)}
                          className="text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                          title="Kembalikan ke path template bawaan"
                        >
                          Default
                        </Button>
                        {asset.url && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => asset.setter("")}
                            className="text-[11px] font-semibold text-danger hover:text-danger cursor-pointer"
                            title="Hapus gambar"
                          >
                            Hapus
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 5. Konfigurasi Tenant / SaaS */}
        <div className="pt-4 border-t border-line space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-accent-strong" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              5. Konfigurasi Tenant / SaaS (Per-PT)
            </h3>
            <InfoTip text="Pengaturan perilaku bisnis per perusahaan: tarif Platform Fee, terminologi lokasi klien, kategori default, dan aktivasi fitur modul." />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            {/* Platform Fee & Terminologi Klien */}
            <div className="p-4 rounded-xl bg-canvas border border-line space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-bold text-ink">
                    Potongan Platform Fee (Marketplace / Portal)
                  </div>
                  <p className="text-[11px] text-ink-muted mt-0.5">
                    Aktifkan jika penagihan klien dikenakan biaya layanan platform
                    secara otomatis (contoh: PaDi UMKM 1,5%).
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    disabled={!canUpdate}
                    checked={platformFeeEnabled}
                    onChange={(e) => setPlatformFeeEnabled(e.target.checked)}
                    className="w-4 h-4 rounded border-line-strong text-accent-strong cursor-pointer"
                  />
                  <span className="font-bold text-ink-muted">
                    {platformFeeEnabled ? "Aktif" : "Nonaktif"}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-ink-muted mb-1">
                    Label Platform Fee
                  </label>
                  <Input unstyled
                    type="text"
                    disabled={!canUpdate}
                    value={platformFeeLabel}
                    onChange={(e) => setPlatformFeeLabel(e.target.value)}
                    placeholder="Contoh: PaDi UMKM"
                    className="w-full px-3 py-2 text-xs border border-line-strong rounded-lg bg-surface disabled:bg-soft"
                  />
                </div>
                <div>
                  <label className="block font-bold text-ink-muted mb-1">
                    Tarif Platform Fee (%)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      // nini-ignore: input persen desimal tarif platform fee
                      inputMode="decimal"
                      disabled={!canUpdate || !platformFeeEnabled}
                      value={platformFeeRatePct}
                      onChange={(e) => setPlatformFeeRatePct(e.target.value)}
                      placeholder="1.5"
                      className="w-full px-3 py-2 pr-8 text-xs font-mono font-bold border border-line-strong rounded-lg bg-surface disabled:bg-soft"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle font-bold">
                      %
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line/80">
                <div>
                  <label className="block font-bold text-ink-muted mb-1">
                    Label Lokasi Klien
                  </label>
                  <Input unstyled
                    type="text"
                    disabled={!canUpdate}
                    value={clientLocationLabel}
                    onChange={(e) => setClientLocationLabel(e.target.value)}
                    placeholder="Plant"
                    className="w-full px-3 py-2 text-xs border border-line-strong rounded-lg bg-surface disabled:bg-soft"
                  />
                  {canUpdate && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {["Plant", "Lokasi Proyek", "Site / Cabang"].map(
                        (preset) => (
                          <Button variant="unstyled"
                            key={preset}
                            type="button"
                            onClick={() => setClientLocationLabel(preset)}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition ${
                              clientLocationLabel === preset
                                ? "bg-accent-soft border-info/30 text-accent-strong"
                                : "bg-surface border-line text-ink-muted hover:border-line-strong"
                            }`}
                          >
                            {preset}
                          </Button>
                        )
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-ink-muted mb-1">
                    Kategori Klien Default
                  </label>
                  <Input unstyled
                    type="text"
                    disabled={!canUpdate}
                    value={defaultClientCategory}
                    onChange={(e) => setDefaultClientCategory(e.target.value)}
                    placeholder="SBI"
                    className="w-full px-3 py-2 text-xs font-mono font-bold uppercase border border-line-strong rounded-lg bg-surface disabled:bg-soft"
                  />
                  {canUpdate && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {["SBI", "UMUM"].map((cat) => (
                        <Button variant="unstyled"
                          key={cat}
                          type="button"
                          onClick={() => setDefaultClientCategory(cat)}
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer transition ${
                            defaultClientCategory === cat
                              ? "bg-accent-soft border-info/30 text-accent-strong"
                              : "bg-surface border-line text-ink-muted hover:border-line-strong"
                          }`}
                        >
                          {cat}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Feature Flags & Read-Only Legacy Cutoff */}
            <div className="p-4 rounded-xl bg-canvas border border-line space-y-3">
              <div className="font-bold text-ink">
                Feature Flags Modul Tenant
              </div>

              <div className="space-y-2">
                {[
                  {
                    key: "enableBastSbiTemplate" as const,
                    label: "Template BAST Khusus SBI",
                    desc: "Aktifkan template Berita Acara Serah Terima standar PT Solusi Bangun Indonesia.",
                  },
                  {
                    key: "enableGdriveBackup" as const,
                    label: "Cloud Backup Google Drive",
                    desc: "Izinkan fitur sinkronisasi dan backup database terenkripsi ke Google Drive.",
                  },
                  {
                    key: "enablePettyCash" as const,
                    label: "Modul Kas Kecil (Petty Cash)",
                    desc: "Aktifkan pencatatan mutasi pengeluaran dan jurnal Kas Kecil.",
                  },
                ].map((flag) => {
                  const checked = Boolean(featureFlags[flag.key]);
                  return (
                    <label
                      key={flag.key}
                      className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-surface border border-line cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-ink">
                          {flag.label}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {flag.desc}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        disabled={!canUpdate}
                        checked={checked}
                        onChange={(e) =>
                          setFeatureFlags((prev) => ({
                            ...prev,
                            [flag.key]: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 mt-0.5 rounded border-line-strong text-accent-strong shrink-0 cursor-pointer"
                      />
                    </label>
                  );
                })}
              </div>

              {/* Read-only Legacy Cutoff Date */}
              <div className="pt-2 border-t border-line/80 flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-ink-muted">
                    Batas Cutoff Data Legacy (Read-Only)
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    Penanda tanggal migrasi invoice/jurnal historis tenant.
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-surface border border-line font-mono font-bold text-ink shrink-0">
                  {company.legacyCutoffDate || "Tidak Disetel"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {canUpdate && (
          <div className="sticky-actions flex justify-end">
            <Button variant="unstyled"
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl font-bold text-xs cursor-pointer shadow-xs transition inline-flex items-center gap-2 disabled:opacity-60"
              style={{
// nini-ignore: swatch preview pemilih warna tema perusahaan
                backgroundColor: "var(--brand-primary, #2563eb)",
// nini-ignore: swatch preview pemilih warna tema perusahaan
                color: "var(--brand-primary-text, #ffffff)",
              }}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {saving
                  ? "Menyimpan..."
                  : "Simpan Profil, Legalitas & Konfigurasi PT"}
              </span>
            </Button>
          </div>
        )}
      </form>

      {/* Arsip Dokumen Legalitas & Lampiran File */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileBadge2 className="w-4 h-4 text-accent-strong" />
            <h3 className="text-sm font-bold text-ink">
              Dokumen &amp; File Izin Usaha ({docs.length})
            </h3>
          </div>
          {canUpdate && (
            <Button variant="unstyled"
              type="button"
              onClick={showDocForm ? () => setShowDocForm(false) : openNewDocForm}
              className="px-3 py-1.5 rounded-lg bg-ink hover:bg-ink text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showDocForm ? "Tutup Form" : "Tambah Dokumen"}</span>
            </Button>
          )}
        </div>

        {showDocForm && canUpdate && (
          <form
            onSubmit={handleSaveDoc}
            className="p-4 rounded-xl bg-canvas border border-line grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
          >
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Jenis Dokumen
              </label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg bg-surface font-semibold"
              >
                <option value="NIB">NIB</option>
                <option value="SIUP">SIUP</option>
                <option value="SBU / IUJK">SBU / IUJK</option>
                <option value="NPWP & SKT PKP">NPWP &amp; SKT PKP</option>
                <option value="Akta Perusahaan">Akta Perusahaan</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Nomor Dokumen
              </label>
              <Input unstyled
                type="text"
                required
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg font-mono bg-surface"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Instansi Penerbit
              </label>
              <Input unstyled
                type="text"
                value={issuedBy}
                onChange={(e) => setIssuedBy(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg bg-surface"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Tanggal Terbit
              </label>
              <Input unstyled
                type="text"
                value={issuedDate}
                onChange={(e) => setIssuedDate(e.target.value)}
                placeholder="2024-01-15"
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg bg-surface"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Masa Berlaku
              </label>
              <Input unstyled
                type="text"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                placeholder="2029-01-15 / Seumur Hidup"
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg bg-surface"
              />
            </div>
            <div>
              <label className="block font-bold text-ink-muted mb-1">
                Upload Scan / PDF (Opsional)
              </label>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const res = await readFileAsDataUrl(f);
                    if (!isSafeAssetUrl(res.dataUrl, { allowPdfDataUri: true })) {
                      setBanner({
                        type: "error",
                        text: "Format file dokumen tidak didukung. Gunakan gambar (PNG/JPG/WEBP/GIF) atau PDF.",
                      });
                      return;
                    }
                    setDocFileUrl(res.dataUrl);
                    setDocFileName(res.name);
                  }
                }}
                className="w-full text-xs"
              />
              {docFileName && (
                <div className="text-[10px] text-success mt-1 truncate">
                  File: {docFileName}
                </div>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-ink-muted mb-1">
                Catatan Tambahan
              </label>
              <Input unstyled
                type="text"
                value={docNotes}
                onChange={(e) => setDocNotes(e.target.value)}
                placeholder="Opsional"
                className="w-full px-3 py-2 text-base sm:text-xs border border-line-strong rounded-lg bg-surface"
              />
            </div>
            <div className="flex items-end justify-end gap-2">
              <Button variant="unstyled"
                type="button"
                onClick={() => setShowDocForm(false)}
                className="px-3 py-2 border border-line-strong rounded-lg text-ink-muted bg-surface cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                disabled={docSubmitting}
                className="px-4 py-2 bg-accent-strong hover:bg-accent-strong-hover text-white font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {docSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{docId ? "Update Dokumen" : "Simpan Dokumen"}</span>
              </Button>
            </div>
          </form>
        )}

        {docs.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-line text-center text-xs text-ink-muted">
            Belum ada arsip dokumen legalitas yang diunggah.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {docs.map((d) => (
              <div
                key={d.id}
                className="p-3.5 rounded-xl border border-line flex items-start justify-between gap-3 hover:border-info/30 transition"
              >
                <div className="space-y-0.5 text-xs min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-accent-soft text-accent-strong font-extrabold text-[10px]">
                      {d.docType}
                    </span>
                    <span className="font-mono font-bold text-ink break-all">
                      {d.docNumber}
                    </span>
                  </div>
                  {d.issuedBy && (
                    <div className="text-ink-muted text-[11px]">{d.issuedBy}</div>
                  )}
                  {(d.issuedDate || d.expiryDate) && (
                    <div className="text-[10px] text-ink-subtle">
                      {d.issuedDate ? `Terbit: ${d.issuedDate}` : ""}
                      {d.issuedDate && d.expiryDate ? " · " : ""}
                      {d.expiryDate ? `Berlaku: ${d.expiryDate}` : ""}
                    </div>
                  )}
                  {d.notes && (
                    <div className="text-[11px] text-ink-muted italic">
                      {d.notes}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {d.fileUrl &&
                    isSafeAssetUrl(d.fileUrl, { allowPdfDataUri: true }) && (
                      <a
                        href={d.fileUrl}
                        download={d.fileName || `${d.docType}.pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-1 rounded bg-success-soft text-success text-[10px] font-bold inline-flex items-center gap-1"
                      >
                        <span>Lihat</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  {canUpdate && (
                    <>
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => openEditDocForm(d)}
                        title="Edit dokumen"
                        className="p-1.5 text-ink-subtle hover:text-accent-strong cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => setDeleteTarget(d)}
                        title="Hapus dokumen"
                        className="p-1.5 text-ink-subtle hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Dokumen Legalitas?"
        message={
          deleteTarget
            ? `Apakah Anda yakin ingin menghapus dokumen ${deleteTarget.docType} (${deleteTarget.docNumber}) dari arsip perusahaan?`
            : ""
        }
        confirmLabel="Hapus Dokumen"
        cancelLabel="Batal"
        variant="danger"
        loading={deletingDoc}
        onConfirm={handleConfirmDeleteDoc}
        onCancel={() => {
          if (!deletingDoc) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
