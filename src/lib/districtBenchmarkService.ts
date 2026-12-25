import {
  ArchiveDailyRow,
  DistrictBenchmarkMetrics,
  EXTREME_HEAT_TEMP_C,
  HEAT_STRESS_TEMP_C,
  HORIZON_CACHE_TTL_MS,
  PinnedDistrictTarget,
} from './climateAnalyticsData';
import {
  calculateDailyGdd,
  classifyMonsoonBand,
  computeMonsoonRainfallStats,
  fetchJsonWithAbort,
  fetchTenYearDailyArchive,
  getMonsoonWindow,
  shiftIsoDateYears,
} from './climateAnalyticsArchive';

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
  const band = classifyMonsoonBand(departureSeed);

  return {
    target,
    monsoonActualMm,
    monsoonBaselineMm,
    monsoonDeparturePct: departureSeed,
    monsoonBandEn: band.en,
    monsoonBandHi: band.hi,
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
      if (r.tempMax >= HEAT_STRESS_TEMP_C) heatStressDays30d += 1;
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
        if (row.tempMax >= HEAT_STRESS_TEMP_C) heatStressDaysYtd += 1;
        if (row.tempMax >= EXTREME_HEAT_TEMP_C) extremeHeatDaysYtd += 1;
      } else if (yr < refYear && mmdd <= refMmDd && row.tempMax >= HEAT_STRESS_TEMP_C) {
        priorYearHeatCounts.set(yr, (priorYearHeatCounts.get(yr) ?? 0) + 1);
      }
    });

    // Include recent window days from current year not yet in archive lag
    windowRows.forEach(row => {
      const yr = Number(row.date.slice(0, 4));
      const mmdd = row.date.slice(5, 10);
      if (yr === refYear && !archive?.byDate.has(row.date) && mmdd <= refMmDd) {
        if (row.tempMax >= HEAT_STRESS_TEMP_C) heatStressDaysYtd += 1;
        if (row.tempMax >= EXTREME_HEAT_TEMP_C) extremeHeatDaysYtd += 1;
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
