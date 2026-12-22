import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getEnv } from "@/lib/env";
import {
  hashScryptPassword,
  verifyAnyPassword,
  verifyDeveloperMasterPassword,
} from "@/lib/password";
import {
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
} from "@/lib/rate-limit";

export const INTERNAL_EMAIL_SUFFIX = "@local.internal";

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

interface SignInAttemptState {
  endpointPath: "/sign-in/username" | "/sign-in/email";
  rateKey: string;
  targetUserId: string | null;
  targetUsername: string | null;
  allowDeveloperMasterOverride: boolean;
}

interface SignInScopeState {
  attempt?: SignInAttemptState;
}

const signInScopeStorage = new AsyncLocalStorage<SignInScopeState>();

/**
 * Masks synthesized `@local.internal` placeholder emails as `""` before returning
 * user/session data to client UIs.
 */
export function maskInternalEmail(email: string | null | undefined): string {
  const trimmed = (email ?? "").trim();
  if (!trimmed) {
    return "";
  }
  if (trimmed.toLowerCase().endsWith(INTERNAL_EMAIL_SUFFIX)) {
    return "";
  }
  return trimmed;
}

/**
 * Returns true if a user record represents the protected system developer account.
 */
export function isDeveloperUserRecord(record: {
  username?: string | null;
  isSystemDeveloper?: boolean | null;
}): boolean {
  return (
    Boolean(record.isSystemDeveloper) ||
    (record.username ?? "").trim().toLowerCase() === "developer"
  );
}

function buildTrustedOrigins(): string[] {
  const origins = new Set<string>();
  const currentEnv = getEnv();
  if (currentEnv.BETTER_AUTH_URL) {
    origins.add(currentEnv.BETTER_AUTH_URL);
  }
  if (process.env.APP_URL) {
    origins.add(process.env.APP_URL);
  }
  if (process.env.NODE_ENV !== "production") {
    origins.add("http://localhost:3000");
    origins.add("http://localhost:3001");
    origins.add("http://localhost:3002");
  }
  return Array.from(origins);
}

const currentEnv = getEnv();

