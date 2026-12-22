"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import ConfirmModal from "@/components/ui/ConfirmModal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import ModalShell from "@/components/ui/ModalShell";
import PhoneInput from "@/components/ui/PhoneInput";
import { formatIDR } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { exportTableToXlsx } from "@/lib/export-excel";
import { formatPhoneNumber } from "@/lib/phone-utils";
import type { AccountDTO } from "@/services/accounting/coa-service";
import type {
  DebtCodeDTO,
  DebtCodeType,
} from "@/services/master/debt-code-service";
import type {
  MasterDataDTO,
  MasterKind,
} from "@/services/master/master-service";
import type { PicContactDTO } from "@/services/master/pic-service";

type TabKey = MasterKind | "PIC" | "DEBT_CODE";

interface MasterDataViewProps {
  initialMasterItems: MasterDataDTO[];
  initialPicContacts: PicContactDTO[];
  initialDebtCodes: DebtCodeDTO[];
  initialAccounts: AccountDTO[];
  clientLocationLabel: string;
  companyName: string;
}

interface MasterFormState {
  id?: string;
  kind: MasterKind;
  name: string;
  code: string;
  phone: string;
  address: string;
  bankName: string;
  accountNumber: string;
  trackingUrl: string;
  active: boolean;
}

interface PicFormState {
  id?: string;
  name: string;
  plant: string;
  company: string;
  role: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
}

interface DebtCodeFormState {
  isEditing: boolean;
  code: string;
  type: DebtCodeType;
  ownerName: string;
  openingBalance: number;
  accountCode: string;
  notes: string;
}

const inputCls =
  "w-full px-3 py-2 text-sm sm:text-xs border border-slate-300 rounded-xl bg-white text-ink focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-accent";
const labelCls = "block text-[11px] font-bold text-slate-700 mb-1";

function isSafeHttpOrRelativeUrl(raw?: string | null): boolean {
  if (!raw || !raw.trim()) return false;
  if (raw.trim().toLowerCase().startsWith("data:")) return false;
  return isSafeAssetUrl(raw);
}

