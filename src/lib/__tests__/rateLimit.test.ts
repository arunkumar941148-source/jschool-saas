import { describe, it, expect, vi, beforeEach } from 'vitest';

const store = new Map<string, number>();

vi.mock('@/lib/redis', () => {
  const mockRedis = {
    status: 'ready',
    connect: vi.fn(async () => undefined),
    multi: () => {
      const ops: Array<() => unknown> = [];
      const chain = {
        incr: (key: string) => {
          ops.push(() => {
            const next = (store.get(key) ?? 0) + 1;
            store.set(key, next);
            return next;
          });
          return chain;
        },
        expire: () => {
          ops.push(() => 1);
          return chain;
        },
        exec: async () => ops.map((fn) => [null, fn()]),
      };
      return chain;
    },
    ttl: vi.fn(async () => 45),
  };
  return { redis: mockRedis };
});

import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rateLimit';

describe('checkRateLimit', () => {
  beforeEach(() => {
    store.clear();
  });

  it('allows requests up to maxRequests and blocks subsequent calls with retryAfterSeconds', async () => {
    const r1 = await checkRateLimit('test:bucket', 2, 60);
    const r2 = await checkRateLimit('test:bucket', 2, 60);
    const r3 = await checkRateLimit('test:bucket', 2, 60);

    expect(r1).toEqual({ allowed: true, remaining: 1 });
    expect(r2).toEqual({ allowed: true, remaining: 0 });
    expect(r3).toEqual({ allowed: false, retryAfterSeconds: 45 });
  });

  it('keeps independent buckets isolated', async () => {
    await checkRateLimit('staff:a', 1, 60);
    const blockedA = await checkRateLimit('staff:a', 1, 60);
    const allowedB = await checkRateLimit('staff:b', 1, 60);

    expect(blockedA.allowed).toBe(false);
    expect(allowedB.allowed).toBe(true);
  });

  it('formats a 429 JSON response with Retry-After and no-store cache headers', async () => {
    const res = rateLimitExceededResponse(30, 'Slow down');
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('30');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Slow down' });
  });
});
