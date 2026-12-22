"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/session";
import { PasswordInput } from "@/ui/niniworks/secret-input";

export interface BankOption {
  id: string;
  name: string;
  code: string | null;
}

export interface ProfileUpdatedPayload {
  user: SessionUser;
  roleCodes: string[];
  permissions: string[];
  isSuperOrDev: boolean;
}

interface UserProfileModalProps {
  currentUser: SessionUser;
  roleCodes: string[];
  isOpen: boolean;
  initialTab?: "profile" | "password";
  banks?: BankOption[];
  onClose: () => void;
  onUpdated?: (updated: ProfileUpdatedPayload) => void;
}

export default function UserProfileModal({
  currentUser,
  roleCodes,
  isOpen,
  initialTab = "profile",
  banks = [],
  onClose,
  onUpdated,
}: UserProfileModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"profile" | "password">(
    initialTab
  );

  // Profile fields
  const [name, setName] = useState(currentUser.name);
  const [email, setEmail] = useState(currentUser.email);
  const [phone, setPhone] = useState(currentUser.phone ?? "");
  const [title, setTitle] = useState(currentUser.title ?? "");
  const [bankName, setBankName] = useState(currentUser.bankName ?? "");
  const [accountNumber, setAccountNumber] = useState(
    currentUser.accountNumber ?? ""
  );
  const [accountHolder, setAccountHolder] = useState(
    currentUser.accountHolder ?? ""
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Password fields
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    const opening = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!opening) return;

    setActiveTab(initialTab);
    setName(currentUser.name);
    setEmail(currentUser.email);
    setPhone(currentUser.phone ?? "");
    setTitle(currentUser.title ?? "");
    setBankName(currentUser.bankName ?? "");
    setAccountNumber(currentUser.accountNumber ?? "");
    setAccountHolder(currentUser.accountHolder ?? "");
    setProfileMsg(null);
    setPasswordMsg(null);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }, [isOpen, initialTab, currentUser]);

  if (!isOpen) return null;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setProfileMsg({ type: "error", text: "Nama lengkap wajib diisi." });
      return;
    }

    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || null,
          title: title.trim() || null,
          bankName: bankName.trim() || null,
          accountNumber: accountNumber.trim() || null,
          accountHolder: accountHolder.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        user?: SessionUser;
        roleCodes?: string[];
        permissions?: string[];
        isSuperOrDev?: boolean;
      };
      if (!res.ok || !json.ok || !json.user) {
        setProfileMsg({
          type: "error",
          text: json.error || "Gagal memperbarui profil.",
        });
        return;
      }

      setProfileMsg({
        type: "success",
        text: "Profil dan data rekening berhasil diperbarui.",
      });
      onUpdated?.({
        user: json.user,
        roleCodes: json.roleCodes ?? roleCodes,
        permissions: json.permissions ?? [],
        isSuperOrDev: Boolean(json.isSuperOrDev),
      });
      router.refresh();
    } catch {
      setProfileMsg({
        type: "error",
        text: "Gagal terhubung ke server.",
      });
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPassword) {
      setPasswordMsg({
        type: "error",
        text: "Password saat ini wajib diisi.",
      });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordMsg({
        type: "error",
        text: "Password baru minimal 6 karakter.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({
        type: "error",
        text: "Konfirmasi password baru tidak cocok.",
      });
      return;
    }

    setPasswordSaving(true);
    setPasswordMsg(null);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setPasswordMsg({
          type: "error",
          text: json.error || "Gagal mengganti password.",
        });
        return;
      }

      setPasswordMsg({
        type: "success",
        text: "Password akun Anda berhasil diperbarui.",
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setPasswordMsg({
        type: "error",
        text: "Gagal terhubung ke server.",
      });
    } finally {
      setPasswordSaving(false);
    }
  }

  const hasCurrentBankInOptions =
    !bankName || banks.some((b) => b.name === bankName);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl border border-line overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-strong text-white flex items-center justify-center font-extrabold text-sm uppercase">
              {currentUser.name.charAt(0) || "U"}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm sm:text-base leading-tight">
                  {currentUser.name}
                </h3>
                <span className="text-[11px] font-mono text-slate-300">
                  @{currentUser.username}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Pengaturan Profil Pribadi, Rekening &amp; Keamanan Akun
              </p>
            </div>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-subtle hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-line bg-canvas px-5 pt-2 gap-3 text-xs font-bold">
          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveTab("profile")}
            className={`pb-2.5 px-2 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === "profile"
                ? "border-blue-600 text-accent-strong"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span>Profil &amp; Rekening</span>
          </Button>
          <Button variant="unstyled"
            type="button"
            onClick={() => setActiveTab("password")}
            className={`pb-2.5 px-2 border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === "password"
                ? "border-blue-600 text-accent-strong"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Ganti Password</span>
          </Button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {activeTab === "profile" ? (
            <>
              {profileMsg && (
                <div
                  role="alert"
                  className={`p-3 rounded-xl font-semibold flex items-center gap-2 border ${
                    profileMsg.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-rose-50 text-rose-800 border-rose-200"
                  }`}
                >
                  {profileMsg.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  )}
                  <span>{profileMsg.text}</span>
                </div>
              )}

              {/* Read-only Role Summary */}
              <div className="p-3.5 bg-canvas rounded-xl border border-line space-y-2">
                <div className="text-[11px] font-bold text-ink-muted uppercase flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-accent-strong" />
                  <span>Role Aktif Anda (Dikelola Superadmin)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {roleCodes.length > 0 ? (
                    roleCodes.map((code) => (
                      <span
                        key={code}
                        className="px-2.5 py-1 rounded-lg border bg-white border-line text-accent-strong font-bold text-[11px]"
                      >
                        {code}
                      </span>
                    ))
                  ) : (
                    <span className="text-amber-600 italic">
                      Belum memiliki role.
                    </span>
                  )}
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Username Login
                    </label>
                    <Input unstyled
                      type="text"
                      disabled
                      value={currentUser.username}
                      className="w-full px-3 py-2 bg-slate-100 border border-line rounded-xl text-ink-muted font-mono cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Nama Lengkap <span className="text-rose-500">*</span>
                    </label>
                    <Input unstyled
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-ink font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-ink-subtle" />
                        <span>Email Pemulihan</span>
                      </span>
                      {currentUser.email &&
                        (currentUser.emailVerified ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-bold">
                            <ShieldCheck className="w-3 h-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="text-[10px] text-amber-700 font-bold">
                            Not Verified
                          </span>
                        ))}
                    </label>
                    <Input unstyled
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Opsional (kosongkan jika login username)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-ink-subtle" />
                      <span>Nomor WhatsApp / HP</span>
                    </label>
                    <Input unstyled
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+62 812-3456-7890"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Jabatan / Title (Opsional)
                  </label>
                  <Input unstyled
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Contoh: Finance & Tax"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-ink"
                  />
                </div>

                {/* Personal Bank Details */}
                <div className="p-3.5 bg-canvas border border-line rounded-xl space-y-2.5">
                  <div className="font-bold text-slate-700 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-accent-strong" />
                    <span>Rekening Bank Pribadi (Prefill Pengajuan Dana)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-ink-muted mb-1">
                        Nama Bank
                      </label>
                      {banks.length > 0 ? (
                        <select
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-ink font-semibold cursor-pointer"
                        >
                          <option value="">-- Pilih Bank --</option>
                          {!hasCurrentBankInOptions && (
                            <option value={bankName}>{bankName}</option>
                          )}
                          {banks.map((b) => (
                            <option key={b.id} value={b.name}>
                              {b.name} {b.code ? `(${b.code})` : ""}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input unstyled
                          type="text"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          placeholder="Bank Central Asia (BCA)"
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-ink"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-ink-muted mb-1">
                        Nomor Rekening
                      </label>
                      <Input unstyled
                        type="text"
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="8420918234"
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-mono font-bold text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-ink-muted mb-1">
                        Atas Nama
                      </label>
                      <Input unstyled
                        type="text"
                        value={accountHolder}
                        onChange={(e) => setAccountHolder(e.target.value)}
                        placeholder={name || "Pemilik Rekening"}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-ink"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-1 flex justify-end">
                  <Button variant="unstyled"
                    type="submit"
                    disabled={profileSaving}
                    className="px-5 py-2.5 bg-accent-strong hover:bg-accent-strong-hover text-white font-bold rounded-xl shadow-xs cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 transition"
                  >
                    {profileSaving && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Simpan Perubahan Profil</span>
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <>
              {passwordMsg && (
                <div
                  role="alert"
                  className={`p-3 rounded-xl font-semibold flex items-center gap-2 border ${
                    passwordMsg.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-rose-50 text-rose-800 border-rose-200"
                  }`}
                >
                  {passwordMsg.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  )}
                  <span>{passwordMsg.text}</span>
                </div>
              )}

              <form onSubmit={handleChangePassword} className="space-y-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Password Saat Ini <span className="text-rose-500">*</span>
                  </label>
                  <PasswordInput
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Masukkan password saat ini"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Password Baru <span className="text-rose-500">*</span>
                  </label>
                  <PasswordInput
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Konfirmasi Password Baru{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <PasswordInput
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ketik ulang password baru"
                  />
                </div>

                <div className="pt-1 flex justify-end">
                  <Button variant="unstyled"
                    type="submit"
                    disabled={passwordSaving}
                    className="px-5 py-2.5 bg-accent-strong hover:bg-accent-strong-hover text-white font-bold rounded-xl shadow-xs cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 transition"
                  >
                    {passwordSaving && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Perbarui Password</span>
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-canvas border-t border-line flex justify-end">
          <Button variant="unstyled"
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl font-bold text-xs cursor-pointer hover:bg-white transition"
          >
            Tutup
          </Button>
        </div>
      </div>
    </div>
  );
}
