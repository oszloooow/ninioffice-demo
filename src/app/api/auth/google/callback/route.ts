import { isDemoMode } from "@/lib/demo-mode";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleRedirectUri,
  ensureGdriveBackupFolder,
  exchangeCodeForTokens,
  GDRIVE_OAUTH_STATE_COOKIE,
  getGoogleUserEmail,
} from "@/lib/gdrive";
import { handleApiError, requirePermission } from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import { getCompanyProfile } from "@/services/admin/company-service";
import { saveGdriveOAuthTokens } from "@/services/documents/gdrive-backup-service";

export const dynamic = "force-dynamic";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function resolveSafeOrigin(configuredUrl: string | undefined, requestOrigin: string | undefined): string {
  if (configuredUrl) {
    try {
      return new URL(configuredUrl).origin;
    } catch {
      // fall through to requestOrigin
    }
  }
  return requestOrigin || "*";
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = createHash("sha256").update(a, "utf8").digest();
  const hashB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(hashA, hashB);
}

function renderAuthResultHtml(
  success: boolean,
  message: string,
  fallbackUrl: string,
  targetOrigin: string
): NextResponse {
  const safeMessage = escapeHtml(message);

  const response = new NextResponse(
    `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>Google Drive ${success ? "Terhubung" : "Gagal"}</title>
  <style>
    body { font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: var(--canvas, Canvas); color: var(--ink, CanvasText); }
    .card { background: var(--surface, Canvas); padding: 28px 36px; border-radius: 18px; border: 1px solid currentColor; text-align: center; max-width: 400px; }
    .icon { width: 52px; height: 52px; margin: 0 auto 14px; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
    .success { background: color-mix(in srgb, green 14%, transparent); color: green; }
    .error { background: color-mix(in srgb, crimson 14%, transparent); color: crimson; }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon ${success ? "success" : "error"}">
      ${
        success
          ? `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
          : `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`
      }
    </div>
    <h3 style="margin: 0 0 8px; font-size: 16px;">${
      success
        ? "Google Drive Berhasil Terhubung"
        : "Gagal Menghubungkan Google Drive"
    }</h3>
    <p style="margin: 0 0 16px; font-size: 13px; opacity: 0.78; line-height: 1.5;">${safeMessage}</p>
    <p style="margin: 0; font-size: 11px; opacity: 0.6;">Jendela ini akan tertutup secara otomatis...</p>
  </div>
  <script>
    try {
      if (window.opener) {
        window.opener.postMessage(${safeJsonForScript({
          type: success ? "GDRIVE_AUTH_SUCCESS" : "GDRIVE_AUTH_ERROR",
          message,
        })}, ${safeJsonForScript(targetOrigin)});
        setTimeout(() => window.close(), 1200);
      } else {
        setTimeout(() => { window.location.href = ${safeJsonForScript(fallbackUrl)}; }, 1500);
      }
    } catch (e) {
      setTimeout(() => { window.location.href = ${safeJsonForScript(fallbackUrl)}; }, 1500);
    }
  </script>
</body>
</html>`,
    {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );

  response.cookies.set(GDRIVE_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}

export async function GET(request: NextRequest) {
  if (isDemoMode()) {
    return NextResponse.json({ ok: false, error: { code: "DEMO_MODE", message: "Tidak tersedia pada mode demo." } }, { status: 403 });
  }
  let actor: Awaited<ReturnType<typeof requirePermission>>;
  try {
    actor = await requirePermission(request, "backup.manage");
  } catch (err: unknown) {
    return handleApiError(err);
  }

  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "";
  const isLocal = host.includes("localhost") || host.includes("127.0.0.1");
  const proto = isLocal
    ? "http"
    : request.headers.get("x-forwarded-proto") || "https";
  const origin = host ? `${proto}://${host}` : undefined;
  const redirectUri = buildGoogleRedirectUri(origin);

  const configuredAppUrl =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  const baseUrl = (configuredAppUrl || origin || "").replace(/\/$/, "");
  const targetOrigin = resolveSafeOrigin(configuredAppUrl, origin);

  const sp = request.nextUrl.searchParams;
  const code = sp.get("code");
  const stateParam = sp.get("state") || "";
  const error = sp.get("error");
  const expectedState = request.cookies.get(GDRIVE_OAUTH_STATE_COOKIE)?.value || "";

  if (!expectedState || !stateParam || !timingSafeStringEqual(stateParam, expectedState)) {
    const msg = "Validasi CSRF state OAuth tidak valid atau telah kedaluwarsa.";
    return renderAuthResultHtml(
      false,
      msg,
      `${baseUrl}/settings?tab=backup&gdrive=error&msg=${encodeURIComponent(msg)}`,
      targetOrigin
    );
  }

  if (error || !code) {
    const errorMsg = error || "Otorisasi Google Drive dibatalkan atau ditolak.";
    return renderAuthResultHtml(
      false,
      errorMsg,
      `${baseUrl}/settings?tab=backup&gdrive=error&msg=${encodeURIComponent(errorMsg)}`,
      targetOrigin
    );
  }

  try {
    const company = await getCompanyProfile();
    const cleanCompanySlug =
      company.name.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28) ||
      "Niniworks";
    const backupFolderName = `${cleanCompanySlug}_PG_Backups`;

    const tokens = await exchangeCodeForTokens(code, redirectUri);
    if (!tokens.refreshToken) {
      throw new Error(
        "Google tidak mengembalikan refresh_token. Silakan cabut akses aplikasi di akun Google lalu hubungkan kembali."
      );
    }

    const accountEmail = await getGoogleUserEmail(tokens.accessToken);
    const folderId = await ensureGdriveBackupFolder(
      tokens.accessToken,
      backupFolderName
    );
    const ipAddress = await getRequestIp(request.headers);

    await saveGdriveOAuthTokens(
      {
        refreshToken: tokens.refreshToken,
        accountEmail,
        folderId,
        folderName: backupFolderName,
      },
      actor.user,
      ipAddress
    );

    return renderAuthResultHtml(
      true,
      `Akun ${accountEmail} berhasil terhubung. Folder '${backupFolderName}' siap menerima backup .sql.gz.`,
      `${baseUrl}/settings?tab=backup&gdrive=connected`,
      targetOrigin
    );
  } catch (err: unknown) {
    const errorMsg =
      err instanceof Error ? err.message : "Gagal menyimpan koneksi Google Drive.";
    return renderAuthResultHtml(
      false,
      errorMsg,
      `${baseUrl}/settings?tab=backup&gdrive=error&msg=${encodeURIComponent(errorMsg)}`,
      targetOrigin
    );
  }
}
