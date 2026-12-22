"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PasswordInput } from "@/ui/niniworks/secret-input";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Mail,
  Phone,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/session";
import type { RoleWithPermissionsDTO } from "@/services/admin/rbac-service";
import type { UserDTO } from "@/services/admin/user-service";
import UserProfileModal, { type BankOption } from "./UserProfileModal";

interface UsersViewProps {
  initialUsers: UserDTO[];
  roles: RoleWithPermissionsDTO[];
  banks: BankOption[];
  currentUser: SessionUser;
  currentUserRoles: string[];
  canManage: boolean;
  isSuperOrDev: boolean;
}

export default function UsersView({
  initialUsers,
  roles,
  banks,
  currentUser,
  currentUserRoles,
  canManage,
  isSuperOrDev,
}: UsersViewProps) {
  const router = useRouter();
  const [users, setUsers] = useState<UserDTO[]>(initialUsers);
  const [profileUser, setProfileUser] = useState<SessionUser>(currentUser);
  const [profileRoles, setProfileRoles] = useState<string[]>(currentUserRoles);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string>("");
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [title, setTitle] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [roleCodes, setRoleCodes] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [active, setActive] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserDTO | null>(null);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const roleByCode = useMemo(
    () => new Map(roles.map((r) => [r.code, r])),
    [roles]
  );

  const visibleUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (u.isSystemDeveloper && !profileUser.isSystemDeveloper) {
        return false;
      }
      if (!q) return true;
      return `${u.name} ${u.username} ${u.email} ${u.title ?? ""} ${u.roleCodes.join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [users, profileUser.isSystemDeveloper, searchQuery]);

  function openCreateForm() {
    setEditId("");
    setUsername("");
    setName("");
    setEmail("");
    setPhone("");
    setTitle("");
    setBankName(banks[0]?.name ?? "");
    setAccountNumber("");
    setAccountHolder("");
    setEmailVerified(false);
    setRoleCodes([]);
    setPassword("");
    setShowPassword(false);
    setActive(true);
    setBanner(null);
    setShowForm(true);
  }

  function openEditForm(u: UserDTO) {
    setEditId(u.id);
    setUsername(u.username);
    setName(u.name);
    setEmail(u.email || "");
    setPhone(u.phone ?? "");
    setTitle(u.title ?? "");
    setBankName(u.bankName ?? "");
    setAccountNumber(u.accountNumber ?? "");
    setAccountHolder(u.accountHolder ?? u.name);
    setEmailVerified(Boolean(u.emailVerified));
    setRoleCodes(u.roleCodes);
    setPassword("");
    setShowPassword(false);
    setActive(u.active);
    setBanner(null);
    setShowForm(true);
  }

  function toggleRoleInForm(code: string) {
    setRoleCodes((prev) =>
      prev.includes(code) ? prev.filter((r) => r !== code) : [...prev, code]
    );
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    if (!editId && password.length < 6) {
      setBanner({
        type: "error",
        text: "Password awal untuk user baru minimal 6 karakter.",
      });
      return;
    }

    setSubmitting(true);
    setBanner(null);
    try {
      const endpoint = editId
        ? `/api/users/${encodeURIComponent(editId)}`
        : "/api/users";
      const method = editId ? "PATCH" : "POST";

      const payload: Record<string, unknown> = {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || null,
        title:
          title.trim() ||
          (roleCodes.length > 0 ? roleCodes.join(" · ") : null),
        bankName: bankName.trim() || null,
        accountNumber: accountNumber.trim() || null,
        accountHolder: accountHolder.trim() || name.trim() || null,
        emailVerified: Boolean(email.trim() && emailVerified),
        roleCodes,
        active,
      };

      if (!editId) {
        payload.username = username.trim().toLowerCase();
        payload.password = password;
      } else if (password.trim()) {
        payload.password = password;
      }

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        user?: UserDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.user) {
        setBanner({
          type: "error",
          text: json.error || "Gagal menyimpan data user.",
        });
        return;
      }

      const saved = json.user;
      setUsers((prev) => {
        if (editId) {
          return prev.map((u) => (u.id === saved.id ? saved : u));
        }
        return [...prev, saved];
      });

      setShowForm(false);
      setBanner({
        type: "success",
        text: editId
          ? `Data user @${saved.username} berhasil diperbarui.`
          : `Akun @${saved.username} berhasil dibuat dan siap digunakan login.`,
      });
      router.refresh();
    } catch {
      setBanner({
        type: "error",
        text: "Gagal terhubung ke server.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function quickToggleRole(u: UserDTO, code: string) {
    const targetIsSuperOrDev =
      u.isSystemDeveloper ||
      u.roleCodes.includes("SUPERADMIN") ||
      u.roleCodes.includes("DEVELOPER");
    if (!canManage || u.isSystemDeveloper) return;
    if (!isSuperOrDev && (targetIsSuperOrDev || code === "SUPERADMIN" || code === "DEVELOPER")) {
      return;
    }
    const nextRoles = u.roleCodes.includes(code)
      ? u.roleCodes.filter((r) => r !== code)
      : [...u.roleCodes, code];

    setBusyUserId(u.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(u.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleCodes: nextRoles }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        user?: UserDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.user) {
        setBanner({
          type: "error",
          text: json.error || "Gagal memperbarui role user.",
        });
        return;
      }
      const updated = json.user;
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      router.refresh();
    } catch {
      setBanner({
        type: "error",
        text: "Gagal terhubung ke server.",
      });
    } finally {
      setBusyUserId(null);
    }
  }

  async function toggleUserActive(u: UserDTO) {
    const targetIsSuperOrDev =
      u.isSystemDeveloper ||
      u.roleCodes.includes("SUPERADMIN") ||
      u.roleCodes.includes("DEVELOPER");
    if (!canManage || u.isSystemDeveloper || u.id === profileUser.id) return;
    if (!isSuperOrDev && targetIsSuperOrDev) return;
    setBusyUserId(u.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(u.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !u.active }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        user?: UserDTO;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.user) {
        setBanner({
          type: "error",
          text: json.error || "Gagal mengubah status aktif user.",
        });
        return;
      }
      const updated = json.user;
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setBanner({
        type: "success",
        text: updated.active
          ? `Akun @${updated.username} diaktifkan kembali.`
          : `Akun @${updated.username} dinonaktifkan dan sesinya dicabut.`,
      });
      router.refresh();
    } catch {
      setBanner({
        type: "error",
        text: "Gagal terhubung ke server.",
      });
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!canManage || !deleteTarget || deleteTarget.isSystemDeveloper) return;
    setBusyUserId(deleteTarget.id);
    setDeleteModalError(null);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/users/${encodeURIComponent(deleteTarget.id)}`,
        {
          method: "DELETE",
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setDeleteModalError(json.error || "Gagal menghapus user.");
        return;
      }
      setUsers((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setBanner({
        type: "success",
        text: `Akun @${deleteTarget.username} berhasil dihapus.`,
      });
      setDeleteTarget(null);
      setDeleteModalError(null);
      router.refresh();
    } catch {
      setDeleteModalError("Gagal terhubung ke server.");
    } finally {
      setBusyUserId(null);
    }
  }

  const assignableRoles = useMemo(
    () =>
      roles.filter(
        (r) =>
          (r.code !== "DEVELOPER" || profileUser.isSystemDeveloper) &&
          (r.code !== "SUPERADMIN" || isSuperOrDev)
      ),
    [roles, profileUser.isSystemDeveloper, isSuperOrDev]
  );

  const hasCurrentBankInList =
    !bankName || banks.some((b) => b.name === bankName);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink flex items-center gap-2">
            <span>Manajemen User &amp; Multi-Role</span>
            <span
              title="Klik badge role pada kartu user untuk mengaktifkan atau menonaktifkan role secara langsung."
              className="text-ink-subtle"
            >
              <Info className="w-4 h-4" />
            </span>
          </h1>
          <p className="text-xs text-ink-muted mt-0.5">
            Kelola akun staff, role RBAC dinamis, status aktif, dan rekening bank pribadi untuk pengajuan dana.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button variant="unstyled"
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="px-3.5 py-2 rounded-xl border border-line-strong bg-surface hover:bg-canvas text-ink-muted font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <UserIcon className="w-4 h-4 text-accent-strong" />
            <span>Profil Saya</span>
          </Button>
          {canManage && (
            <Button variant="unstyled"
              type="button"
              onClick={showForm && !editId ? () => setShowForm(false) : openCreateForm}
              className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-semibold text-xs inline-flex items-center gap-2 cursor-pointer shadow-xs transition"
            >
              <UserPlus className="w-4 h-4" />
              <span>Tambah User</span>
            </Button>
          )}
        </div>
      </div>

      {banner && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-3 border ${
            banner.type === "success"
              ? "bg-success-soft border-success/30 text-success"
              : "bg-danger-soft border-danger/30 text-danger"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-danger shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-ink/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Role Legend + Search */}
      <div className="bg-surface border border-line rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-[11px] font-bold text-ink-subtle uppercase flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-accent-strong" />
            <span>Daftar Role Aktif ({assignableRoles.length})</span>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-2.5" />
            <Input unstyled
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, username, atau role..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-line-strong rounded-xl bg-surface text-ink"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {assignableRoles.map((r) => (
            <div
              key={r.id}
              title={r.description || r.name}
              className={`px-2.5 py-1 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 ${r.badgeColor}`}
            >
              <span>{r.code}</span>
              <span className="font-normal opacity-75 hidden sm:inline">
                - {r.name}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Create / Edit User Form */}
      {showForm && canManage && (
        <div className="bg-surface border-2 border-accent/30 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">
              {editId ? `Edit User: ${name}` : "Buat Akun User Baru"}
            </h3>
            <Button variant="unstyled"
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1 rounded-lg text-ink-subtle hover:text-ink-muted cursor-pointer"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <form onSubmit={handleSaveForm} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Username Login <span className="text-danger">*</span>
                </label>
                <Input unstyled
                  type="text"
                  required
                  disabled={Boolean(editId)}
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase())}
                  placeholder="budi_finance"
                  className={`w-full px-3 py-2 border border-line-strong rounded-lg font-mono ${
                    editId
                      ? "bg-soft text-ink-muted cursor-not-allowed"
                      : "bg-surface text-ink"
                  }`}
                />
              </div>

              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Nama Lengkap <span className="text-danger">*</span>
                </label>
                <Input unstyled
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Lengkap"
                  className="w-full px-3 py-2 border border-line-strong rounded-lg font-bold text-ink"
                />
              </div>

              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Email Pemulihan (Opsional)
                </label>
                <Input unstyled
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value.toLowerCase())}
                  placeholder="Kosongkan jika login username saja"
                  className="w-full px-3 py-2 border border-line-strong rounded-lg text-ink"
                />
              </div>

              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Nomor HP / WhatsApp
                </label>
                <Input unstyled
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+62 812-3456-7890"
                  className="w-full px-3 py-2 border border-line-strong rounded-lg font-mono text-ink"
                />
              </div>

              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Jabatan (Opsional)
                </label>
                <Input unstyled
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Otomatis dari role"
                  className="w-full px-3 py-2 border border-line-strong rounded-lg text-ink"
                />
              </div>

              <div>
                <label className="block font-bold text-ink-muted mb-1">
                  Password{" "}
                  {editId ? "(Kosongkan jika tetap)" : "(Minimal 6 karakter)"}
                </label>
                <PasswordInput
                  required={!editId}
                  minLength={editId && !password ? undefined : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editId ? "Biarkan kosong jika tetap" : "Minimal 6 karakter"}
                  className="font-mono"
                />
              </div>
            </div>

            {/* Personal Bank */}
            <div className="p-3 bg-canvas border border-line rounded-xl space-y-2">
              <div className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-accent-strong" />
                <span>
                  Rekening Bank Pribadi (Otomatis Prefill di Form Pengajuan Dana)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Nama Bank
                  </label>
                  <select
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full px-3 py-2 border border-line-strong rounded-lg bg-surface font-semibold text-ink cursor-pointer"
                  >
                    <option value="">-- Pilih Bank --</option>
                    {!hasCurrentBankInList && (
                      <option value={bankName}>{bankName}</option>
                    )}
                    {banks.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name} {b.code ? `(${b.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Nomor Rekening
                  </label>
                  <Input unstyled
                    type="text"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="Contoh: 8420918234"
                    className="w-full px-3 py-2 border border-line-strong rounded-lg bg-surface font-mono font-bold text-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-ink-muted mb-1">
                    Atas Nama Rekening
                  </label>
                  <Input unstyled
                    type="text"
                    value={accountHolder}
                    onChange={(e) => setAccountHolder(e.target.value)}
                    placeholder={name || "Nama Pemilik Rekening"}
                    className="w-full px-3 py-2 border border-line-strong rounded-lg bg-surface font-semibold text-ink"
                  />
                </div>
              </div>
            </div>

            {/* Multi-Role Picker */}
            <div>
              <label className="block font-bold text-ink-muted mb-2">
                Pilih Role (Bisa Lebih dari Satu / Multi-Role):
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {assignableRoles.map((r) => {
                  const checked = roleCodes.includes(r.code);
                  return (
                    <Button variant="unstyled"
                      type="button"
                      key={r.id}
                      onClick={() => toggleRoleInForm(r.code)}
                      className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2.5 cursor-pointer ${
                        checked
                          ? "border-info bg-accent-soft/70"
                          : "border-line hover:bg-canvas"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center mt-0.5 shrink-0 ${
                          checked
                            ? "bg-accent-strong text-white"
                            : "border border-line-strong bg-surface"
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-ink">{r.code}</div>
                        <div className="text-[11px] text-ink-muted truncate">
                          {r.name}
                        </div>
                      </div>
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-ink-muted">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                  />
                  <span>Akun Aktif</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-ink-muted">
                  <input
                    type="checkbox"
                    disabled={!email.trim()}
                    checked={Boolean(email.trim() && emailVerified)}
                    onChange={(e) => setEmailVerified(e.target.checked)}
                  />
                  <span>Email Terverifikasi (Untuk OTP Reset)</span>
                </label>
              </div>
              <div className="flex gap-2">
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 border border-line-strong rounded-xl text-ink-muted font-semibold cursor-pointer"
                >
                  Batal
                </Button>
                <Button variant="unstyled"
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-accent-strong hover:bg-accent-strong-hover text-white font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {submitting && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Simpan User</span>
                </Button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* User Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {visibleUsers.map((u) => {
          const isBusy = busyUserId === u.id;
          const isSelf = u.id === profileUser.id;
          const isProtected = u.isSystemDeveloper;
          const targetIsSuperOrDev =
            u.isSystemDeveloper ||
            u.roleCodes.includes("SUPERADMIN") ||
            u.roleCodes.includes("DEVELOPER");
          const canMutateUser =
            canManage && !isProtected && (isSuperOrDev || !targetIsSuperOrDev);

          return (
            <div
              key={u.id}
              className={`bg-surface border rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-3 ${
                !u.active ? "border-danger/30 bg-danger-soft/20 opacity-85" : "border-line"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-ink">
                      {u.name}
                    </span>
                    <span className="text-xs font-mono text-ink-subtle">
                      @{u.username}
                    </span>
                    {!u.active && (
                      <span className="px-2 py-0.5 rounded bg-danger-soft text-danger text-[10px] font-bold">
                        NONAKTIF
                      </span>
                    )}
                    {isProtected && (
                      <span className="px-2 py-0.5 rounded bg-ink text-white text-[10px] font-bold">
                        SYSTEM DEVELOPER
                      </span>
                    )}
                  </div>

                  {u.title && (
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {u.title}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 text-[11px] text-ink-muted mt-1 flex-wrap">
                    <Mail className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
                    {u.email ? (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-ink-muted">
                          {u.email}
                        </span>
                        {u.emailVerified ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-success-soft text-success border border-success/30 inline-flex items-center gap-0.5">
                            <ShieldCheck className="w-2.5 h-2.5" />
                            Verified
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-warning-soft text-warning border border-warning/30">
                            Not Verified
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-warning italic">
                        Email belum didaftarkan
                      </span>
                    )}
                  </div>

                  {u.phone && (
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-muted mt-0.5">
                      <Phone className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
                      <span className="font-mono text-ink-muted">{u.phone}</span>
                    </div>
                  )}

                  {u.bankName && u.accountNumber && (
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-muted mt-0.5 flex-wrap">
                      <CreditCard className="w-3.5 h-3.5 text-info shrink-0" />
                      <span className="font-mono text-ink font-semibold">
                        {u.bankName} - {u.accountNumber}
                      </span>
                      <span className="text-ink-muted">
                        ({u.accountHolder || u.name})
                      </span>
                    </div>
                  )}

                  <div className="text-[11px] text-ink-muted mt-1">
                    {u.roleCodes.length === 0 ? (
                      <span className="text-warning font-semibold">
                        Role masih kosong
                      </span>
                    ) : (
                      <span>Role aktif: {u.roleCodes.join(", ")}</span>
                    )}
                  </div>
                </div>

                {canMutateUser && (
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="unstyled"
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditForm(u)}
                      className="p-1.5 text-ink-subtle hover:text-accent-strong rounded-lg hover:bg-accent-soft cursor-pointer"
                      title="Edit Detail & Password"
                    >
                      <Edit3 className="w-4 h-4" />
                    </Button>
                    {!isSelf && (
                      <>
                        <Button variant="unstyled"
                          type="button"
                          disabled={isBusy}
                          onClick={() => toggleUserActive(u)}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            u.active
                              ? "text-ink-subtle hover:text-warning hover:bg-warning-soft"
                              : "text-success hover:bg-success-soft"
                          }`}
                          title={
                            u.active ? "Nonaktifkan User" : "Aktifkan Kembali"
                          }
                        >
                          {u.active ? (
                            <UserX className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4" />
                          )}
                        </Button>
                        <Button variant="unstyled"
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setDeleteModalError(null);
                            setDeleteTarget(u);
                          }}
                          className="p-1.5 text-ink-subtle hover:text-danger rounded-lg hover:bg-danger-soft cursor-pointer"
                          title="Hapus User"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Interactive Multi-Role Pills */}
              <div className="pt-2 border-t border-line flex flex-wrap gap-1.5">
                {assignableRoles.map((r) => {
                  const has = u.roleCodes.includes(r.code);
                  const badgeStyle =
                    roleByCode.get(r.code)?.badgeColor ?? r.badgeColor;
                  const disabled = !canMutateUser || isBusy;

                  return (
                    <Button variant="unstyled"
                      key={r.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => quickToggleRole(u, r.code)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 ${
                        disabled ? "cursor-default" : "cursor-pointer"
                      } ${
                        has
                          ? badgeStyle
                          : "bg-canvas text-ink-subtle border-line hover:border-line-strong hover:text-ink-muted"
                      }`}
                    >
                      {has && <Check className="w-3 h-3" />}
                      <span>{r.code}</span>
                    </Button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-ink/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-2xl shadow-2xl w-full max-w-md border border-line overflow-hidden">
            <div className="p-5 space-y-3">
              {deleteModalError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-danger-soft border border-danger/30 text-danger text-xs font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-danger shrink-0" />
                  <span>{deleteModalError}</span>
                </div>
              )}
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-danger-soft text-danger flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink">
                    Hapus Pengguna @{deleteTarget.username}
                  </h3>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                    Apakah Anda yakin ingin menghapus user{" "}
                    <strong>{deleteTarget.name}</strong>? Tindakan ini tidak
                    dapat dibatalkan.
                  </p>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-canvas border-t border-line flex justify-end gap-2 text-xs">
              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteModalError(null);
                }}
                className="px-4 py-2 rounded-xl border border-line-strong text-ink-muted font-semibold cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="button"
                disabled={busyUserId === deleteTarget.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-danger hover:bg-danger text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {busyUserId === deleteTarget.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Ya, Hapus User</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Self-Profile Modal */}
      <UserProfileModal
        currentUser={profileUser}
        roleCodes={profileRoles}
        isOpen={showProfileModal}
        banks={banks}
        onClose={() => setShowProfileModal(false)}
        onUpdated={(updated) => {
          setProfileUser(updated.user);
          setProfileRoles(updated.roleCodes);
          setUsers((prev) =>
            prev.map((item) =>
              item.id === updated.user.id
                ? {
                    ...item,
                    name: updated.user.name,
                    email: updated.user.email,
                    emailVerified: updated.user.emailVerified,
                    title: updated.user.title,
                    phone: updated.user.phone,
                    bankName: updated.user.bankName,
                    accountNumber: updated.user.accountNumber,
                    accountHolder: updated.user.accountHolder,
                  }
                : item
            )
          );
        }}
      />
    </div>
  );
}
