import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { db } from "@/db";
import { user, verification } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { INTERNAL_EMAIL_SUFFIX, isDeveloperUserRecord } from "@/lib/auth";
import { checkRateLimit, recordFailedAttempt } from "@/lib/rate-limit";

export const OTP_EXPIRY_MS = 15 * 60 * 1000;
export const OTP_MAX_VERIFY_ATTEMPTS = 5;
export const OTP_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export interface OtpResetPayload {
  userId: string;
  email: string;
  otpHash: string;
  attempts: number;
  verified: boolean;
  resetTokenHash?: string;
}

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function getOtpIdentifier(userId: string): string {
  return `otp-reset:${userId}`;
}

export function generateSixDigitOtp(): string {
  return randomInt(100000, 1000000).toString();
}

export function generateResetToken(): string {
  return randomBytes(24).toString("hex");
}

function hmacDigest(purpose: string, parts: string[]): string {
  const secret = getEnv().BETTER_AUTH_SECRET;
  return createHmac("sha256", secret)
    .update(`${purpose}:${parts.join(":")}`)
    .digest("hex");
}

/**
 * Computes an HMAC-SHA256 digest of a 6-digit OTP bound to userId and email.
 */
export function hashResetOtp(userId: string, email: string, otp: string): string {
  return `hmac-sha256$${hmacDigest("otp", [
    userId,
    email.trim().toLowerCase(),
    otp.trim(),
  ])}`;
}

export function hashResetToken(userId: string, token: string): string {
  return `hmac-sha256$${hmacDigest("reset-token", [userId, token.trim()])}`;
}

export function constantTimeVerifyHash(
  expectedHash: string,
  storedHash: string | undefined
): boolean {
  if (!storedHash || !expectedHash) {
    return false;
  }
  const a = Buffer.from(expectedHash, "utf8");
  const b = Buffer.from(storedHash, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export function parseOtpPayload(raw: string): OtpResetPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<OtpResetPayload>;
    if (
      typeof parsed.userId !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.otpHash !== "string" ||
      typeof parsed.attempts !== "number" ||
      typeof parsed.verified !== "boolean"
    ) {
      return null;
    }
    return {
      userId: parsed.userId,
      email: parsed.email,
      otpHash: parsed.otpHash,
      attempts: parsed.attempts,
      verified: parsed.verified,
      resetTokenHash:
        typeof parsed.resetTokenHash === "string"
          ? parsed.resetTokenHash
          : undefined,
    };
  } catch {
    return null;
  }
}

export function isInternalEmail(email: string | null | undefined): boolean {
  const trimmed = (email ?? "").trim().toLowerCase();
  return !trimmed || trimmed.endsWith(INTERNAL_EMAIL_SUFFIX);
}

export type OtpTargetLookupResult =
  | {
      ok: true;
      user: {
        id: string;
        username: string;
        name: string;
        email: string;
        emailVerified: boolean;
        active: boolean;
        isSystemDeveloper: boolean;
      };
    }
  | {
      ok: false;
      status: 400 | 403;
      error: string;
    };

/**
 * Looks up a user for public Email OTP reset, enforcing developer exclusion, active status,
 * and external verified email requirements.
 */
export async function resolveOtpResetUser(
  rawUsername: string,
  rawEmail?: string
): Promise<OtpTargetLookupResult> {
  const cleanUsername = rawUsername.trim().toLowerCase();

  if (cleanUsername === "developer") {
    return {
      ok: false,
      status: 403,
      error: "Akun sistem developer tidak dapat direset melalui Email OTP publik.",
    };
  }

  const [found] = await db
    .select({
      id: user.id,
      username: user.username,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      active: user.active,
      isSystemDeveloper: user.isSystemDeveloper,
    })
    .from(user)
    .where(eq(user.username, cleanUsername))
    .limit(1);

  if (found && isDeveloperUserRecord(found)) {
    return {
      ok: false,
      status: 403,
      error: "Akun sistem developer tidak dapat direset melalui Email OTP publik.",
    };
  }

  if (rawEmail !== undefined && isInternalEmail(rawEmail)) {
    return {
      ok: false,
      status: 400,
      error:
        "Email internal (@local.internal) tidak dapat menerima OTP. Hubungi Superadmin.",
    };
  }

  if (!found || !found.username) {
    return {
      ok: false,
      status: 400,
      error: "Username tidak ditemukan atau email pemulihan tidak valid.",
    };
  }

  if (!found.active) {
    return {
      ok: false,
      status: 403,
      error: "Akun Anda dinonaktifkan. Silakan hubungi Superadmin.",
    };
  }

  if (isInternalEmail(found.email) || !found.emailVerified) {
    return {
      ok: false,
      status: 400,
      error:
        "Akun belum memiliki email pemulihan eksternal terverifikasi. Hubungi Superadmin.",
    };
  }

  if (rawEmail !== undefined) {
    const cleanEmail = rawEmail.trim().toLowerCase();
    if (found.email.trim().toLowerCase() !== cleanEmail) {
      return {
        ok: false,
        status: 400,
        error: "Email tidak cocok dengan email pemulihan terverifikasi.",
      };
    }
  }

  return {
    ok: true,
    user: {
      ...found,
      username: found.username,
    },
  };
}

