"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { BrandFooter } from "@/ui/niniworks/brand-footer";
import { PasswordInput } from "@/ui/niniworks/secret-input";

export interface LoginCompanyBrand {
  name: string;
  subtitle: string;
  logoUrl: string;
  nib: string;
  npwp: string;
}

interface LoginFormProps {
  company: LoginCompanyBrand;
}

function deriveCompanyShortName(name: string): string {
  const cleaned = name
    .replace(/^(PT|CV|UD)\.?\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return "PT";
  return cleaned
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 4);
}

export default function LoginForm({ company }: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next") || "/";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forgot Password Email OTP Modal State
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotUsername, setForgotUsername] = useState("");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotOtp, setForgotOtp] = useState("");
  const [forgotOtpSent, setForgotOtpSent] = useState(false);
  const [forgotOtpVerified, setForgotOtpVerified] = useState(false);
  const [forgotResetToken, setForgotResetToken] = useState("");
  const [forgotSendingOtp, setForgotSendingOtp] = useState(false);
  const [forgotVerifyingOtp, setForgotVerifyingOtp] = useState(false);
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState("");
  const [forgotError, setForgotError] = useState("");
  const [forgotSuccess, setForgotSuccess] = useState("");
  const [forgotSubmitting, setForgotSubmitting] = useState(false);

  const companyShortName = deriveCompanyShortName(company.name);

  function openForgotModal() {
    setShowForgotModal(true);
    setForgotError("");
    setForgotSuccess("");
    setForgotUsername(username.trim());
    setForgotEmail("");
    setForgotOtp("");
    setForgotOtpSent(false);
    setForgotOtpVerified(false);
    setForgotResetToken("");
    setForgotNewPassword("");
    setForgotConfirmPassword("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername || !password) {
      setError("Username dan password wajib diisi.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      const result = await authClient.signIn.username({
        username: cleanUsername,
        password,
      });

      if (result.error) {
        const status = result.error.status;
        if (status === 429) {
          setError(
            result.error.message ||
              "Terlalu banyak percobaan login gagal. Silakan coba lagi beberapa saat."
          );
        } else if (status === 403) {
          setError(
            result.error.message ||
              "Akun Anda dinonaktifkan. Silakan hubungi Superadmin."
          );
        } else {
          setError("Username atau password salah.");
        }
        setLoading(false);
        return;
      }

      const safeNext =
        nextParam.startsWith("/") && !nextParam.startsWith("//")
          ? nextParam
          : "/";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server autentikasi.");
      setLoading(false);
    }
  }

  async function handleSendResetOtp() {
    setForgotError("");
    setForgotSuccess("");
    if (!forgotUsername.trim()) {
      setForgotError("Masukkan username akun terlebih dahulu.");
      return;
    }
    if (!forgotEmail.trim()) {
      setForgotError("Masukkan alamat email pemulihan terlebih dahulu.");
      return;
    }

    setForgotSendingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: forgotUsername.trim().toLowerCase(),
          email: forgotEmail.trim().toLowerCase(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        emailSent?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.ok || json.emailSent === false) {
        setForgotOtpSent(false);
        setForgotError(
          json.error ||
            json.message ||
            "Gagal mengirimkan kode OTP ke email Anda."
        );
      } else {
        setForgotOtpSent(true);
        setForgotOtpVerified(false);
        setForgotResetToken("");
        setForgotSuccess(
          json.message || "Kode OTP telah dikirimkan ke email Anda."
        );
      }
    } catch {
      setForgotError("Gagal menghubungi server.");
    } finally {
      setForgotSendingOtp(false);
    }
  }

  async function handleVerifyOtp() {
    setForgotError("");
    setForgotSuccess("");
    if (forgotOtp.trim().length !== 6) {
      setForgotError("Masukkan 6 digit kode OTP terlebih dahulu.");
      return;
    }

    setForgotVerifyingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: forgotUsername.trim().toLowerCase(),
          email: forgotEmail.trim().toLowerCase(),
          otp: forgotOtp.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        resetToken?: string;
      };
      if (!res.ok || !json.ok) {
        setForgotOtpVerified(false);
        setForgotError(json.error || "Kode OTP tidak valid.");
      } else {
        setForgotOtpVerified(true);
        setForgotResetToken(json.resetToken || "");
        setForgotSuccess(json.message || "OTP berhasil diverifikasi.");
      }
    } catch {
      setForgotError("Gagal menghubungi server.");
    } finally {
      setForgotVerifyingOtp(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setForgotError("");
    setForgotSuccess("");

    if (!forgotOtpVerified && forgotOtp.trim().length !== 6) {
      setForgotError("Masukkan 6 digit kode OTP yang telah dikirim ke email.");
      return;
    }
    if (forgotNewPassword.length < 6) {
      setForgotError("Password baru minimal 6 karakter.");
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError("Konfirmasi password baru tidak cocok.");
      return;
    }

    setForgotSubmitting(true);
    try {
      const res = await fetch("/api/auth/otp/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: forgotUsername.trim().toLowerCase(),
          email: forgotEmail.trim().toLowerCase(),
          ...(forgotOtp.trim().length === 6 ? { otp: forgotOtp.trim() } : {}),
          ...(forgotResetToken ? { resetToken: forgotResetToken } : {}),
          newPassword: forgotNewPassword,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.ok) {
        setForgotError(json.error || "Gagal mereset password.");
      } else {
        setForgotSuccess(json.message || "Password berhasil direset.");
        setTimeout(() => {
          setShowForgotModal(false);
          setUsername(forgotUsername.trim().toLowerCase());
          setPassword("");
          setForgotOtp("");
          setForgotOtpSent(false);
          setForgotOtpVerified(false);
          setForgotResetToken("");
        }, 1500);
      }
    } catch {
      setForgotError("Gagal menghubungi server.");
    } finally {
      setForgotSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col justify-center items-center p-4 gap-4">
      <div className="w-full max-w-4xl grid md:grid-cols-5 bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-800/20">
        {/* Left Branding Panel */}
        <div className="md:col-span-2 bg-ink text-on-accent p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-5">
              {company.logoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={company.logoUrl}
                  alt={company.name}
                  className="w-11 h-11 rounded-xl object-contain bg-white p-1"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center">
                  <Building2 className="w-5 h-5 text-blue-300" />
                </div>
              )}
              <div>
                <div className="text-xs font-extrabold tracking-wider text-blue-200 uppercase">
                  {company.name}
                </div>
                <div className="text-[11px] text-slate-400">
                  {company.subtitle || "General Contractor & Supplier Portal"}
                </div>
              </div>
            </div>

            <div className="flex items-baseline gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight">
                Super Smart
              </h1>
              <span className="text-sm font-extrabold text-blue-300">
                for {companyShortName}
              </span>
            </div>
            <p className="text-[11px] text-blue-200/90 font-medium mt-1 leading-snug">
              Sistem Utama Pengelolaan, Evaluasi, Rekapitulasi, serta Monitoring
              Akuntansi, Rekening, dan Transaksi
            </p>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              Portal operasional terpadu {company.name} untuk Project &amp; PO,
              Pengajuan Dana, Jurnal Umum, dan Laporan Keuangan.
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-white/10 text-[11px] text-slate-300 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Multi-Role Access Control (Tanpa Registrasi Publik)</span>
            </div>
            {(company.nib || company.npwp) && (
              <div className="text-[10px] text-slate-400">
                {company.nib ? `NIB: ${company.nib}` : ""}
                {company.nib && company.npwp ? " · " : ""}
                {company.npwp ? `NPWP: ${company.npwp}` : ""}
              </div>
            )}
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="md:col-span-3 p-6 sm:p-8 flex flex-col justify-center">
          <h2 className="text-lg font-bold text-slate-900">Masuk ke Portal</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Masukkan kredensial akun internal yang dikelola oleh Superadmin.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-bold text-slate-600 mb-1"
              >
                Username
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <Input unstyled
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username Anda"
                  className="w-full pl-10 pr-4 py-2.5 text-base sm:text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-bold text-slate-600"
                >
                  Password
                </label>
                <Button variant="unstyled"
                  type="button"
                  onClick={openForgotModal}
                  className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer transition"
                >
                  Lupa Password?
                </Button>
              </div>
              <PasswordInput
                id="login-password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password Anda"
              />
            </div>

            <Button variant="unstyled"
              type="submit"
              disabled={loading}
              className="w-full min-h-11 py-2.5 px-4 bg-accent-strong hover:bg-accent-strong-hover disabled:opacity-50 text-on-accent font-bold text-sm rounded-control border-[1.5px] border-line-strong flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>{loading ? "Memverifikasi..." : "Masuk Portal"}</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </form>
        </div>
      </div>

      {/* Modal Lupa / Reset Password dengan Email OTP */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    Pemulihan Password Akun
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Verifikasi username &amp; email terdaftar via OTP
                  </p>
                </div>
              </div>
              <Button variant="unstyled"
                type="button"
                aria-label="Tutup modal pemulihan password"
                onClick={() => setShowForgotModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {forgotError && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold leading-relaxed"
              >
                {forgotError}
              </div>
            )}

            {forgotSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{forgotSuccess}</span>
              </div>
            )}

            <form onSubmit={handleResetPassword} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Username Akun <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <Input unstyled
                    type="text"
                    required
                    value={forgotUsername}
                    onChange={(e) => setForgotUsername(e.target.value)}
                    placeholder="Contoh: pakel / username anda"
                    className="w-full pl-9 pr-3 h-10 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Email Pemulihan Terdaftar{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <Input unstyled
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="Email eksternal terverifikasi"
                      className="w-full pl-9 pr-3 h-10 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
                    />
                  </div>
                  <Button variant="unstyled"
                    type="button"
                    onClick={handleSendResetOtp}
                    disabled={
                      forgotSendingOtp ||
                      !forgotEmail.trim() ||
                      !forgotUsername.trim()
                    }
                    className="px-3 min-h-10 bg-ink hover:bg-ink/90 text-on-accent font-semibold rounded-control text-xs whitespace-nowrap cursor-pointer disabled:opacity-50 transition"
                  >
                    {forgotSendingOtp
                      ? "Mengirim..."
                      : forgotOtpSent
                        ? "Kirim Ulang OTP"
                        : "Kirim OTP"}
                  </Button>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Hanya berlaku untuk akun non-developer dengan email eksternal
                  terverifikasi.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Kode OTP 6-Digit <span className="text-rose-500">*</span>
                </label>
                <div className="flex gap-2">
                  <Input unstyled
                    type="text"
                    maxLength={6}
                    required={!forgotOtpVerified}
                    value={forgotOtp}
                    onChange={(e) =>
                      setForgotOtp(e.target.value.replace(/[^0-9]/g, ""))
                    }
                    placeholder="Masukkan 6 digit angka dari email"
                    className="flex-1 px-3.5 h-10 border border-slate-300 rounded-xl text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-900"
                  />
                  <Button variant="unstyled"
                    type="button"
                    onClick={handleVerifyOtp}
                    disabled={forgotVerifyingOtp || forgotOtp.trim().length !== 6}
                    className="px-3 h-10 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-xl text-xs whitespace-nowrap cursor-pointer disabled:opacity-50 transition"
                  >
                    {forgotVerifyingOtp ? "Cek..." : "Verifikasi"}
                  </Button>
                </div>
              </div>

              <div className="pt-1 border-t border-slate-100">
                <label className="block font-bold text-slate-700 mb-1">
                  Password Baru <span className="text-rose-500">*</span>
                </label>
                <PasswordInput
                  required
                  minLength={6}
                  value={forgotNewPassword}
                  onChange={(e) => setForgotNewPassword(e.target.value)}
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
                  value={forgotConfirmPassword}
                  onChange={(e) => setForgotConfirmPassword(e.target.value)}
                  placeholder="Ketik ulang password baru"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <Button variant="unstyled"
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-600 rounded-xl font-semibold text-xs cursor-pointer hover:bg-slate-50 transition"
                >
                  Batal
                </Button>
                <Button variant="unstyled"
                  type="submit"
                  disabled={forgotSubmitting}
                  className="px-5 min-h-10 bg-accent-strong hover:bg-accent-strong-hover text-on-accent font-bold text-xs rounded-control border-[1.5px] border-line-strong cursor-pointer disabled:opacity-50 transition"
                >
                  {forgotSubmitting ? "Memverifikasi..." : "Reset Password"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <BrandFooter />
    </div>
  );
}
