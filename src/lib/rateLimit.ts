import { redis } from '@/lib/redis';

const PAIR_MAX_FAILS = 5;
const CODE_MAX_FAILS = 15;
const IP_MAX_FAILS = 30;
const WINDOW_SECONDS = 600; // 10 minutes

export function getClientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first && /^[0-9a-fA-F.:]+$/.test(first)) {
      return first;
    }
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp && /^[0-9a-fA-F.:]+$/.test(realIp)) {
    return realIp;
  }
  return 'unknown';
}

function pairKey(ip: string, loginCode: string): string {
  return `auth:fail:pair:${ip}:${loginCode}`;
}

function codeKey(loginCode: string): string {
  return `auth:fail:code:${loginCode}`;
}

function ipKey(ip: string): string {
  return `auth:fail:ip:${ip}`;
}

async function ensureRedisReady(): Promise<boolean> {
  try {
    if (redis.status === 'ready') return true;
    if (redis.status === 'wait') {
      await redis.connect();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function checkAuthRateLimit(
  ip: string,
  loginCode: string
): Promise<
  { allowed: true } | { allowed: false; retryAfterSeconds: number; scope: 'pair' | 'code' | 'ip' }
> {
  const failClosed = process.env.AUTH_RATE_LIMIT_FAIL_CLOSED === 'true';
  const ready = await ensureRedisReady();
  if (!ready) {
    if (failClosed) {
      return { allowed: false, retryAfterSeconds: 60, scope: 'ip' };
    }
    return { allowed: true };
  }

  try {
    const keys = [pairKey(ip, loginCode), codeKey(loginCode), ipKey(ip)];
    const values = await redis.mget(...keys);
    const pairCount = Number(values[0] || 0);
    const codeCount = Number(values[1] || 0);
    const ipCount = Number(values[2] || 0);

    if (pairCount >= PAIR_MAX_FAILS) {
      const ttl = await redis.ttl(keys[0]);
      return {
        allowed: false,
        retryAfterSeconds: ttl > 0 ? ttl : WINDOW_SECONDS,
        scope: 'pair',
      };
    }
    if (codeCount >= CODE_MAX_FAILS) {
      const ttl = await redis.ttl(keys[1]);
      return {
        allowed: false,
        retryAfterSeconds: ttl > 0 ? ttl : WINDOW_SECONDS,
        scope: 'code',
      };
    }
    if (ipCount >= IP_MAX_FAILS) {
      const ttl = await redis.ttl(keys[2]);
      return {
        allowed: false,
        retryAfterSeconds: ttl > 0 ? ttl : WINDOW_SECONDS,
        scope: 'ip',
      };
    }
    return { allowed: true };
  } catch (err) {
    console.error('[Auth RateLimit] check error:', err);
    if (failClosed) {
      return { allowed: false, retryAfterSeconds: 60, scope: 'ip' };
    }
    return { allowed: true };
  }
}

export async function recordAuthFailure(
  ip: string,
  loginCode: string
): Promise<void> {
  const ready = await ensureRedisReady();
  if (!ready) return;

  try {
    const pKey = pairKey(ip, loginCode);
    const cKey = codeKey(loginCode);
    const iKey = ipKey(ip);

    const pipeline = redis.multi();
    pipeline.incr(pKey);
    pipeline.expire(pKey, WINDOW_SECONDS, 'NX');
    pipeline.incr(cKey);
    pipeline.expire(cKey, WINDOW_SECONDS, 'NX');
    pipeline.incr(iKey);
    pipeline.expire(iKey, WINDOW_SECONDS, 'NX');
    await pipeline.exec();
  } catch (err) {
    console.error('[Auth RateLimit] record error:', err);
  }
}

export async function clearAuthFailurePair(
  ip: string,
  loginCode: string
): Promise<void> {
  const ready = await ensureRedisReady();
  if (!ready) return;

  try {
    await redis.del(pairKey(ip, loginCode));
  } catch {
    // Non-blocking
  }
}

export async function clearAuthLockoutForCode(loginCode: string): Promise<void> {
  const ready = await ensureRedisReady();
  if (!ready) return;

  try {
    const normalized = loginCode.trim().toUpperCase();
    await redis.del(codeKey(normalized));
    // Clean up any per-IP pair lockouts for this code
    const pattern = `auth:fail:pair:*:${normalized}`;
    let cursor = '0';
    do {
      const [nextCursor, keys] = await redis.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        100
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== '0');
  } catch {
    // Non-blocking
  }
}

export async function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<
  { allowed: true; remaining: number } | { allowed: false; retryAfterSeconds: number }
> {
  const failClosed = process.env.AUTH_RATE_LIMIT_FAIL_CLOSED === 'true';
  const ready = await ensureRedisReady();
  if (!ready) {
    if (failClosed) {
      return { allowed: false, retryAfterSeconds: Math.min(windowSeconds, 60) };
    }
    return { allowed: true, remaining: maxRequests };
  }

  try {
    const key = `rl:${bucketKey}`;
    const pipeline = redis.multi();
    pipeline.incr(key);
    pipeline.expire(key, windowSeconds, 'NX');
    const results = await pipeline.exec();
    const count = Number(results?.[0]?.[1] ?? 1);

    if (count > maxRequests) {
      const ttl = await redis.ttl(key);
      return {
        allowed: false,
        retryAfterSeconds: ttl > 0 ? ttl : windowSeconds,
      };
    }

    return { allowed: true, remaining: Math.max(0, maxRequests - count) };
  } catch (err) {
    console.error('[RateLimit] check error:', err);
    if (failClosed) {
      return { allowed: false, retryAfterSeconds: Math.min(windowSeconds, 60) };
    }
    return { allowed: true, remaining: maxRequests };
  }
}

export function rateLimitExceededResponse(
  retryAfterSeconds: number,
  message?: string
): Response {
  return new Response(
    JSON.stringify({
      error:
        message ??
        `Too many requests. Please try again in ${retryAfterSeconds} second(s).`,
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(retryAfterSeconds),
        'Cache-Control': 'no-store',
      },
    }
  );
}

