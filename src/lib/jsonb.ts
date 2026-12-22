function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Normalizes untrusted values for PostgreSQL JSONB columns.
 * - Parses valid JSON object/array strings.
 * - Wraps raw non-JSON strings into `{ message: str }` when `fallback` is a plain object.
 * - Returns `fallback` for null, undefined, empty strings, non-plain objects, or invalid JSON.
 */
export function safeJsonbValue<T>(input: unknown, fallback: T): T {
  if (input === null || input === undefined) {
    return fallback;
  }

  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) {
      return fallback;
    }

    const looksLikeJsonContainer =
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"));

    if (looksLikeJsonContainer) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(fallback) && !Array.isArray(parsed)) {
          return fallback;
        }
        if (isPlainObject(fallback) && !isPlainObject(parsed)) {
          return fallback;
        }
        return parsed as T;
      } catch {
        return fallback;
      }
    }

    if (isPlainObject(fallback)) {
      return { message: input } as T;
    }

    return fallback;
  }

  if (typeof input === "object") {
    if (Array.isArray(fallback)) {
      return Array.isArray(input) ? (input as T) : fallback;
    }
    if (isPlainObject(fallback)) {
      return isPlainObject(input) ? (input as T) : fallback;
    }
    return isPlainObject(input) || Array.isArray(input) ? (input as T) : fallback;
  }

  if (typeof input === typeof fallback) {
    return input as T;
  }

  return fallback;
}
