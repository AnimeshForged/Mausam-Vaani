import { ChatMessage } from '@/types';

export interface CopilotCacheValue {
  text: string;
  textEn: string;
  verdict?: ChatMessage['verdictCallout'];
  tableData?: ChatMessage['tableData'];
  modelBadge?: string;
}

export interface CopilotCacheContext {
  lat?: number;
  lng?: number;
  language?: 'hi' | 'en';
}

interface CacheEntry {
  key: string;
  response: CopilotCacheValue;
  timestamp: number;
  hitCount: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

const memoryCache = new Map<string, CacheEntry>();

export function normalizeQuery(query: string): string {
  return query
    .toLowerCase()
    .replace(/[?,.!।;:_'"\-]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
}

function buildCacheKey(query: string, context?: CopilotCacheContext): string {
  const normalized = normalizeQuery(query);
  const latPart = typeof context?.lat === 'number' ? context.lat.toFixed(2) : '0.00';
  const lngPart = typeof context?.lng === 'number' ? context.lng.toFixed(2) : '0.00';
  const langPart = context?.language === 'en' ? 'en' : 'hi';
  return `${latPart},${lngPart}:${langPart}:${normalized}`;
}

export function getCachedResponse(
  query: string,
  context?: CopilotCacheContext
): CopilotCacheValue | null {
  const key = buildCacheKey(query, context);
  const entry = memoryCache.get(key);
  if (!entry) return null;

  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    memoryCache.delete(key);
    return null;
  }

  entry.hitCount += 1;
  // Refresh insertion order for LRU eviction
  memoryCache.delete(key);
  memoryCache.set(key, entry);
  return entry.response;
}

export function setCachedResponse(
  query: string,
  response: CopilotCacheValue,
  context?: CopilotCacheContext
): void {
  const normalized = normalizeQuery(query);
  if (!normalized) return;

  const key = buildCacheKey(query, context);
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }

  memoryCache.set(key, {
    key,
    response,
    timestamp: Date.now(),
    hitCount: 1,
  });
}
