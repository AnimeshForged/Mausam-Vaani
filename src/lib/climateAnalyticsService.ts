import { Language, WeatherData } from '@/types';
import { calculateDewPoint } from './weatherService';

export type TimeHorizon = '24h' | '7d' | '30d' | 'monsoon';

export interface ClimateChartPoint {
  label: string;
  date: string;
  temp: number;
  tempMin?: number;
  tempMean?: number;
  lastYear: number | null;
  rain: number;
  lastYearRain?: number | null;
  dewPoint: number;
  consensusScore: number;
}

export interface ClimateSummaryMetrics {
  meanTempAnomalyC: number;
  anomalyBaselineYears: number;
  anomalySubtitleEn: string;
  anomalySubtitleHi: string;
  rainfallDeparturePct: number;
  monsoonActualMm: number;
  monsoonBaselineMm: number;
  rainfallBandEn: string;
  rainfallBandHi: string;
  gddTotal: number;
  gddDeltaVsLastYear: number;
  gddSubtitleEn: string;
  gddSubtitleHi: string;
  comparisonYear: number;
  isHistoricalLive: boolean;
  horizonSubtitleEn: string;
  horizonSubtitleHi: string;
}

export interface ClimateAnalyticsResult {
  points: ClimateChartPoint[];
  summary: ClimateSummaryMetrics;
}

interface ArchiveDailyRow {
  date: string;
  tempMax: number;
  tempMin: number;
  tempMean: number;
  rain: number;
  dewPoint?: number;
}

interface TenYearArchive {
  referenceToday: string;
  byDate: Map<string, ArchiveDailyRow>;
  byMonthDay: Map<string, ArchiveDailyRow[]>;
  yearsCount: number;
}

const ARCHIVE_CACHE_TTL_MS = 30 * 60 * 1000;
const HORIZON_CACHE_TTL_MS = 10 * 60 * 1000;

const archiveCache = new Map<string, { fetchedAt: number; data: TenYearArchive }>();
const inFlightArchives = new Map<string, Promise<TenYearArchive | null>>();
const horizonCache = new Map<string, { fetchedAt: number; data: ClimateAnalyticsResult }>();

function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDateUtc(isoDate: string): Date {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const dt = parseIsoDateUtc(isoDate);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatIsoDate(dt);
}

function shiftIsoDateYears(isoDate: string, deltaYears: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const targetYear = y + deltaYears;
  const dt = new Date(Date.UTC(targetYear, (m || 1) - 1, d || 1));
  if (dt.getUTCMonth() !== (m || 1) - 1) {
    // Handle Feb 29 -> Feb 28 in non-leap years
    dt.setUTCDate(0);
  }
  return formatIsoDate(dt);
}

