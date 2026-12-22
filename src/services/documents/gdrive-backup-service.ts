import { spawn } from "node:child_process";
import { createGzip } from "node:zlib";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { companyInfo } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import {
  defaultGdriveBinaryUploader,
  type GdriveBinaryUploader,
} from "@/lib/gdrive";
import { safeJsonbValue } from "@/lib/jsonb";
import { ApiError } from "@/lib/rbac";
import { recordAuditLog } from "@/services/admin/audit-service";

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const DEFAULT_FOLDER_NAME = "Demo_PostgreSQL_Backups";

/**
 * Redacts embedded credentials from PostgreSQL connection strings in stderr/error messages.
 */
export function redactConnectionSecrets(text: string): string {
  return text.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://***@");
}

export interface BackupActor {
  username: string;
  name: string;
}

interface StoredGdriveBackupConfig {
  connected: boolean;
  accountEmail: string | null;
  connectedAt: string | null;
  encryptedRefreshToken: string | null;
  folderId: string | null;
  folderName: string;
  autoBackupEnabled: boolean;
  lastBackupAt: string | null;
  lastBackupFileName: string | null;
  lastBackupFileId: string | null;
  lastBackupSizeBytes: number | null;
  lastBackupStatus: "SUCCESS" | "FAILED" | null;
  lastBackupError: string | null;
}

/**
 * Public-safe Google Drive backup status DTO.
 * NEVER includes plaintext or encrypted OAuth refresh tokens.
 */
export interface GdriveBackupPublicDTO {
  connected: boolean;
  accountEmail: string | null;
  connectedAt: string | null;
  folderId: string | null;
  folderName: string;
  autoBackupEnabled: boolean;
  lastBackupAt: string | null;
  lastBackupFileName: string | null;
  lastBackupSizeBytes: number | null;
  lastBackupStatus: "SUCCESS" | "FAILED" | null;
  lastBackupError: string | null;
}

export interface SaveGdriveOAuthTokensInput {
  refreshToken: string;
  accountEmail?: string | null;
  folderId?: string | null;
  folderName?: string | null;
}

export const updateGdriveSettingsSchema = z.object({
  folderId: z.string().trim().max(255).nullable().optional(),
  folderName: z.string().trim().min(1).max(120).optional(),
  autoBackupEnabled: z.boolean().optional(),
});

export type UpdateGdriveSettingsInput = z.infer<
  typeof updateGdriveSettingsSchema
>;

export interface RunGdriveBackupResult {
  fileName: string;
  fileId: string;
  sizeBytes: number;
  backedUpAt: string;
}

export interface RunGdriveBackupDeps {
  createDump?: () => Promise<Buffer>;
  uploadFile?: GdriveBinaryUploader;
  ipAddress?: string | null;
}

function requireValidEncryptionKey(): string {
  const key = (getEnv().APP_ENCRYPTION_KEY ?? "").trim();
  if (!key || !HEX_64_REGEX.test(key)) {
    throw new ApiError(
      500,
      "ENCRYPTION_KEY_INVALID",
      "APP_ENCRYPTION_KEY belum diatur atau formatnya tidak valid (harus 64 karakter hex / 32 byte untuk AES-256-GCM). Token Google Drive tidak boleh disimpan tanpa enkripsi."
    );
  }
  return key;
}