export default function MasterDataView({
  initialMasterItems,
  initialPicContacts,
  initialDebtCodes,
  initialAccounts,
  clientLocationLabel,
  companyName,
}: MasterDataViewProps) {
  const router = useRouter();
  const { hasPermission, companyConfig } = useUser();

  const canCreate = hasPermission("master.create");
  const canUpdate = hasPermission("master.update");
  const canDelete = hasPermission("master.delete");

  const locationLabel =
    companyConfig.clientLocationLabel || clientLocationLabel || "Plant";

  const [masterItems, setMasterItems] =
    useState<MasterDataDTO[]>(initialMasterItems);
  const [picContacts, setPicContacts] =
    useState<PicContactDTO[]>(initialPicContacts);
  const [debtCodes, setDebtCodes] = useState<DebtCodeDTO[]>(initialDebtCodes);

  const [tab, setTab] = useState<TabKey>("SUPPLIER");
  const [search, setSearch] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [masterForm, setMasterForm] = useState<MasterFormState | null>(null);
  const [picForm, setPicForm] = useState<PicFormState | null>(null);
  const [debtForm, setDebtForm] = useState<DebtCodeFormState | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmTarget, setConfirmTarget] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const tabs = useMemo(
    () =>
      [
        { key: "SUPPLIER" as const, label: "Supplier" },
        { key: "CLIENT" as const, label: "Klien" },
        { key: "PLANT" as const, label: locationLabel },
        { key: "UNIT" as const, label: "Satuan" },
        { key: "BANK" as const, label: "Bank" },
        { key: "SHIPPING" as const, label: "Ekspedisi" },
        { key: "EXPENSE_CATEGORY" as const, label: "Kategori Biaya" },
        { key: "PIC" as const, label: "Kontak PIC" },
        { key: "DEBT_CODE" as const, label: "Kode Hutang & Piutang" },
      ] as const,
    [locationLabel]
  );

  const activeTabLabel =
    tabs.find((t) => t.key === tab)?.label ?? "Master Data";

  const activeBanks = useMemo(
    () =>
      masterItems
        .filter((m) => m.kind === "BANK" && m.active)
        .sort((a, b) => a.name.localeCompare(b.name, "id")),
    [masterItems]
  );

  const activePlants = useMemo(
    () =>
      masterItems
        .filter((m) => m.kind === "PLANT" && m.active)
        .sort((a, b) => a.name.localeCompare(b.name, "id")),
    [masterItems]
  );

  const postableAccounts = useMemo(
    () =>
      initialAccounts
        .filter((a) => !a.isHeader)
        .sort((a, b) => a.code.localeCompare(b.code)),
    [initialAccounts]
  );

  const accountNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of initialAccounts) {
      map.set(acc.code, acc.name);
    }
    return map;
  }, [initialAccounts]);

  const filteredMasterItems = useMemo(() => {
    if (tab === "PIC" || tab === "DEBT_CODE") return [];
    const q = search.trim().toLowerCase();
    return masterItems.filter((item) => {
      if (item.kind !== tab) return false;
      if (activeOnly && !item.active) return false;
      if (q) {
        const hay =
          `${item.name} ${item.code ?? ""} ${item.phone ?? ""} ${item.address ?? ""} ${item.bankName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [masterItems, tab, activeOnly, search]);

  const filteredPics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return picContacts.filter((pic) => {
      if (activeOnly && !pic.active) return false;
      if (q) {
        const hay =
          `${pic.name} ${pic.plant ?? ""} ${pic.company ?? ""} ${pic.role ?? ""} ${pic.phone ?? ""} ${pic.email ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [picContacts, activeOnly, search]);

  const filteredDebtCodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return debtCodes.filter((d) => {
      if (q) {
        const hay =
          `${d.code} ${d.type} ${d.ownerName} ${d.accountCode ?? ""} ${d.notes ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [debtCodes, search]);

  function openCreateModal() {
    setModalError(null);
    if (tab === "PIC") {
      setPicForm({
        name: "",
        plant: activePlants[0]?.name ?? "",
        company: companyName || "",
        role: "",
        phone: "",
        email: "",
        notes: "",
        active: true,
      });
      return;
    }
    if (tab === "DEBT_CODE") {
      setDebtForm({
        isEditing: false,
        code: "",
        type: "HUTANG",
        ownerName: "",
        openingBalance: 0,
        accountCode:
          postableAccounts.find((a) => a.code === "2100")?.code ??
          postableAccounts[0]?.code ??
          "",
        notes: "",
      });
      return;
    }
    setMasterForm({
      kind: tab,
      name: "",
      code: "",
      phone: "",
      address: "",
      bankName: "",
      accountNumber: "",
      trackingUrl: "",
      active: true,
    });
  }

  function openEditMaster(item: MasterDataDTO) {
    if (item.kind === "DOC_TYPE") return;
    setModalError(null);
    setMasterForm({
      id: item.id,
      kind: item.kind,
      name: item.name,
      code: item.code ?? "",
      phone: item.phone ?? "",
      address: item.address ?? "",
      bankName: item.bankName ?? "",
      accountNumber: item.accountNumber ?? "",
      trackingUrl: item.trackingUrl ?? "",
      active: item.active,
    });
  }

  function openEditPic(pic: PicContactDTO) {
    setModalError(null);
    setPicForm({
      id: pic.id,
      name: pic.name,
      plant: pic.plant ?? "",
      company: pic.company ?? "",
      role: pic.role ?? "",
      phone: pic.phone ?? "",
      email: pic.email ?? "",
      notes: pic.notes ?? "",
      active: pic.active,
    });
  }

  function openEditDebtCode(debt: DebtCodeDTO) {
    setModalError(null);
    setDebtForm({
      isEditing: true,
      code: debt.code,
      type: debt.type,
      ownerName: debt.ownerName,
      openingBalance: debt.openingBalance,
      accountCode: debt.accountCode ?? "",
      notes: debt.notes ?? "",
    });
  }

  async function handleSaveMaster(e: React.FormEvent) {
    e.preventDefault();
    if (!masterForm) return;
    setModalError(null);

    if (
      masterForm.trackingUrl.trim() &&
      !isSafeHttpOrRelativeUrl(masterForm.trackingUrl)
    ) {
      setModalError(
        "URL tracking tidak valid atau tidak aman. Gunakan protokol http:// atau https://."
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        kind: masterForm.kind,
        name: masterForm.name.trim(),
        code: masterForm.code.trim() || null,
        phone: masterForm.phone.trim() || null,
        address: masterForm.address.trim() || null,
        bankName: masterForm.bankName.trim() || null,
        accountNumber: masterForm.accountNumber.trim() || null,
        trackingUrl: masterForm.trackingUrl.trim() || null,
        active: masterForm.active,
      };

      const url = masterForm.id
        ? `/api/master/${encodeURIComponent(masterForm.id)}`
        : "/api/master";
      const method = masterForm.id ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        item?: MasterDataDTO;
      };
      if (!res.ok || !json.ok || !json.item) {
        setModalError(json.error || "Gagal menyimpan Master Data.");
        return;
      }

      const saved = json.item;
      setMasterItems((prev) => {
        const idx = prev.findIndex((x) => x.id === saved.id);
        if (idx >= 0) {
          return prev.map((x) => (x.id === saved.id ? saved : x));
        }
        return [...prev, saved].sort((a, b) =>
          a.name.localeCompare(b.name, "id")
        );
      });
      setMasterForm(null);
      setBanner({
        type: "success",
        text: `${saved.name} berhasil disimpan.`,
      });
      router.refresh();
    } catch {
      setModalError("Terjadi kesalahan jaringan saat menyimpan Master Data.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePic(e: React.FormEvent) {
    e.preventDefault();
    if (!picForm) return;
    setModalError(null);
    setSaving(true);
    try {
      const payload = {
        name: picForm.name.trim(),
        plant: picForm.plant.trim() || null,
        company: picForm.company.trim() || null,
        role: picForm.role.trim() || null,
        phone: picForm.phone.trim() || null,
        email: picForm.email.trim() || null,
        notes: picForm.notes.trim() || null,
        active: picForm.active,
      };

      const url = picForm.id
        ? `/api/pic-contacts/${encodeURIComponent(picForm.id)}`
        : "/api/pic-contacts";
      const method = picForm.id ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        contact?: PicContactDTO;
      };
      if (!res.ok || !json.ok || !json.contact) {
        setModalError(json.error || "Gagal menyimpan kontak PIC.");
        return;
      }

      const saved = json.contact;
      setPicContacts((prev) => {
        const idx = prev.findIndex((x) => x.id === saved.id);
        if (idx >= 0) {
          return prev.map((x) => (x.id === saved.id ? saved : x));
        }
        return [...prev, saved].sort((a, b) =>
          a.name.localeCompare(b.name, "id")
        );
      });
      setPicForm(null);
      setBanner({
        type: "success",
        text: `Kontak PIC ${saved.name} berhasil disimpan.`,
      });
      router.refresh();
    } catch {
      setModalError("Terjadi kesalahan jaringan saat menyimpan kontak PIC.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDebtCode(e: React.FormEvent) {
    e.preventDefault();
    if (!debtForm) return;
    setModalError(null);
    setSaving(true);
    try {
      const payload = debtForm.isEditing
        ? {
            type: debtForm.type,
            ownerName: debtForm.ownerName.trim(),
            openingBalance: debtForm.openingBalance,
            accountCode: debtForm.accountCode.trim() || null,
            notes: debtForm.notes.trim() || null,
          }
        : {
            code: debtForm.code.trim().toUpperCase(),
            type: debtForm.type,
            ownerName: debtForm.ownerName.trim(),
            openingBalance: debtForm.openingBalance,
            accountCode: debtForm.accountCode.trim() || null,
            notes: debtForm.notes.trim() || null,
          };

      const url = debtForm.isEditing
        ? `/api/debt-codes/${encodeURIComponent(debtForm.code)}`
        : "/api/debt-codes";
      const method = debtForm.isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        debtCode?: DebtCodeDTO;
      };
      if (!res.ok || !json.ok || !json.debtCode) {
        setModalError(json.error || "Gagal menyimpan kode hutang/piutang.");
        return;
      }

      const saved = json.debtCode;
      setDebtCodes((prev) => {
        const idx = prev.findIndex((x) => x.code === saved.code);
        if (idx >= 0) {
          return prev.map((x) => (x.code === saved.code ? saved : x));
        }
        return [...prev, saved].sort((a, b) => a.code.localeCompare(b.code));
      });
      setDebtForm(null);
      setBanner({
        type: "success",
        text: `Kode ${saved.code} berhasil disimpan.`,
      });
      router.refresh();
    } catch {
      setModalError(
        "Terjadi kesalahan jaringan saat menyimpan kode hutang/piutang."
      );
    } finally {
      setSaving(false);
    }
  }

  async function executeDeleteRequest(
    url: string,
    fallbackError: string,
    successMessage: string,
    onDeleted: () => void
  ) {
    setDeleting(true);
    try {
      const res = await fetch(url, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setBanner({
          type: "error",
          text: json.error || fallbackError,
        });
        return;
      }
      onDeleted();
      setBanner({
        type: "success",
        text: successMessage,
      });
      router.refresh();
    } catch {
      setBanner({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menghapus data.",
      });
    } finally {
      setDeleting(false);
      setConfirmTarget(null);
    }
  }

  function requestDeleteMaster(item: MasterDataDTO) {
    setConfirmTarget({
      title: `Hapus ${activeTabLabel}`,
      message: `Apakah Anda yakin ingin menghapus "${item.name}"?`,
      onConfirm: () =>
        executeDeleteRequest(
          `/api/master/${encodeURIComponent(item.id)}`,
          "Gagal menghapus Master Data.",
          `${item.name} berhasil dihapus.`,
          () => setMasterItems((prev) => prev.filter((x) => x.id !== item.id))
        ),
    });
  }

  function requestDeletePic(pic: PicContactDTO) {
    setConfirmTarget({
      title: "Hapus Kontak PIC",
      message: `Apakah Anda yakin ingin menghapus kontak PIC "${pic.name}"?`,
      onConfirm: () =>
        executeDeleteRequest(
          `/api/pic-contacts/${encodeURIComponent(pic.id)}`,
          "Gagal menghapus kontak PIC.",
          `Kontak PIC ${pic.name} berhasil dihapus.`,
          () => setPicContacts((prev) => prev.filter((x) => x.id !== pic.id))
        ),
    });
  }

  function requestDeleteDebtCode(debt: DebtCodeDTO) {
    setConfirmTarget({
      title: "Hapus Kode Hutang / Piutang",
      message: `Apakah Anda yakin ingin menghapus kode "${debt.code} - ${debt.ownerName}"?`,
      onConfirm: () =>
        executeDeleteRequest(
          `/api/debt-codes/${encodeURIComponent(debt.code)}`,
          "Gagal menghapus kode hutang/piutang.",
          `Kode ${debt.code} berhasil dihapus.`,
          () => setDebtCodes((prev) => prev.filter((x) => x.code !== debt.code))
        ),
    });
  }

  function handleExportCsv() {
    if (tab === "PIC") {
      void exportTableToXlsx(
        "master-pic-contacts.csv",
        ["Nama", locationLabel, "Perusahaan", "Jabatan", "Telepon", "Email", "Status"],
        filteredPics.map((p) => [
          p.name,
          p.plant ?? "",
          p.company ?? "",
          p.role ?? "",
          p.phone ? formatPhoneNumber(p.phone) : "",
          p.email ?? "",
          p.active ? "Aktif" : "Non-Aktif",
        ])
      );
      return;
    }
    if (tab === "DEBT_CODE") {
      void exportTableToXlsx(
        "master-kode-hutang-piutang.csv",
        ["Kode", "Jenis", "Nama Pihak", "Akun COA", "Saldo Awal", "Catatan"],
        filteredDebtCodes.map((d) => [
          d.code,
          d.type,
          d.ownerName,
          d.accountCode ?? "",
          String(d.openingBalance),
          d.notes ?? "",
        ])
      );
      return;
    }
    void exportTableToXlsx(
      `master-${tab.toLowerCase()}.csv`,
      ["Nama", "Kode", "Telepon", "Alamat", "Bank", "No Rekening", "Tracking URL", "Status"],
      filteredMasterItems.map((m) => [
        m.name,
        m.code ?? "",
        m.phone ? formatPhoneNumber(m.phone) : "",
        m.address ?? "",
        m.bankName ?? "",
        m.accountNumber ?? "",
        m.trackingUrl ?? "",
        m.active ? "Aktif" : "Non-Aktif",
      ])
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-ink">
              Master Data &amp; Referensi
            </h1>
            <p className="text-xs text-ink-muted">
              Kelola referensi supplier, klien, {locationLabel.toLowerCase()}, satuan, bank, ekspedisi, kontak PIC, dan kode hutang/piutang.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px] sm:flex-none">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
            <Input unstyled
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari data..."
              className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl w-full sm:w-56 bg-white text-ink focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {tab !== "DEBT_CODE" && (
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line bg-white text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(e) => setActiveOnly(e.target.checked)}
                className="rounded border-slate-300 text-accent-strong focus:ring-blue-500"
              />
              <span>Aktif Saja</span>
            </label>
          )}

          <Button variant="unstyled"
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-canvas text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </Button>

          {canCreate && (
            <Button variant="unstyled"
              type="button"
              onClick={openCreateModal}
              className="px-3.5 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah</span>
            </Button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-medium ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{banner.text}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const count =
            t.key === "PIC"
              ? picContacts.length
              : t.key === "DEBT_CODE"
                ? debtCodes.length
                : masterItems.filter((m) => m.kind === t.key).length;
          const isActive = tab === t.key;
          return (
            <Button variant="unstyled"
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer border transition ${
                isActive
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-ink-muted border-line hover:bg-canvas"
              }`}
            >
              {t.label}{" "}
              <span className={isActive ? "text-white/75" : "text-ink-subtle"}>
                {count}
              </span>
            </Button>
          );
        })}
      </div>

      {tab === "DEBT_CODE" ? (
        <div className="bg-white border border-line rounded-2xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-canvas border-b border-line text-[11px] text-ink-muted uppercase">
                <tr>
                  <th className="text-left px-4 py-3 font-bold">Kode</th>
                  <th className="text-left px-4 py-3 font-bold">Jenis</th>
                  <th className="text-left px-4 py-3 font-bold">Nama Pihak</th>
                  <th className="text-left px-4 py-3 font-bold">Akun COA</th>
                  <th className="text-right px-4 py-3 font-bold">Saldo Awal</th>
                  <th className="text-left px-4 py-3 font-bold">Catatan</th>
                  {(canUpdate || canDelete) && (
                    <th className="text-right px-4 py-3 font-bold">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDebtCodes.map((d) => (
                  <tr key={d.code} className="hover:bg-canvas/70">
                    <td className="px-4 py-3 font-mono font-bold text-ink">
                      {d.code}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          d.type === "HUTANG"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-emerald-50 text-emerald-800 border-emerald-200"
                        }`}
                      >
                        {d.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      {d.ownerName}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {d.accountCode ? (
                        <span className="font-mono">
                          {d.accountCode}
                          {accountNameByCode.get(d.accountCode)
                            ? ` - ${accountNameByCode.get(d.accountCode)}`
                            : ""}
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-ink">
                      {formatIDR(d.openingBalance)}
                    </td>
                    <td className="px-4 py-3 text-ink-muted max-w-xs truncate">
                      {d.notes || "-"}
                    </td>
                    {(canUpdate || canDelete) && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {canUpdate && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => openEditDebtCode(d)}
                            title="Edit"
                            aria-label={`Edit ${d.code}`}
                            className="p-1.5 rounded-lg text-ink-muted hover:bg-slate-100 cursor-pointer inline-flex"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() => requestDeleteDebtCode(d)}
                            title="Hapus"
                            aria-label={`Hapus ${d.code}`}
                            className="p-1.5 rounded-lg text-ink-muted hover:bg-rose-50 hover:text-rose-600 cursor-pointer inline-flex ml-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {filteredDebtCodes.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="text-center text-xs text-ink-subtle py-10"
                    >
                      Belum ada kode hutang atau piutang.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "PIC" ? (
        <div className="bg-white border border-line rounded-2xl divide-y divide-slate-100 shadow-2xs">
          {filteredPics.map((p) => (
            <div key={p.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-ink truncate">
                    {p.name}
                  </span>
                  {p.plant && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {p.plant}
                    </span>
                  )}
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      p.active
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-ink-muted"
                    }`}
                  >
                    {p.active ? "Aktif" : "Non-Aktif"}
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted truncate mt-0.5">
                  {[
                    p.role,
                    p.company,
                    p.phone ? formatPhoneNumber(p.phone) : null,
                    p.email,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "-"}
                </div>
              </div>
              {canUpdate && (
                <Button variant="unstyled"
                  type="button"
                  onClick={() => openEditPic(p)}
                  title="Edit"
                  aria-label={`Edit ${p.name}`}
                  className="p-1.5 rounded-lg text-ink-muted hover:bg-slate-100 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </Button>
              )}
              {canDelete && (
                <Button variant="unstyled"
                  type="button"
                  onClick={() => requestDeletePic(p)}
                  title="Hapus"
                  aria-label={`Hapus ${p.name}`}
                  className="p-1.5 rounded-lg text-ink-muted hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              )}
            </div>
          ))}
          {filteredPics.length === 0 && (
            <div className="text-center text-xs text-ink-subtle py-10">
              Belum ada kontak PIC.
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-line rounded-2xl divide-y divide-slate-100 shadow-2xs">
          {filteredMasterItems.map((m) => {
            const safeTracking = isSafeHttpOrRelativeUrl(m.trackingUrl)
              ? m.trackingUrl
              : null;
            return (
              <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-ink truncate">
                      {m.name}
                    </span>
                    {m.code && (
                      <span className="font-mono text-[10px] text-ink-muted bg-slate-100 px-1.5 py-0.5 rounded">
                        {m.code}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        m.active
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-ink-muted"
                      }`}
                    >
                      {m.active ? "Aktif" : "Non-Aktif"}
                    </span>
                  </div>
                  {tab === "SHIPPING" ? (
                    <div className="text-[11px] text-ink-muted flex items-center gap-2 flex-wrap mt-0.5">
                      {safeTracking ? (
                        <a
                          href={safeTracking}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent-strong hover:text-blue-800 font-semibold inline-flex items-center gap-1 font-mono"
                        >
                          <span>{safeTracking}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-ink-subtle italic">
                          Tracking Internal / Non-Web
                        </span>
                      )}
                      {m.phone && <span>· CS: {formatPhoneNumber(m.phone)}</span>}
                    </div>
                  ) : (
                    <div className="text-[11px] text-ink-muted truncate mt-0.5">
                      {[
                        m.phone ? formatPhoneNumber(m.phone) : null,
                        m.address,
                        m.bankName &&
                          `${m.bankName}${m.accountNumber ? ` ${m.accountNumber}` : ""}`,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "-"}
                    </div>
                  )}
                </div>
                {canUpdate && (
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => openEditMaster(m)}
                    title="Edit"
                    aria-label={`Edit ${m.name}`}
                    className="p-1.5 rounded-lg text-ink-muted hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                )}
                {canDelete && (
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => requestDeleteMaster(m)}
                    title="Hapus"
                    aria-label={`Hapus ${m.name}`}
                    className="p-1.5 rounded-lg text-ink-muted hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </div>
            );
          })}
          {filteredMasterItems.length === 0 && (
            <div className="text-center text-xs text-ink-subtle py-10">
              Belum ada data {activeTabLabel.toLowerCase()}.
            </div>
          )}
        </div>
      )}

      {masterForm && (
        <ModalShell
          title={`${masterForm.id ? "Edit" : "Tambah"} ${activeTabLabel}`}
          onClose={() => {
            setModalError(null);
            setMasterForm(null);
          }}
          footer={
            <>
              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  setModalError(null);
                  setMasterForm(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-ink-muted text-xs font-semibold cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                form="master-form"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan</span>
              </Button>
            </>
          }
        >
          <form
            id="master-form"
            onSubmit={handleSaveMaster}
            className="space-y-3"
          >
            {modalError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div>
              <label className={labelCls}>Nama *</label>
              <Input unstyled
                required
                value={masterForm.name}
                onChange={(e) =>
                  setMasterForm({ ...masterForm, name: e.target.value })
                }
                className={inputCls}
              />
            </div>

            {(masterForm.kind === "CLIENT" ||
              masterForm.kind === "BANK" ||
              masterForm.kind === "SHIPPING" ||
              masterForm.kind === "EXPENSE_CATEGORY" ||
              masterForm.kind === "UNIT") && (
              <div>
                <label className={labelCls}>Kode</label>
                <Input unstyled
                  value={masterForm.code}
                  onChange={(e) =>
                    setMasterForm({ ...masterForm, code: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            )}

            {masterForm.kind === "SHIPPING" && (
              <div>
                <label className={labelCls}>URL Web Tracking Resmi</label>
                <Input unstyled
                  type="url"
                  value={masterForm.trackingUrl}
                  onChange={(e) =>
                    setMasterForm({
                      ...masterForm,
                      trackingUrl: e.target.value,
                    })
                  }
                  placeholder="https://cekresi.com/?noresi="
                  className={inputCls}
                />
              </div>
            )}

            {(masterForm.kind === "SUPPLIER" ||
              masterForm.kind === "SHIPPING" ||
              masterForm.kind === "CLIENT") && (
              <div>
                <label className={labelCls}>Telepon / WhatsApp</label>
                <PhoneInput
                  value={masterForm.phone}
                  onChange={(val) =>
                    setMasterForm({ ...masterForm, phone: val })
                  }
                />
              </div>
            )}

            {(masterForm.kind === "SUPPLIER" ||
              masterForm.kind === "CLIENT" ||
              masterForm.kind === "PLANT") && (
              <div>
                <label className={labelCls}>Alamat</label>
                <Input unstyled
                  value={masterForm.address}
                  onChange={(e) =>
                    setMasterForm({ ...masterForm, address: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            )}

            {masterForm.kind === "SUPPLIER" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Bank</label>
                  <select
                    value={masterForm.bankName}
                    onChange={(e) =>
                      setMasterForm({ ...masterForm, bankName: e.target.value })
                    }
                    className={inputCls}
                  >
                    <option value="">Pilih Bank</option>
                    {activeBanks.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>No. Rekening</label>
                  <Input unstyled
                    value={masterForm.accountNumber}
                    onChange={(e) =>
                      setMasterForm({
                        ...masterForm,
                        accountNumber: e.target.value,
                      })
                    }
                    className={inputCls}
                  />
                </div>
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={masterForm.active}
                onChange={(e) =>
                  setMasterForm({ ...masterForm, active: e.target.checked })
                }
                className="rounded border-slate-300 text-accent-strong focus:ring-blue-500"
              />
              <span>Status Aktif</span>
            </label>
          </form>
        </ModalShell>
      )}

      {picForm && (
        <ModalShell
          title={`${picForm.id ? "Edit" : "Tambah"} Kontak PIC`}
          onClose={() => {
            setModalError(null);
            setPicForm(null);
          }}
          footer={
            <>
              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  setModalError(null);
                  setPicForm(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-ink-muted text-xs font-semibold cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                form="pic-form"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan</span>
              </Button>
            </>
          }
        >
          <form id="pic-form" onSubmit={handleSavePic} className="space-y-3">
            {modalError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div>
              <label className={labelCls}>Nama PIC *</label>
              <Input unstyled
                required
                value={picForm.name}
                onChange={(e) =>
                  setPicForm({ ...picForm, name: e.target.value })
                }
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>{locationLabel}</label>
                <select
                  value={picForm.plant}
                  onChange={(e) =>
                    setPicForm({ ...picForm, plant: e.target.value })
                  }
                  className={inputCls}
                >
                  <option value="">Pilih {locationLabel}</option>
                  {activePlants.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Perusahaan</label>
                <Input unstyled
                  value={picForm.company}
                  onChange={(e) =>
                    setPicForm({ ...picForm, company: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Jabatan / Bagian</label>
                <Input unstyled
                  value={picForm.role}
                  onChange={(e) =>
                    setPicForm({ ...picForm, role: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Email</label>
                <Input unstyled
                  type="email"
                  value={picForm.email}
                  onChange={(e) =>
                    setPicForm({ ...picForm, email: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Telepon / WhatsApp</label>
              <PhoneInput
                value={picForm.phone}
                onChange={(val) => setPicForm({ ...picForm, phone: val })}
              />
            </div>

            <div>
              <label className={labelCls}>Catatan</label>
              <Input unstyled
                value={picForm.notes}
                onChange={(e) =>
                  setPicForm({ ...picForm, notes: e.target.value })
                }
                className={inputCls}
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={picForm.active}
                onChange={(e) =>
                  setPicForm({ ...picForm, active: e.target.checked })
                }
                className="rounded border-slate-300 text-accent-strong focus:ring-blue-500"
              />
              <span>Status Aktif</span>
            </label>
          </form>
        </ModalShell>
      )}

      {debtForm && (
        <ModalShell
          title={`${debtForm.isEditing ? "Edit" : "Tambah"} Kode Hutang & Piutang`}
          onClose={() => {
            setModalError(null);
            setDebtForm(null);
          }}
          footer={
            <>
              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  setModalError(null);
                  setDebtForm(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-ink-muted text-xs font-semibold cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                form="debt-code-form"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan</span>
              </Button>
            </>
          }
        >
          <form
            id="debt-code-form"
            onSubmit={handleSaveDebtCode}
            className="space-y-3"
          >
            {modalError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Kode *</label>
                <Input unstyled
                  required
                  disabled={debtForm.isEditing}
                  value={debtForm.code}
                  onChange={(e) =>
                    setDebtForm({
                      ...debtForm,
                      code: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="U001"
                  className={`${inputCls} font-mono uppercase ${
                    debtForm.isEditing ? "bg-slate-100 text-ink-muted" : ""
                  }`}
                />
              </div>
              <div>
                <label className={labelCls}>Jenis *</label>
                <select
                  value={debtForm.type}
                  onChange={(e) =>
                    setDebtForm({
                      ...debtForm,
                      type: e.target.value as DebtCodeType,
                    })
                  }
                  className={inputCls}
                >
                  <option value="HUTANG">HUTANG</option>
                  <option value="PIUTANG">PIUTANG</option>
                </select>
              </div>
            </div>

            <div>
              <label className={labelCls}>Nama Pihak / Pemilik *</label>
              <Input unstyled
                required
                value={debtForm.ownerName}
                onChange={(e) =>
                  setDebtForm({ ...debtForm, ownerName: e.target.value })
                }
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Akun COA Terkait</label>
                <select
                  value={debtForm.accountCode}
                  onChange={(e) =>
                    setDebtForm({ ...debtForm, accountCode: e.target.value })
                  }
                  className={inputCls}
                >
                  <option value="">Tidak Ditautkan</option>
                  {postableAccounts.map((acc) => (
                    <option key={acc.code} value={acc.code}>
                      {acc.code} - {acc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Saldo Awal</label>
                <CurrencyInput
                  value={debtForm.openingBalance}
                  onChange={(val) =>
                    setDebtForm({ ...debtForm, openingBalance: val })
                  }
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>Catatan</label>
              <Input unstyled
                value={debtForm.notes}
                onChange={(e) =>
                  setDebtForm({ ...debtForm, notes: e.target.value })
                }
                className={inputCls}
              />
            </div>
          </form>
        </ModalShell>
      )}

      {confirmTarget && (
        <ConfirmModal
          isOpen={true}
          title={confirmTarget.title}
          message={confirmTarget.message}
          variant="danger"
          confirmLabel="Hapus"
          cancelLabel="Batal"
          loading={deleting}
          onConfirm={confirmTarget.onConfirm}
          onCancel={() => {
            if (!deleting) setConfirmTarget(null);
          }}
        />
      )}
    </div>
  );
}