function formatShortDate(isoDate: string, lang: Language): string {
  const dt = parseIsoDateUtc(isoDate);
  return dt.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function formatWeekdayShort(isoDate: string, index: number, lang: Language): string {
  if (index === 0) return lang === 'hi' ? 'आज' : 'Today';
  const dt = parseIsoDateUtc(isoDate);
  const daysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const daysHi = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
  return lang === 'hi' ? daysHi[dt.getUTCDay()] : daysEn[dt.getUTCDay()];
}

export function calculateDailyGdd(tempMax: number, tempMin: number, baseTemp: number = 10): number {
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
      ? Math.abs(precipProbA - precipProbB) <= 25
      : true;
  const score = Math.max(85, Math.min(99.4, 99.5 - tempDelta * 4 - (precipAgree ? 0 : 5)));
  return Number(score.toFixed(1));
}

async function fetchJsonWithAbort<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchTenYearDailyArchive(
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

function getMonsoonWindow(referenceToday: string): {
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

function computeMonsoonRainfallStats(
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
      bandEn: 'Historical archive unavailable',
      bandHi: 'ऐतिहासिक डेटा उपलब्ध नहीं',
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

  let bandEn = 'Normal (±19% IMD band)';
  let bandHi = 'सामान्य (±19% IMD सीमा)';
  if (departurePct > 19) {
    bandEn = 'Excess (> +19% above baseline)';
    bandHi = 'अत्यधिक वर्षा (+19% से अधिक)';
  } else if (departurePct < -59) {
    bandEn = 'Large Deficient (≤ -60% drought)';
    bandHi = 'गंभीर वर्षा कमी (≤ -60%)';
  } else if (departurePct < -19) {
    bandEn = 'Deficient (-20% to -59% band)';
    bandHi = 'अल्प वर्षा (-20% से -59%)';
  }

  return {
    monsoonActualMm: Math.round(actualMm),
    monsoonBaselineMm: Math.round(baselineMm),
    departurePct,
    bandEn,
    bandHi,
  };
}

function buildBaselineMeanForDates(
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

function formatGddSummary(
  gddTotal: number,
  gddDelta: number,
  comparisonYear: number
): { gddSubtitleEn: string; gddSubtitleHi: string } {
  const totalRounded = Math.round(gddTotal);
  if (gddDelta > 10) {
    return {
      gddSubtitleEn: `${totalRounded} GDD total • Accelerated vs ${comparisonYear}`,
      gddSubtitleHi: `कुल ${totalRounded} GDD • ${comparisonYear} से तेज़ संचय`,
    };
  }
  if (gddDelta < -10) {
    return {
      gddSubtitleEn: `${totalRounded} GDD total • Cooler pace vs ${comparisonYear}`,
      gddSubtitleHi: `कुल ${totalRounded} GDD • ${comparisonYear} से धीमी गति`,
    };
  }
  return {
    gddSubtitleEn: `${totalRounded} GDD total • Normal pace vs ${comparisonYear}`,
    gddSubtitleHi: `कुल ${totalRounded} GDD • ${comparisonYear} के अनुरूप`,
  };
}

function formatAnomalySummary(
  anomalyC: number,
  yearsCount: number,
  locationLabel: string
): { anomalySubtitleEn: string; anomalySubtitleHi: string } {
  const scopeEn = yearsCount > 1 ? `${yearsCount}-year ${locationLabel} baseline` : `${locationLabel} last-year baseline`;
  const scopeHi = yearsCount > 1 ? `${yearsCount}-वर्षीय ${locationLabel} औसत` : `${locationLabel} गत वर्ष औसत`;
  if (anomalyC > 0.25) {
    return {
      anomalySubtitleEn: `Above ${scopeEn}`,
      anomalySubtitleHi: `${scopeHi} से अधिक`,
    };
  }
  if (anomalyC < -0.25) {
    return {
      anomalySubtitleEn: `Below ${scopeEn}`,
      anomalySubtitleHi: `${scopeHi} से कम`,
    };
  }
  return {
    anomalySubtitleEn: `Near ${scopeEn}`,
    anomalySubtitleHi: `${scopeHi} के समतुल्य`,
  };
}

function buildFallbackAnalytics(
  horizon: TimeHorizon,
  weather: WeatherData,
  language: Language,
  locationLabel: string
): ClimateAnalyticsResult {
  const baseScore = weather.consensus?.confidenceScore ?? 95;
  const fallbackYear = new Date().getFullYear() - 1;

  if (horizon === '24h') {
    const points: ClimateChartPoint[] = (weather.hourly || []).slice(0, 24).map(h => {
      const dewPoint = h.dewPoint ?? calculateDewPoint(h.temperature, weather.current.relativeHumidity);
      return {
        label: h.hour,
        date: h.time,
        temp: h.temperature,
        lastYear: null,
        rain: Number((h.precipitation ?? 0).toFixed(1)),
        dewPoint,
        consensusScore: baseScore,
      };
    });
    const meanTemp =
      points.length > 0 ? points.reduce((s, p) => s + p.temp, 0) / points.length : weather.current.temperature;
    const gddTotal = Math.max(0, meanTemp - 10);
    return {
      points,
      summary: {
        meanTempAnomalyC: 0,
        anomalyBaselineYears: 0,
        anomalySubtitleEn: `Archive offline • showing live ${locationLabel} cycle`,
        anomalySubtitleHi: `ऑफ़लाइन मोड • वर्तमान ${locationLabel} डेटा`,
        rainfallDeparturePct: 0,
        monsoonActualMm: 0,
        monsoonBaselineMm: 0,
        rainfallBandEn: 'Archive offline — historical rainfall unavailable',
        rainfallBandHi: 'ऑफ़लाइन — ऐतिहासिक वर्षा उपलब्ध नहीं',
        gddTotal: Math.round(gddTotal),
        gddDeltaVsLastYear: 0,
        gddSubtitleEn: `${Math.round(gddTotal)} GDD (Base 10°C)`,
        gddSubtitleHi: `${Math.round(gddTotal)} GDD (आधार 10°C)`,
        comparisonYear: fallbackYear,
        isHistoricalLive: false,
        horizonSubtitleEn: '24-Hour Hourly Temperature, Dew Point & Precipitation',
        horizonSubtitleHi: '24-घंटे का तापमान, ओस बिंदु और वर्षा रुझान',
      },
    };
  }

  const dailyPoints: ClimateChartPoint[] = (weather.daily || []).slice(0, 7).map((d, i) => ({
    label: language === 'hi' ? d.dayNameHi : d.dayNameEn,
    date: d.date,
    temp: d.tempMax,
    tempMin: d.tempMin,
    tempMean: (d.tempMax + d.tempMin) / 2,
    lastYear: null,
    rain: Number((d.precipitationSum ?? 0).toFixed(1)),
    dewPoint: d.dewPoint ?? calculateDewPoint((d.tempMax + d.tempMin) / 2, weather.current.relativeHumidity),
    consensusScore: baseScore,
  }));

  const gddTotal = dailyPoints.reduce(
    (sum, p) => sum + calculateDailyGdd(p.temp, p.tempMin ?? p.temp - 8),
    0
  );

  return {
    points: dailyPoints,
    summary: {
      meanTempAnomalyC: 0,
      anomalyBaselineYears: 0,
      anomalySubtitleEn: `Archive offline • showing ${locationLabel} forecast`,
      anomalySubtitleHi: `ऑफ़लाइन मोड • ${locationLabel} पूर्वानुमान`,
      rainfallDeparturePct: 0,
      monsoonActualMm: 0,
      monsoonBaselineMm: 0,
      rainfallBandEn: 'Archive offline — historical rainfall unavailable',
      rainfallBandHi: 'ऑफ़लाइन — ऐतिहासिक वर्षा उपलब्ध नहीं',
      gddTotal: Math.round(gddTotal),
      gddDeltaVsLastYear: 0,
      gddSubtitleEn: `${Math.round(gddTotal)} GDD (Base 10°C)`,
      gddSubtitleHi: `${Math.round(gddTotal)} GDD (आधार 10°C)`,
      comparisonYear: fallbackYear,
      isHistoricalLive: false,
      horizonSubtitleEn:
        horizon === '7d'
          ? '7-Day Forecast Telemetry (Archive Offline)'
          : horizon === '30d'
            ? '30-Day Trend (Archive Offline — showing 7d baseline)'
            : 'Monsoon Overview (Archive Offline)',
      horizonSubtitleHi: 'मौसम टेलीमेट्री (ऑफ़लाइन बेसलाइन)',
    },
  };
}

export interface MonsoonMonthMetric {
  monthIndex: 6 | 7 | 8 | 9;
  month: string;
  monthHi: string;
  recordedMm: number;
  lpa30Mm: number;
  lpa10Mm: number;
}

export interface MonsoonDeficitData {
  monsoonYear: number;
  endDate: string;
  epoch30Range: string;
  epoch10Range: string;
  currentRecordedMm: number;
  lpa30TotalMm: number;
  lpa10TotalMm: number;
  drySpellMaxDays: number;
  drySpell30AvgDays: number;
  drySpell10AvgDays: number;
  heavyRainDays: number;
  heavyRain30AvgDays: number;
  heavyRain10AvgDays: number;
  meanDailyEt0Mm: number;
  soilDepletionPctPerDay: number;
  soilDepletionLabelEn: string;
  soilDepletionLabelHi: string;
  months: MonsoonMonthMetric[];
  isLive: boolean;
}

const monsoonDeficitCache = new Map<string, { fetchedAt: number; data: MonsoonDeficitData }>();
const inFlightMonsoonDeficit = new Map<string, Promise<MonsoonDeficitData | null>>();

function computeLongestDrySpell(dailyRains: number[]): number {
  let maxStreak = 0;
  let currentStreak = 0;
  for (const r of dailyRains) {
    if (r < 2.5) {
      currentStreak += 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else {
      currentStreak = 0;
    }
  }
  return maxStreak;
}

export async function fetchMonsoonDeficitData(
  lat: number,
  lng: number,
  referenceToday: string,
  signal?: AbortSignal
): Promise<MonsoonDeficitData | null> {
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}:${referenceToday.slice(0, 7)}`;
  const cached = monsoonDeficitCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < ARCHIVE_CACHE_TTL_MS) {
    return cached.data;
  }

  const existing = inFlightMonsoonDeficit.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<MonsoonDeficitData | null> => {
    const { monsoonYear, startDate, endDate, isInProgress } = getMonsoonWindow(referenceToday);
    const startEpoch30Year = monsoonYear - 30;
    const startEpoch10Year = monsoonYear - 10;
    const archiveSafeEnd = shiftIsoDateDays(referenceToday, -6);
    const archiveEnd = endDate <= archiveSafeEnd ? endDate : archiveSafeEnd;

    const archiveUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}&start_date=${startEpoch30Year}-06-01&end_date=${archiveEnd}&daily=precipitation_sum,et0_fao_evapotranspiration&timezone=auto`;
    const recentPromise = isInProgress
      ? fetchJsonWithAbort<{
          daily?: {
            time?: string[];
            precipitation_sum?: Array<number | null>;
            et0_fao_evapotranspiration?: Array<number | null>;
          };
        }>(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=precipitation_sum,et0_fao_evapotranspiration&past_days=10&forecast_days=1&timezone=auto`,
          signal
        )
      : Promise.resolve(null);

    const [archiveRaw, recentRaw] = await Promise.all([
      fetchJsonWithAbort<{
        daily?: {
          time?: string[];
          precipitation_sum?: Array<number | null>;
          et0_fao_evapotranspiration?: Array<number | null>;
        };
      }>(archiveUrl, signal),
      recentPromise,
    ]);

    if (!archiveRaw?.daily?.time?.length) {
      return null;
    }

    const byDate = new Map<string, { rain: number; et0: number | null }>();
    for (let i = 0; i < archiveRaw.daily.time.length; i++) {
      const d = archiveRaw.daily.time[i];
      const mmdd = d.slice(5, 10);
      if (mmdd < '06-01' || mmdd > '09-30') continue;
      byDate.set(d, {
        rain: archiveRaw.daily.precipitation_sum?.[i] ?? 0,
        et0: archiveRaw.daily.et0_fao_evapotranspiration?.[i] ?? null,
      });
    }

    if (recentRaw?.daily?.time?.length) {
      for (let i = 0; i < recentRaw.daily.time.length; i++) {
        const d = recentRaw.daily.time[i];
        if (d < startDate || d > endDate || byDate.has(d)) continue;
        byDate.set(d, {
          rain: recentRaw.daily.precipitation_sum?.[i] ?? 0,
          et0: recentRaw.daily.et0_fao_evapotranspiration?.[i] ?? null,
        });
      }
    }

    // Determine effective end MM-DD based on latest recorded date in monsoonYear
    let effectiveEndDate = startDate;
    let cursor = startDate;
    while (cursor <= endDate) {
      if (byDate.has(cursor)) effectiveEndDate = cursor;
      cursor = shiftIsoDateDays(cursor, 1);
    }
    const endMmDd = effectiveEndDate.slice(5, 10);

    const monthDefs: Array<{ monthIndex: 6 | 7 | 8 | 9; month: string; monthHi: string }> = [
      { monthIndex: 6, month: 'June', monthHi: 'जून' },
      { monthIndex: 7, month: 'July', monthHi: 'जुलाई' },
      { monthIndex: 8, month: 'August', monthHi: 'अगस्त' },
      { monthIndex: 9, month: 'September', monthHi: 'सितंबर' },
    ];

    const currentRains: number[] = [];
    const currentEt0s: number[] = [];
    const monthTotalsCurrent = new Map<number, number>();
    const yearlyMonthTotals = new Map<number, Map<number, number>>();
    const yearlyRains = new Map<number, number[]>();

    byDate.forEach((val, dateStr) => {
      const yr = Number(dateStr.slice(0, 4));
      const m = Number(dateStr.slice(5, 7));
      const mmdd = dateStr.slice(5, 10);
      if (mmdd < '06-01' || mmdd > endMmDd) return;

      if (yr === monsoonYear) {
        currentRains.push(val.rain);
        if (val.et0 != null && Number.isFinite(val.et0)) currentEt0s.push(val.et0);
        monthTotalsCurrent.set(m, (monthTotalsCurrent.get(m) ?? 0) + val.rain);
      } else if (yr >= startEpoch30Year && yr < monsoonYear) {
        let mMap = yearlyMonthTotals.get(yr);
        if (!mMap) {
          mMap = new Map<number, number>();
          yearlyMonthTotals.set(yr, mMap);
        }
        mMap.set(m, (mMap.get(m) ?? 0) + val.rain);

        const rArr = yearlyRains.get(yr);
        if (rArr) rArr.push(val.rain);
        else yearlyRains.set(yr, [val.rain]);
      }
    });

    if (currentRains.length === 0) {
      return null;
    }

    const months: MonsoonMonthMetric[] = monthDefs.map(def => {
      const recordedMm = Math.round(monthTotalsCurrent.get(def.monthIndex) ?? 0);

      let sum30 = 0;
      let cnt30 = 0;
      let sum10 = 0;
      let cnt10 = 0;

      yearlyMonthTotals.forEach((mMap, yr) => {
        const val = mMap.get(def.monthIndex);
        if (val == null) return;
        sum30 += val;
        cnt30 += 1;
        if (yr >= startEpoch10Year) {
          sum10 += val;
          cnt10 += 1;
        }
      });

      return {
        monthIndex: def.monthIndex,
        month: def.month,
        monthHi: def.monthHi,
        recordedMm,
        lpa30Mm: cnt30 > 0 ? Math.round(sum30 / cnt30) : recordedMm,
        lpa10Mm: cnt10 > 0 ? Math.round(sum10 / cnt10) : recordedMm,
      };
    });

    const currentRecordedMm = months.reduce((s, m) => s + m.recordedMm, 0);
    const lpa30TotalMm = months.reduce((s, m) => s + m.lpa30Mm, 0);
    const lpa10TotalMm = months.reduce((s, m) => s + m.lpa10Mm, 0);

    const drySpellMaxDays = computeLongestDrySpell(currentRains);
    const heavyRainDays = currentRains.filter(r => r >= 64.5).length;

    let dry30Sum = 0;
    let heavy30Sum = 0;
    let cnt30Yrs = 0;
    let dry10Sum = 0;
    let heavy10Sum = 0;
    let cnt10Yrs = 0;

    yearlyRains.forEach((rains, yr) => {
      const ds = computeLongestDrySpell(rains);
      const hr = rains.filter(r => r >= 64.5).length;
      dry30Sum += ds;
      heavy30Sum += hr;
      cnt30Yrs += 1;
      if (yr >= startEpoch10Year) {
        dry10Sum += ds;
        heavy10Sum += hr;
        cnt10Yrs += 1;
      }
    });

    const meanDailyEt0Mm =
      currentEt0s.length > 0
        ? Number((currentEt0s.reduce((s, v) => s + v, 0) / currentEt0s.length).toFixed(1))
        : 4.2;
    // Root-zone available water capacity ~150 mm for tropical agricultural soils
    const soilDepletionPctPerDay = Number(((meanDailyEt0Mm / 150) * 100).toFixed(1));

    let soilDepletionLabelEn = 'Safe';
    let soilDepletionLabelHi = 'सुरक्षित';
    if (soilDepletionPctPerDay >= 3.2 || drySpellMaxDays >= 16) {
      soilDepletionLabelEn = 'High Deficit Risk';
      soilDepletionLabelHi = 'उच्च नमी ह्रास जोखिम';
    } else if (soilDepletionPctPerDay >= 2.4 || drySpellMaxDays >= 10) {
      soilDepletionLabelEn = 'Moderate Stress';
      soilDepletionLabelHi = 'मध्यम तनाव';
    }

    const result: MonsoonDeficitData = {
      monsoonYear,
      endDate: effectiveEndDate,
      epoch30Range: `${startEpoch30Year}–${monsoonYear - 1}`,
      epoch10Range: `${startEpoch10Year}–${monsoonYear - 1}`,
      currentRecordedMm,
      lpa30TotalMm,
      lpa10TotalMm,
      drySpellMaxDays,
      drySpell30AvgDays: cnt30Yrs > 0 ? Math.round(dry30Sum / cnt30Yrs) : drySpellMaxDays,
      drySpell10AvgDays: cnt10Yrs > 0 ? Math.round(dry10Sum / cnt10Yrs) : drySpellMaxDays,
      heavyRainDays,
      heavyRain30AvgDays: cnt30Yrs > 0 ? Math.round(heavy30Sum / cnt30Yrs) : heavyRainDays,
      heavyRain10AvgDays: cnt10Yrs > 0 ? Math.round(heavy10Sum / cnt10Yrs) : heavyRainDays,
      meanDailyEt0Mm,
      soilDepletionPctPerDay,
      soilDepletionLabelEn,
      soilDepletionLabelHi,
      months,
      isLive: true,
    };

    monsoonDeficitCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
    return result;
  })();

  inFlightMonsoonDeficit.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    inFlightMonsoonDeficit.delete(cacheKey);
  }
}

export async function fetchClimateAnalyticsData(params: {
  lat: number;
  lng: number;
  horizon: TimeHorizon;
  weather: WeatherData;
  language: Language;
  locationLabel: string;
  signal?: AbortSignal;
}): Promise<ClimateAnalyticsResult> {
  const { lat, lng, horizon, weather, language, locationLabel, signal } = params;
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}:${horizon}:${language}`;
  const cached = horizonCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < HORIZON_CACHE_TTL_MS) {
    return cached.data;
  }

  const refToday = weather.daily?.[0]?.date || formatIsoDate(new Date());

  try {
    if (horizon === '24h') {
      const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation,dew_point_2m,relative_humidity_2m&forecast_days=2&timezone=auto`;
      const multiModelUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability&models=ecmwf_ifs025,gfs_seamless&forecast_days=2&timezone=auto`;

      const [forecastRaw, multiRaw] = await Promise.all([
        fetchJsonWithAbort<{
          hourly?: {
            time?: string[];
            temperature_2m?: number[];
            precipitation?: number[];
            dew_point_2m?: Array<number | null>;
            relative_humidity_2m?: number[];
          };
          daily?: { time?: string[] };
        }>(forecastUrl, signal),
        fetchJsonWithAbort<{
          hourly?: {
            temperature_2m_ecmwf_ifs025?: Array<number | null>;
            temperature_2m_gfs_seamless?: Array<number | null>;
            precipitation_probability_ecmwf_ifs025?: Array<number | null>;
            precipitation_probability_gfs_seamless?: Array<number | null>;
          };
        }>(multiModelUrl, signal),
      ]);

      if (!forecastRaw?.hourly?.time?.length) {
        return buildFallbackAnalytics(horizon, weather, language, locationLabel);
      }

      const times = forecastRaw.hourly.time;
      const serverToday = times[0].slice(0, 10);
      const currentHour = new Date().getHours();
      const startIdx = currentHour < times.length ? currentHour : 0;
      const endIdx = Math.min(startIdx + 24, times.length);

      const startDate = times[startIdx].slice(0, 10);
      const endDate = times[endIdx - 1].slice(0, 10);
      const lyStartDate = shiftIsoDateYears(startDate, -1);
      const lyEndDate = shiftIsoDateYears(endDate, -1);

      const lyHourlyUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}&start_date=${lyStartDate}&end_date=${lyEndDate}&hourly=temperature_2m,precipitation,dew_point_2m&timezone=auto`;

      const [lyHourlyRaw, archive] = await Promise.all([
        fetchJsonWithAbort<{
          hourly?: {
            time?: string[];
            temperature_2m?: Array<number | null>;
            precipitation?: Array<number | null>;
            dew_point_2m?: Array<number | null>;
          };
        }>(lyHourlyUrl, signal),
        fetchTenYearDailyArchive(lat, lng, serverToday, signal),
      ]);

      const lyByDateTime = new Map<string, { temp: number | null; rain: number | null }>();
      if (lyHourlyRaw?.hourly?.time) {
        for (let i = 0; i < lyHourlyRaw.hourly.time.length; i++) {
          lyByDateTime.set(lyHourlyRaw.hourly.time[i], {
            temp: lyHourlyRaw.hourly.temperature_2m?.[i] ?? null,
            rain: lyHourlyRaw.hourly.precipitation?.[i] ?? null,
          });
        }
      }

      const points: ClimateChartPoint[] = [];
      for (let i = startIdx; i < endIdx; i++) {
        const isoTime = times[i];
        const temp = forecastRaw.hourly.temperature_2m?.[i] ?? weather.current.temperature;
        const rain = forecastRaw.hourly.precipitation?.[i] ?? 0;
        const rh = forecastRaw.hourly.relative_humidity_2m?.[i] ?? weather.current.relativeHumidity;
        const dewRaw = forecastRaw.hourly.dew_point_2m?.[i];
        const dewPoint = dewRaw != null ? Number(dewRaw.toFixed(1)) : calculateDewPoint(temp, rh);

        const lyKey = `${shiftIsoDateYears(isoTime.slice(0, 10), -1)}T${isoTime.slice(11, 16)}`;
        const lyEntry = lyByDateTime.get(lyKey);

        const score =
          calculateConsensusScore(
            multiRaw?.hourly?.temperature_2m_ecmwf_ifs025?.[i],
            multiRaw?.hourly?.temperature_2m_gfs_seamless?.[i],
            multiRaw?.hourly?.precipitation_probability_ecmwf_ifs025?.[i],
            multiRaw?.hourly?.precipitation_probability_gfs_seamless?.[i]
          ) ?? weather.consensus.confidenceScore;

        points.push({
          label: isoTime.slice(11, 16),
          date: isoTime,
          temp: Number(temp.toFixed(1)),
          lastYear: lyEntry?.temp != null ? Number(lyEntry.temp.toFixed(1)) : null,
          rain: Number(rain.toFixed(1)),
          lastYearRain: lyEntry?.rain != null ? Number(lyEntry.rain.toFixed(1)) : null,
          dewPoint,
          consensusScore: score,
        });
      }

      const currMean = points.reduce((s, p) => s + p.temp, 0) / Math.max(1, points.length);
      const currMin = Math.min(...points.map(p => p.temp));
      const currMax = Math.max(...points.map(p => p.temp));
      const lyTemps = points.map(p => p.lastYear).filter((v): v is number => v != null);
      const lyMean = lyTemps.length > 0 ? lyTemps.reduce((s, v) => s + v, 0) / lyTemps.length : null;

      const uniqueDates = Array.from(new Set(points.map(p => p.date.slice(0, 10))));
      const baseline = buildBaselineMeanForDates(archive, uniqueDates, Number(serverToday.slice(0, 4)));
      const referenceMean = baseline.meanTemp ?? lyMean ?? currMean;
      const anomaly = Number((currMean - referenceMean).toFixed(1));

      const gddTotal = calculateDailyGdd(currMax, currMin);
      const lyGdd =
        lyTemps.length > 0
          ? calculateDailyGdd(Math.max(...lyTemps), Math.min(...lyTemps))
          : gddTotal;
      const gddDelta = Math.round(gddTotal - lyGdd);

      const monsoonStats = computeMonsoonRainfallStats(archive, serverToday);
      const comparisonYear = Number(lyStartDate.slice(0, 4));
      const anomalyText = formatAnomalySummary(anomaly, baseline.yearsCount, locationLabel);
      const gddText = formatGddSummary(gddTotal, gddDelta, comparisonYear);

      const result: ClimateAnalyticsResult = {
        points,
        summary: {
          meanTempAnomalyC: anomaly,
          anomalyBaselineYears: baseline.yearsCount,
          ...anomalyText,
          rainfallDeparturePct: monsoonStats.departurePct,
          monsoonActualMm: monsoonStats.monsoonActualMm,
          monsoonBaselineMm: monsoonStats.monsoonBaselineMm,
          rainfallBandEn: monsoonStats.bandEn,
          rainfallBandHi: monsoonStats.bandHi,
          gddTotal: Math.round(gddTotal),
          gddDeltaVsLastYear: gddDelta,
          ...gddText,
          comparisonYear,
          isHistoricalLive: lyTemps.length > 0 || Boolean(archive),
          horizonSubtitleEn: '24-Hour Hourly Cycle vs. Same Hours Last Year (Open-Meteo Archive)',
          horizonSubtitleHi: '24-घंटे का प्रति-घंटा चक्र बनाम गत वर्ष इसी समय का ऐतिहासिक डेटा',
        },
      };

      horizonCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
      return result;
    }

    if (horizon === '7d' || horizon === '30d') {
      const pastDays = horizon === '30d' ? 23 : 0;
      const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,dew_point_2m_mean&past_days=${pastDays}&forecast_days=7&timezone=auto`;
      const multiModelUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,precipitation_probability_max&past_days=${pastDays}&forecast_days=7&models=ecmwf_ifs025,gfs_seamless&timezone=auto`;

      const [forecastRaw, multiRaw] = await Promise.all([
        fetchJsonWithAbort<{
          daily?: {
            time?: string[];
            temperature_2m_max?: Array<number | null>;
            temperature_2m_min?: Array<number | null>;
            temperature_2m_mean?: Array<number | null>;
            precipitation_sum?: Array<number | null>;
            dew_point_2m_mean?: Array<number | null>;
          };
        }>(forecastUrl, signal),
        fetchJsonWithAbort<{
          daily?: {
            time?: string[];
            temperature_2m_max_ecmwf_ifs025?: Array<number | null>;
            temperature_2m_max_gfs_seamless?: Array<number | null>;
            precipitation_probability_max_ecmwf_ifs025?: Array<number | null>;
            precipitation_probability_max_gfs_seamless?: Array<number | null>;
          };
        }>(multiModelUrl, signal),
      ]);

      if (!forecastRaw?.daily?.time?.length) {
        return buildFallbackAnalytics(horizon, weather, language, locationLabel);
      }

      const times = forecastRaw.daily.time;
      const serverToday = horizon === '30d' ? times[Math.min(pastDays, times.length - 1)] : times[0];
      const lyStart = shiftIsoDateYears(times[0], -1);
      const lyEnd = shiftIsoDateYears(times[times.length - 1], -1);

      const archive = await fetchTenYearDailyArchive(lat, lng, serverToday, signal);

      // Ensure last year's exact range is available even if outside 10-year window cache
      const lyFallbackMap = new Map<string, ArchiveDailyRow>();
      const missingFromArchive = times.some(d => !archive?.byDate.has(shiftIsoDateYears(d, -1)));
      if (missingFromArchive) {
        const lyUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}&start_date=${lyStart}&end_date=${lyEnd}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum&timezone=auto`;
        const lyRaw = await fetchJsonWithAbort<{
          daily?: {
            time?: string[];
            temperature_2m_max?: Array<number | null>;
            temperature_2m_min?: Array<number | null>;
            temperature_2m_mean?: Array<number | null>;
            precipitation_sum?: Array<number | null>;
          };
        }>(lyUrl, signal);

        if (lyRaw?.daily?.time) {
          for (let i = 0; i < lyRaw.daily.time.length; i++) {
            const maxT = lyRaw.daily.temperature_2m_max?.[i];
            const minT = lyRaw.daily.temperature_2m_min?.[i];
            if (maxT == null || minT == null) continue;
            lyFallbackMap.set(lyRaw.daily.time[i], {
              date: lyRaw.daily.time[i],
              tempMax: maxT,
              tempMin: minT,
              tempMean: lyRaw.daily.temperature_2m_mean?.[i] ?? (maxT + minT) / 2,
              rain: lyRaw.daily.precipitation_sum?.[i] ?? 0,
            });
          }
        }
      }

      const multiIdxByDate = new Map<string, number>();
      multiRaw?.daily?.time?.forEach((d, idx) => multiIdxByDate.set(d, idx));

      const points: ClimateChartPoint[] = [];
      let currentGdd = 0;
      let lastYearGdd = 0;
      let lyGddCount = 0;

      for (let i = 0; i < times.length; i++) {
        const dateStr = times[i];
        const tempMax = forecastRaw.daily.temperature_2m_max?.[i] ?? weather.current.temperature;
        const tempMin = forecastRaw.daily.temperature_2m_min?.[i] ?? tempMax - 8;
        const tempMean = forecastRaw.daily.temperature_2m_mean?.[i] ?? (tempMax + tempMin) / 2;
        const rain = forecastRaw.daily.precipitation_sum?.[i] ?? 0;
        const dewRaw = forecastRaw.daily.dew_point_2m_mean?.[i];
        const dewPoint =
          dewRaw != null
            ? Number(dewRaw.toFixed(1))
            : calculateDewPoint(tempMean, weather.current.relativeHumidity);

        const lyDate = shiftIsoDateYears(dateStr, -1);
        const lyRow = archive?.byDate.get(lyDate) ?? lyFallbackMap.get(lyDate);

        const mIdx = multiIdxByDate.get(dateStr);
        const multiScore =
          mIdx != null
            ? calculateConsensusScore(
                multiRaw?.daily?.temperature_2m_max_ecmwf_ifs025?.[mIdx],
                multiRaw?.daily?.temperature_2m_max_gfs_seamless?.[mIdx],
                multiRaw?.daily?.precipitation_probability_max_ecmwf_ifs025?.[mIdx],
                multiRaw?.daily?.precipitation_probability_max_gfs_seamless?.[mIdx]
              )
            : null;
        // Observed past days in 30d window use observed analysis confidence when multi-model forecast isn't stored
        const consensusScore =
          multiScore ?? (dateStr < serverToday ? 99.1 : weather.consensus.confidenceScore);

        currentGdd += calculateDailyGdd(tempMax, tempMin);
        if (lyRow) {
          lastYearGdd += calculateDailyGdd(lyRow.tempMax, lyRow.tempMin);
          lyGddCount += 1;
        }

        const label =
          horizon === '7d'
            ? formatWeekdayShort(dateStr, i, language)
            : formatShortDate(dateStr, language);

        points.push({
          label,
          date: dateStr,
          temp: Number(tempMax.toFixed(1)),
          tempMin: Number(tempMin.toFixed(1)),
          tempMean: Number(tempMean.toFixed(1)),
          lastYear: lyRow ? Number(lyRow.tempMax.toFixed(1)) : null,
          rain: Number(rain.toFixed(1)),
          lastYearRain: lyRow ? Number(lyRow.rain.toFixed(1)) : null,
          dewPoint,
          consensusScore,
        });
      }

      const currMean =
        points.reduce((s, p) => s + (p.tempMean ?? p.temp), 0) / Math.max(1, points.length);
      const baseline = buildBaselineMeanForDates(archive, times, Number(serverToday.slice(0, 4)));
      const lyMeans = times
        .map(d => {
          const lyDate = shiftIsoDateYears(d, -1);
          return (archive?.byDate.get(lyDate) ?? lyFallbackMap.get(lyDate))?.tempMean ?? null;
        })
        .filter((v): v is number => v != null);
      const lyMean = lyMeans.length > 0 ? lyMeans.reduce((s, v) => s + v, 0) / lyMeans.length : null;
      const refMean = baseline.meanTemp ?? lyMean ?? currMean;
      const anomaly = Number((currMean - refMean).toFixed(1));

      const gddDelta = lyGddCount > 0 ? Math.round(currentGdd - lastYearGdd) : 0;
      const monsoonStats = computeMonsoonRainfallStats(archive, serverToday);
      const comparisonYear = Number(lyStart.slice(0, 4));
      const anomalyText = formatAnomalySummary(anomaly, baseline.yearsCount, locationLabel);
      const gddText = formatGddSummary(currentGdd, gddDelta, comparisonYear);

      const result: ClimateAnalyticsResult = {
        points,
        summary: {
          meanTempAnomalyC: anomaly,
          anomalyBaselineYears: baseline.yearsCount,
          ...anomalyText,
          rainfallDeparturePct: monsoonStats.departurePct,
          monsoonActualMm: monsoonStats.monsoonActualMm,
          monsoonBaselineMm: monsoonStats.monsoonBaselineMm,
          rainfallBandEn: monsoonStats.bandEn,
          rainfallBandHi: monsoonStats.bandHi,
          gddTotal: Math.round(currentGdd),
          gddDeltaVsLastYear: gddDelta,
          ...gddText,
          comparisonYear,
          isHistoricalLive: lyMeans.length > 0 || Boolean(archive),
          horizonSubtitleEn:
            horizon === '7d'
              ? '7-Day Forecast vs. Matching Week Last Year (Open-Meteo Archive)'
              : '30-Day Observed & Forecast Window vs. Last Year (Open-Meteo Archive)',
          horizonSubtitleHi:
            horizon === '7d'
              ? '7-दिवसीय पूर्वानुमान बनाम गत वर्ष इसी सप्ताह का ऐतिहासिक डेटा'
              : '30-दिवसीय अवलोकन व पूर्वानुमान बनाम गत वर्ष ऐतिहासिक डेटा',
        },
      };

      horizonCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
      return result;
    }

    // Horizon === 'monsoon' (Jun 1 - Sep 30 weekly synthesis vs previous year's monsoon)
    const archive = await fetchTenYearDailyArchive(lat, lng, refToday, signal);
    const { monsoonYear, startDate, endDate, isInProgress } = getMonsoonWindow(refToday);

    const monsoonArchiveUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}&start_date=${startDate}&end_date=${
      endDate <= shiftIsoDateDays(refToday, -6) ? endDate : shiftIsoDateDays(refToday, -6)
    }&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,dew_point_2m_mean&timezone=auto`;

    const recentForecastPromise = isInProgress
      ? fetchJsonWithAbort<{
          daily?: {
            time?: string[];
            temperature_2m_max?: Array<number | null>;
            temperature_2m_min?: Array<number | null>;
            temperature_2m_mean?: Array<number | null>;
            precipitation_sum?: Array<number | null>;
            dew_point_2m_mean?: Array<number | null>;
          };
        }>(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,dew_point_2m_mean&past_days=10&forecast_days=1&timezone=auto`,
          signal
        )
      : Promise.resolve(null);

    const [monsoonDetailRaw, recentForecastRaw] = await Promise.all([
      fetchJsonWithAbort<{
        daily?: {
          time?: string[];
          temperature_2m_max?: Array<number | null>;
          temperature_2m_min?: Array<number | null>;
          temperature_2m_mean?: Array<number | null>;
          precipitation_sum?: Array<number | null>;
          dew_point_2m_mean?: Array<number | null>;
        };
      }>(monsoonArchiveUrl, signal),
      recentForecastPromise,
    ]);

    const currentRowsByDate = new Map<string, ArchiveDailyRow>();
    if (monsoonDetailRaw?.daily?.time) {
      for (let i = 0; i < monsoonDetailRaw.daily.time.length; i++) {
        const d = monsoonDetailRaw.daily.time[i];
        const maxT = monsoonDetailRaw.daily.temperature_2m_max?.[i];
        const minT = monsoonDetailRaw.daily.temperature_2m_min?.[i];
        if (maxT == null || minT == null) continue;
        currentRowsByDate.set(d, {
          date: d,
          tempMax: maxT,
          tempMin: minT,
          tempMean: monsoonDetailRaw.daily.temperature_2m_mean?.[i] ?? (maxT + minT) / 2,
          rain: monsoonDetailRaw.daily.precipitation_sum?.[i] ?? 0,
          dewPoint: monsoonDetailRaw.daily.dew_point_2m_mean?.[i] ?? undefined,
        });
      }
    }

    if (recentForecastRaw?.daily?.time) {
      for (let i = 0; i < recentForecastRaw.daily.time.length; i++) {
        const d = recentForecastRaw.daily.time[i];
        if (d < startDate || d > endDate || currentRowsByDate.has(d)) continue;
        const maxT = recentForecastRaw.daily.temperature_2m_max?.[i];
        const minT = recentForecastRaw.daily.temperature_2m_min?.[i];
        if (maxT == null || minT == null) continue;
        currentRowsByDate.set(d, {
          date: d,
          tempMax: maxT,
          tempMin: minT,
          tempMean: recentForecastRaw.daily.temperature_2m_mean?.[i] ?? (maxT + minT) / 2,
          rain: recentForecastRaw.daily.precipitation_sum?.[i] ?? 0,
          dewPoint: recentForecastRaw.daily.dew_point_2m_mean?.[i] ?? undefined,
        });
      }
    }

    if (currentRowsByDate.size === 0 && !archive) {
      return buildFallbackAnalytics(horizon, weather, language, locationLabel);
    }

    // Group monsoon days into 7-day weekly buckets from Jun 1
    const orderedDates: string[] = [];
    let cursor = startDate;
    while (cursor <= endDate) {
      orderedDates.push(cursor);
      cursor = shiftIsoDateDays(cursor, 1);
    }

    const points: ClimateChartPoint[] = [];
    let totalGdd = 0;
    let totalLyGdd = 0;
    let lyDaysCount = 0;
    const allCurrentMeans: number[] = [];

    for (let i = 0; i < orderedDates.length; i += 7) {
      const slice = orderedDates.slice(i, i + 7);
      const currRows = slice
        .map(d => currentRowsByDate.get(d) ?? archive?.byDate.get(d))
        .filter((r): r is ArchiveDailyRow => Boolean(r));

      if (currRows.length === 0) continue;

      const lyRows = slice
        .map(d => archive?.byDate.get(shiftIsoDateYears(d, -1)))
        .filter((r): r is ArchiveDailyRow => Boolean(r));

      const avgMax = currRows.reduce((s, r) => s + r.tempMax, 0) / currRows.length;
      const avgMin = currRows.reduce((s, r) => s + r.tempMin, 0) / currRows.length;
      const avgMean = currRows.reduce((s, r) => s + r.tempMean, 0) / currRows.length;
      const sumRain = currRows.reduce((s, r) => s + r.rain, 0);

      const dewVals = currRows
        .map(r => r.dewPoint)
        .filter((v): v is number => v != null && Number.isFinite(v));
      const avgDew =
        dewVals.length > 0
          ? dewVals.reduce((s, v) => s + v, 0) / dewVals.length
          : calculateDewPoint(avgMean, 78);

      currRows.forEach(r => {
        totalGdd += calculateDailyGdd(r.tempMax, r.tempMin);
        allCurrentMeans.push(r.tempMean);
      });
      lyRows.forEach(r => {
        totalLyGdd += calculateDailyGdd(r.tempMax, r.tempMin);
        lyDaysCount += 1;
      });

      const lyAvgMax =
        lyRows.length > 0 ? lyRows.reduce((s, r) => s + r.tempMax, 0) / lyRows.length : null;
      const lySumRain =
        lyRows.length > 0 ? lyRows.reduce((s, r) => s + r.rain, 0) : null;

      points.push({
        label: formatShortDate(slice[0], language),
        date: slice[0],
        temp: Number(avgMax.toFixed(1)),
        tempMin: Number(avgMin.toFixed(1)),
        tempMean: Number(avgMean.toFixed(1)),
        lastYear: lyAvgMax != null ? Number(lyAvgMax.toFixed(1)) : null,
        rain: Number(sumRain.toFixed(1)),
        lastYearRain: lySumRain != null ? Number(lySumRain.toFixed(1)) : null,
        dewPoint: Number(avgDew.toFixed(1)),
        consensusScore: isInProgress && i + 7 >= orderedDates.length ? weather.consensus.confidenceScore : 99.1,
      });
    }

    if (points.length === 0) {
      return buildFallbackAnalytics(horizon, weather, language, locationLabel);
    }

    const currMonsoonMean =
      allCurrentMeans.reduce((s, v) => s + v, 0) / Math.max(1, allCurrentMeans.length);
    const baseline = buildBaselineMeanForDates(archive, orderedDates, monsoonYear);
    const anomaly =
      baseline.meanTemp != null ? Number((currMonsoonMean - baseline.meanTemp).toFixed(1)) : 0;

    const monsoonStats = computeMonsoonRainfallStats(archive, refToday, currentRowsByDate);
    const gddDelta = lyDaysCount > 0 ? Math.round(totalGdd - totalLyGdd) : 0;
    const comparisonYear = monsoonYear - 1;
    const anomalyText = formatAnomalySummary(anomaly, baseline.yearsCount, locationLabel);
    const gddText = formatGddSummary(totalGdd, gddDelta, comparisonYear);

    const result: ClimateAnalyticsResult = {
      points,
      summary: {
        meanTempAnomalyC: anomaly,
        anomalyBaselineYears: baseline.yearsCount,
        ...anomalyText,
        rainfallDeparturePct: monsoonStats.departurePct,
        monsoonActualMm: monsoonStats.monsoonActualMm,
        monsoonBaselineMm: monsoonStats.monsoonBaselineMm,
        rainfallBandEn: monsoonStats.bandEn,
        rainfallBandHi: monsoonStats.bandHi,
        gddTotal: Math.round(totalGdd),
        gddDeltaVsLastYear: gddDelta,
        ...gddText,
        comparisonYear,
        isHistoricalLive: true,
        horizonSubtitleEn: `SW Monsoon ${monsoonYear} Weekly Synthesis vs. ${comparisonYear} (Open-Meteo Archive)`,
        horizonSubtitleHi: `दक्षिण-पश्चिम मानसून ${monsoonYear} साप्ताहिक विश्लेषण बनाम ${comparisonYear}`,
      },
    };

    horizonCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
    return result;
  } catch (err) {
    if ((err as { name?: string })?.name !== 'AbortError') {
      console.warn('Climate analytics fetch error, using fallback:', err);
    }
    return buildFallbackAnalytics(horizon, weather, language, locationLabel);
  }
}

