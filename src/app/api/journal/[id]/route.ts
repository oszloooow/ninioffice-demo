import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  deleteJournal,
  updateJournal,
  updateJournalSchema,
} from "@/services/accounting/journal-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "journal.update");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const body = await parseJsonBody(req, updateJournalSchema);
    const ipAddress = await getRequestIp(req.headers);

    const journal = await updateJournal(decodedId, body, actor, ipAddress);
    return NextResponse.json({ ok: true, journal });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission(req, "journal.delete");
    const { id } = await context.params;
    const decodedId = decodeURIComponent(id);
    const ipAddress = await getRequestIp(req.headers);

    await deleteJournal(decodedId, actor, ipAddress);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