/**
 * Shared guard for OTP endpoints: blocks system developer accounts (403) before
 * checking per-username rate limits (429). Returns null when the request may proceed.
 */
export async function precheckOtpRequest(
  rawUsername: string,
  scope: "send" | "verify" | "reset"
): Promise<NextResponse | null> {
  const cleanUsername = rawUsername.trim().toLowerCase();
  if (cleanUsername === "developer") {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Akun sistem developer tidak dapat direset melalui Email OTP publik.",
      },
      { status: 403 }
    );
  }

  const [devCheck] = await db
    .select({
      username: user.username,
      isSystemDeveloper: user.isSystemDeveloper,
    })
    .from(user)
    .where(eq(user.username, cleanUsername))
    .limit(1);

  if (devCheck && isDeveloperUserRecord(devCheck)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Akun sistem developer tidak dapat direset melalui Email OTP publik.",
      },
      { status: 403 }
    );
  }

  const rateKey = `otp:${scope}:${cleanUsername}`;
  const rateCheck = checkRateLimit(
    rateKey,
    OTP_MAX_VERIFY_ATTEMPTS,
    OTP_RATE_LIMIT_WINDOW_MS
  );
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Terlalu banyak percobaan OTP. Silakan coba lagi dalam ${rateCheck.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateCheck.retryAfterSeconds) },
      }
    );
  }

  return null;
}

/**
 * Parses and Zod-validates an incoming JSON request body, returning a structured 400 response on error.
 */
export async function parseOtpBody<T extends z.ZodTypeAny>(
  request: Request,
  schema: T
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Format JSON request tidak valid." },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message || "Payload tidak valid.",
        },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Acquires a `FOR UPDATE` row lock on the active OTP verification record and validates
 * presence, JSON integrity, expiration, and remaining attempt budget.
 */
export async function lockActiveOtpRecord(
  tx: DbTransaction,
  userId: string,
  rateKeys: string[],
  missingMessage: string
): Promise<
  | { ok: true; rowId: string; payload: OtpResetPayload }
  | { ok: false; response: NextResponse }
> {
  const identifier = getOtpIdentifier(userId);
  const locked = await tx.execute<{
    id: string;
    value: string;
    expires_at: Date;
  }>(
    sql`SELECT id, value, expires_at FROM public.verification WHERE identifier = ${identifier} LIMIT 1 FOR UPDATE`
  );
  const verRow = locked.rows[0];
  if (!verRow) {
    for (const key of rateKeys) {
      recordFailedAttempt(key, OTP_RATE_LIMIT_WINDOW_MS);
    }
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: missingMessage },
        { status: 400 }
      ),
    };
  }

  const payload = parseOtpPayload(verRow.value);
  if (!payload || new Date() > new Date(verRow.expires_at)) {
    await tx.delete(verification).where(eq(verification.id, verRow.id));
    for (const key of rateKeys) {
      recordFailedAttempt(key, OTP_RATE_LIMIT_WINDOW_MS);
    }
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: "Kode OTP telah kedaluwarsa. Silakan minta kode OTP baru.",
        },
        { status: 400 }
      ),
    };
  }

  if (payload.attempts >= OTP_MAX_VERIFY_ATTEMPTS) {
    await tx.delete(verification).where(eq(verification.id, verRow.id));
    for (const key of rateKeys) {
      recordFailedAttempt(key, OTP_RATE_LIMIT_WINDOW_MS);
    }
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error:
            "Terlalu banyak percobaan salah. Kode OTP telah dibatalkan, silakan minta kode baru.",
        },
        { status: 400 }
      ),
    };
  }

  return { ok: true, rowId: verRow.id, payload };
}

/**
 * Records a failed OTP verification attempt, revoking the verification row at max attempts.
 */
export async function handleWrongOtpAttempt(
  tx: DbTransaction,
  rowId: string,
  payload: OtpResetPayload,
  rateKeys: string[]
): Promise<NextResponse> {
  const nextAttempts = payload.attempts + 1;
  for (const key of rateKeys) {
    recordFailedAttempt(key, OTP_RATE_LIMIT_WINDOW_MS);
  }

  if (nextAttempts >= OTP_MAX_VERIFY_ATTEMPTS) {
    await tx.delete(verification).where(eq(verification.id, rowId));
    return NextResponse.json(
      {
        ok: false,
        error:
          "Terlalu banyak percobaan salah. Kode OTP telah dibatalkan, silakan minta kode baru.",
      },
      { status: 400 }
    );
  }

  await tx
    .update(verification)
    .set({
      value: JSON.stringify({ ...payload, attempts: nextAttempts }),
      updatedAt: new Date(),
    })
    .where(eq(verification.id, rowId));

  return NextResponse.json(
    {
      ok: false,
      error: `Kode OTP salah. Sisa kesempatan: ${OTP_MAX_VERIFY_ATTEMPTS - nextAttempts} kali.`,
    },
    { status: 400 }
  );
}