export interface PinnedDistrictTarget {
  id: string;
  name: string;
  nameHi: string;
  district: string;
  state: string;
  stateHi?: string;
  lat: number;
  lng: number;
  elevation: number;
}

export interface DistrictBenchmarkMetrics {
  target: PinnedDistrictTarget;
  monsoonActualMm: number;
  monsoonBaselineMm: number;
  monsoonDeparturePct: number;
  monsoonBandEn: string;
  monsoonBandHi: string;
  gdd30d: number;
  gdd30dDeltaVsLastYear: number;
  gddMonsoonTotal: number;
  heatStressDays30d: number;
  heatStressDaysYtd: number;
  extremeHeatDaysYtd: number;
  heatStress10YrAvgYtd: number;
  peakTempMax30dC: number;
  meanTemp30dC: number;
  isLive: boolean;
}

const benchmarkCache = new Map<string, { fetchedAt: number; data: DistrictBenchmarkMetrics }>();

function buildFallbackDistrictBenchmark(target: PinnedDistrictTarget): DistrictBenchmarkMetrics {
  // Deterministic agro-climatic approximation when Open-Meteo is unreachable offline
  const latFactor = Math.max(0, Math.min(1, (target.lat - 10) / 22));
  const elevOffset = Math.min(8, target.elevation / 200);
  const monsoonBaselineMm = Math.round(740 + (1 - latFactor) * 260);
  const departureSeed = ((Math.round(target.lat * 10 + target.lng * 7) % 36) - 18);
  const monsoonActualMm = Math.round(monsoonBaselineMm * (1 + departureSeed / 100));
  const gdd30d = Math.round(380 + (1 - latFactor) * 140 - elevOffset * 12);
  const heatStressDays30d = Math.max(0, Math.round(4 + latFactor * 5 - elevOffset));
  const heatStressDaysYtd = Math.max(4, Math.round(28 + latFactor * 24 - elevOffset * 3));

  return {
    target,
    monsoonActualMm,
    monsoonBaselineMm,
    monsoonDeparturePct: departureSeed,
    monsoonBandEn:
      departureSeed < -19
        ? 'Deficient (-20% to -59% band)'
        : departureSeed > 19
        ? 'Excess (> +19% above baseline)'
        : 'Normal (±19% IMD band)',
    monsoonBandHi:
      departureSeed < -19
        ? 'अल्प वर्षा (-20% से -59%)'
        : departureSeed > 19
        ? 'अत्यधिक वर्षा (+19% से अधिक)'
        : 'सामान्य (±19% IMD सीमा)',
    gdd30d,
    gdd30dDeltaVsLastYear: Math.round((target.lng % 7) * 6 - 15),
    gddMonsoonTotal: Math.round(gdd30d * 4.1),
    heatStressDays30d,
    heatStressDaysYtd,
    extremeHeatDaysYtd: Math.max(0, Math.round(heatStressDaysYtd * 0.28)),
    heatStress10YrAvgYtd: Math.max(3, heatStressDaysYtd - 4),
    peakTempMax30dC: Number((34 + latFactor * 4 - elevOffset * 0.5).toFixed(1)),
    meanTemp30dC: Number((25.5 + (1 - latFactor) * 3 - elevOffset * 0.4).toFixed(1)),
    isLive: false,
  };
}

