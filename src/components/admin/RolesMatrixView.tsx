"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  Save,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  PermissionDTO,
  RoleWithPermissionsDTO,
} from "@/services/admin/rbac-service";

interface RolesMatrixViewProps {
  initialRoles: RoleWithPermissionsDTO[];
  permissions: PermissionDTO[];
  canManage: boolean;
}

const MODULE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  projects: "Project & PO",
  approvals: "Pengajuan Dana & Approval",
  invoicing: "Invoicing PO",
  disbursements: "Pencairan Project",
  documents: "Arsip Dokumen",
  document_generator: "Generator Dokumen",
  journal: "Jurnal Umum",
  accounts: "Chart of Accounts (COA)",
  petty_cash: "Kas Kecil",
  reports: "Laporan Keuangan",
  tax: "Kalkulator Pajak PPN",
  periods: "Periode Tutup Buku",
  master: "Master Data",
  company: "Profil & Config PT",
  users: "Manajemen User",
  roles: "Role & Matrix RBAC",
  settings: "Pengaturan Sistem",
  audit: "Audit Log",
};

const BADGE_PRESETS = [
  {
    label: "Slate",
    value: "bg-slate-100 text-ink border-line",
  },
  {
    label: "Emerald",
    value: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  {
    label: "Blue",
    value: "bg-blue-100 text-blue-800 border-accent/30",
  },
  {
    label: "Amber",
    value: "bg-amber-100 text-amber-800 border-amber-200",
  },
  {
    label: "Purple",
    value: "bg-purple-100 text-purple-800 border-purple-200",
  },
  {
    label: "Cyan",
    value: "bg-cyan-100 text-cyan-800 border-cyan-200",
  },
  {
    label: "Rose",
    value: "bg-rose-100 text-rose-800 border-rose-200",
  },
];

export default function RolesMatrixView({
  initialRoles,
  permissions,
  canManage,
}: RolesMatrixViewProps) {
  const router = useRouter();
  const [roles, setRoles] = useState<RoleWithPermissionsDTO[]>(initialRoles);
  const [selectedRoleId, setSelectedRoleId] = useState<string>(() => {
    const firstEditable = initialRoles.find((r) => !r.isLocked);
    return firstEditable?.id ?? initialRoles[0]?.id ?? "";
  });

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId]
  );

  const [draftName, setDraftName] = useState<string>(selectedRole?.name ?? "");
  const [draftDescription, setDraftDescription] = useState<string>(
    selectedRole?.description ?? ""
  );
  const [draftPerms, setDraftPerms] = useState<string[]>(
    selectedRole?.permissions ?? []
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [onlySensitive, setOnlySensitive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Create Role Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newBadgeColor, setNewBadgeColor] = useState(BADGE_PRESETS[0].value);
  const [templateRoleId, setTemplateRoleId] = useState("");
  const [creating, setCreating] = useState(false);
  const [createModalError, setCreateModalError] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] =
    useState<RoleWithPermissionsDTO | null>(null);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);

  function selectRole(role: RoleWithPermissionsDTO) {
    setSelectedRoleId(role.id);
    setDraftName(role.name);
    setDraftDescription(role.description ?? "");
    setDraftPerms(role.permissions);
    setBanner(null);
  }

  function togglePermission(code: string) {
    if (!canManage || !selectedRole || selectedRole.isLocked) return;
    setDraftPerms((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  function toggleModulePermissions(moduleItems: PermissionDTO[]) {
    if (!canManage || !selectedRole || selectedRole.isLocked) return;
    const codes = moduleItems.map((i) => i.code);
    const allSelected = codes.every((c) => draftPerms.includes(c));
    if (allSelected) {
      setDraftPerms((prev) => prev.filter((c) => !codes.includes(c)));
    } else {
      setDraftPerms((prev) => Array.from(new Set([...prev, ...codes])));
    }
  }

  async function handleSaveRole() {
    if (!canManage || !selectedRole || selectedRole.isLocked) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/roles/${encodeURIComponent(selectedRole.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: draftName.trim() || selectedRole.name,
            description: draftDescription.trim() || null,
            permissionCodes: draftPerms,
          }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        role?: RoleWithPermissionsDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.role) {
        setBanner({
          type: "error",
          text: json.error || "Gagal menyimpan perubahan role.",
        });
        return;
      }

      const updatedRole = json.role;
      setRoles((prev) =>
        prev.map((r) => (r.id === updatedRole.id ? updatedRole : r))
      );
      setDraftName(updatedRole.name);
      setDraftDescription(updatedRole.description ?? "");
      setDraftPerms(updatedRole.permissions);
      setBanner({
        type: "success",
        text: `Matriks izin role '${updatedRole.code}' berhasil disimpan (${updatedRole.permissions.length} izin aktif).`,
      });
      router.refresh();
    } catch {
      setBanner({
        type: "error",
        text: "Gagal terhubung ke server saat menyimpan role.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setCreating(true);
    setCreateModalError(null);
    setBanner(null);
    try {
      const templateRole = roles.find((r) => r.id === templateRoleId);
      const initialPermissions = templateRole ? templateRole.permissions : [];

      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newCode,
          name: newName,
          description: newDesc.trim() || null,
          badgeColor: newBadgeColor,
          permissionCodes: initialPermissions,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        role?: RoleWithPermissionsDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.role) {
        setCreateModalError(json.error || "Gagal membuat role baru.");
        return;
      }

      const created = json.role;
      setRoles((prev) => [...prev, created]);
      setShowCreateModal(false);
      setCreateModalError(null);
      setNewCode("");
      setNewName("");
      setNewDesc("");
      setNewBadgeColor(BADGE_PRESETS[0].value);
      setTemplateRoleId("");
      selectRole(created);
      setBanner({
        type: "success",
        text: `Role kustom '${created.code}' berhasil dibuat. Sesuaikan matriks izinnya lalu klik Simpan.`,
      });
      router.refresh();
    } catch {
      setCreateModalError("Gagal terhubung ke server saat membuat role.");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteRole() {
    if (!canManage || !deleteTarget || deleteTarget.isSystem) return;
    setDeleting(true);
    setDeleteModalError(null);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/roles/${encodeURIComponent(deleteTarget.id)}`,
        {
          method: "DELETE",
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setDeleteModalError(json.error || "Gagal menghapus role.");
        return;
      }

      const remaining = roles.filter((r) => r.id !== deleteTarget.id);
      setRoles(remaining);
      setDeleteTarget(null);
      setDeleteModalError(null);
      if (selectedRoleId === deleteTarget.id) {
        const nextRole =
          remaining.find((r) => !r.isLocked) ?? remaining[0] ?? null;
        if (nextRole) {
          selectRole(nextRole);
        } else {
          setSelectedRoleId("");
        }
      }
      setBanner({
        type: "success",
        text: `Role '${deleteTarget.code}' berhasil dihapus.`,
      });
      router.refresh();
    } catch {
      setDeleteModalError("Gagal terhubung ke server saat menghapus role.");
    } finally {
      setDeleting(false);
    }
  }

  const groupedModules = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const groups = new Map<string, PermissionDTO[]>();

    for (const perm of permissions) {
      if (onlySensitive && !perm.isSensitive) {
        continue;
      }
      if (query) {
        const modLabel = (MODULE_LABELS[perm.module] ?? perm.module).toLowerCase();
        const hay =
          `${perm.code} ${perm.label} ${perm.description} ${perm.module} ${modLabel}`.toLowerCase();
        if (!hay.includes(query)) {
          continue;
        }
      }
      const existing = groups.get(perm.module) ?? [];
      existing.push(perm);
      groups.set(perm.module, existing);
    }

    return Array.from(groups.entries());
  }, [permissions, searchQuery, onlySensitive]);

  const sensitiveDraftCount = useMemo(() => {
    const sensitiveSet = new Set(
      permissions.filter((p) => p.isSensitive).map((p) => p.code)
    );
    return draftPerms.filter((code) => sensitiveSet.has(code)).length;
  }, [permissions, draftPerms]);

  const isReadOnlySelected = !canManage || Boolean(selectedRole?.isLocked);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink flex items-center gap-2">
            <Shield className="w-5 h-5 text-accent-strong" />
            <span>Manajemen Role &amp; Matriks Permission (RBAC)</span>
          </h1>
          <p className="text-xs text-ink-muted mt-0.5">
            Kelola role operasional dan delegasikan hak akses granular antar modul. Permission sensitif nonaktif secara default dan dapat didelegasikan oleh Superadmin.
          </p>
        </div>

        {canManage && (
          <Button variant="unstyled"
            type="button"
            onClick={() => {
              setCreateModalError(null);
              setShowCreateModal(true);
            }}
            className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-semibold text-xs inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Role Kustom</span>
          </Button>
        )}
      </div>

      {!canManage && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-center gap-2">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Mode Lihat Saja: Hanya akun Superadmin atau Developer yang dapat mengubah matriks permission atau membuat role baru.
          </span>
        </div>
      )}

      {banner && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-3 border ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Role Selector */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="bg-white border border-line rounded-2xl p-3 shadow-xs space-y-1.5">
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Daftar Role ({roles.length})
            </div>

            {roles.map((role) => {
              const isSelected = role.id === selectedRoleId;
              return (
                <Button variant="unstyled"
                  key={role.id}
                  type="button"
                  onClick={() => selectRole(role)}
                  className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                    isSelected
                      ? "bg-accent-soft/70 border-indigo-300 shadow-2xs"
                      : "bg-white border-transparent hover:bg-canvas"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${role.badgeColor}`}
                      >
                        {role.code}
                      </span>
                      {role.isLocked ? (
                        <span
                          title="Akses Penuh Permanen"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold"
                        >
                          <Lock className="w-2.5 h-2.5" />
                          <span>Locked</span>
                        </span>
                      ) : role.isSystem ? (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-ink-muted text-[10px] font-semibold">
                          Sistem
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-accent-strong text-[10px] font-semibold">
                          Kustom
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono font-bold text-ink-muted shrink-0">
                      {role.permissions.length}/{permissions.length}
                    </span>
                  </div>

                  <div className="text-xs font-bold text-ink mt-1.5 truncate">
                    {role.name}
                  </div>
                  {role.description && (
                    <div className="text-[11px] text-ink-muted mt-0.5 line-clamp-2">
                      {role.description}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-1.5 text-[10px] text-ink-subtle">
                    <Users className="w-3 h-3" />
                    <span>{role.userCount} user terhubung</span>
                  </div>
                </Button>
              );
            })}
          </div>
        </div>

        {/* Right Permission Matrix */}
        <div className="lg:col-span-8">
          {selectedRole ? (
            <div className="bg-white border border-line rounded-2xl shadow-xs overflow-hidden">
              {/* Role Editor Header */}
              <div className="p-4 sm:p-5 border-b border-line bg-canvas/60 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${selectedRole.badgeColor}`}
                      >
                        {selectedRole.code}
                      </span>
                      {selectedRole.isLocked && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Akses Penuh Permanen</span>
                        </span>
                      )}
                      {!selectedRole.isLocked && sensitiveDraftCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-200 text-[11px] font-bold">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>{sensitiveDraftCount} Izin Sensitif Aktif</span>
                        </span>
                      )}
                    </div>

                    {isReadOnlySelected ? (
                      <div className="pt-1">
                        <h2 className="text-base font-bold text-ink">
                          {selectedRole.name}
                        </h2>
                        {selectedRole.description && (
                          <p className="text-xs text-ink-muted mt-0.5">
                            {selectedRole.description}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                        <div>
                          <label className="block text-[11px] font-bold text-ink-muted mb-1">
                            Nama Tampilan Role
                          </label>
                          <Input unstyled
                            type="text"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-ink-muted mb-1">
                            Deskripsi Singkat
                          </label>
                          <Input unstyled
                            type="text"
                            value={draftDescription}
                            onChange={(e) =>
                              setDraftDescription(e.target.value)
                            }
                            placeholder="Deskripsi tugas dan ruang lingkup role..."
                            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-ink"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canManage &&
                      !selectedRole.isSystem &&
                      !selectedRole.isLocked && (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => {
                            setDeleteModalError(null);
                            setDeleteTarget(selectedRole);
                          }}
                          className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Role</span>
                        </Button>
                      )}
                    {!isReadOnlySelected && (
                      <Button variant="unstyled"
                        type="button"
                        onClick={handleSaveRole}
                        disabled={saving}
                        className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                      >
                        {saving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Simpan Perubahan</span>
                      </Button>
                    )}
                  </div>
                </div>

                {selectedRole.isLocked && (
                  <div className="p-3 rounded-xl bg-slate-900 text-slate-100 text-xs flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        Perlindungan Anti-Lockout Aktif
                      </div>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        Role {selectedRole.code} selalu memiliki seluruh{" "}
                        {permissions.length} permission secara permanen dan
                        tidak dapat dikurangi agar pemilik sistem tidak pernah
                        terkunci dari kontrol administrasi.
                      </p>
                    </div>
                  </div>
                )}

                {/* Search and Filter Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-2.5" />
                    <Input unstyled
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari modul, kode izin (contoh: journal.update), atau deskripsi..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white text-ink"
                    />
                  </div>
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => setOnlySensitive((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                      onlySensitive
                        ? "bg-rose-50 border-rose-300 text-rose-800"
                        : "bg-white border-slate-300 text-ink-muted hover:bg-canvas"
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                    <span>Filter Izin Sensitif</span>
                  </Button>
                </div>
              </div>

              {/* Permission Matrix Body */}
              <div className="p-4 sm:p-5 space-y-4 max-h-[68vh] overflow-y-auto">
                {groupedModules.length === 0 ? (
                  <div className="text-center py-8 text-xs text-ink-muted">
                    Tidak ada permission yang cocok dengan filter pencarian.
                  </div>
                ) : (
                  groupedModules.map(([moduleKey, items]) => {
                    const allChecked = items.every((p) =>
                      draftPerms.includes(p.code)
                    );
                    const moduleTitle = MODULE_LABELS[moduleKey] ?? moduleKey;

                    return (
                      <div
                        key={moduleKey}
                        className="border border-line rounded-xl overflow-hidden"
                      >
                        <div className="px-4 py-2.5 bg-canvas border-b border-line flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                              {moduleTitle}
                            </span>
                            <span className="text-[10px] font-mono text-ink-subtle">
                              ({moduleKey})
                            </span>
                          </div>
                          {!isReadOnlySelected && (
                            <Button variant="unstyled"
                              type="button"
                              onClick={() => toggleModulePermissions(items)}
                              className="text-[11px] font-semibold text-accent-strong hover:underline cursor-pointer"
                            >
                              {allChecked ? "Batal Semua" : "Pilih Semua"}
                            </Button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-3">
                          {items.map((perm) => {
                            const checked = selectedRole.isLocked
                              ? true
                              : draftPerms.includes(perm.code);

                            return (
                              <label
                                key={perm.id}
                                className={`flex items-start gap-2.5 p-3 rounded-xl border transition ${
                                  isReadOnlySelected
                                    ? "cursor-default"
                                    : "cursor-pointer"
                                } ${
                                  checked
                                    ? perm.isSensitive
                                      ? "bg-rose-50/70 border-rose-300"
                                      : "bg-accent-soft/60 border-accent/30"
                                    : "bg-white border-line hover:bg-canvas"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={isReadOnlySelected}
                                  onChange={() => togglePermission(perm.code)}
                                  className="mt-0.5 rounded border-slate-300 text-accent-strong focus:ring-indigo-500"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <span className="text-xs font-bold text-ink">
                                      {perm.label}
                                    </span>
                                    {perm.isSensitive && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold">
                                        <ShieldAlert className="w-3 h-3 text-rose-600" />
                                        <span>Sensitif</span>
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-mono text-ink-muted">
                                    {perm.code}
                                  </div>
                                  <p className="text-[11px] text-ink-muted leading-relaxed">
                                    {perm.description}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white border border-line rounded-2xl p-8 text-center text-xs text-ink-muted">
              Pilih salah satu role di sebelah kiri untuk melihat atau mengatur
              matriks izin.
            </div>
          )}
        </div>
      </div>

      {/* Modal Buat Role Kustom */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-line overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-accent-strong" />
                <h3 className="text-sm font-bold text-ink">
                  Buat Role Kustom Baru
                </h3>
              </div>
              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  setCreateModalError(null);
                }}
                className="p-1 text-ink-subtle hover:text-ink-muted rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <form onSubmit={handleCreateRole} className="p-5 space-y-3.5 text-xs">
              {createModalError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{createModalError}</span>
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Kode Role (Unik, Kapital)
                </label>
                <Input unstyled
                  type="text"
                  required
                  value={newCode}
                  onChange={(e) =>
                    setNewCode(
                      e.target.value.toUpperCase().replace(/[\s-]+/g, "_")
                    )
                  }
                  placeholder="Contoh: FINANCE_MANAGER"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-xs text-ink"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nama Role
                </label>
                <Input unstyled
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Contoh: Finance Manager"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-ink"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Deskripsi Role (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Deskripsi tanggung jawab dan wewenang..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-ink"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Salin Izin Awal dari Role (Opsional)
                </label>
                <select
                  value={templateRoleId}
                  onChange={(e) => setTemplateRoleId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white text-xs text-ink cursor-pointer"
                >
                  <option value="">-- Mulai Kosong (0 Izin) --</option>
                  {roles
                    .filter((r) => !r.isLocked)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} ({r.permissions.length} izin)
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Warna Badge
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {BADGE_PRESETS.map((preset) => (
                    <Button variant="unstyled"
                      key={preset.label}
                      type="button"
                      onClick={() => setNewBadgeColor(preset.value)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        preset.value
                      } ${
                        newBadgeColor === preset.value
                          ? "ring-2 ring-indigo-500 ring-offset-1"
                          : ""
                      }`}
                    >
                      {newBadgeColor === preset.value && (
                        <Check className="w-3 h-3" />
                      )}
                      <span>{preset.label}</span>
                    </Button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <Button variant="unstyled"
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setCreateModalError(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-ink-muted font-semibold cursor-pointer"
                >
                  Batal
                </Button>
                <Button variant="unstyled"
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Buat Role</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Role */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-line overflow-hidden">
            <div className="p-5 space-y-3">
              {deleteModalError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{deleteModalError}</span>
                </div>
              )}
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink">
                    Hapus Role {deleteTarget.code}
                  </h3>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                    Role kustom <strong>{deleteTarget.name}</strong> akan dihapus
                    secara permanen.{" "}
                    {deleteTarget.userCount > 0
                      ? `Saat ini ada ${deleteTarget.userCount} user yang memiliki role ini.`
                      : ""}
                  </p>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-canvas border-t border-line flex justify-end gap-2 text-xs">
              <Button variant="unstyled"
                type="button"
                disabled={deleting}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteModalError(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="button"
                disabled={deleting}
                onClick={handleDeleteRole}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Ya, Hapus Role</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
