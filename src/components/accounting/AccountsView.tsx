"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Download,
  Edit3,
  Loader2,
  PlusCircle,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import ConfirmModal from "@/components/ui/ConfirmModal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR, formatRealIDR } from "@/lib/accounting-math";
import { exportTableToXlsx } from "@/lib/export-excel";
import type {
  AccountBalanceDTO,
  AccountCategory,
  NormalBalance,
} from "@/services/accounting/coa-service";

interface AccountsViewProps {
  initialAccounts: AccountBalanceDTO[];
}

const CATEGORY_LABELS: Record<AccountCategory, string> = {
  AKTIVA_LANCAR: "Aktiva Lancar (11xx)",
  AKTIVA_TETAP: "Aktiva Tetap (12xx)",
  HUTANG: "Hutang / Kewajiban (2xxx)",
  EKUITAS: "Ekuitas / Modal (3xxx)",
  PENDAPATAN: "Pendapatan (4xxx)",
  BEBAN_PROJECT: "Beban Project / HPP (5100, 5200, 5300)",
  BEBAN_OPERASIONAL: "Beban Operasional (5110 - 5190)",
};

const CATEGORY_OPTIONS: readonly AccountCategory[] = [
  "AKTIVA_LANCAR",
  "AKTIVA_TETAP",
  "HUTANG",
  "EKUITAS",
  "PENDAPATAN",
  "BEBAN_PROJECT",
  "BEBAN_OPERASIONAL",
];

function isLabaRugiPosition(position: string): boolean {
  return position === "LABA RUGI" || position === "LR";
}

function inferNormalBalanceFromCode(code: string): NormalBalance {
  const trimmed = code.trim();
  if (
    trimmed.startsWith("2") ||
    trimmed.startsWith("3") ||
    trimmed.startsWith("4")
  ) {
    return "CREDIT";
  }
  return "DEBIT";
}

