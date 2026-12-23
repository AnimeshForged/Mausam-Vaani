import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CopilotCacheValue,
  getCachedResponse,
  normalizeQuery,
  setCachedResponse,
} from '@/lib/cacheService';

const makeValue = (label: string): CopilotCacheValue => ({
  text: `उत्तर ${label}`,
  textEn: `Answer ${label}`,
});

describe('cacheService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('normalizes casing, English and Hindi punctuation, and extra whitespace', () => {
    expect(normalizeQuery('  Will it RAIN, today?!  ')).toBe('will it rain today');
    expect(normalizeQuery('क्या   आज  बारिश होगी। ')).toBe('क्या आज बारिश होगी');
    expect(normalizeQuery(`  "spray-window"_now:  yes!  `)).toBe('spraywindownow yes');
  });

  it('ignores empty queries after normalization', () => {
    setCachedResponse('  ?!.,।  ', makeValue('empty'));
    expect(getCachedResponse('  ?!.,।  ')).toBeNull();
  });

  it('expires cached entries after the 10-minute TTL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T10:00:00.000Z'));

    const ctx = { lat: 22.72, lng: 75.86, language: 'en' as const };
    const value = makeValue('ttl');

    setCachedResponse('Should I irrigate today?', value, ctx);
    expect(getCachedResponse('should i irrigate today', ctx)).toEqual(value);

    // Still valid right at the 10-minute boundary
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(getCachedResponse('should i irrigate today', ctx)).toEqual(value);

    // Expired 1ms past TTL
    vi.advanceTimersByTime(1);
    expect(getCachedResponse('should i irrigate today', ctx)).toBeNull();
  });

  it('isolates cache entries by rounded lat/lng and language', () => {
    const query = 'best time to spray fungicide';
    const indoreHi = makeValue('indore-hi');
    const indoreEn = makeValue('indore-en');
    const bhopalHi = makeValue('bhopal-hi');

    setCachedResponse(query, indoreHi, { lat: 22.7196, lng: 75.8577, language: 'hi' });
    setCachedResponse(query, indoreEn, { lat: 22.7196, lng: 75.8577, language: 'en' });
    setCachedResponse(query, bhopalHi, { lat: 23.2599, lng: 77.4126, language: 'hi' });

    // Rounds to 2 decimal places so nearby coordinates share the same bucket
    expect(getCachedResponse(query, { lat: 22.721, lng: 75.861, language: 'hi' })).toEqual(
      indoreHi
    );
    expect(getCachedResponse(query, { lat: 22.72, lng: 75.86, language: 'en' })).toEqual(indoreEn);
    expect(getCachedResponse(query, { lat: 23.26, lng: 77.41, language: 'hi' })).toEqual(bhopalHi);
    expect(getCachedResponse(query, { lat: 22.72, lng: 75.86 })).toEqual(indoreHi);
  });

  it('evicts the least recently used entry once capacity (100) is exceeded', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T11:00:00.000Z'));

    const ctx = { lat: 28.61, lng: 77.21, language: 'en' as const };
    for (let i = 0; i < 100; i += 1) {
      setCachedResponse(`lru entry ${i}`, makeValue(String(i)), ctx);
    }

    // Touch entry 0 so entry 1 becomes the least recently used
    expect(getCachedResponse('lru entry 0', ctx)).toEqual(makeValue('0'));

    setCachedResponse('lru entry 100', makeValue('100'), ctx);

    expect(getCachedResponse('lru entry 1', ctx)).toBeNull();
    expect(getCachedResponse('lru entry 0', ctx)).toEqual(makeValue('0'));
    expect(getCachedResponse('lru entry 100', ctx)).toEqual(makeValue('100'));
  });
});
