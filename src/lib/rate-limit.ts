interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const MAX_BUCKETS_BEFORE_PRUNE = 2000;

const globalForRateLimit = globalThis as unknown as {
  __officeRateLimitBuckets?: Map<string, RateLimitBucket>;
};

const buckets: Map<string, RateLimitBucket> =
  globalForRateLimit.__officeRateLimitBuckets ?? new Map<string, RateLimitBucket>();

globalForRateLimit.__officeRateLimitBuckets = buckets;

function pruneExpiredBuckets(now: number): void {
  if (buckets.size <= MAX_BUCKETS_BEFORE_PRUNE) {
    return;
  }
  for (const [key, entry] of buckets.entries()) {
    if (now >= entry.resetAt) {
      buckets.delete(key);
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Checks whether the given rate-limit key has remaining attempts within the active window.
 */
export function checkRateLimit(
  key: string,
  maxAttempts: number = 5,
  windowMs: number = DEFAULT_WINDOW_MS
): RateLimitResult {
  const now = Date.now();
  if (maxAttempts <= 0 || windowMs <= 0) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(Math.max(windowMs, 1000) / 1000)),
    };
  }

  const entry = buckets.get(key);
  if (!entry) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (now >= entry.resetAt) {
    buckets.delete(key);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Records a failed attempt against the rate-limit bucket, starting a new window when expired.
 */
export function recordFailedAttempt(
  key: string,
  windowMs: number = DEFAULT_WINDOW_MS
): void {
  if (windowMs <= 0) {
    return;
  }

  const now = Date.now();
  pruneExpiredBuckets(now);

  const entry = buckets.get(key);
  if (!entry || now >= entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

/**
 * Clears the rate-limit bucket for a specific key (e.g. after a successful login or password reset).
 */
export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

/**
 * Clears all rate-limit buckets (primarily for test isolation).
 */
export function clearRateLimits(): void {
  buckets.clear();
}
