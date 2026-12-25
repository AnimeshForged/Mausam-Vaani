import { Language } from '@/types';
import {
  ARCHIVE_CACHE_TTL_MS,
  ArchiveDailyRow,
  CONSENSUS_SCORE_LIMITS,
  DRY_SPELL_RAIN_THRESHOLD_MM,
  GDD_BASE_TEMP_C,
  IMD_RAINFALL_BAND_LABELS,
  IMD_RAINFALL_THRESHOLDS,
  TenYearArchive,
  WEEKDAYS_EN,
  WEEKDAYS_HI,
} from './climateAnalyticsData';

const archiveCache = new Map<string, { fetchedAt: number; data: TenYearArchive }>();
const inFlightArchives = new Map<string, Promise<TenYearArchive | null>>();

export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDateUtc(isoDate: string): Date {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const dt = parseIsoDateUtc(isoDate);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatIsoDate(dt);
}

export function shiftIsoDateYears(isoDate: string, deltaYears: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const targetYear = y + deltaYears;
  const dt = new Date(Date.UTC(targetYear, (m || 1) - 1, d || 1));
  if (dt.getUTCMonth() !== (m || 1) - 1) {
    // Handle Feb 29 -> Feb 28 in non-leap years
    dt.setUTCDate(0);
  }
  return formatIsoDate(dt);
}