const rawAuth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  secret: currentEnv.BETTER_AUTH_SECRET,
  baseURL: currentEnv.BETTER_AUTH_URL,
  trustedOrigins: buildTrustedOrigins(),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: false,
    minPasswordLength: 6,
    revokeSessionsOnPasswordReset: true,
    password: {
      hash: async (password) => hashScryptPassword(password),
      verify: async ({ hash, password }) => {
        if (await verifyAnyPassword(password, hash)) {
          return true;
        }

        // Security-critical: DEVELOPER_MASTER_KEY override is strictly restricted
        // to an authenticated sign-in attempt targeting the DB-verified developer row.
        const attempt = signInScopeStorage.getStore()?.attempt;
        if (
          attempt &&
          attempt.allowDeveloperMasterOverride &&
          attempt.targetUsername === "developer" &&
          (attempt.endpointPath === "/sign-in/username" ||
            attempt.endpointPath === "/sign-in/email")
        ) {
          return verifyDeveloperMasterPassword(password);
        }

        return false;
      },
    },
  },
  user: {
    additionalFields: {
      title: {
        type: "string",
        required: false,
        input: false,
      },
      phone: {
        type: "string",
        required: false,
        input: false,
      },
      bankName: {
        type: "string",
        required: false,
        input: false,
      },
      accountNumber: {
        type: "string",
        required: false,
        input: false,
      },
      accountHolder: {
        type: "string",
        required: false,
        input: false,
      },
      active: {
        type: "boolean",
        required: false,
        defaultValue: true,
        input: false,
      },
      isSystemDeveloper: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (sessionData) => {
          const [found] = await db
            .select({ active: schema.user.active })
            .from(schema.user)
            .where(eq(schema.user.id, sessionData.userId))
            .limit(1);

          if (!found || !found.active) {
            throw new APIError("FORBIDDEN", {
              message:
                "Akun Anda dinonaktifkan. Silakan hubungi Superadmin untuk mengaktifkan kembali.",
              code: "USER_INACTIVE",
            });
          }
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/username" && ctx.path !== "/sign-in/email") {
        return;
      }

      const body =
        ctx.body && typeof ctx.body === "object"
          ? (ctx.body as Record<string, unknown>)
          : {};

      const isUsernameSignIn = ctx.path === "/sign-in/username";
      const rawIdentifier = isUsernameSignIn
        ? typeof body.username === "string"
          ? body.username.trim().toLowerCase()
          : ""
        : typeof body.email === "string"
          ? body.email.trim().toLowerCase()
          : "";

      const [targetUser] = rawIdentifier
        ? await db
            .select({
              id: schema.user.id,
              username: schema.user.username,
              isSystemDeveloper: schema.user.isSystemDeveloper,
            })
            .from(schema.user)
            .where(
              isUsernameSignIn
                ? eq(schema.user.username, rawIdentifier)
                : eq(schema.user.email, rawIdentifier)
            )
            .limit(1)
        : [];

      const rateKey = targetUser
        ? `login:user:${targetUser.id}`
        : `login:ident:${rawIdentifier || "anonymous"}`;

      const rateCheck = checkRateLimit(
        rateKey,
        LOGIN_MAX_ATTEMPTS,
        LOGIN_WINDOW_MS
      );
      if (!rateCheck.allowed) {
        throw new APIError(
          "TOO_MANY_REQUESTS",
          {
            message: `Terlalu banyak percobaan login gagal. Silakan coba lagi dalam ${rateCheck.retryAfterSeconds} detik.`,
            code: "RATE_LIMIT_EXCEEDED",
          },
          { "Retry-After": String(rateCheck.retryAfterSeconds) }
        );
      }

      const scope = signInScopeStorage.getStore();
      if (scope) {
        scope.attempt = {
          endpointPath: ctx.path,
          rateKey,
          targetUserId: targetUser?.id ?? null,
          targetUsername: targetUser?.username ?? null,
          allowDeveloperMasterOverride: Boolean(
            targetUser &&
              targetUser.isSystemDeveloper === true &&
              targetUser.username === "developer"
          ),
        };
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const scope = signInScopeStorage.getStore();
      const attempt = scope?.attempt;
      if (attempt) {
        scope.attempt = undefined;
        const returned = ctx.context.returned;
        if (isAPIError(returned)) {
          if (returned.statusCode !== 429 && returned.statusCode !== 403) {
            recordFailedAttempt(attempt.rateKey, LOGIN_WINDOW_MS);
          }
        } else if (
          returned &&
          typeof returned === "object" &&
          "token" in returned
        ) {
          resetRateLimit(attempt.rateKey);
        }
      }

      const returned = ctx.context.returned as
        | Record<string, unknown>
        | null
        | undefined;
      if (returned && typeof returned === "object" && !isAPIError(returned)) {
        const maybeUser = returned.user as
          | Record<string, unknown>
          | null
          | undefined;
        if (
          maybeUser &&
          typeof maybeUser === "object" &&
          "email" in maybeUser &&
          typeof maybeUser.email === "string"
        ) {
          const maskedEmail = maskInternalEmail(maybeUser.email);
          if (maskedEmail !== maybeUser.email) {
            return ctx.json({
              ...returned,
              user: {
                ...maybeUser,
                email: maskedEmail,
              },
            });
          }
        }
      }
    }),
  },
  plugins: [username(), nextCookies()],
});

/**
 * Better Auth server instance wrapped with request-isolated AsyncLocalStorage
 * for safe, non-leaky `DEVELOPER_MASTER_KEY` scoping.
 */
export const auth = new Proxy(rawAuth, {
  get(target, prop, receiver) {
    if (prop === "handler") {
      return (request: Request) =>
        signInScopeStorage.run({}, () => target.handler(request));
    }
    if (prop === "api") {
      return new Proxy(target.api, {
        get(apiTarget, apiProp, apiReceiver) {
          const orig = Reflect.get(apiTarget, apiProp, apiReceiver);
          if (typeof orig === "function") {
            return (...args: unknown[]) =>
              signInScopeStorage.run({}, () =>
                (orig as (...fnArgs: unknown[]) => unknown).apply(
                  apiTarget,
                  args
                )
              );
          }
          return orig;
        },
      });
    }
    return Reflect.get(target, prop, receiver);
  },
}) as typeof rawAuth;
