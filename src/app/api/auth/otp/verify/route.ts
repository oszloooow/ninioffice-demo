import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { verification } from "@/db/schema";
import {
  constantTimeVerifyHash,
  generateResetToken,
  handleWrongOtpAttempt,
  hashResetOtp,
  hashResetToken,
  lockActiveOtpRecord,
  OTP_RATE_LIMIT_WINDOW_MS,
  parseOtpBody,
  precheckOtpRequest,
  resolveOtpResetUser,
} from "@/lib/otp";
import { recordFailedAttempt, resetRateLimit } from "@/lib/rate-limit";

const verifyOtpSchema = z.object({
  username: z.string().trim().min(1, "Username wajib diisi."),
  email: z.string().trim().email("Format alamat email tidak valid.").optional(),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Kode OTP harus berupa 6 digit angka."),
});

export async function POST(request: Request) {
  const parsed = await parseOtpBody(request, verifyOtpSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const cleanUsername = parsed.data.username.toLowerCase();
  const cleanEmail = parsed.data.email?.toLowerCase();

  const blocked = await precheckOtpRequest(cleanUsername, "verify");
  if (blocked) {
    return blocked;
  }

  const rateKey = `otp:verify:${cleanUsername}`;
  const lookup = await resolveOtpResetUser(cleanUsername, cleanEmail);
  if (!lookup.ok) {
    if (lookup.status === 400) {
      recordFailedAttempt(rateKey, OTP_RATE_LIMIT_WINDOW_MS);
    }
    return NextResponse.json(
      { ok: false, error: lookup.error },
      { status: lookup.status }
    );
  }

  return db.transaction(async (tx) => {
    const active = await lockActiveOtpRecord(
      tx,
      lookup.user.id,
      [rateKey],
      "Belum ada permintaan OTP yang aktif. Silakan kirim OTP terlebih dahulu."
    );
    if (!active.ok) {
      return active.response;
    }

    const expectedOtpHash = hashResetOtp(
      lookup.user.id,
      active.payload.email,
      parsed.data.otp
    );
    if (!constantTimeVerifyHash(expectedOtpHash, active.payload.otpHash)) {
      return handleWrongOtpAttempt(tx, active.rowId, active.payload, [rateKey]);
    }

    const resetToken = generateResetToken();
    await tx
      .update(verification)
      .set({
        value: JSON.stringify({
          ...active.payload,
          verified: true,
          resetTokenHash: hashResetToken(lookup.user.id, resetToken),
        }),
        updatedAt: new Date(),
      })
      .where(eq(verification.id, active.rowId));

    resetRateLimit(rateKey);

    return NextResponse.json({
      ok: true,
      message: "OTP berhasil diverifikasi!",
      resetToken,
    });
  });
}
