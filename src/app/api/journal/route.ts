import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  createJournal,
  createJournalSchema,
  listJournals,
} from "@/services/accounting/journal-service";

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "journal.read");
    const params = req.nextUrl.searchParams;

    const result = await listJournals({
      search: params.get("search") ?? undefined,
      accountCode: params.get("accountCode") ?? undefined,
      projectCode: params.get("projectCode") ?? undefined,
      debtCode: params.get("debtCode") ?? undefined,
      month: params.get("month") ?? undefined,
      year: params.get("year") ?? undefined,
      startDate: params.get("startDate") ?? undefined,
      endDate: params.get("endDate") ?? undefined,
      page: parsePositiveInt(params.get("page"), 1),
      pageSize: parsePositiveInt(params.get("pageSize"), 50),
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "journal.create");
    const body = await parseJsonBody(req, createJournalSchema);
    const ipAddress = await getRequestIp(req.headers);

    const journal = await createJournal(body, actor, undefined, ipAddress);
    return NextResponse.json({ ok: true, journal }, { status: 201 });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