function normalizeStoredConfig(raw: unknown): StoredGdriveBackupConfig {
  const obj = safeJsonbValue<Record<string, unknown>>(raw, {});
  const lastStatusRaw = obj.lastBackupStatus;
  const lastBackupStatus: "SUCCESS" | "FAILED" | null =
    lastStatusRaw === "SUCCESS" || lastStatusRaw === "FAILED"
      ? lastStatusRaw
      : null;

  const rawSize = obj.lastBackupSizeBytes;
  const parsedSize =
    typeof rawSize === "number" && Number.isFinite(rawSize)
      ? rawSize
      : typeof rawSize === "string" && rawSize.trim() !== "" && Number.isFinite(Number(rawSize))
        ? Number(rawSize)
        : null;

  return {
    connected: Boolean(obj.connected && obj.encryptedRefreshToken),
    accountEmail:
      typeof obj.accountEmail === "string" && obj.accountEmail.trim()
        ? obj.accountEmail.trim()
        : null,
    connectedAt:
      typeof obj.connectedAt === "string" && obj.connectedAt.trim()
        ? obj.connectedAt.trim()
        : null,
    encryptedRefreshToken:
      typeof obj.encryptedRefreshToken === "string" &&
      obj.encryptedRefreshToken.trim()
        ? obj.encryptedRefreshToken.trim()
        : null,
    folderId:
      typeof obj.folderId === "string" && obj.folderId.trim()
        ? obj.folderId.trim()
        : null,
    folderName:
      typeof obj.folderName === "string" && obj.folderName.trim()
        ? obj.folderName.trim()
        : DEFAULT_FOLDER_NAME,
    autoBackupEnabled: Boolean(obj.autoBackupEnabled),
    lastBackupAt:
      typeof obj.lastBackupAt === "string" && obj.lastBackupAt.trim()
        ? obj.lastBackupAt.trim()
        : null,
    lastBackupFileName:
      typeof obj.lastBackupFileName === "string" && obj.lastBackupFileName.trim()
        ? obj.lastBackupFileName.trim()
        : null,
    lastBackupFileId:
      typeof obj.lastBackupFileId === "string" && obj.lastBackupFileId.trim()
        ? obj.lastBackupFileId.trim()
        : null,
    lastBackupSizeBytes: parsedSize,
    lastBackupStatus,
    lastBackupError:
      typeof obj.lastBackupError === "string" && obj.lastBackupError.trim()
        ? obj.lastBackupError.trim()
        : null,
  };
}

function toPublicDTO(config: StoredGdriveBackupConfig): GdriveBackupPublicDTO {
  return {
    connected: config.connected,
    accountEmail: config.accountEmail,
    connectedAt: config.connectedAt,
    folderId: config.folderId,
    folderName: config.folderName,
    autoBackupEnabled: config.autoBackupEnabled,
    lastBackupAt: config.lastBackupAt,
    lastBackupFileName: config.lastBackupFileName,
    lastBackupSizeBytes: config.lastBackupSizeBytes,
    lastBackupStatus: config.lastBackupStatus,
    lastBackupError: config.lastBackupError,
  };
}

async function getMainCompanyRow() {
  const [mainRow] = await db
    .select({
      id: companyInfo.id,
      name: companyInfo.name,
      gdriveBackupConfig: companyInfo.gdriveBackupConfig,
    })
    .from(companyInfo)
    .where(eq(companyInfo.id, "main"))
    .limit(1);

  if (mainRow) {
    return mainRow;
  }

  const [firstRow] = await db
    .select({
      id: companyInfo.id,
      name: companyInfo.name,
      gdriveBackupConfig: companyInfo.gdriveBackupConfig,
    })
    .from(companyInfo)
    .limit(1);

  if (!firstRow) {
    throw new ApiError(
      404,
      "COMPANY_NOT_FOUND",
      "Data profil perusahaan (company_info) tidak ditemukan."
    );
  }
  return firstRow;
}

/**
 * Returns public-safe Google Drive backup status metadata (never includes tokens).
 */
export async function getGdriveBackupStatus(): Promise<GdriveBackupPublicDTO> {
  const row = await getMainCompanyRow();
  const normalized = normalizeStoredConfig(row.gdriveBackupConfig);
  return toPublicDTO(normalized);
}

/**
 * Encrypts the Google OAuth refresh token using AES-256-GCM (`APP_ENCRYPTION_KEY`)
 * and persists it safely in `company_info.gdrive_backup_config`.
 * Fails cleanly with `ENCRYPTION_KEY_INVALID` if `APP_ENCRYPTION_KEY` is missing/invalid.
 */
