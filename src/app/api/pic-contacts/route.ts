import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  createPicContact,
  createPicContactSchema,
  listPicContacts,
} from "@/services/master/pic-service";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "master.read");
    const params = req.nextUrl.searchParams;
    const activeOnly = params.get("activeOnly") === "true";
    const search = params.get("search") ?? undefined;

    const contacts = await listPicContacts({ activeOnly, search });
    return NextResponse.json({ ok: true, contacts });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "master.create");
    const body = await parseJsonBody(req, createPicContactSchema);
    const ipAddress = await getRequestIp(req.headers);

    const contact = await createPicContact(body, actor, ipAddress);
    return NextResponse.json({ ok: true, contact }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
