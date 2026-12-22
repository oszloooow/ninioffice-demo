import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  TAX_RATES,
  roundPrecision,
  calculatePoTax,
  extractNilaiBarangFromContract,
  calculatePlatformFee,
  formatIDR,
  formatRealIDR,
  formatDocumentIDR,
} from "@/lib/accounting-math";
import { safeJsonbValue } from "@/lib/jsonb";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { env, getEnv, parseEnv } from "@/lib/env";
import { db } from "@/db";

describe("accounting-math", () => {
  it("exposes standard Coretax tax constants", () => {
    expect(TAX_RATES.PPN_RATE).toBe(0.12);
    expect(TAX_RATES.DPP_RATIO).toBe(11 / 12);
    expect(TAX_RATES.CONTRACT_TAX_MULTIPLIER).toBe(1.11);
  });

  it("calculates standard Coretax 2-stage PO tax with PPN", () => {
    expect(calculatePoTax(12_000_000, true)).toEqual({
      dpp: 11_000_000,
      ppn: 1_320_000,
      contractValue: 13_320_000,
    });
  });

  it("applies 2-stage Coretax rounding rather than 11% shortcut", () => {
    const expectedDpp = Math.round((11 / 12) * 100_001);
    const expectedPpn = Math.round(0.12 * expectedDpp);
    expect(calculatePoTax(100_001, true)).toEqual({
      dpp: expectedDpp,
      ppn: expectedPpn,
      contractValue: 100_001 + expectedPpn,
    });
  });

  it("calculates zero PPN when hasPpn is false", () => {
    expect(calculatePoTax(10_000_000, false)).toEqual({
      dpp: 10_000_000,
      ppn: 0,
      contractValue: 10_000_000,
    });
  });

  it("extracts pre-tax Nilai Barang from contract value", () => {
    expect(extractNilaiBarangFromContract(13_320_000, true)).toBe(12_000_000);
    expect(extractNilaiBarangFromContract(10_000_000, false)).toBe(10_000_000);
    expect(extractNilaiBarangFromContract(0, true)).toBe(0);
  });

  it("calculates platform fee when enabled and returns 0 when disabled", () => {
    expect(calculatePlatformFee(10_000_000, true, 0.015)).toBe(150_000);
    expect(calculatePlatformFee(10_000_000, false, 0.015)).toBe(0);
  });

  it("cleans IEEE-754 float noise with roundPrecision", () => {
    expect(roundPrecision(0.1 + 0.2)).toBe(0.3);
    expect(roundPrecision(12500.123456)).toBe(12500.123456);
    expect(roundPrecision(Number.NaN)).toBe(0);
  });

  it("formats IDR values for display and printed documents", () => {
    expect(formatIDR(1_500_000.126)).toBe("Rp 1.500.000,13");
    expect(formatIDR(-1250.5)).toBe("-Rp 1.250,5");
    expect(formatRealIDR(1_500_000.12345)).toBe("Rp 1.500.000,12345");
    expect(formatDocumentIDR(1_500_000.5)).toBe("Rp 1.500.000,50");
    expect(formatDocumentIDR(1_500_000)).toBe("Rp 1.500.000");
  });
});

describe("safeJsonbValue", () => {
  it("wraps raw non-JSON string in { message } when fallback is an object", () => {
    expect(safeJsonbValue("raw audit text", {})).toEqual({
      message: "raw audit text",
    });
    expect(safeJsonbValue("[WARN] sync skipped", {})).toEqual({
      message: "[WARN] sync skipped",
    });
  });

  it("returns fallback for null, undefined, empty, non-plain objects, or invalid JSON", () => {
    expect(safeJsonbValue(null, [])).toEqual([]);
    expect(safeJsonbValue(undefined, { empty: true })).toEqual({ empty: true });
    expect(safeJsonbValue("   ", { empty: true })).toEqual({ empty: true });
    expect(safeJsonbValue("{invalid-json}", {})).toEqual({});
    expect(safeJsonbValue(new Date("2026-11-24T00:00:00Z"), { fallback: true })).toEqual({
      fallback: true,
    });
    expect(safeJsonbValue(new Map([["a", 1]]), { fallback: true })).toEqual({
      fallback: true,
    });
    expect(safeJsonbValue(/regex/, { fallback: true })).toEqual({
      fallback: true,
    });
  });

  it("parses valid JSON strings and passes through matching objects", () => {
    expect(safeJsonbValue('{"ok":true}', {})).toEqual({ ok: true });
    expect(safeJsonbValue("[1,2,3]", [])).toEqual([1, 2, 3]);
    expect(safeJsonbValue({ existing: 42 }, {})).toEqual({ existing: 42 });
  });
});

describe("crypto (AES-256-GCM)", () => {
  const validHex64 =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  it("encrypts and decrypts secrets round-trip", () => {
    const encrypted = encryptSecret("refresh-tok-123", validHex64);
    expect(encrypted).not.toBe("refresh-tok-123");
    expect(decryptSecret(encrypted, validHex64)).toBe("refresh-tok-123");
  });

  it("produces distinct ciphertexts for identical plaintexts (random IV)", () => {
    const first = encryptSecret("same-secret", validHex64);
    const second = encryptSecret("same-secret", validHex64);
    expect(first).not.toBe(second);
    expect(decryptSecret(first, validHex64)).toBe("same-secret");
    expect(decryptSecret(second, validHex64)).toBe("same-secret");
  });

  it("throws an explicit error when key is missing or malformed", () => {
    const prevKey = process.env.APP_ENCRYPTION_KEY;
    delete process.env.APP_ENCRYPTION_KEY;
    try {
      expect(() => encryptSecret("secret")).toThrow(/APP_ENCRYPTION_KEY|missing/i);
      expect(() => encryptSecret("secret", "short")).toThrow(/64/i);
      expect(() => encryptSecret("secret", "z".repeat(64))).toThrow(/hex|64/i);
      expect(() => decryptSecret("v1:aa:bb:cc", "short")).toThrow(/64/i);
    } finally {
      if (prevKey !== undefined) process.env.APP_ENCRYPTION_KEY = prevKey;
    }
  });

  it("throws an explicit error on tampered or malformed ciphertext", () => {
    const encrypted = encryptSecret("secret", validHex64);
    expect(() => decryptSecret("not-valid-ciphertext", validHex64)).toThrow();
    const parts = encrypted.split(":");
    parts[3] = "ff" + parts[3].slice(2);
    expect(() => decryptSecret(parts.join(":"), validHex64)).toThrow();
  });
});

describe("env & db bootstrap", () => {
  it("is safe in unit tests without DATABASE_URL set", () => {
    const current = getEnv();
    expect(current.DATABASE_URL).toBeTruthy();
    expect(env.BETTER_AUTH_SECRET).toBeTruthy();
    expect(typeof env.DB_POOL_MAX).toBe("number");
  });

  it("rejects missing required variables in production runtime", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
      } as NodeJS.ProcessEnv)
    ).toThrow(/DATABASE_URL|BETTER_AUTH_SECRET/i);
  });

  it("parses PostgreSQL DATE OID 1082 as exact YYYY-MM-DD string", async () => {
    expect(db).toBeDefined();
    const pg = new PGlite({ parsers: { 1082: (v: string) => v } });
    const res = await pg.query<{ d: string }>("select '2026-11-24'::date as d");
    expect(res.rows[0].d).toBe("2026-11-24");
    await pg.close();
  });
});
