import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const PUBLIC_PATHS = [
  "/login",
  "/api/health",
  "/opengraph-image",
  "/api/auth",
  "/api/cron",
  "/_next",
  "/favicon.ico",
  "/uploads",
  "/templates",
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Enforces Better Auth session cookie presence on protected dashboard and API routes.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Unauthorized: silakan login terlebih dahulu." },
        { status: 401 }
      );
    }

    // Di belakang Nginx, request.url berisi alamat internal server.
    const loginUrl = new URL("/login", process.env.BETTER_AUTH_URL || request.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|uploads/|templates/).*)",
  ],
};