export default function AccountsView({ initialAccounts }: AccountsViewProps) {
  const router = useRouter();
  const { hasPermission } = useUser();

  const canCreate = hasPermission("accounts.create");
  const canUpdate = hasPermission("accounts.update");
  const canDelete = hasPermission("accounts.delete");

  const [accounts, setAccounts] =
    useState<AccountBalanceDTO[]>(initialAccounts);
  const [search, setSearch] = useState("");
  const [posFilter, setPosFilter] = useState<"ALL" | "NERACA" | "LABA RUGI">(
    "ALL"
  );

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [position, setPosition] = useState<"NERACA" | "LABA RUGI">("NERACA");
  const [category, setCategory] = useState<AccountCategory>("AKTIVA_LANCAR");
  const [normalBalance, setNormalBalance] = useState<NormalBalance>("DEBIT");
  const [isHeader, setIsHeader] = useState(false);
  const [openingDebit, setOpeningDebit] = useState(0);
  const [openingCredit, setOpeningCredit] = useState(0);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AccountBalanceDTO | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (posFilter === "NERACA" && acc.position !== "NERACA") return false;
      if (posFilter === "LABA RUGI" && !isLabaRugiPosition(acc.position)) {
        return false;
      }
      if (q) {
        const hay =
          `${acc.code} ${acc.name} ${acc.position} ${CATEGORY_LABELS[acc.category] || acc.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, posFilter, search]);

  const groupedSections = useMemo(() => {
    const neraca = filtered.filter((a) => a.position === "NERACA");
    const labaRugi = filtered.filter((a) => isLabaRugiPosition(a.position));
    const sections: Array<{
      id: "NERACA" | "LABA RUGI";
      title: string;
      subtitle: string;
      badgeClass: string;
      rows: AccountBalanceDTO[];
    }> = [];

    if (posFilter === "ALL" || posFilter === "NERACA") {
      sections.push({
        id: "NERACA",
        title: "Neraca (Balance Sheet)",
        subtitle: "Aktiva, Kewajiban / Hutang, dan Ekuitas (Kode 1xxx - 3xxx)",
        badgeClass: "bg-accent-soft text-accent-strong border-accent/30",
        rows: neraca,
      });
    }
    if (posFilter === "ALL" || posFilter === "LABA RUGI") {
      sections.push({
        id: "LABA RUGI",
        title: "Laba Rugi (Income Statement)",
        subtitle: "Pendapatan, Beban Project / HPP, dan Beban Operasional (Kode 4xxx - 5xxx)",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        rows: labaRugi,
      });
    }
    return sections;
  }, [filtered, posFilter]);

  const counts = useMemo(() => {
    const neraca = accounts.filter((a) => a.position === "NERACA").length;
    const lr = accounts.filter((a) => isLabaRugiPosition(a.position)).length;
    return { total: accounts.length, neraca, lr };
  }, [accounts]);

  async function reloadAccounts() {
    const res = await fetch("/api/accounts?includeBalances=true", {
      cache: "no-store",
    });
    const json = (await res.json()) as {
      ok?: boolean;
      accounts?: AccountBalanceDTO[];
    };
    if (res.ok && json.ok && Array.isArray(json.accounts)) {
      setAccounts(json.accounts);
    }
    router.refresh();
  }

  function openCreateModal() {
    setIsEditing(false);
    setCode("");
    setName("");
    setPosition("NERACA");
    setCategory("AKTIVA_LANCAR");
    setNormalBalance("DEBIT");
    setIsHeader(false);
    setOpeningDebit(0);
    setOpeningCredit(0);
    setModalError(null);
    setModalOpen(true);
  }

  function openEditModal(acc: AccountBalanceDTO) {
    setIsEditing(true);
    setCode(acc.code);
    setName(acc.name);
    setPosition(isLabaRugiPosition(acc.position) ? "LABA RUGI" : "NERACA");
    setCategory(acc.category);
    setNormalBalance(acc.normalBalance);
    setIsHeader(Boolean(acc.isHeader));
    setOpeningDebit(acc.openingDebit || 0);
    setOpeningCredit(acc.openingCredit || 0);
    setModalError(null);
    setModalOpen(true);
  }

  function handleCodeInputChange(nextCode: string) {
    setCode(nextCode);
    if (!isEditing) {
      setNormalBalance(inferNormalBalanceFromCode(nextCode));
      if (nextCode.startsWith("4") || nextCode.startsWith("5")) {
        setPosition("LABA RUGI");
        if (nextCode.startsWith("4")) setCategory("PENDAPATAN");
        else if (nextCode === "5100" || nextCode === "5200" || nextCode === "5300") {
          setCategory("BEBAN_PROJECT");
        } else {
          setCategory("BEBAN_OPERASIONAL");
        }
      } else if (nextCode.startsWith("1") || nextCode.startsWith("2") || nextCode.startsWith("3")) {
        setPosition("NERACA");
        if (nextCode.startsWith("12")) setCategory("AKTIVA_TETAP");
        else if (nextCode.startsWith("1")) setCategory("AKTIVA_LANCAR");
        else if (nextCode.startsWith("2")) setCategory("HUTANG");
        else if (nextCode.startsWith("3")) setCategory("EKUITAS");
      }
    }
  }

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      setModalError("Kode akun dan nama akun wajib diisi.");
      return;
    }
    setSubmitting(true);
    setModalError(null);

    try {
      const payload = isEditing
        ? {
            name: name.trim(),
            position,
            category,
            isHeader,
            normalBalance,
            openingDebit,
            openingCredit,
          }
        : {
            code: code.trim(),
            name: name.trim(),
            position,
            category,
            isHeader,
            normalBalance,
            openingDebit,
            openingCredit,
          };

      const url = isEditing
        ? `/api/accounts/${encodeURIComponent(code.trim())}`
        : "/api/accounts";
      const res = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal menyimpan data akun.");
        return;
      }

      await reloadAccounts();
      setModalOpen(false);
      setBanner({
        type: "success",
        text: isEditing
          ? `Akun ${code.trim()} berhasil diperbarui.`
          : `Akun baru ${code.trim()} - ${name.trim()} berhasil ditambahkan.`,
      });
    } catch {
      setModalError("Terjadi kesalahan jaringan saat menyimpan akun.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/accounts/${encodeURIComponent(deleteTarget.code)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setBanner({
          type: "error",
          text:
            json.error ||
            `Gagal menghapus akun ${deleteTarget.code}. Pastikan tidak ada transaksi yang mereferensikan akun ini.`,
        });
        setDeleteTarget(null);
        return;
      }

      await reloadAccounts();
      setBanner({
        type: "success",
        text: `Akun ${deleteTarget.code} (${deleteTarget.name}) berhasil dihapus.`,
      });
      setDeleteTarget(null);
    } catch {
      setBanner({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menghapus akun.",
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function handleExportCsv() {
    const headers = [
      "Kode Akun",
      "Nama Akun",
      "Posisi",
      "Kategori",
      "Tipe",
      "Saldo Normal",
      "Saldo Awal Debit",
      "Saldo Awal Kredit",
      "Mutasi Debit",
      "Mutasi Kredit",
      "Saldo Akhir",
    ];
    const rows = filtered.map((acc) => [
      acc.code,
      acc.name,
      acc.position,
      CATEGORY_LABELS[acc.category] || acc.category,
      acc.isHeader ? "HEADER" : "POSTING",
      acc.normalBalance,
      acc.openingDebit,
      acc.openingCredit,
      acc.isHeader ? 0 : acc.mutationDebit,
      acc.isHeader ? 0 : acc.mutationCredit,
      acc.isHeader ? 0 : acc.endingBalance,
    ]);

    void exportTableToXlsx(
      `Bagan_Akun_COA_${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BookMarked className="w-5 h-5 text-accent-strong" />
            <h1 className="text-xl sm:text-2xl font-bold text-ink">
              Daftar Akun (Master Chart of Accounts)
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-ink-muted mt-1">
            Master kode akun Neraca &amp; Laba Rugi beserta saldo awal, mutasi
            jurnal disetujui, dan saldo akhir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button variant="unstyled"
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs inline-flex items-center gap-2 shadow-2xs cursor-pointer transition"
          >
            <Download className="w-4 h-4" />
            <span>Export Excel</span>
          </Button>

          {canCreate && (
            <Button variant="unstyled"
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-semibold text-xs inline-flex items-center gap-2 shadow-2xs cursor-pointer transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Tambah Kode Akun</span>
            </Button>
          )}
        </div>
      </div>

      {banner && (
        <div
          role="alert"
          className={`rounded-xl px-4 py-3 border text-xs flex items-center justify-between gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span className="font-medium">{banner.text}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white border border-line rounded-2xl p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Button variant="unstyled"
            type="button"
            onClick={() => setPosFilter("ALL")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              posFilter === "ALL"
                ? "bg-accent-strong text-white"
                : "bg-slate-100 text-ink-muted hover:bg-slate-200"
            }`}
          >
            Semua Akun ({counts.total})
          </Button>
          <Button variant="unstyled"
            type="button"
            onClick={() => setPosFilter("NERACA")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              posFilter === "NERACA"
                ? "bg-accent-strong text-white"
                : "bg-slate-100 text-ink-muted hover:bg-slate-200"
            }`}
          >
            NERACA ({counts.neraca})
          </Button>
          <Button variant="unstyled"
            type="button"
            onClick={() => setPosFilter("LABA RUGI")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              posFilter === "LABA RUGI"
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-ink-muted hover:bg-slate-200"
            }`}
          >
            LABA RUGI ({counts.lr})
          </Button>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-2.5" />
          <Input unstyled
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama akun, atau kategori..."
            className="pl-8 pr-8 py-1.5 text-xs border border-slate-300 rounded-xl w-full focus:outline-hidden focus:ring-1 focus:ring-blue-500"
          />
          {search && (
            <Button variant="unstyled"
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-2 text-ink-subtle hover:text-ink-muted cursor-pointer"
              aria-label="Hapus pencarian"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Grouped COA Tables */}
      <div className="space-y-5">
        {groupedSections.map((section) => (
          <div
            key={section.id}
            className="bg-white border border-line rounded-2xl shadow-2xs overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 bg-canvas/80 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${section.badgeClass}`}
                  >
                    {section.id}
                  </span>
                  <h2 className="text-sm font-bold text-ink">
                    {section.title}
                  </h2>
                </div>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  {section.subtitle}
                </p>
              </div>
              <span className="text-xs font-semibold text-ink-muted">
                {section.rows.length} akun
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-canvas text-ink-muted uppercase border-b border-line">
                    <th className="py-2.5 px-3 text-left font-bold">Kode</th>
                    <th className="py-2.5 px-3 text-left font-bold">
                      Nama Akun
                    </th>
                    <th className="py-2.5 px-3 text-left font-bold">
                      Kategori
                    </th>
                    <th className="py-2.5 px-3 text-center font-bold">
                      Normal
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold">
                      Mutasi Debit
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold">
                      Mutasi Kredit
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold">
                      Saldo Akhir
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {section.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-8 text-center text-ink-subtle italic"
                      >
                        Tidak ada akun yang cocok pada kelompok {section.id}.
                      </td>
                    </tr>
                  ) : (
                    section.rows.map((acc) => (
                      <tr
                        key={acc.code}
                        className={
                          acc.isHeader
                            ? "bg-slate-100/80 font-bold text-ink"
                            : "hover:bg-canvas/80"
                        }
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-ink whitespace-nowrap">
                          {acc.code}
                        </td>
                        <td className="py-2.5 px-3">
                          {acc.isHeader ? (
                            <span className="uppercase tracking-wide font-extrabold text-ink">
                              {acc.name}
                            </span>
                          ) : (
                            <div className="pl-3">
                              <span className="text-ink font-medium">
                                {acc.name}
                              </span>
                              {(acc.openingDebit > 0 ||
                                acc.openingCredit > 0) && (
                                <span className="block text-[10px] text-ink-subtle">
                                  Saldo Awal:{" "}
                                  {acc.openingDebit > 0
                                    ? `D ${formatIDR(acc.openingDebit)}`
                                    : ""}
                                  {acc.openingDebit > 0 &&
                                  acc.openingCredit > 0
                                    ? " | "
                                    : ""}
                                  {acc.openingCredit > 0
                                    ? `K ${formatIDR(acc.openingCredit)}`
                                    : ""}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-ink-muted text-[11px]">
                          {CATEGORY_LABELS[acc.category] || acc.category}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              acc.normalBalance === "DEBIT"
                                ? "bg-accent-soft text-accent-strong"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {acc.normalBalance}
                          </span>
                        </td>
                        <td
                          className="py-2.5 px-3 text-right text-ink-muted font-mono whitespace-nowrap"
                          title={
                            acc.isHeader
                              ? undefined
                              : formatRealIDR(acc.mutationDebit)
                          }
                        >
                          {acc.isHeader ? "-" : formatIDR(acc.mutationDebit)}
                        </td>
                        <td
                          className="py-2.5 px-3 text-right text-ink-muted font-mono whitespace-nowrap"
                          title={
                            acc.isHeader
                              ? undefined
                              : formatRealIDR(acc.mutationCredit)
                          }
                        >
                          {acc.isHeader ? "-" : formatIDR(acc.mutationCredit)}
                        </td>
                        <td
                          className="py-2.5 px-3 text-right font-mono font-bold text-ink whitespace-nowrap"
                          title={
                            acc.isHeader
                              ? undefined
                              : formatRealIDR(acc.endingBalance)
                          }
                        >
                          {acc.isHeader ? "-" : formatIDR(acc.endingBalance)}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canUpdate && (
                              <Button variant="unstyled"
                                type="button"
                                onClick={() => openEditModal(acc)}
                                className="p-1.5 text-ink-muted hover:text-accent-strong rounded-lg hover:bg-accent-soft cursor-pointer transition"
                                title="Edit Akun"
                                aria-label={`Edit akun ${acc.code}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            {!acc.isHeader && canDelete && (
                              <Button variant="unstyled"
                                type="button"
                                onClick={() => setDeleteTarget(acc)}
                                className="p-1.5 text-ink-muted hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer transition"
                                title="Hapus Akun"
                                aria-label={`Hapus akun ${acc.code}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <ModalShell
          title={
            isEditing
              ? `Edit Akun COA — ${code}`
              : "Tambah Kode Akun Baru (COA)"
          }
          subtitle="Pengaturan kode akun Neraca / Laba Rugi beserta saldo awal pembukuan."
          onClose={() => !submitting && setModalOpen(false)}
          size="lg"
          footer={
            <>
              <Button variant="unstyled"
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={submitting}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-ink-muted hover:bg-canvas cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                form="coa-account-form"
                disabled={submitting}
                className="px-5 py-2 bg-accent-strong hover:bg-accent-strong-hover text-white font-bold text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isEditing ? "Simpan Perubahan" : "Simpan Akun"}</span>
              </Button>
            </>
          }
        >
          <form
            id="coa-account-form"
            onSubmit={handleSaveAccount}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs"
          >
            {modalError && (
              <div className="sm:col-span-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3.5 py-2.5 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Kode Akun
              </label>
              <Input unstyled
                type="text"
                required
                disabled={isEditing}
                value={code}
                onChange={(e) => handleCodeInputChange(e.target.value)}
                placeholder="Contoh: 1117 atau 5210"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold disabled:bg-slate-100 disabled:text-ink-muted"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Nama Akun
              </label>
              <Input unstyled
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Bank Mandiri Operasional"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Posisi Laporan
              </label>
              <select
                value={position}
                onChange={(e) =>
                  setPosition(e.target.value as "NERACA" | "LABA RUGI")
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
              >
                <option value="NERACA">NERACA</option>
                <option value="LABA RUGI">LABA RUGI</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Kategori Kelompok
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AccountCategory)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
              >
                {CATEGORY_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Saldo Normal
              </label>
              <select
                value={normalBalance}
                onChange={(e) =>
                  setNormalBalance(e.target.value as NormalBalance)
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
              >
                <option value="DEBIT">DEBIT</option>
                <option value="CREDIT">CREDIT</option>
              </select>
            </div>

            <div className="flex items-center pt-4">
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={isHeader}
                  onChange={(e) => setIsHeader(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Akun Header / Induk Kelompok</span>
              </label>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Saldo Awal Debit (Rp)
              </label>
              <CurrencyInput
                value={openingDebit}
                onChange={setOpeningDebit}
                placeholder="0"
                disabled={isHeader}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Saldo Awal Kredit (Rp)
              </label>
              <CurrencyInput
                value={openingCredit}
                onChange={setOpeningCredit}
                placeholder="0"
                disabled={isHeader}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono disabled:bg-slate-100"
              />
            </div>
          </form>
        </ModalShell>
      )}

      {/* Delete Confirmation Modal */}
      {canDelete && (
        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          title="Hapus Kode Akun COA"
          message={
            deleteTarget
              ? `Apakah Anda yakin ingin menghapus akun ${deleteTarget.code} — ${deleteTarget.name}? Akun yang masih direferensikan jurnal atau pengajuan akan ditolak.`
              : ""
          }
          variant="danger"
          confirmLabel="Hapus Akun"
          cancelLabel="Batal"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => !deleting && setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
