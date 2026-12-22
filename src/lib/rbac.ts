import { NextRequest, NextResponse } from "next/server";
import { ZodError, type z } from "zod";
import { getServerSessionContext, type SessionContext } from "@/lib/session";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function extractPgErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") {
    return null;
  }
  const record = err as { code?: unknown; cause?: unknown };
  if (typeof record.code === "string") {
    return record.code;
  }
  if (record.cause && typeof record.cause === "object") {
    const causeRecord = record.cause as { code?: unknown };
    if (typeof causeRecord.code === "string") {
      return causeRecord.code;
    }
  }
  return null;
}

/**
 * Converts known service, validation, and PostgreSQL errors into consistent JSON responses.
 */
export function handleApiError(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return NextResponse.json(
      {
        ok: false,
        error: err.message,
        code: err.code,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
      { status: err.status }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        error: err.issues[0]?.message || "Data input tidak valid.",
        code: "VALIDATION_ERROR",
        issues: err.issues,
      },
      { status: 400 }
    );
  }

  if (err instanceof SyntaxError) {
    return NextResponse.json(
      {
        ok: false,
        error: "Format JSON request tidak valid.",
        code: "INVALID_JSON",
      },
      { status: 400 }
    );
  }

  if (extractPgErrorCode(err) === "23505") {
    return NextResponse.json(
      {
        ok: false,
        error: "Data sudah terdaftar atau terjadi duplikasi.",
        code: "CONFLICT",
      },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      ok: false,
      error: "Terjadi kesalahan sistem internal.",
      code: "INTERNAL_ERROR",
    },
    { status: 500 }
  );
}

/**
 * Parses a JSON request body and validates it with a Zod schema, throwing 400 ApiError/ZodError on failure.
 */
export async function parseJsonBody<T extends z.ZodTypeAny>(
  req: Request,
  schema: T
): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Format JSON request tidak valid.");
  }
  return schema.parse(raw);
}

/**
 * Returns true if the hydrated session belongs to Superadmin/Developer or holds `permissionCode`.
 */
export function hasPermission(
  ctx: SessionContext,
  permissionCode: string
): boolean {
  if (ctx.isSuperOrDev) {
    return true;
  }
  return ctx.permissions.has(permissionCode);
}

/**
 * Returns true if the hydrated session holds at least one of the listed permissions.
 */
export function hasAnyPermission(
  ctx: SessionContext,
  permissionCodes: readonly string[]
): boolean {
  if (ctx.isSuperOrDev) {
    return true;
  }
  return permissionCodes.some((code) => ctx.permissions.has(code));
}

/**
 * Requires an authenticated, active user session or throws `ApiError(401)`.
 */
export async function requireAuth(
  req?: NextRequest | Request
): Promise<SessionContext> {
  const ctx = await getServerSessionContext(req?.headers);
  if (!ctx) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Sesi tidak valid atau telah berakhir. Silakan login kembali."
    );
  }
  return ctx;
}

/**
 * Requires an authenticated session holding `permissionCode` or throws `401` / `403`.
 */
export async function requirePermission(
  req: NextRequest | Request | undefined,
  permissionCode: string
): Promise<SessionContext> {
  const ctx = await requireAuth(req);
  if (!hasPermission(ctx, permissionCode)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      `Akses ditolak: Anda tidak memiliki izin '${permissionCode}'.`
    );
  }
  return ctx;
}

/**
 * Requires an authenticated session holding at least one permission from `permissionCodes`.
 */
export async function requireAnyPermission(
  req: NextRequest | Request | undefined,
  permissionCodes: readonly string[]
): Promise<SessionContext> {
  const ctx = await requireAuth(req);
  if (!hasAnyPermission(ctx, permissionCodes)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: izin tidak mencukupi untuk mengakses resource ini."
    );
  }
  return ctx;
}

/**
 * Enforces the immutable Owner/Developer lockout guard for `roles.manage` mutations.
 */
export async function requireSuperOrDev(
  req?: NextRequest | Request
): Promise<SessionContext> {
  const ctx = await requireAuth(req);
  if (!ctx.isSuperOrDev) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: hanya Superadmin atau Developer yang dapat mengelola role dan permission."
    );
  }
  return ctx;
}
