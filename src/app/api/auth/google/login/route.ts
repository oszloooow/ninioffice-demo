import { isDemoMode } from "@/lib/demo-mode";
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleRedirectUri,
  GDRIVE_OAUTH_STATE_COOKIE,
  generateOAuthStateToken,
  getGoogleConsentUrl,
} from "@/lib/gdrive";
import { handleApiError, requirePermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

function resolveRequestOrigin(request: NextRequest): {
  origin?: string;
  isHttps: boolean;
} {
  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "";
  const isLocal = host.includes("localhost") || host.includes("127.0.0.1");
  const proto = isLocal
    ? "http"
    : request.headers.get("x-forwarded-proto") || "https";
  return {
    origin: host ? `${proto}://${host}` : undefined,
    isHttps: proto === "https",
  };
}

export async function GET(request: NextRequest) {
  if (isDemoMode()) {
    return NextResponse.json({ ok: false, error: { code: "DEMO_MODE", message: "Tidak tersedia pada mode demo." } }, { status: 403 });
  }
  try {
    await requirePermission(request, "backup.manage");

    const { origin, isHttps } = resolveRequestOrigin(request);
    const redirectUri = buildGoogleRedirectUri(origin);
    const state = generateOAuthStateToken();
    const consentUrl = getGoogleConsentUrl(redirectUri, state);

    const response = NextResponse.redirect(consentUrl);
    response.cookies.set(GDRIVE_OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 600,
    });
    return response;
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