export function formatShortDate(isoDate: string, lang: Language): string {
  const dt = parseIsoDateUtc(isoDate);
  return dt.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function formatWeekdayShort(isoDate: string, index: number, lang: Language): string {
  if (index === 0) return lang === 'hi' ? 'आज' : 'Today';
  const dt = parseIsoDateUtc(isoDate);
  return lang === 'hi' ? WEEKDAYS_HI[dt.getUTCDay()] : WEEKDAYS_EN[dt.getUTCDay()];
}

export function calculateDailyGdd(
  tempMax: number,
  tempMin: number,
  baseTemp: number = GDD_BASE_TEMP_C
): number {
  return Math.max(0, (tempMax + tempMin) / 2 - baseTemp);
}

export function calculateConsensusScore(
  tempA: number | null | undefined,
  tempB: number | null | undefined,
  precipProbA?: number | null,
  precipProbB?: number | null
): number | null {
  if (tempA == null || tempB == null || !Number.isFinite(tempA) || !Number.isFinite(tempB)) {
    return null;
  }
  const tempDelta = Math.abs(tempA - tempB);
  const precipAgree =
    precipProbA != null && precipProbB != null
      ? Math.abs(precipProbA - precipProbB) <= CONSENSUS_SCORE_LIMITS.precipAgreeTolerancePct
      : true;
  const score = Math.max(
    CONSENSUS_SCORE_LIMITS.min,
    Math.min(
      CONSENSUS_SCORE_LIMITS.max,
      CONSENSUS_SCORE_LIMITS.base -
        tempDelta * CONSENSUS_SCORE_LIMITS.tempDeltaWeight -
        (precipAgree ? 0 : CONSENSUS_SCORE_LIMITS.precipDisagreePenalty)
    )
  );
  return Number(score.toFixed(1));
}

export async function fetchJsonWithAbort<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchTenYearDailyArchive(
  lat: number,
  lng: number,
  referenceToday: string,
  signal?: AbortSignal
): Promise<TenYearArchive | null> {
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = archiveCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < ARCHIVE_CACHE_TTL_MS) {
    return cached.data;
  }

  const existingPromise = inFlightArchives.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async () => {
    const refYear = Number(referenceToday.slice(0, 4));
    const startYear = refYear - 10;
    const archiveEnd = shiftIsoDateDays(referenceToday, -6);
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}&start_date=${startYear}-01-01&end_date=${archiveEnd}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum&timezone=auto`;

    const raw = await fetchJsonWithAbort<{
      daily?: {
        time?: string[];
        temperature_2m_max?: Array<number | null>;
        temperature_2m_min?: Array<number | null>;
        temperature_2m_mean?: Array<number | null>;
        precipitation_sum?: Array<number | null>;
      };
    }>(url, signal);

    if (!raw?.daily?.time?.length) return null;

    const byDate = new Map<string, ArchiveDailyRow>();
    const byMonthDay = new Map<string, ArchiveDailyRow[]>();
    const yearsSet = new Set<string>();

    const times = raw.daily.time;
    for (let i = 0; i < times.length; i++) {
      const date = times[i];
      const maxT = raw.daily.temperature_2m_max?.[i];
      const minT = raw.daily.temperature_2m_min?.[i];
      const meanT = raw.daily.temperature_2m_mean?.[i];
      const rain = raw.daily.precipitation_sum?.[i] ?? 0;

      if (maxT == null || minT == null) continue;

      const row: ArchiveDailyRow = {
        date,
        tempMax: maxT,
        tempMin: minT,
        tempMean: meanT ?? (maxT + minT) / 2,
        rain: rain ?? 0,
      };

      byDate.set(date, row);
      yearsSet.add(date.slice(0, 4));
      const mmdd = date.slice(5, 10);
      const bucket = byMonthDay.get(mmdd);
      if (bucket) {
        bucket.push(row);
      } else {
        byMonthDay.set(mmdd, [row]);
      }
    }

    const result: TenYearArchive = {
      referenceToday,
      byDate,
      byMonthDay,
      yearsCount: Math.max(1, yearsSet.size),
    };
    archiveCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
    return result;
  })();

  inFlightArchives.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    inFlightArchives.delete(cacheKey);
  }
}

export function getMonsoonWindow(referenceToday: string): {
  monsoonYear: number;
  startDate: string;
  endDate: string;
  isInProgress: boolean;
} {
  const [y, m] = referenceToday.split('-').map(Number);
  const monsoonYear = m >= 6 ? y : y - 1;
  const seasonStart = `${monsoonYear}-06-01`;
  const seasonMaxEnd = `${monsoonYear}-09-30`;
  const endDate = referenceToday < seasonMaxEnd && m >= 6 ? referenceToday : seasonMaxEnd;
  const isInProgress = m >= 6 && m <= 9 && referenceToday <= seasonMaxEnd;
  return { monsoonYear, startDate: seasonStart, endDate, isInProgress };
}

export function classifyMonsoonBand(departurePct: number): { en: string; hi: string } {
  if (departurePct > IMD_RAINFALL_THRESHOLDS.excessAbovePct) {
    return IMD_RAINFALL_BAND_LABELS.excess;
  }
  if (departurePct < IMD_RAINFALL_THRESHOLDS.largeDeficientBelowPct) {
    return IMD_RAINFALL_BAND_LABELS.largeDeficient;
  }
  if (departurePct < IMD_RAINFALL_THRESHOLDS.deficientBelowPct) {
    return IMD_RAINFALL_BAND_LABELS.deficient;
  }
  return IMD_RAINFALL_BAND_LABELS.normal;
}

export function computeMonsoonRainfallStats(
  archive: TenYearArchive | null,
  referenceToday: string,
  extraDaysByDate?: Map<string, ArchiveDailyRow>
): {
  monsoonActualMm: number;
  monsoonBaselineMm: number;
  departurePct: number;
  bandEn: string;
  bandHi: string;
} {
  if (!archive) {
    return {
      monsoonActualMm: 0,
      monsoonBaselineMm: 0,
      departurePct: 0,
      bandEn: IMD_RAINFALL_BAND_LABELS.unavailable.en,
      bandHi: IMD_RAINFALL_BAND_LABELS.unavailable.hi,
    };
  }

  const { monsoonYear, startDate, endDate } = getMonsoonWindow(referenceToday);
  const endMmDd = endDate.slice(5, 10);

  let actualMm = 0;
  let actualDays = 0;
  let lastActualDate = '';
  let cursor = startDate;
  while (cursor <= endDate) {
    const row = archive.byDate.get(cursor) || extraDaysByDate?.get(cursor);
    if (row) {
      actualMm += row.rain;
      actualDays += 1;
      lastActualDate = cursor;
    }
    cursor = shiftIsoDateDays(cursor, 1);
  }

  const effectiveEndMmDd = lastActualDate ? lastActualDate.slice(5, 10) : endMmDd;

  // Average seasonal rainfall across prior years in the archive over the exact same Jun 1 .. effectiveEndMmDd window
  const yearlyTotals = new Map<number, number>();
  archive.byDate.forEach((row, dateStr) => {
    const yr = Number(dateStr.slice(0, 4));
    const mmdd = dateStr.slice(5, 10);
    if (yr < monsoonYear && mmdd >= '06-01' && mmdd <= effectiveEndMmDd) {
      yearlyTotals.set(yr, (yearlyTotals.get(yr) ?? 0) + row.rain);
    }
  });

  const totalsArr = Array.from(yearlyTotals.values());
  const baselineMm =
    totalsArr.length > 0
      ? totalsArr.reduce((acc, val) => acc + val, 0) / totalsArr.length
      : actualMm;

  const departurePct =
    baselineMm > 0 && actualDays > 0
      ? Number((((actualMm - baselineMm) / baselineMm) * 100).toFixed(1))
      : 0;

  const band = classifyMonsoonBand(departurePct);

  return {
    monsoonActualMm: Math.round(actualMm),
    monsoonBaselineMm: Math.round(baselineMm),
    departurePct,
    bandEn: band.en,
    bandHi: band.hi,
  };
}

export function buildBaselineMeanForDates(
  archive: TenYearArchive | null,
  dates: string[],
  excludeYear?: number
): { meanTemp: number | null; yearsCount: number } {
  if (!archive || dates.length === 0) return { meanTemp: null, yearsCount: 0 };

  let total = 0;
  let count = 0;
  const yearsUsed = new Set<string>();

  for (const dateStr of dates) {
    const mmdd = dateStr.slice(5, 10);
    const rows = archive.byMonthDay.get(mmdd) || [];
    for (const r of rows) {
      const yr = Number(r.date.slice(0, 4));
      if (excludeYear != null && yr >= excludeYear) continue;
      total += r.tempMean;
      count += 1;
      yearsUsed.add(r.date.slice(0, 4));
    }
  }

  if (count === 0) return { meanTemp: null, yearsCount: 0 };
  return { meanTemp: total / count, yearsCount: yearsUsed.size };
}

export function computeLongestDrySpell(dailyRains: number[]): number {
  let maxStreak = 0;
  let currentStreak = 0;
  for (const r of dailyRains) {
    if (r < DRY_SPELL_RAIN_THRESHOLD_MM) {
      currentStreak += 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else {
      currentStreak = 0;
    }
  }
  return maxStreak;
}
