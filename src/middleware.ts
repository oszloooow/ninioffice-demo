import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const DEMO_SID_COOKIE = "office_demo_sid";

const PUBLIC_PATHS = [
  "/login",
  "/demo",
  "/api/demo",
  "/api/health",
  "/opengraph-image",
  "/api/auth",
  "/api/cron",
  "/_next",
  "/favicon.ico",
  "/robots.txt",
  "/brand",
  "/uploads",
  "/templates",
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Demo: tiap pengunjung diberi cookie sesi demo (menentukan database PGlite-nya).
 * Cookie diteruskan juga ke request yang sedang berjalan supaya route langsung memakainya.
 * Tanpa sesi login, `/` menampilkan Demo Hub; halaman lain diarahkan ke Hub.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  let sid = request.cookies.get(DEMO_SID_COOKIE)?.value;
  const isNewSid = !sid;
  if (!sid) sid = crypto.randomUUID();

  const forwarded = new Headers(request.headers);
  if (isNewSid) {
    const existing = forwarded.get("cookie");
    forwarded.set("cookie", `${existing ? `${existing}; ` : ""}${DEMO_SID_COOKIE}=${sid}`);
  }

  const finish = (res: NextResponse) => {
    if (isNewSid) {
      res.cookies.set(DEMO_SID_COOKIE, sid, {
        httpOnly: true,
        sameSite: "lax",
        secure: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
        path: "/",
      });
    }
    return res;
  };
  const next = () => finish(NextResponse.next({ request: { headers: forwarded } }));

  const hasSession = Boolean(getSessionCookie(request));

  if (pathname === "/" && !hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/demo";
    return finish(NextResponse.rewrite(url, { request: { headers: forwarded } }));
  }

  if (isPublicPath(pathname)) return next();

  if (!hasSession) {
    if (pathname.startsWith("/api/")) {
      return finish(
        NextResponse.json(
          { error: "Unauthorized: silakan login terlebih dahulu." },
          { status: 401 }
        )
      );
    }
    const loginUrl = new URL("/demo", process.env.BETTER_AUTH_URL || request.url);
    return finish(NextResponse.redirect(loginUrl));
  }

  return next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|brand/|uploads/|templates/).*)",
  ],
};
