import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { companyInfo, verification } from "@/db/schema";
import { isSmtpConfigured, sendOtpEmail } from "@/lib/email";
import {
  generateSixDigitOtp,
  getOtpIdentifier,
  hashResetOtp,
  OTP_EXPIRY_MS,
  OTP_RATE_LIMIT_WINDOW_MS,
  OtpResetPayload,
  parseOtpBody,
  precheckOtpRequest,
  resolveOtpResetUser,
} from "@/lib/otp";
import { recordFailedAttempt } from "@/lib/rate-limit";

const sendOtpSchema = z.object({
  username: z.string().trim().min(1, "Username wajib diisi."),
  email: z.string().trim().email("Format alamat email tidak valid."),
});

export async function POST(request: Request) {
  const parsed = await parseOtpBody(request, sendOtpSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const cleanUsername = parsed.data.username.toLowerCase();
  const cleanEmail = parsed.data.email.toLowerCase();

  const blocked = await precheckOtpRequest(cleanUsername, "send");
  if (blocked) {
    return blocked;
  }

  const rateKey = `otp:send:${cleanUsername}`;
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

  recordFailedAttempt(rateKey, OTP_RATE_LIMIT_WINDOW_MS);

  const otpCode = generateSixDigitOtp();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);
  const identifier = getOtpIdentifier(lookup.user.id);
  const verId = randomUUID();
  const payload: OtpResetPayload = {
    userId: lookup.user.id,
    email: lookup.user.email.trim().toLowerCase(),
    otpHash: hashResetOtp(lookup.user.id, lookup.user.email, otpCode),
    attempts: 0,
    verified: false,
  };

  await db.transaction(async (tx) => {
    await tx.delete(verification).where(eq(verification.identifier, identifier));
    await tx.insert(verification).values({
      id: verId,
      identifier,
      value: JSON.stringify(payload),
      expiresAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  const [company] = await db
    .select({
      name: companyInfo.name,
      subtitle: companyInfo.subtitle,
      address: companyInfo.address,
      city: companyInfo.city,
      email: companyInfo.email,
      phone: companyInfo.phone,
      logoUrl: companyInfo.logoUrl,
    })
    .from(companyInfo)
    .limit(1);

  const emailResult = await sendOtpEmail(
    lookup.user.email,
    otpCode,
    lookup.user.name || lookup.user.username,
    company?.name,
    {
      companySubtitle: company?.subtitle ?? "",
      companyAddress: company?.address ?? "",
      companyCity: company?.city ?? "",
      companyEmail: company?.email ?? "",
      companyPhone: company?.phone ?? "",
      logoUrl: company?.logoUrl ?? "",
      purpose: "Pemulihan Password Akun",
      expiresInMinutes: 15,
    }
  );

  const smtpReady = isSmtpConfigured();
  if (smtpReady && !emailResult.sent) {
    await db.delete(verification).where(eq(verification.id, verId));
    return NextResponse.json(
      {
        ok: false,
        emailSent: false,
        error: `Gagal mengirim email OTP: ${emailResult.error || "Kendala SMTP."}`,
      },
      { status: 502 }
    );
  }

  const message = emailResult.sent
    ? `Kode OTP verifikasi telah dikirimkan ke ${lookup.user.email}. Berlaku selama 15 menit.`
    : "SMTP belum dikonfigurasi di server. Hubungi Administrator jika tidak menerima email OTP.";

  return NextResponse.json({
    ok: true,
    emailSent: emailResult.sent,
    expiresAt: expiresAt.toISOString(),
    message,
  });
}
