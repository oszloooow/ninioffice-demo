import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const AES_ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const HEX_EVEN_REGEX = /^(?:[0-9a-fA-F]{2})*$/;

function resolveAesKey(keyHex?: string): Buffer {
  const candidate = (keyHex ?? process.env.APP_ENCRYPTION_KEY ?? "").trim();
  if (!candidate) {
    throw new Error(
      "Encryption key is missing. Provide a 64-character hex key or set APP_ENCRYPTION_KEY."
    );
  }
  if (!HEX_64_REGEX.test(candidate)) {
    throw new Error(
      "Invalid encryption key format: expected a 64-character hex string (32 bytes for AES-256-GCM)."
    );
  }
  return Buffer.from(candidate, "hex");
}

/**
 * Encrypts a UTF-8 plaintext secret using AES-256-GCM.
 * Output format: `v1:<ivHex>:<authTagHex>:<ciphertextHex>`.
 */
export function encryptSecret(plaintext: string, keyHex?: string): string {
  const key = resolveAesKey(keyHex);
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(AES_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts a secret produced by `encryptSecret` using AES-256-GCM.
 */
export function decryptSecret(ciphertext: string, keyHex?: string): string {
  const key = resolveAesKey(keyHex);
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error(
      "Invalid ciphertext format: expected v1:<ivHex>:<authTagHex>:<ciphertextHex>."
    );
  }

  const [, ivHex, tagHex, dataHex] = parts;
  if (
    ivHex.length !== IV_LENGTH_BYTES * 2 ||
    tagHex.length !== AUTH_TAG_LENGTH_BYTES * 2 ||
    !HEX_EVEN_REGEX.test(ivHex) ||
    !HEX_EVEN_REGEX.test(tagHex) ||
    !HEX_EVEN_REGEX.test(dataHex)
  ) {
    throw new Error("Invalid ciphertext payload: malformed hex encoding or segment length.");
  }

  try {
    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(tagHex, "hex");
    const encrypted = Buffer.from(dataHex, "hex");

    const decipher = createDecipheriv(AES_ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    return Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString("utf8");
  } catch (err) {
    throw new Error(
      `Failed to decrypt secret: ${err instanceof Error ? err.message : "authentication failed"}`
    );
  }
}