export async function fetchDistrictBenchmark(
  target: PinnedDistrictTarget,
  referenceToday: string,
  signal?: AbortSignal
): Promise<DistrictBenchmarkMetrics> {
  const cacheKey = `${target.lat.toFixed(3)},${target.lng.toFixed(3)}:${referenceToday}`;
  const cached = benchmarkCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < HORIZON_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${target.lat}&longitude=${target.lng}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum&past_days=23&forecast_days=7&timezone=auto`;

    const [archive, windowRaw] = await Promise.all([
      fetchTenYearDailyArchive(target.lat, target.lng, referenceToday, signal),
      fetchJsonWithAbort<{
        daily?: {
          time?: string[];
          temperature_2m_max?: Array<number | null>;
          temperature_2m_min?: Array<number | null>;
          temperature_2m_mean?: Array<number | null>;
          precipitation_sum?: Array<number | null>;
        };
      }>(forecastUrl, signal),
    ]);

    if (!archive && !windowRaw?.daily?.time?.length) {
      return buildFallbackDistrictBenchmark(target);
    }

    const windowRows: ArchiveDailyRow[] = [];
    const windowByDate = new Map<string, ArchiveDailyRow>();
    if (windowRaw?.daily?.time) {
      for (let i = 0; i < windowRaw.daily.time.length; i++) {
        const d = windowRaw.daily.time[i];
        const maxT = windowRaw.daily.temperature_2m_max?.[i];
        const minT = windowRaw.daily.temperature_2m_min?.[i];
        if (maxT == null || minT == null) continue;
        const row: ArchiveDailyRow = {
          date: d,
          tempMax: maxT,
          tempMin: minT,
          tempMean: windowRaw.daily.temperature_2m_mean?.[i] ?? (maxT + minT) / 2,
          rain: windowRaw.daily.precipitation_sum?.[i] ?? 0,
        };
        windowRows.push(row);
        windowByDate.set(d, row);
      }
    }

    const monsoonStats = computeMonsoonRainfallStats(archive, referenceToday, windowByDate);

    // 30-day rolling GDD, mean temp, peak Tmax, and heat-stress days (>= 35°C)
    let gdd30d = 0;
    let lyGdd30d = 0;
    let lyCount = 0;
    let heatStressDays30d = 0;
    let peakTempMax30dC = -99;
    let tempSum30d = 0;

    for (const r of windowRows) {
      gdd30d += calculateDailyGdd(r.tempMax, r.tempMin);
      if (r.tempMax >= 35) heatStressDays30d += 1;
      if (r.tempMax > peakTempMax30dC) peakTempMax30dC = r.tempMax;
      tempSum30d += r.tempMean;

      const lyDate = shiftIsoDateYears(r.date, -1);
      const lyRow = archive?.byDate.get(lyDate);
      if (lyRow) {
        lyGdd30d += calculateDailyGdd(lyRow.tempMax, lyRow.tempMin);
        lyCount += 1;
      }
    }

    // Seasonal Jun-Sep GDD & Year-to-date Heat Stress Days (>=35°C and >=40°C) vs 10-year baseline
    const refYear = Number(referenceToday.slice(0, 4));
    const refMmDd = referenceToday.slice(5, 10);
    const { monsoonYear } = getMonsoonWindow(referenceToday);
    let gddMonsoonTotal = 0;
    let heatStressDaysYtd = 0;
    let extremeHeatDaysYtd = 0;
    const priorYearHeatCounts = new Map<number, number>();

    archive?.byDate.forEach((row, dateStr) => {
      const yr = Number(dateStr.slice(0, 4));
      const mmdd = dateStr.slice(5, 10);
      if (yr === monsoonYear && mmdd >= '06-01' && mmdd <= '09-30') {
        gddMonsoonTotal += calculateDailyGdd(row.tempMax, row.tempMin);
      }
      if (yr === refYear && mmdd <= refMmDd) {
        if (row.tempMax >= 35) heatStressDaysYtd += 1;
        if (row.tempMax >= 40) extremeHeatDaysYtd += 1;
      } else if (yr < refYear && mmdd <= refMmDd && row.tempMax >= 35) {
        priorYearHeatCounts.set(yr, (priorYearHeatCounts.get(yr) ?? 0) + 1);
      }
    });

    // Include recent window days from current year not yet in archive lag
    windowRows.forEach(row => {
      const yr = Number(row.date.slice(0, 4));
      const mmdd = row.date.slice(5, 10);
      if (yr === refYear && !archive?.byDate.has(row.date) && mmdd <= refMmDd) {
        if (row.tempMax >= 35) heatStressDaysYtd += 1;
        if (row.tempMax >= 40) extremeHeatDaysYtd += 1;
      }
    });

    const priorCountsArr = Array.from(priorYearHeatCounts.values());
    const heatStress10YrAvgYtd =
      priorCountsArr.length > 0
        ? Math.round(priorCountsArr.reduce((s, c) => s + c, 0) / priorCountsArr.length)
        : heatStressDaysYtd;

    const meanTemp30dC =
      windowRows.length > 0 ? Number((tempSum30d / windowRows.length).toFixed(1)) : 26;

    const result: DistrictBenchmarkMetrics = {
      target,
      monsoonActualMm: monsoonStats.monsoonActualMm,
      monsoonBaselineMm: monsoonStats.monsoonBaselineMm,
      monsoonDeparturePct: monsoonStats.departurePct,
      monsoonBandEn: monsoonStats.bandEn,
      monsoonBandHi: monsoonStats.bandHi,
      gdd30d: Math.round(gdd30d),
      gdd30dDeltaVsLastYear: lyCount > 0 ? Math.round(gdd30d - lyGdd30d) : 0,
      gddMonsoonTotal: Math.round(gddMonsoonTotal),
      heatStressDays30d,
      heatStressDaysYtd,
      extremeHeatDaysYtd,
      heatStress10YrAvgYtd,
      peakTempMax30dC: peakTempMax30dC > -90 ? Number(peakTempMax30dC.toFixed(1)) : 32,
      meanTemp30dC,
      isLive: true,
    };

    benchmarkCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
    return result;
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw err;
    }
    return buildFallbackDistrictBenchmark(target);
  }
}