export async function saveGdriveOAuthTokens(
  input: SaveGdriveOAuthTokensInput,
  actor: BackupActor,
  ipAddress?: string | null
): Promise<GdriveBackupPublicDTO> {
  const rawToken = input.refreshToken?.trim();
  if (!rawToken) {
    throw new ApiError(
      400,
      "MISSING_REFRESH_TOKEN",
      "Refresh token Google OAuth wajib tersedia."
    );
  }

  // Validate encryption key and encrypt BEFORE touching the database
  const keyHex = requireValidEncryptionKey();
  let encryptedRefreshToken: string;
  try {
    encryptedRefreshToken = encryptSecret(rawToken, keyHex);
  } catch (err: unknown) {
    throw new ApiError(
      500,
      "ENCRYPTION_KEY_INVALID",
      err instanceof Error
        ? err.message
        : "Gagal mengenkripsi refresh token Google Drive."
    );
  }

  const row = await getMainCompanyRow();
  const current = normalizeStoredConfig(row.gdriveBackupConfig);

  const nextConfig: StoredGdriveBackupConfig = {
    ...current,
    connected: true,
    accountEmail: input.accountEmail?.trim() || current.accountEmail,
    connectedAt: new Date().toISOString(),
    encryptedRefreshToken,
    folderId:
      input.folderId !== undefined ? input.folderId?.trim() || null : current.folderId,
    folderName: input.folderName?.trim() || current.folderName || DEFAULT_FOLDER_NAME,
    lastBackupError: null,
  };

  const sanitizedJsonb = safeJsonbValue<Record<string, unknown>>(
    { ...nextConfig },
    {}
  );

  await db.transaction(async (tx) => {
    await tx
      .update(companyInfo)
      .set({
        gdriveBackupConfig: sanitizedJsonb,
        updatedAt: new Date(),
      })
      .where(eq(companyInfo.id, row.id));

    await recordAuditLog(tx, {
      action: "CONNECT_GDRIVE_BACKUP",
      entityType: "GDRIVE_BACKUP",
      entityId: row.id,
      actor,
      details: {
        accountEmail: nextConfig.accountEmail,
        folderId: nextConfig.folderId,
        folderName: nextConfig.folderName,
      },
      ipAddress,
    });
  });

  return toPublicDTO(nextConfig);
}

/**
 * Updates non-secret Google Drive backup settings (folderId, folderName, autoBackupEnabled).
 */
export async function updateGdriveBackupSettings(
  input: UpdateGdriveSettingsInput,
  actor: BackupActor,
  ipAddress?: string | null
): Promise<GdriveBackupPublicDTO> {
  const parsed = updateGdriveSettingsSchema.parse(input);
  const row = await getMainCompanyRow();
  const current = normalizeStoredConfig(row.gdriveBackupConfig);

  const nextConfig: StoredGdriveBackupConfig = {
    ...current,
    folderId:
      parsed.folderId !== undefined
        ? parsed.folderId
        : parsed.folderName && parsed.folderName !== current.folderName
          ? null
          : current.folderId,
    folderName: parsed.folderName ?? current.folderName,
    autoBackupEnabled:
      parsed.autoBackupEnabled !== undefined
        ? parsed.autoBackupEnabled
        : current.autoBackupEnabled,
  };

  const sanitizedJsonb = safeJsonbValue<Record<string, unknown>>(
    { ...nextConfig },
    {}
  );

  await db.transaction(async (tx) => {
    await tx
      .update(companyInfo)
      .set({
        gdriveBackupConfig: sanitizedJsonb,
        updatedAt: new Date(),
      })
      .where(eq(companyInfo.id, row.id));

    await recordAuditLog(tx, {
      action: "UPDATE_GDRIVE_BACKUP_SETTINGS",
      entityType: "GDRIVE_BACKUP",
      entityId: row.id,
      actor,
      details: {
        folderId: nextConfig.folderId,
        folderName: nextConfig.folderName,
        autoBackupEnabled: nextConfig.autoBackupEnabled,
      },
      ipAddress,
    });
  });

  return toPublicDTO(nextConfig);
}

/**
 * Disconnects Google Drive backup by wiping the encrypted refresh token and disabling auto-backup.
 */
export async function disconnectGdriveBackup(
  actor: BackupActor,
  ipAddress?: string | null
): Promise<GdriveBackupPublicDTO> {
  const row = await getMainCompanyRow();
  const current = normalizeStoredConfig(row.gdriveBackupConfig);

  const nextConfig: StoredGdriveBackupConfig = {
    ...current,
    connected: false,
    accountEmail: null,
    connectedAt: null,
    encryptedRefreshToken: null,
    autoBackupEnabled: false,
  };

  const sanitizedJsonb = safeJsonbValue<Record<string, unknown>>(
    { ...nextConfig },
    {}
  );

  await db.transaction(async (tx) => {
    await tx
      .update(companyInfo)
      .set({
        gdriveBackupConfig: sanitizedJsonb,
        updatedAt: new Date(),
      })
      .where(eq(companyInfo.id, row.id));

    await recordAuditLog(tx, {
      action: "DISCONNECT_GDRIVE_BACKUP",
      entityType: "GDRIVE_BACKUP",
      entityId: row.id,
      actor,
      details: {
        previousEmail: current.accountEmail,
      },
      ipAddress,
    });
  });

  return toPublicDTO(nextConfig);
}

