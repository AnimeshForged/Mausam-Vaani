import { Language, WeatherData } from '@/types';
import { calculateDewPoint } from './weatherService';
import {
  ANOMALY_DELTA_THRESHOLD_C,
  ArchiveDailyRow,
  ClimateAnalyticsResult,
  ClimateChartPoint,
  GDD_DELTA_THRESHOLD,
  HORIZON_CACHE_TTL_MS,
  TimeHorizon,
} from './climateAnalyticsData';
import {
  buildBaselineMeanForDates,
  calculateConsensusScore,
  calculateDailyGdd,
  computeMonsoonRainfallStats,
  fetchJsonWithAbort,
  fetchTenYearDailyArchive,
  formatIsoDate,
  formatShortDate,
  formatWeekdayShort,
  getMonsoonWindow,
  shiftIsoDateDays,
  shiftIsoDateYears,
} from './climateAnalyticsArchive';

export { calculateConsensusScore, calculateDailyGdd } from './climateAnalyticsArchive';
export { fetchMonsoonDeficitData } from './monsoonDeficitService';
export { fetchDistrictBenchmark } from './districtBenchmarkService';
export type {
  ClimateAnalyticsResult,
  ClimateChartPoint,
  ClimateSummaryMetrics,
  DistrictBenchmarkMetrics,
  MonsoonDeficitData,
  MonsoonMonthMetric,
  PinnedDistrictTarget,
  TimeHorizon,
} from './climateAnalyticsData';

const horizonCache = new Map<string, { fetchedAt: number; data: ClimateAnalyticsResult }>();

function formatGddSummary(
  gddTotal: number,
  gddDelta: number,
  comparisonYear: number
): { gddSubtitleEn: string; gddSubtitleHi: string } {
  const totalRounded = Math.round(gddTotal);
  if (gddDelta > GDD_DELTA_THRESHOLD) {
    return {
      gddSubtitleEn: `${totalRounded} GDD total • Accelerated vs ${comparisonYear}`,
      gddSubtitleHi: `कुल ${totalRounded} GDD • ${comparisonYear} से तेज़ संचय`,
    };
  }
  if (gddDelta < -GDD_DELTA_THRESHOLD) {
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
  if (anomalyC > ANOMALY_DELTA_THRESHOLD_C) {
    return {
      anomalySubtitleEn: `Above ${scopeEn}`,
      anomalySubtitleHi: `${scopeHi} से अधिक`,
    };
  }
  if (anomalyC < -ANOMALY_DELTA_THRESHOLD_C) {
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

  const dailyPoints: ClimateChartPoint[] = (weather.daily || []).slice(0, 7).map(d => ({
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
