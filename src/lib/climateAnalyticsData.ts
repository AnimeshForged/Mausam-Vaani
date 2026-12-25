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

export interface ArchiveDailyRow {
  date: string;
  tempMax: number;
  tempMin: number;
  tempMean: number;
  rain: number;
  dewPoint?: number;
}

export interface TenYearArchive {
  referenceToday: string;
  byDate: Map<string, ArchiveDailyRow>;
  byMonthDay: Map<string, ArchiveDailyRow[]>;
  yearsCount: number;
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

export const ARCHIVE_CACHE_TTL_MS = 30 * 60 * 1000;
export const HORIZON_CACHE_TTL_MS = 10 * 60 * 1000;

export const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WEEKDAYS_HI = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'] as const;

export const MONSOON_MONTH_DEFS: ReadonlyArray<{
  monthIndex: 6 | 7 | 8 | 9;
  month: string;
  monthHi: string;
}> = [
  { monthIndex: 6, month: 'June', monthHi: 'जून' },
  { monthIndex: 7, month: 'July', monthHi: 'जुलाई' },
  { monthIndex: 8, month: 'August', monthHi: 'अगस्त' },
  { monthIndex: 9, month: 'September', monthHi: 'सितंबर' },
];

export const IMD_RAINFALL_THRESHOLDS = {
  excessAbovePct: 19,
  deficientBelowPct: -19,
  largeDeficientBelowPct: -59,
} as const;

export const IMD_RAINFALL_BAND_LABELS = {
  normal: { en: 'Normal (±19% IMD band)', hi: 'सामान्य (±19% IMD सीमा)' },
  excess: { en: 'Excess (> +19% above baseline)', hi: 'अत्यधिक वर्षा (+19% से अधिक)' },
  deficient: { en: 'Deficient (-20% to -59% band)', hi: 'अल्प वर्षा (-20% से -59%)' },
  largeDeficient: { en: 'Large Deficient (≤ -60% drought)', hi: 'गंभीर वर्षा कमी (≤ -60%)' },
  unavailable: { en: 'Historical archive unavailable', hi: 'ऐतिहासिक डेटा उपलब्ध नहीं' },
} as const;

export const GDD_BASE_TEMP_C = 10;
export const GDD_DELTA_THRESHOLD = 10;
export const ANOMALY_DELTA_THRESHOLD_C = 0.25;

export const CONSENSUS_SCORE_LIMITS = {
  base: 99.5,
  min: 85,
  max: 99.4,
  tempDeltaWeight: 4,
  precipAgreeTolerancePct: 25,
  precipDisagreePenalty: 5,
} as const;

export const DRY_SPELL_RAIN_THRESHOLD_MM = 2.5;
export const HEAVY_RAIN_THRESHOLD_MM = 64.5;
export const HEAT_STRESS_TEMP_C = 35;
export const EXTREME_HEAT_TEMP_C = 40;

/** Root-zone available water capacity (~150 mm) for tropical agricultural soils. */
export const ROOT_ZONE_AWC_MM = 150;
export const DEFAULT_ET0_MM = 4.2;

export const SOIL_DEPLETION_THRESHOLDS = {
  highPctPerDay: 3.2,
  highDrySpellDays: 16,
  moderatePctPerDay: 2.4,
  moderateDrySpellDays: 10,
} as const;

export const SOIL_DEPLETION_LABELS = {
  safe: { en: 'Safe', hi: 'सुरक्षित' },
  moderate: { en: 'Moderate Stress', hi: 'मध्यम तनाव' },
  high: { en: 'High Deficit Risk', hi: 'उच्च नमी ह्रास जोखिम' },
} as const;
