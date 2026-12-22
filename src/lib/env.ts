import { z } from "zod";
import { loadEnvConfig } from "@next/env";

let envLoaded = false;

function loadLocalEnvOnce(): void {
  if (envLoaded) return;
  envLoaded = true;
  if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
    loadEnvConfig(process.cwd());
  }
}

const optionalNonEmptyString = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z.string().optional()
);

const optionalPositiveInt = z.preprocess(
  (val) => (val === undefined || val === null || String(val).trim() === "" ? undefined : val),
  z.coerce.number().int().positive().optional()
);

function buildEnvSchema(isProductionRuntime: boolean) {
  return z.object({
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    DB_POOL_MAX: z.coerce.number().int().positive().default(10),
    DB_SSL_REJECT_UNAUTHORIZED: optionalNonEmptyString,
    BETTER_AUTH_SECRET: isProductionRuntime
      ? z
          .string()
          .min(32, "BETTER_AUTH_SECRET must be at least 32 characters in production")
          .refine(
            (val) => !val.includes("change-this-in-production"),
            "BETTER_AUTH_SECRET must not use the example placeholder in production"
          )
      : z.string().min(16, "BETTER_AUTH_SECRET must be at least 16 characters"),
    BETTER_AUTH_URL: z.string().url("BETTER_AUTH_URL must be a valid URL"),
    APP_ENCRYPTION_KEY: optionalNonEmptyString,
    DEVELOPER_MASTER_KEY: optionalNonEmptyString,
    SMTP_HOST: optionalNonEmptyString,
    SMTP_PORT: optionalPositiveInt,
    SMTP_USER: optionalNonEmptyString,
    SMTP_PASS: optionalNonEmptyString,
    S3_ENDPOINT: optionalNonEmptyString,
    S3_BUCKET: optionalNonEmptyString,
    S3_ACCESS_KEY: optionalNonEmptyString,
    S3_SECRET_KEY: optionalNonEmptyString,
    S3_REGION: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
      z.string().default("us-east-1")
    ),
    S3_PUBLIC_URL: optionalNonEmptyString,
  });
}

export type Env = z.infer<ReturnType<typeof buildEnvSchema>>;

// Demo: data hidup di PGlite per pengunjung, tidak ada koneksi Postgres.
const DEV_FALLBACK_DB = "pglite://memory";
const DEV_FALLBACK_SECRET = "dev-only-better-auth-secret-not-for-prod-123456";
const DEV_FALLBACK_AUTH_URL = "http://localhost:3000";

export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): Env {
  const isProductionRuntime =
    rawEnv.NODE_ENV === "production" &&
    rawEnv.NEXT_PHASE !== "phase-production-build";

  const schema = buildEnvSchema(isProductionRuntime);

  return schema.parse({
    DATABASE_URL:
      rawEnv.DATABASE_URL || DEV_FALLBACK_DB,
    DB_POOL_MAX: rawEnv.DB_POOL_MAX,
    DB_SSL_REJECT_UNAUTHORIZED: rawEnv.DB_SSL_REJECT_UNAUTHORIZED,
    BETTER_AUTH_SECRET:
      rawEnv.BETTER_AUTH_SECRET ||
      (isProductionRuntime ? undefined : DEV_FALLBACK_SECRET),
    BETTER_AUTH_URL:
      rawEnv.BETTER_AUTH_URL ||
      (isProductionRuntime ? undefined : DEV_FALLBACK_AUTH_URL),
    APP_ENCRYPTION_KEY: rawEnv.APP_ENCRYPTION_KEY,
    DEVELOPER_MASTER_KEY: rawEnv.DEVELOPER_MASTER_KEY,
    SMTP_HOST: rawEnv.SMTP_HOST,
    SMTP_PORT: rawEnv.SMTP_PORT,
    SMTP_USER: rawEnv.SMTP_USER,
    SMTP_PASS: rawEnv.SMTP_PASS,
    S3_ENDPOINT: rawEnv.S3_ENDPOINT,
    S3_BUCKET: rawEnv.S3_BUCKET,
    S3_ACCESS_KEY: rawEnv.S3_ACCESS_KEY,
    S3_SECRET_KEY: rawEnv.S3_SECRET_KEY,
    S3_REGION: rawEnv.S3_REGION,
    S3_PUBLIC_URL: rawEnv.S3_PUBLIC_URL,
  });
}

export function getEnv(): Env {
  loadLocalEnvOnce();
  return parseEnv(process.env);
}

export const env: Env = new Proxy({} as Env, {
  get(_target, prop) {
    return getEnv()[prop as keyof Env];
  },
});
