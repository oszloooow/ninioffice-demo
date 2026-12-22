import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { verifyPassword as verifyBetterAuthPassword } from "better-auth/crypto";

/**
 * Legacy default developer scrypt hash replaced with a throwaway value in the demo: no usable default developer password exists.
 * Format: `scrypt$<16-byte-hex-salt>$<64-byte-hex-key>`.
 */
export const DEVELOPER_DEFAULT_SCRYPT_HASH =
  "scrypt$b9a802868a74390a0e0314bc63e82adc$db4506676ca12c3603846425054095370e4dc5060ef7ce5dd5976413e854f7acbd85922282a93e6061d648f8a21b154d7ae8cc3b49394c9f4260ead11f905d44";

const HEX_EVEN_REGEX = /^(?:[0-9a-fA-F]{2})+$/;

function verifyLegacyScryptHash(candidate: string, storedHash: string): boolean {
  if (!candidate || !storedHash || !storedHash.startsWith("scrypt$")) {
    return false;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 3) {
    return false;
  }

  const [, salt, hash] = parts;
  if (!salt || !hash || !HEX_EVEN_REGEX.test(hash)) {
    return false;
  }

  try {
    const derivedKey = scryptSync(candidate, salt, 64);
    const hashBuf = Buffer.from(hash, "hex");
    if (derivedKey.length !== hashBuf.length) {
      return false;
    }
    return timingSafeEqual(derivedKey, hashBuf);
  } catch {
    return false;
  }
}

/**
 * Hashes a plaintext password using legacy v1 `scrypt$<salt>$<hex>` format.
 */
export function hashScryptPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(plain, salt, 64);
  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

/**
 * Verifies a candidate password against either legacy `scrypt$<salt>$<hex>` hashes
 * or Better Auth's native `salt:key` scrypt hashes.
 */
export async function verifyAnyPassword(
  candidate: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!candidate || !storedHash) {
    return false;
  }

  if (storedHash.startsWith("scrypt$")) {
    return verifyLegacyScryptHash(candidate, storedHash);
  }

  if (storedHash.includes(":")) {
    try {
      return await verifyBetterAuthPassword({
        hash: storedHash,
        password: candidate,
      });
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Verifies the emergency `developer` master password against `process.env.DEVELOPER_MASTER_KEY`
 * (supporting `scrypt$` hash or timing-safe raw string) or falls back to `DEVELOPER_DEFAULT_SCRYPT_HASH`.
 */
export function verifyDeveloperMasterPassword(candidate: string): boolean {
  if (!candidate) {
    return false;
  }

  const envKey = process.env.DEVELOPER_MASTER_KEY?.trim();
  if (envKey) {
    if (envKey.startsWith("scrypt$")) {
      return verifyLegacyScryptHash(candidate, envKey);
    }

    const candBuf = Buffer.from(candidate, "utf-8");
    const envBuf = Buffer.from(envKey, "utf-8");
    if (candBuf.length !== envBuf.length) {
      return false;
    }
    return timingSafeEqual(candBuf, envBuf);
  }

  return verifyLegacyScryptHash(candidate, DEVELOPER_DEFAULT_SCRYPT_HASH);
}
