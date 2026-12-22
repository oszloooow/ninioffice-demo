import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { DEMO_PASSWORD, DEMO_USERS } from "@/db/seed-demo";

export const dynamic = "force-dynamic";

/** Masuk otomatis sebagai peran demo: `/demo/enter?target=owner`. */
export async function GET(request: NextRequest) {
  const target = request.nextUrl.searchParams.get("target") ?? "";
  const role = DEMO_USERS.find((u) => u.username === target);
  const base = process.env.BETTER_AUTH_URL || request.url;
  if (!role) return NextResponse.redirect(new URL("/demo", base));

  try {
    await auth.api.signInUsername({
      body: { username: role.username, password: DEMO_PASSWORD },
      headers: await headers(),
    });
  } catch {
    return NextResponse.redirect(new URL("/demo?error=masuk", base));
  }
  return NextResponse.redirect(new URL("/", base));
}