/**
 * Executes `pg_dump --no-owner --no-privileges` safely via `child_process.spawn` (no shell)
 * and compresses the SQL output stream into a valid `.sql.gz` Buffer.
 */
export async function createPgDumpGzipBuffer(
  databaseUrl?: string
): Promise<Buffer> {
  const resolvedUrl = (databaseUrl ?? getEnv().DATABASE_URL ?? "").trim();
  if (!resolvedUrl) {
    throw new ApiError(
      500,
      "DATABASE_URL_MISSING",
      "DATABASE_URL tidak tersedia untuk menjalankan pg_dump."
    );
  }

  return new Promise<Buffer>((resolve, reject) => {
    const pgDump = spawn(
      "pg_dump",
      ["--no-owner", "--no-privileges", "--format=plain", resolvedUrl],
      {
        stdio: ["ignore", "pipe", "pipe"],
        shell: false,
      }
    );

    const gzip = createGzip({ level: 9 });
    const chunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const fail = (err: ApiError) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    pgDump.stderr.on("data", (chunk: Buffer) => {
      stderrChunks.push(chunk);
    });

    pgDump.on("error", (err: NodeJS.ErrnoException) => {
      const hint =
        err.code === "ENOENT"
          ? "Binary 'pg_dump' tidak ditemukan di PATH server."
          : err.message;
      fail(
        new ApiError(
          500,
          "PG_DUMP_FAILED",
          `Gagal menjalankan pg_dump: ${hint}`
        )
      );
    });

    gzip.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });

    gzip.on("error", (err) => {
      fail(
        new ApiError(
          500,
          "GZIP_FAILED",
          `Gagal mengompresi hasil pg_dump: ${err.message}`
        )
      );
    });

    let pgExitCode: number | null = null;
    let gzipEnded = false;

    const maybeFinish = () => {
      if (settled || pgExitCode === null || !gzipEnded) return;
      if (pgExitCode !== 0) {
        const stderrText = redactConnectionSecrets(
          Buffer.concat(stderrChunks).toString("utf8").trim()
        );
        fail(
          new ApiError(
            500,
            "PG_DUMP_FAILED",
            `pg_dump gagal dengan exit code ${pgExitCode}${stderrText ? `: ${stderrText.slice(0, 300)}` : "."}`
          )
        );
        return;
      }

      const result = Buffer.concat(chunks);
      if (result.length < 2 || result[0] !== 0x1f || result[1] !== 0x8b) {
        fail(
          new ApiError(
            500,
            "GZIP_INVALID",
            "Output backup .sql.gz tidak memiliki header gzip yang valid."
          )
        );
        return;
      }
      settled = true;
      resolve(result);
    };

    pgDump.on("close", (code) => {
      pgExitCode = code ?? 1;
      maybeFinish();
    });

    gzip.on("end", () => {
      gzipEnded = true;
      maybeFinish();
    });

    pgDump.stdout.pipe(gzip);
  });
}

function buildBackupFileName(companyName: string, now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const slug =
    companyName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24) || "company";
  const datePart = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  const timePart = `${pad(now.getUTCHours())}-${pad(now.getUTCMinutes())}-${pad(now.getUTCSeconds())}`;
  return `demo_${slug}_${datePart}_${timePart}.sql.gz`;
}

/**
 * Decrypts the stored Google Drive refresh token, generates a compressed PostgreSQL `.sql.gz`
 * dump via `pg_dump | gzip`, uploads it to Google Drive, updates `lastBackup*` metadata,
 * and records an audit log entry.
 */
