import {
  ARCHIVE_CACHE_TTL_MS,
  DEFAULT_ET0_MM,
  HEAVY_RAIN_THRESHOLD_MM,
  MONSOON_MONTH_DEFS,
  MonsoonDeficitData,
  MonsoonMonthMetric,
  ROOT_ZONE_AWC_MM,
  SOIL_DEPLETION_LABELS,
  SOIL_DEPLETION_THRESHOLDS,
} from './climateAnalyticsData';
import {
  computeLongestDrySpell,
  fetchJsonWithAbort,
  getMonsoonWindow,
  shiftIsoDateDays,
} from './climateAnalyticsArchive';

const monsoonDeficitCache = new Map<string, { fetchedAt: number; data: MonsoonDeficitData }>();
const inFlightMonsoonDeficit = new Map<string, Promise<MonsoonDeficitData | null>>();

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

    const months: MonsoonMonthMetric[] = MONSOON_MONTH_DEFS.map(def => {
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
    const heavyRainDays = currentRains.filter(r => r >= HEAVY_RAIN_THRESHOLD_MM).length;

    let dry30Sum = 0;
    let heavy30Sum = 0;
    let cnt30Yrs = 0;
    let dry10Sum = 0;
    let heavy10Sum = 0;
    let cnt10Yrs = 0;

    yearlyRains.forEach((rains, yr) => {
      const ds = computeLongestDrySpell(rains);
      const hr = rains.filter(r => r >= HEAVY_RAIN_THRESHOLD_MM).length;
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
        : DEFAULT_ET0_MM;
    const soilDepletionPctPerDay = Number(((meanDailyEt0Mm / ROOT_ZONE_AWC_MM) * 100).toFixed(1));

    let soilLabel: { en: string; hi: string } = SOIL_DEPLETION_LABELS.safe;
    if (
      soilDepletionPctPerDay >= SOIL_DEPLETION_THRESHOLDS.highPctPerDay ||
      drySpellMaxDays >= SOIL_DEPLETION_THRESHOLDS.highDrySpellDays
    ) {
      soilLabel = SOIL_DEPLETION_LABELS.high;
    } else if (
      soilDepletionPctPerDay >= SOIL_DEPLETION_THRESHOLDS.moderatePctPerDay ||
      drySpellMaxDays >= SOIL_DEPLETION_THRESHOLDS.moderateDrySpellDays
    ) {
      soilLabel = SOIL_DEPLETION_LABELS.moderate;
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
      soilDepletionLabelEn: soilLabel.en,
      soilDepletionLabelHi: soilLabel.hi,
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
