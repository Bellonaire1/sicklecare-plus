import { normalizeEmail } from '@/lib/auth/email';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

// TODO: Replace this in-memory store with Redis (a shared cache) before the
// platform scales beyond a single process. A plain Map is per-process: it is
// not shared across serverless instances and resets on every deploy, so it is
// a development-grade guard against accidental abuse, not a distributed one.
const store = new Map<string, RateLimitRecord>();

let lastSweepAt = 0;

export interface RateLimitResult {
  allowed: boolean;
  /** Milliseconds until the window resets; 0 when the request is allowed. */
  retryAfterMs: number;
}

/**
 * Sliding-bucket-in-minutes rate limiter keyed by an arbitrary string.
 * Callers build a composite key (email + IP) so one account or one address
 * cannot exceed the per-window allowance regardless of which route it hits.
 */
export function checkRateLimit(key: string, max = MAX_ATTEMPTS, windowMs = WINDOW_MS): RateLimitResult {
  const now = Date.now();
  const record = store.get(key);

  if (!record || record.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    maybeSweepExpired();
    return { allowed: true, retryAfterMs: 0 };
  }

  if (record.count >= max) {
    return { allowed: false, retryAfterMs: record.resetAt - now };
  }

  record.count += 1;
  return { allowed: true, retryAfterMs: 0 };
}

/**
 * Builds the composite rate-limit key for a request. Uses the first
 * x-forwarded-for address (the client IP as seen by the proxy) and the
 * normalized email, so limits apply per email + IP as required.
 */
export function rateLimitKeyForRequest(req: Request, email: string): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  const ip = forwardedFor ? forwardedFor.split(',')[0].trim() : 'unknown';
  return `${ip}:${normalizeEmail(email)}`;
}

/** Removes expired records. Runs at most once per minute to keep the check cheap. */
function maybeSweepExpired() {
  const now = Date.now();
  if (now - lastSweepAt < 60_000) return;
  lastSweepAt = now;

  for (const [key, record] of store) {
    if (record.resetAt <= now) {
      store.delete(key);
    }
  }
}
