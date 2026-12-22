import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  parseJsonBody,
  requirePermission,
} from "@/lib/rbac";
import { getRequestIp } from "@/lib/session";
import {
  disconnectGdriveBackup,
  getGdriveBackupStatus,
  runPgDumpGdriveBackup,
  updateGdriveBackupSettings,
  updateGdriveSettingsSchema,
} from "@/services/documents/gdrive-backup-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission(req, "settings.read");
    const status = await getGdriveBackupStatus();
    return NextResponse.json({ ok: true, status });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "backup.manage");
    const ipAddress = await getRequestIp(req.headers);

    const backup = await runPgDumpGdriveBackup(actor.user, { ipAddress });
    const status = await getGdriveBackupStatus();

    return NextResponse.json({
      ok: true,
      backup,
      status,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "backup.manage");
    const body = await parseJsonBody(req, updateGdriveSettingsSchema);
    const ipAddress = await getRequestIp(req.headers);

    const status = await updateGdriveBackupSettings(
      body,
      actor.user,
      ipAddress
    );

    return NextResponse.json({ ok: true, status });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requirePermission(req, "backup.manage");
    const ipAddress = await getRequestIp(req.headers);

    const status = await disconnectGdriveBackup(actor.user, ipAddress);
    return NextResponse.json({ ok: true, status });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
