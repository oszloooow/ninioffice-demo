import { isDemoMode } from "@/lib/demo-mode";
import nodemailer from "nodemailer";
import { getEnv } from "@/lib/env";

export interface SendOtpEmailDetails {
  companySubtitle?: string;
  companyAddress?: string;
  companyCity?: string;
  companyEmail?: string;
  companyPhone?: string;
  logoUrl?: string;
  purpose?: string;
  expiresInMinutes?: number;
}

export interface SendOtpEmailResult {
  sent: boolean;
  previewCode?: string;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCompanyInitials(name: string): string {
  const cleaned = name
    .replace(/^(PT|CV|UD)\.?\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return "PT";
  if (cleaned.length === 1) return cleaned[0].slice(0, 2).toUpperCase();
  return (cleaned[0][0] + cleaned[1][0]).toUpperCase();
}

/**
 * Returns true when SMTP credentials are present in validated environment config.
 */
export function isSmtpConfigured(): boolean {
  const currentEnv = getEnv();
  return Boolean(currentEnv.SMTP_USER && currentEnv.SMTP_PASS);
}

function createSmtpTransporter() {
  const currentEnv = getEnv();
  const user = currentEnv.SMTP_USER?.trim();
  const pass = currentEnv.SMTP_PASS?.replace(/\s+/g, "");
  if (!user || !pass) {
    return null;
  }

  const host = currentEnv.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = currentEnv.SMTP_PORT ?? 465;
  const secure = port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

/**
 * Builds an HTML email template for 6-digit Email OTP verification with company branding.
 */
export function buildOtpEmailHtml(params: {
  code: string;
  recipientName: string;
  companyName: string;
  details?: SendOtpEmailDetails;
}): string {
  const { code, recipientName, companyName, details = {} } = params;
  const {
    companySubtitle = "",
    companyAddress = "",
    companyCity = "",
    companyEmail = "",
    companyPhone = "",
    logoUrl = "",
    purpose = "Pemulihan Password Akun",
    expiresInMinutes = 15,
  } = details;

  const currentYear = new Date().getFullYear();
  const safeCompanyName = escapeHtml(companyName);
  const safeRecipient = escapeHtml(recipientName || "Pengguna");
  const safeSubtitle = escapeHtml(companySubtitle);
  const safePurpose = escapeHtml(purpose);
  const safeAddress = escapeHtml(
    [companyAddress, companyCity].filter(Boolean).join(", ")
  );
  const safeContacts = escapeHtml(
    [companyEmail, companyPhone].filter(Boolean).join(" | ")
  );
  const initials = escapeHtml(getCompanyInitials(companyName));
  const safeCode = escapeHtml(code);
  const formattedCode =
    safeCode.length === 6 ? `${safeCode.slice(0, 3)} ${safeCode.slice(3)}` : safeCode;

  const hasSafeLogoUrl =
    typeof logoUrl === "string" &&
    (logoUrl.startsWith("https://") || logoUrl.startsWith("http://"));

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Kode OTP ${safeCompanyName}</title>
</head>
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
<body style="margin: 0; padding: 0; background-color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #1e293b;">
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0f172a; padding: 40px 16px;">
    <tr>
      <td align="center">
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 520px; background-color: #ffffff; border-radius: 20px; overflow: hidden;">
          <tr>
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
            <td style="background: linear-gradient(135deg, #090d16 0%, #1e293b 100%); padding: 32px; text-align: center; border-bottom: 2px solid #2563eb;">
              ${
                hasSafeLogoUrl
                  ? `<div style="margin-bottom: 14px;"><img src="${escapeHtml(logoUrl)}" alt="${safeCompanyName}" style="max-height: 48px; max-width: 180px; object-fit: contain;" /></div>`
// nini-ignore: email HTML inline style tidak mendukung CSS variable
                  : `<div style="display: inline-block; width: 44px; height: 44px; line-height: 44px; border-radius: 12px; background: #2563eb; color: #ffffff; font-size: 18px; font-weight: 800; margin-bottom: 12px;">${initials}</div>`
              }
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
              <h1 style="margin: 0; font-size: 19px; font-weight: 800; color: #ffffff;">${safeCompanyName}</h1>
// nini-ignore: email HTML inline style tidak mendukung CSS variable
              ${safeSubtitle ? `<p style="margin: 6px 0 0; font-size: 12px; color: #94a3b8;">${safeSubtitle}</p>` : ""}
              <div style="margin-top: 14px;">
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
                <span style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background-color: rgba(37, 99, 235, 0.2); border: 1px solid rgba(59, 130, 246, 0.4); font-size: 11px; font-weight: 700; color: #60a5fa; text-transform: uppercase;">${safePurpose}</span>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px;">
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
              <p style="margin: 0 0 16px; font-size: 15px; color: #334155;">Halo <strong style="color: #0f172a;">${safeRecipient}</strong>,</p>
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
              <p style="margin: 0 0 24px; font-size: 14px; color: #475569; line-height: 1.6;">
// nini-ignore: email HTML inline style tidak mendukung CSS variable
                Gunakan kode verifikasi sekali pakai (OTP) berikut untuk melanjutkan <strong>${safePurpose.toLowerCase()}</strong> pada portal <strong style="color: #0f172a;">${safeCompanyName}</strong>:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin: 24px 0;">
                <tr>
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
                  <td align="center" style="background: #f8fafc; border: 2px dashed #cbd5e1; border-radius: 14px; padding: 24px 16px;">
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
                    <div style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 8px;">Kode Verifikasi (OTP)</div>
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
                    <div style="font-family: 'Courier New', Courier, monospace; font-size: 36px; font-weight: 900; letter-spacing: 6px; color: #1d4ed8;">${formattedCode}</div>
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
                    <div style="font-size: 12px; color: #64748b; margin-top: 10px;">Berlaku selama <strong style="color: #0f172a;">${expiresInMinutes} menit</strong></div>
                  </td>
                </tr>
              </table>
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
              <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.5;">
                Jangan berikan kode ini kepada siapa pun. Jika Anda tidak merasa melakukan permintaan ini, abaikan email ini.
              </p>
            </td>
          </tr>
          <tr>
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
            <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px 32px; text-align: center;">
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
              <p style="margin: 0; font-size: 12px; font-weight: 700; color: #475569;">${safeCompanyName}</p>
// nini-ignore: email HTML inline style tidak mendukung CSS variable
              ${safeAddress ? `<p style="margin: 4px 0 0; font-size: 11px; color: #64748b;">${safeAddress}</p>` : ""}
// nini-ignore: email HTML inline style tidak mendukung CSS variable
              ${safeContacts ? `<p style="margin: 4px 0 0; font-size: 11px; color: #64748b;">${safeContacts}</p>` : ""}
/* nini-ignore: email HTML inline style tidak mendukung CSS variable */
              <p style="margin: 12px 0 0; font-size: 10px; color: #94a3b8;">&copy; ${currentYear} ${safeCompanyName}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Sends a 6-digit OTP email via configured SMTP, returning a preview code only outside production.
 */
export async function sendOtpEmail(
  to: string,
  code: string,
  recipientName: string,
  companyName?: string,
  details?: SendOtpEmailDetails
): Promise<SendOtpEmailResult> {
  const resolvedCompanyName =
    companyName?.trim() || "Sistem Manajemen Perusahaan";
  const resolvedDetails: SendOtpEmailDetails = {
    purpose: "Pemulihan Password Akun",
    expiresInMinutes: 15,
    ...details,
  };

  if (isDemoMode()) {
    // Demo: email tidak pernah dikirim; kode ditampilkan di layar.
    return {
      sent: false,
      previewCode: code,
      error: "Mode demo: email tidak dikirim. Gunakan kode yang tampil di layar.",
    };
  }

  const transporter = createSmtpTransporter();
  if (!transporter) {
    return {
      sent: false,
      ...(process.env.NODE_ENV !== "production" ? { previewCode: code } : {}),
      error:
        "SMTP belum dikonfigurasi di environment (SMTP_USER dan SMTP_PASS belum diset).",
    };
  }

  const currentEnv = getEnv();
  const senderUser = currentEnv.SMTP_USER?.trim() || "";
  const fromName =
    process.env.SMTP_FROM_NAME?.trim() || resolvedCompanyName;
  const safeFromName = fromName.replace(/["\r\n]/g, "");

  const html = buildOtpEmailHtml({
    code,
    recipientName,
    companyName: resolvedCompanyName,
    details: resolvedDetails,
  });

  const text = [
    `Halo ${recipientName || "Pengguna"},`,
    "",
    `Berikut kode OTP untuk ${resolvedDetails.purpose?.toLowerCase()} pada portal ${resolvedCompanyName}:`,
    `KODE OTP: ${code}`,
    `Berlaku selama ${resolvedDetails.expiresInMinutes} menit.`,
    "",
    "Jangan berikan kode ini kepada siapa pun.",
  ].join("\n");

  try {
    await transporter.sendMail({
      from: `"${safeFromName}" <${senderUser}>`,
      to,
      subject: `[${code}] Kode OTP ${resolvedDetails.purpose} - ${resolvedCompanyName}`,
      html,
      text,
    });
    return { sent: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[email] Failed to send OTP email:", message);
    return { sent: false, error: message };
  }
}
