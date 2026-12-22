import { DEMO_MAX_UPLOAD_BYTES, isDemoMode } from "@/lib/demo-mode";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getEnv } from "@/lib/env";
import { ApiError } from "@/lib/rbac";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB (matches Nginx client_max_body_size 50M)

export const ALLOWED_UPLOAD_EXTENSIONS: ReadonlySet<string> = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "xlsx",
  "xls",
  "csv",
  "doc",
  "docx",
]);

export const ALLOWED_UPLOAD_MIMES: ReadonlySet<string> = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "application/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const DISALLOWED_MIME_TYPES: ReadonlySet<string> = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "application/javascript",
  "text/javascript",
  "application/x-javascript",
  "application/x-sh",
  "text/x-shellscript",
  "application/x-executable",
  "application/x-msdownload",
  "application/x-dosexec",
  "application/x-httpd-php",
]);

export interface S3StorageConfig {
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  region: string;
  publicUrl: string;
}

export interface SaveUploadedFileResult {
  url: string;
  fileName: string;
  storageMode: "s3" | "local";
}

/**
 * Returns normalized S3/MinIO configuration when all required credentials are set,
 * or `null` when local filesystem storage should be used.
 */
export function getS3Config(): S3StorageConfig | null {
  const env = getEnv();
  const endpoint = env.S3_ENDPOINT?.trim();
  const bucket = env.S3_BUCKET?.trim();
  const accessKey = env.S3_ACCESS_KEY?.trim();
  const secretKey = env.S3_SECRET_KEY?.trim();

  if (!endpoint || !bucket || !accessKey || !secretKey) {
    return null;
  }

  const publicUrl = (env.S3_PUBLIC_URL?.trim() || endpoint).replace(/\/+$/, "");

  return {
    endpoint,
    bucket,
    accessKey,
    secretKey,
    region: env.S3_REGION || "us-east-1",
    publicUrl,
  };
}

/**
 * Strips path segments, traversal sequences, null bytes, and unsafe characters from
 * an uploaded filename while preserving its sanitized lowercase extension.
 */
export function sanitizeUploadFilename(originalName: string): string {
  const withoutNulls = (originalName || "").replace(/[\u0000-\u001F\u007F]/g, "");
  const normalizedSlashes = withoutNulls.replace(/\\/g, "/");
  const segments = normalizedSlashes.split("/").filter((seg) => seg.length > 0 && seg !== "." && seg !== "..");
  const baseName = (segments[segments.length - 1] || "file").replace(/^\.+/, "");

  const lastDot = baseName.lastIndexOf(".");
  const rawStem = lastDot > 0 ? baseName.slice(0, lastDot) : baseName;
  const rawExt = lastDot > 0 ? baseName.slice(lastDot + 1) : "";

  const safeStem = rawStem
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "file";

  const safeExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "");

  return safeExt ? `${safeStem}.${safeExt}` : safeStem;
}

/**
 * Validates file size, extension, and MIME type before writing to disk or object storage.
 * Throws `ApiError(413)` when > 50 MB or `ApiError(400)` for disallowed types/names.
 */
export function validateUploadFile(
  fileName: string,
  contentType: string,
  sizeBytes: number
): void {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new ApiError(400, "EMPTY_FILE", "Berkas yang diunggah tidak boleh kosong.");
  }

  if (isDemoMode() && sizeBytes > DEMO_MAX_UPLOAD_BYTES) {
    throw new ApiError(413, "FILE_TOO_LARGE", "Mode demo: ukuran berkas maksimal 5 MB.");
  }

  if (sizeBytes > MAX_UPLOAD_BYTES) {
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      "Ukuran berkas melebihi batas maksimal 50 MB."
    );
  }

  if (fileName.includes("\0")) {
    throw new ApiError(400, "INVALID_FILENAME", "Nama berkas tidak valid.");
  }

  const safeName = sanitizeUploadFilename(fileName);
  const dotIdx = safeName.lastIndexOf(".");
  const ext = dotIdx > 0 ? safeName.slice(dotIdx + 1).toLowerCase() : "";

  if (!ext || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    throw new ApiError(
      400,
      "UNSUPPORTED_FILE_TYPE",
      "Format berkas tidak didukung. Hanya PDF, gambar (PNG/JPG/WEBP/GIF), Excel (XLSX/XLS/CSV), atau Word (DOC/DOCX) yang diperbolehkan."
    );
  }

  const normalizedMime = (contentType || "").split(";")[0].trim().toLowerCase();

  if (normalizedMime && DISALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new ApiError(
      400,
      "UNSUPPORTED_FILE_TYPE",
      "Tipe MIME berkas tidak diizinkan demi keamanan sistem."
    );
  }

  if (
    normalizedMime &&
    normalizedMime !== "application/octet-stream" &&
    !ALLOWED_UPLOAD_MIMES.has(normalizedMime)
  ) {
    throw new ApiError(
      400,
      "UNSUPPORTED_FILE_TYPE",
      `Tipe berkas '${normalizedMime}' tidak didukung.`
    );
  }
}

function assertSafeMagicBytes(buffer: Buffer): void {
  if (buffer.length < 2) return;
  const b0 = buffer[0];
  const b1 = buffer[1];
  if (
    (b0 === 0x4d && b1 === 0x5a) || // Windows PE (MZ)
    (b0 === 0x7f && b1 === 0x45) || // Linux ELF (\x7fE)
    (b0 === 0x3c && b1 === 0x3f) || // PHP/XML processing instruction (<?)
    (b0 === 0x23 && b1 === 0x21)    // Shell script shebang (#!)
  ) {
    throw new ApiError(
      400,
      "DISALLOWED_BINARY",
      "Format berkas ditolak: berkas executable atau script tidak diizinkan."
    );
  }
}

/**
 * Validates and persists an uploaded file buffer to S3/MinIO (when configured) or
 * to local `public/uploads/` preserving the live `/uploads/<safeName>` URL format.
 */
export async function saveUploadedFile(
  buffer: Buffer,
  originalName: string,
  contentType: string
): Promise<SaveUploadedFileResult> {
  validateUploadFile(originalName, contentType, buffer.length);
  assertSafeMagicBytes(buffer);

  const safeName = sanitizeUploadFilename(originalName);
  const randomSuffix = randomBytes(4).toString("hex");
  const uniqueName = `${Date.now()}_${randomSuffix}_${safeName}`;
  const resolvedMime =
    (contentType || "").split(";")[0].trim().toLowerCase() ||
    "application/octet-stream";

  const s3Config = isDemoMode() ? null : getS3Config();
  if (s3Config) {
    const s3 = new S3Client({
      endpoint: s3Config.endpoint,
      region: s3Config.region,
      credentials: {
        accessKeyId: s3Config.accessKey,
        secretAccessKey: s3Config.secretKey,
      },
      forcePathStyle: true,
    });

    const year = new Date().getFullYear();
    const key = `documents/${year}/${uniqueName}`;

    await s3.send(
      new PutObjectCommand({
        Bucket: s3Config.bucket,
        Key: key,
        Body: buffer,
        ContentType: resolvedMime,
      })
    );

    return {
      url: `${s3Config.publicUrl}/${s3Config.bucket}/${key}`,
      fileName: safeName,
      storageMode: "s3",
    };
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads");
  await fs.promises.mkdir(uploadDir, { recursive: true });

  const destPath = path.join(uploadDir, uniqueName);
  await fs.promises.writeFile(destPath, buffer);

  return {
    url: `/uploads/${uniqueName}`,
    fileName: safeName,
    storageMode: "local",
  };
}