export async function runPgDumpGdriveBackup(
  actorOrCron: BackupActor,
  deps?: RunGdriveBackupDeps
): Promise<RunGdriveBackupResult> {
  const row = await getMainCompanyRow();
  const current = normalizeStoredConfig(row.gdriveBackupConfig);

  if (!current.connected || !current.encryptedRefreshToken) {
    throw new ApiError(
      400,
      "GDRIVE_NOT_CONNECTED",
      "Google Drive belum terhubung. Silakan hubungkan akun Google Drive terlebih dahulu."
    );
  }

  const keyHex = requireValidEncryptionKey();
  let decryptedRefreshToken: string;
  try {
    decryptedRefreshToken = decryptSecret(
      current.encryptedRefreshToken,
      keyHex
    );
  } catch (err: unknown) {
    throw new ApiError(
      500,
      "ENCRYPTION_KEY_INVALID",
      `Gagal mendekripsi refresh token Google Drive: ${
        err instanceof Error ? err.message : "kunci enkripsi tidak cocok"
      }`
    );
  }

  const now = new Date();
  const fileName = buildBackupFileName(row.name, now);
  const createDump = deps?.createDump ?? (() => createPgDumpGzipBuffer());
  const uploadFile = deps?.uploadFile ?? defaultGdriveBinaryUploader;

  try {
    const dumpBuffer = await createDump();
    if (
      !Buffer.isBuffer(dumpBuffer) ||
      dumpBuffer.length < 2 ||
      dumpBuffer[0] !== 0x1f ||
      dumpBuffer[1] !== 0x8b
    ) {
      throw new ApiError(
        500,
        "GZIP_INVALID",
        "Hasil backup tidak valid (bukan format gzip .sql.gz)."
      );
    }

    const uploaded = await uploadFile({
      refreshToken: decryptedRefreshToken,
      folderId: current.folderId,
      folderName: current.folderName || DEFAULT_FOLDER_NAME,
      fileName,
      mimeType: "application/gzip",
      content: dumpBuffer,
    });

    const backedUpAt = now.toISOString();
    const nextConfig: StoredGdriveBackupConfig = {
      ...current,
      folderId: uploaded.folderId || current.folderId,
      lastBackupAt: backedUpAt,
      lastBackupFileName: uploaded.fileName,
      lastBackupFileId: uploaded.fileId,
      lastBackupSizeBytes: uploaded.sizeBytes,
      lastBackupStatus: "SUCCESS",
      lastBackupError: null,
    };

    const sanitizedJsonb = safeJsonbValue<Record<string, unknown>>(
      { ...nextConfig },
      {}
    );

    await db.transaction(async (tx) => {
      await tx
        .update(companyInfo)
        .set({
          gdriveBackupConfig: sanitizedJsonb,
          updatedAt: new Date(),
        })
        .where(eq(companyInfo.id, row.id));

      await recordAuditLog(tx, {
        action: "RUN_GDRIVE_BACKUP",
        entityType: "GDRIVE_BACKUP",
        entityId: row.id,
        actor: actorOrCron,
        details: {
          fileName: uploaded.fileName,
          fileId: uploaded.fileId,
          folderId: nextConfig.folderId,
          sizeBytes: uploaded.sizeBytes,
          format: "pg_dump_sql_gz",
        },
        ipAddress: deps?.ipAddress ?? null,
      });
    });

    return {
      fileName: uploaded.fileName,
      fileId: uploaded.fileId,
      sizeBytes: uploaded.sizeBytes,
      backedUpAt,
    };
  } catch (err: unknown) {
    const safeErrorMsg = redactConnectionSecrets(
      err instanceof Error ? err.message : "Backup Google Drive gagal."
    ).slice(0, 500);

    const failedConfig: StoredGdriveBackupConfig = {
      ...current,
      lastBackupStatus: "FAILED",
      lastBackupError: safeErrorMsg,
    };

    const sanitizedJsonb = safeJsonbValue<Record<string, unknown>>(
      { ...failedConfig },
      {}
    );

    await db.transaction(async (tx) => {
      await tx
        .update(companyInfo)
        .set({
          gdriveBackupConfig: sanitizedJsonb,
          updatedAt: new Date(),
        })
        .where(eq(companyInfo.id, row.id));

      await recordAuditLog(tx, {
        action: "RUN_GDRIVE_BACKUP_FAILED",
        entityType: "GDRIVE_BACKUP",
        entityId: row.id,
        actor: actorOrCron,
        details: {
          fileName,
          error: safeErrorMsg,
        },
        ipAddress: deps?.ipAddress ?? null,
      });
    });

    throw err;
  }
}
