import { isDemoMode } from "@/lib/demo-mode";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/rbac";
import {
  getGdriveBackupStatus,
  runPgDumpGdriveBackup,
} from "@/services/documents/gdrive-backup-service";

export const dynamic = "force-dynamic";

function isValidCronAuthorization(
  authHeader: string | null,
  cronSecret: string | undefined
): boolean {
  const secret = cronSecret?.trim();
  if (!secret || !authHeader) {
    return false;
  }
  const expected = `Bearer ${secret}`;
  const actualHash = createHash("sha256").update(authHeader, "utf8").digest();
  const expectedHash = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(actualHash, expectedHash);
}

export async function GET(request: NextRequest) {
  if (isDemoMode()) {
    return NextResponse.json(
      { ok: false, error: { code: "DEMO_MODE", message: "Backup tidak tersedia pada mode demo." } },
      { status: 403 }
    );
  }
  try {
    const authHeader = request.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;

    if (!isValidCronAuthorization(authHeader, cronSecret)) {
      return NextResponse.json(
        {
          ok: false,
          code: "UNAUTHORIZED",
          error: "Unauthorized cron invocation.",
        },
        { status: 401 }
      );
    }

    const status = await getGdriveBackupStatus();
    if (!status.connected) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "Google Drive belum terhubung.",
      });
    }

    if (!status.autoBackupEnabled) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "Backup otomatis Google Drive sedang dinonaktifkan.",
      });
    }

    const backup = await runPgDumpGdriveBackup({
      username: "cron",
      name: "Scheduled Cron Backup",
    });

    return NextResponse.json({
      ok: true,
      skipped: false,
      trigger: "CRON",
      backup,
    });
  } catch (err: unknown) {
    return handleApiError(err);
  }
}
