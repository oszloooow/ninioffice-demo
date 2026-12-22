import { randomBytes } from "node:crypto";
import { ApiError } from "@/lib/rbac";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";
const GOOGLE_DRIVE_UPLOAD_URL =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";

export const GDRIVE_OAUTH_STATE_COOKIE = "demo_gdrive_oauth_state";

export interface GoogleOAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface GoogleTokenExchangeResult {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}

export interface GdriveUploadInput {
  refreshToken: string;
  folderId?: string | null;
  folderName?: string | null;
  fileName: string;
  mimeType: string;
  content: Buffer;
}

export interface GdriveUploadResult {
  fileId: string;
  fileName: string;
  folderId: string;
  sizeBytes: number;
}

export type GdriveBinaryUploader = (
  input: GdriveUploadInput
) => Promise<GdriveUploadResult>;

/**
 * Resolves Google OAuth client credentials from environment variables.
 */
export function getGoogleOAuthCredentials(): GoogleOAuthCredentials {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new ApiError(
      500,
      "GDRIVE_OAUTH_NOT_CONFIGURED",
      "GOOGLE_CLIENT_ID atau GOOGLE_CLIENT_SECRET belum dikonfigurasi di environment server."
    );
  }
  return { clientId, clientSecret };
}

/**
 * Generates a cryptographically random CSRF state token for Google OAuth flows.
 */
export function generateOAuthStateToken(): string {
  return randomBytes(24).toString("hex");
}

/**
 * Builds the OAuth callback redirect URI from request origin or configured app URL.
 */
export function buildGoogleRedirectUri(origin?: string): string {
  if (origin && origin.trim()) {
    return `${origin.trim().replace(/\/$/, "")}/api/auth/google/callback`;
  }
  const fallbackOrigin =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "http://localhost:3000";
  return `${fallbackOrigin.replace(/\/$/, "")}/api/auth/google/callback`;
}

/**
 * Builds the Google OAuth 2.0 consent URL requesting offline access and CSRF `state`.
 */
export function getGoogleConsentUrl(
  redirectUri: string,
  state: string
): string {
  const { clientId } = getGoogleOAuthCredentials();
  const scopes = [
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/userinfo.email",
  ].join(" ");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes,
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

/**
 * Exchanges an OAuth authorization code for Google access & refresh tokens.
 */
export async function exchangeCodeForTokens(
  code: string,
  redirectUri: string
): Promise<GoogleTokenExchangeResult> {
  const { clientId, clientSecret } = getGoogleOAuthCredentials();

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new ApiError(
      502,
      "GDRIVE_TOKEN_EXCHANGE_FAILED",
      `Gagal menukar authorization code Google: ${errText.slice(0, 300)}`
    );
  }

  const data = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new ApiError(
      502,
      "GDRIVE_TOKEN_EXCHANGE_FAILED",
      "Respons token Google tidak menyertakan access_token."
    );
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: Number(data.expires_in ?? 3600),
  };
}

/**
 * Fetches the authenticated Google account email address.
 */
export async function getGoogleUserEmail(accessToken: string): Promise<string> {
  const response = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new ApiError(
      502,
      "GDRIVE_USERINFO_FAILED",
      "Gagal mengambil profil email akun Google."
    );
  }
  const data = (await response.json()) as { email?: string };
  return data.email?.trim() || "unknown@gmail.com";
}

/**
 * Refreshes a Google OAuth access token from a decrypted refresh token.
 */
export async function refreshGoogleAccessToken(
  refreshToken: string
): Promise<string> {
  const { clientId, clientSecret } = getGoogleOAuthCredentials();

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new ApiError(
      502,
      "GDRIVE_TOKEN_REFRESH_FAILED",
      `Gagal memperbarui access token Google Drive: ${errText.slice(0, 300)}`
    );
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new ApiError(
      502,
      "GDRIVE_TOKEN_REFRESH_FAILED",
      "Google OAuth tidak mengembalikan access_token baru."
    );
  }
  return data.access_token;
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/**
 * Ensures the target backup folder exists in Google Drive and returns its folder ID.
 */
export async function ensureGdriveBackupFolder(
  accessToken: string,
  folderName = "Demo_PostgreSQL_Backups"
): Promise<string> {
  const safeName = folderName.trim() || "Demo_PostgreSQL_Backups";
  const query = `name = '${escapeDriveQueryLiteral(safeName)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const searchUrl = `${GOOGLE_DRIVE_FILES_URL}?q=${encodeURIComponent(query)}&fields=files(id,name)`;

  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (searchRes.ok) {
    const searchData = (await searchRes.json()) as {
      files?: Array<{ id?: string; name?: string }>;
    };
    const existingId = searchData.files?.[0]?.id;
    if (existingId) {
      return existingId;
    }
  }

  const createRes = await fetch(GOOGLE_DRIVE_FILES_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: safeName,
      mimeType: "application/vnd.google-apps.folder",
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new ApiError(
      502,
      "GDRIVE_FOLDER_CREATE_FAILED",
      `Gagal membuat folder backup di Google Drive: ${errText.slice(0, 300)}`
    );
  }

  const createData = (await createRes.json()) as { id?: string };
  if (!createData.id) {
    throw new ApiError(
      502,
      "GDRIVE_FOLDER_CREATE_FAILED",
      "Google Drive tidak mengembalikan ID folder baru."
    );
  }
  return createData.id;
}

/**
 * Uploads a binary `.sql.gz` Buffer (`application/gzip`) to Google Drive using multipart/related.
 */
export async function uploadGzipBufferToGdrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  content: Buffer,
  mimeType = "application/gzip"
): Promise<{ fileId: string; fileName: string; sizeBytes: number }> {
  const boundary = `demo_pgdump_${Date.now()}_${randomBytes(6).toString("hex")}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType,
  });

  const preamble = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadata}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`,
    "utf8"
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const bodyBuffer = Buffer.concat([preamble, content, epilogue]);

  const response = await fetch(GOOGLE_DRIVE_UPLOAD_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
      "Content-Length": String(bodyBuffer.length),
    },
    body: new Uint8Array(bodyBuffer),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new ApiError(
      502,
      "GDRIVE_UPLOAD_FAILED",
      `Gagal mengunggah file .sql.gz ke Google Drive: ${errText.slice(0, 300)}`
    );
  }

  const data = (await response.json()) as { id?: string; name?: string };
  if (!data.id) {
    throw new ApiError(
      502,
      "GDRIVE_UPLOAD_FAILED",
      "Google Drive tidak mengembalikan ID file hasil unggahan."
    );
  }

  return {
    fileId: data.id,
    fileName: data.name || fileName,
    sizeBytes: content.length,
  };
}

/**
 * Default binary uploader implementation for production Google Drive backups.
 */
export const defaultGdriveBinaryUploader: GdriveBinaryUploader = async (
  input
) => {
  const accessToken = await refreshGoogleAccessToken(input.refreshToken);
  const resolvedFolderId =
    input.folderId?.trim() ||
    (await ensureGdriveBackupFolder(
      accessToken,
      input.folderName || "Demo_PostgreSQL_Backups"
    ));

  const uploaded = await uploadGzipBufferToGdrive(
    accessToken,
    resolvedFolderId,
    input.fileName,
    input.content,
    input.mimeType
  );

  return {
    fileId: uploaded.fileId,
    fileName: uploaded.fileName,
    folderId: resolvedFolderId,
    sizeBytes: uploaded.sizeBytes,
  };
};
