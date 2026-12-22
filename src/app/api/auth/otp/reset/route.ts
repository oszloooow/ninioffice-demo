import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { account, session, verification } from "@/db/schema";
import {
  constantTimeVerifyHash,
  handleWrongOtpAttempt,
  hashResetOtp,
  hashResetToken,
  lockActiveOtpRecord,
  OTP_RATE_LIMIT_WINDOW_MS,
  parseOtpBody,
  precheckOtpRequest,
  resolveOtpResetUser,
} from "@/lib/otp";
import { hashScryptPassword } from "@/lib/password";
import { recordFailedAttempt, resetRateLimit } from "@/lib/rate-limit";

const resetOtpSchema = z
  .object({
    username: z.string().trim().min(1, "Username wajib diisi."),
    email: z.string().trim().email("Format alamat email tidak valid."),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Kode OTP harus berupa 6 digit angka.")
      .optional(),
    resetToken: z.string().trim().min(1).optional(),
    newPassword: z
      .string()
      .min(6, "Password baru minimal 6 karakter.")
      .max(128, "Password baru maksimal 128 karakter."),
  })
  .refine((data) => Boolean(data.otp || data.resetToken), {
    message: "Kode OTP atau token verifikasi wajib disertakan.",
  });

export async function POST(request: Request) {
  const parsed = await parseOtpBody(request, resetOtpSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const cleanUsername = parsed.data.username.toLowerCase();
  const cleanEmail = parsed.data.email.toLowerCase();

  const blocked = await precheckOtpRequest(cleanUsername, "reset");
  if (blocked) {
    return blocked;
  }

  const resetRateKey = `otp:reset:${cleanUsername}`;
  const verifyRateKey = `otp:verify:${cleanUsername}`;

  const lookup = await resolveOtpResetUser(cleanUsername, cleanEmail);
  if (!lookup.ok) {
    if (lookup.status === 400) {
      recordFailedAttempt(resetRateKey, OTP_RATE_LIMIT_WINDOW_MS);
    }
    return NextResponse.json(
      { ok: false, error: lookup.error },
      { status: lookup.status }
    );
  }

  const txResult = await db.transaction(async (tx) => {
    const active = await lockActiveOtpRecord(
      tx,
      lookup.user.id,
      [resetRateKey],
      "Verifikasi OTP pemulihan diperlukan. Silakan minta kode OTP ke email Anda."
    );
    if (!active.ok) {
      return active.response;
    }

    if (active.payload.email.trim().toLowerCase() !== cleanEmail) {
      recordFailedAttempt(resetRateKey, OTP_RATE_LIMIT_WINDOW_MS);
      return NextResponse.json(
        { ok: false, error: "Email pemulihan tidak cocok." },
        { status: 400 }
      );
    }

    let authorized = false;

    if (parsed.data.otp !== undefined) {
      const expectedOtpHash = hashResetOtp(
        lookup.user.id,
        active.payload.email,
        parsed.data.otp
      );
      authorized = constantTimeVerifyHash(
        expectedOtpHash,
        active.payload.otpHash
      );

      if (!authorized) {
        return handleWrongOtpAttempt(tx, active.rowId, active.payload, [
          resetRateKey,
          verifyRateKey,
        ]);
      }
    } else if (parsed.data.resetToken !== undefined) {
      authorized =
        active.payload.verified &&
        constantTimeVerifyHash(
          hashResetToken(lookup.user.id, parsed.data.resetToken),
          active.payload.resetTokenHash
        );
    }

    if (!authorized) {
      recordFailedAttempt(resetRateKey, OTP_RATE_LIMIT_WINDOW_MS);
      return NextResponse.json(
        {
          ok: false,
          error:
            "Verifikasi OTP pemulihan diperlukan sebelum mereset password.",
        },
        { status: 400 }
      );
    }

    const newPasswordHash = hashScryptPassword(parsed.data.newPassword);
    const existingAccount = await tx
      .select({ id: account.id })
      .from(account)
      .where(
        and(
          eq(account.userId, lookup.user.id),
          eq(account.providerId, "credential")
        )
      )
      .limit(1);

    if (existingAccount.length > 0) {
      await tx
        .update(account)
        .set({ password: newPasswordHash, updatedAt: new Date() })
        .where(eq(account.id, existingAccount[0].id));
    } else {
      await tx.insert(account).values({
        id: `acc-${randomUUID()}`,
        accountId: lookup.user.id,
        providerId: "credential",
        userId: lookup.user.id,
        password: newPasswordHash,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    // Revoke all active sessions on password reset
    await tx.delete(session).where(eq(session.userId, lookup.user.id));
    await tx.delete(verification).where(eq(verification.id, active.rowId));

    return null;
  });

  if (txResult) {
    return txResult;
  }

  resetRateLimit(`otp:send:${cleanUsername}`);
  resetRateLimit(verifyRateKey);
  resetRateLimit(resetRateKey);
  resetRateLimit(`login:user:${lookup.user.id}`);

  return NextResponse.json({
    ok: true,
    message:
      "Password berhasil direset! Silakan login dengan password baru Anda.",
  });
}
