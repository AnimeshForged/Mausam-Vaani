import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

function makeRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('http://localhost/api/test', { headers });
}

describe('rateLimit', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows requests up to the configured limit', () => {
    const req = makeRequest({ 'x-forwarded-for': '10.0.0.1' });
    const namespace = 'rl-allow';

    expect(checkRateLimit(req, namespace, { limit: 3, windowMs: 60_000 })).toEqual({
      allowed: true,
      retryAfterSec: 0,
    });
    expect(checkRateLimit(req, namespace, { limit: 3, windowMs: 60_000 })).toEqual({
      allowed: true,
      retryAfterSec: 0,
    });
    expect(checkRateLimit(req, namespace, { limit: 3, windowMs: 60_000 })).toEqual({
      allowed: true,
      retryAfterSec: 0,
    });
  });

  it('blocks requests past the limit and returns a 429 response with Retry-After', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T10:00:00.000Z'));

    const req = makeRequest({ 'x-forwarded-for': '10.0.0.2' });
    const namespace = 'rl-block';

    expect(checkRateLimit(req, namespace, { limit: 1, windowMs: 10_000 }).allowed).toBe(true);

    vi.advanceTimersByTime(3_500);
    const blocked = checkRateLimit(req, namespace, { limit: 1, windowMs: 10_000 });
    expect(blocked).toEqual({ allowed: false, retryAfterSec: 7 });

    const res = rateLimitResponse(blocked.retryAfterSec, { code: 'RATE_LIMITED' });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('7');
    expect(await res.json()).toEqual({
      error: 'Too many requests. Please retry in 7s.',
      code: 'RATE_LIMITED',
    });
  });

  it('isolates rate limit buckets by client IP and namespace', () => {
    const ipA = makeRequest({ 'x-forwarded-for': '203.0.113.10, 10.0.0.1' });
    const ipB = makeRequest({ 'x-forwarded-for': '203.0.113.11' });
    const realIp = makeRequest({ 'x-real-ip': '198.51.100.5' });
    const local = makeRequest();

    expect(checkRateLimit(ipA, 'rl-iso', { limit: 1 }).allowed).toBe(true);
    expect(checkRateLimit(ipA, 'rl-iso', { limit: 1 }).allowed).toBe(false);

    // Different IPs in the same namespace are unaffected
    expect(checkRateLimit(ipB, 'rl-iso', { limit: 1 }).allowed).toBe(true);
    expect(checkRateLimit(realIp, 'rl-iso', { limit: 1 }).allowed).toBe(true);
    expect(checkRateLimit(local, 'rl-iso', { limit: 1 }).allowed).toBe(true);

    // Same IP in a different namespace is unaffected
    expect(checkRateLimit(ipA, 'rl-iso-other', { limit: 1 }).allowed).toBe(true);
  });

  it('resets the bucket once the time window expires', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T10:00:00.000Z'));

    const req = makeRequest({ 'x-forwarded-for': '10.0.0.9' });
    const namespace = 'rl-expiry';

    expect(checkRateLimit(req, namespace, { limit: 2, windowMs: 5_000 }).allowed).toBe(true);
    expect(checkRateLimit(req, namespace, { limit: 2, windowMs: 5_000 }).allowed).toBe(true);
    expect(checkRateLimit(req, namespace, { limit: 2, windowMs: 5_000 }).allowed).toBe(false);

    vi.advanceTimersByTime(5_000);
    expect(checkRateLimit(req, namespace, { limit: 2, windowMs: 5_000 })).toEqual({
      allowed: true,
      retryAfterSec: 0,
    });
  });
});
