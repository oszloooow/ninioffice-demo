import { NextRequest, NextResponse } from "next/server";
import { DEMO_SID_COOKIE, resetSid } from "@/db/demo-sessions";

export const dynamic = "force-dynamic";

/** Reset data demo milik pemanggil saja. Sesi login ikut terhapus; pengunjung kembali ke Demo Hub. */
export async function POST(request: NextRequest) {
  const sid = request.cookies.get(DEMO_SID_COOKIE)?.value;
  if (sid) await resetSid(sid);
  const res = NextResponse.json({ ok: true });
  for (const c of request.cookies.getAll()) {
    if (c.name.includes("better-auth")) res.cookies.delete(c.name);
  }
  return res;
}
