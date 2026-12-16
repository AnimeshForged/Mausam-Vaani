import { SoilConfig, WeatherData } from '@/types';

export type Et0Method = 'penman-monteith' | 'hargreaves';
export type CropGrowthStage = 'initial' | 'mid' | 'late';

export interface CropKcProfile {
  id: string;
  nameEn: string;
  nameHi: string;
  kcByStage: Record<CropGrowthStage, number>;
  rootDepthM: number;
  depletionFraction: number;
}

export const CROP_KC_PROFILES: CropKcProfile[] = [
  {
    id: 'wheat',
    nameEn: 'Wheat (Rabi)',
    nameHi: 'गेहूं (रबी)',
    kcByStage: { initial: 0.4, mid: 1.15, late: 0.4 },
    rootDepthM: 0.8,
    depletionFraction: 0.55,
  },
  {
    id: 'rice',
    nameEn: 'Paddy / Rice',
    nameHi: 'धान / चावल',
    kcByStage: { initial: 1.05, mid: 1.2, late: 0.9 },
    rootDepthM: 0.5,
    depletionFraction: 0.25,
  },
  {
    id: 'soybean',
    nameEn: 'Soybean',
    nameHi: 'सोयाबीन',
    kcByStage: { initial: 0.4, mid: 1.15, late: 0.5 },
    rootDepthM: 0.7,
    depletionFraction: 0.5,
  },
  {
    id: 'cotton',
    nameEn: 'Cotton',
    nameHi: 'कपास',
    kcByStage: { initial: 0.35, mid: 1.18, late: 0.6 },
    rootDepthM: 1.0,
    depletionFraction: 0.6,
  },
  {
    id: 'maize',
    nameEn: 'Maize (Corn)',
    nameHi: 'मक्का',
    kcByStage: { initial: 0.35, mid: 1.2, late: 0.55 },
    rootDepthM: 0.85,
    depletionFraction: 0.55,
  },
  {
    id: 'chickpea',
    nameEn: 'Chickpea / Gram',
    nameHi: 'चना',
    kcByStage: { initial: 0.4, mid: 1.0, late: 0.35 },
    rootDepthM: 0.7,
    depletionFraction: 0.5,
  },
  {
    id: 'mustard',
    nameEn: 'Mustard',
    nameHi: 'सरसों',
    kcByStage: { initial: 0.35, mid: 1.05, late: 0.4 },
    rootDepthM: 0.75,
    depletionFraction: 0.5,
  },
  {
    id: 'vegetables',
    nameEn: 'Seasonal Vegetables',
    nameHi: 'मौसमी सब्जियां',
    kcByStage: { initial: 0.5, mid: 1.05, late: 0.8 },
    rootDepthM: 0.45,
    depletionFraction: 0.4,
  },
];

export interface SoilWaterProfile {
  awcMmPerM: number;
  tawMm: number;
  rawMm: number;
}

export interface DailyWaterBalancePoint {
  date: string;
  label: string;
  tempMax: number;
  tempMin: number;
  tempMean: number;
  relativeHumidity: number;
  windSpeedKmh: number;
  solarRadiationMj: number;
  rainMm: number;
  effectiveRainMm: number;
  et0PenmanMm: number;
  et0HargreavesMm: number;
  et0Mm: number;
  etcMm: number;
  dailyNetBalanceMm: number;
  storageStartMm: number;
  storageEndMm: number;
  depletionMm: number;
  irrigationDeficitMm: number;
  storagePct: number;
}

export interface SoilWaterBalanceSummary {
  method: Et0Method;
  crop: CropKcProfile;
  stage: CropGrowthStage;
  kc: number;
  tawMm: number;
  rawMm: number;
  initialStorageMm: number;
  currentStorageMm: number;
  projectedEndStorageMm: number;
  todayEt0Mm: number;
  todayEt0PenmanMm: number;
  todayEt0HargreavesMm: number;
  todayEtcMm: number;
  todayRainMm: number;
  todayEffectiveRainMm: number;
  total7dEtcMm: number;
  total7dRainMm: number;
  total7dEffectiveRainMm: number;
  net7dBalanceMm: number;
  currentDepletionMm: number;
  projected7dDepletionMm: number;
  exactIrrigationDeficitMm: number;
  daysUntilStress: number | null;
  status: 'surplus' | 'optimal' | 'irrigate-soon' | 'deficit-critical';
  days: DailyWaterBalancePoint[];
}

const SOIL_AWC_MM_PER_M: Record<string, number> = {
  black: 180,
  medium: 150,
  sandy: 110,
  red: 95,
};

function getDayOfYear(isoDate: string): number {
  const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), 0, 0));
    return Math.max(1, Math.round((now.getTime() - start.getTime()) / 86400000));
  }
  const start = new Date(Date.UTC(parsed.getUTCFullYear(), 0, 0));
  return Math.max(1, Math.round((parsed.getTime() - start.getTime()) / 86400000));
}

function saturationVaporPressure(tempC: number): number {
  return 0.6108 * Math.exp((17.27 * tempC) / (tempC + 237.3));
}

/**
 * Computes extraterrestrial radiation Ra (MJ m^-2 day^-1) using FAO-56 Eq. 21.
 */
function computeExtraterrestrialRadiation(latDeg: number, dayOfYear: number): number {
  const latRad = (Math.PI / 180) * latDeg;
  const dr = 1 + 0.033 * Math.cos(((2 * Math.PI) / 365) * dayOfYear);
  const declination = 0.409 * Math.sin(((2 * Math.PI) / 365) * dayOfYear - 1.39);
  const cosWs = Math.max(-1, Math.min(1, -Math.tan(latRad) * Math.tan(declination)));
  const ws = Math.acos(cosWs);
  const gsc = 0.082; // MJ m^-2 min^-1
  const ra =
    ((24 * 60) / Math.PI) *
    gsc *
    dr *
    (ws * Math.sin(latRad) * Math.sin(declination) +
      Math.cos(latRad) * Math.cos(declination) * Math.sin(ws));
  return Math.max(4, ra);
}

/**
 * Estimates effective rainfall entering the crop root zone (mm/day).
 */
export function calculateEffectiveRainfall(rainMm: number): number {
  if (!Number.isFinite(rainMm) || rainMm <= 0) return 0;
  if (rainMm <= 75) {
    return Number((rainMm * 0.8).toFixed(1));
  }
  return Number((60 + (rainMm - 75) * 0.5).toFixed(1));
}

export interface DailyEt0Inputs {
  date: string;
  lat: number;
  elevationM: number;
  tempMax: number;
  tempMin: number;
  relativeHumidity: number;
  windSpeedKmh: number;
  dewPointC?: number;
  precipitationProb?: number;
  weatherCode?: number;
}

/**
 * Computes daily reference evapotranspiration (ET0 in mm/day) using both:
 * 1) FAO-56 Penman-Monteith (combining temperature, humidity, wind, and solar radiation)
 * 2) Hargreaves-Samani (temperature range + extraterrestrial radiation)
 */
export function computeDailyEt0(input: DailyEt0Inputs): {
  penmanMonteithMm: number;
  hargreavesMm: number;
  solarRadiationMj: number;
} {
  const tempMax = Math.max(input.tempMax, input.tempMin + 0.5);
  const tempMin = input.tempMin;
  const tempMean = (tempMax + tempMin) / 2;
  const elev = Number.isFinite(input.elevationM) ? Math.max(0, input.elevationM) : 200;

  const dayOfYear = getDayOfYear(input.date);
  const ra = computeExtraterrestrialRadiation(input.lat, dayOfYear);
  const rso = (0.75 + 2e-5 * elev) * ra;

  const deltaT = Math.max(1, tempMax - tempMin);
  // Cloud damping from forecast precipitation probability & convective weather codes
  const precipProb = input.precipitationProb ?? 0;
  const isStormOrRain = input.weatherCode != null && input.weatherCode >= 51;
  const cloudFactor = isStormOrRain
    ? Math.max(0.45, 0.82 - (precipProb / 100) * 0.35)
    : Math.max(0.65, 1 - (precipProb / 100) * 0.25);

  const rsRaw = 0.16 * Math.sqrt(deltaT) * ra * cloudFactor;
  const rs = Math.min(rso, Math.max(0.25 * rso, rsRaw));

  // FAO-56 Hargreaves-Samani ET0
  const hargreavesMm = Math.max(
    0.4,
    0.0023 * (tempMean + 17.8) * Math.sqrt(deltaT) * (0.408 * ra)
  );

  // FAO-56 Penman-Monteith parameters
  const pressureKpa = 101.3 * Math.pow((293 - 0.0065 * elev) / 293, 5.26);
  const gamma = 0.000665 * pressureKpa;

  const es = (saturationVaporPressure(tempMax) + saturationVaporPressure(tempMin)) / 2;
  const rh = Math.max(10, Math.min(100, input.relativeHumidity));
  const eaFromDew = input.dewPointC != null ? saturationVaporPressure(input.dewPointC) : null;
  const ea = Math.min(es, eaFromDew != null ? eaFromDew : (rh / 100) * es);

  const delta =
    (4098 * saturationVaporPressure(tempMean)) / Math.pow(tempMean + 237.3, 2);

  // Net shortwave & longwave radiation (FAO-56 Eq. 38-40, albedo = 0.23)
  const rns = (1 - 0.23) * rs;
  const sigma = 4.903e-9;
  const tMaxK4 = Math.pow(tempMax + 273.16, 4);
  const tMinK4 = Math.pow(tempMin + 273.16, 4);
  const rnl =
    sigma *
    ((tMaxK4 + tMinK4) / 2) *
    (0.34 - 0.14 * Math.sqrt(Math.max(0.05, ea))) *
    (1.35 * (rs / rso) - 0.35);
  const rn = rns - rnl;

  // Convert 10 m wind speed (km/h) to 2 m wind speed (m/s)
  const u10Ms = Math.max(0, input.windSpeedKmh) / 3.6;
  const u2 = Math.max(0.5, u10Ms * 0.748);

  const numerator =
    0.408 * delta * rn + gamma * (900 / (tempMean + 273)) * u2 * Math.max(0, es - ea);
  const denominator = delta + gamma * (1 + 0.34 * u2);
  const penmanMonteithMm = Math.max(0.4, numerator / denominator);

  return {
    penmanMonteithMm: Number(penmanMonteithMm.toFixed(2)),
    hargreavesMm: Number(hargreavesMm.toFixed(2)),
    solarRadiationMj: Number(rs.toFixed(1)),
  };
}

export function getSoilWaterProfile(soilType: string, crop: CropKcProfile): SoilWaterProfile {
  const awcMmPerM = SOIL_AWC_MM_PER_M[soilType] ?? SOIL_AWC_MM_PER_M.medium;
  const tawMm = Number((awcMmPerM * crop.rootDepthM).toFixed(1));
  const rawMm = Number((tawMm * crop.depletionFraction).toFixed(1));
  return { awcMmPerM, tawMm, rawMm };
}

export function computeSoilWaterBalance(params: {
  weather: WeatherData;
  soilConfig: SoilConfig;
  lat: number;
  elevationM: number;
  cropId: string;
  stage: CropGrowthStage;
  method: Et0Method;
  language: 'en' | 'hi';
}): SoilWaterBalanceSummary {
  const { weather, soilConfig, lat, elevationM, cropId, stage, method, language } = params;
  const crop = CROP_KC_PROFILES.find(c => c.id === cropId) ?? CROP_KC_PROFILES[0];
  const kc = crop.kcByStage[stage];
  const soilProfile = getSoilWaterProfile(soilConfig.soilType, crop);
  const { tawMm, rawMm } = soilProfile;

  const moisturePct = Math.max(
    15,
    Math.min(100, weather.current?.soilMoisture ?? soilConfig.moisturePercentage ?? 60)
  );
  const initialStorageMm = Number(((moisturePct / 100) * tawMm).toFixed(1));

  const dailyList = (weather.daily || []).slice(0, 7);
  const baseRh = weather.current?.relativeHumidity ?? 60;
  const baseWind = weather.current?.windSpeed ?? 12;

  const days: DailyWaterBalancePoint[] = [];
  let runningStorage = initialStorageMm;
  let daysUntilStress: number | null = null;

  for (let i = 0; i < dailyList.length; i++) {
    const d = dailyList[i];
    const tempMax = d.tempMax;
    const tempMin = d.tempMin;
    const tempMean = Number(((tempMax + tempMin) / 2).toFixed(1));

    // Estimate daily RH when only dew point or current RH is available
    let estRh = baseRh;
    if (d.dewPoint != null) {
      const esMean = saturationVaporPressure(tempMean);
      const eaMean = saturationVaporPressure(d.dewPoint);
      estRh = Math.round(Math.max(15, Math.min(98, (eaMean / esMean) * 100)));
    } else if (d.precipitationProbability >= 60) {
      estRh = Math.min(92, Math.max(baseRh, 75));
    }

    const windSpeedKmh = d.windSpeedMax ?? baseWind;
    const rainMm = Number((d.precipitationSum ?? 0).toFixed(1));
    const effectiveRainMm = calculateEffectiveRainfall(rainMm);

    const et0Calc = computeDailyEt0({
      date: d.date,
      lat,
      elevationM,
      tempMax,
      tempMin,
      relativeHumidity: estRh,
      windSpeedKmh,
      dewPointC: d.dewPoint,
      precipitationProb: d.precipitationProbability,
      weatherCode: d.weatherCode,
    });

    // For Today (day 0) under Penman-Monteith, blend with Open-Meteo FAO-56 current ET0 if sensible
    let penmanMm = et0Calc.penmanMonteithMm;
    if (i === 0 && weather.current?.evapotranspiration > 0.3 && weather.current.evapotranspiration < 14) {
      penmanMm = Number(((penmanMm * 0.5 + weather.current.evapotranspiration * 0.5)).toFixed(2));
    }

    const et0Mm = method === 'penman-monteith' ? penmanMm : et0Calc.hargreavesMm;
    const etcMm = Number((et0Mm * kc).toFixed(1));
    const dailyNetBalanceMm = Number((effectiveRainMm - etcMm).toFixed(1));

    const storageStartMm = Number(runningStorage.toFixed(1));
    const updatedStorage = Math.max(0, Math.min(tawMm, storageStartMm + effectiveRainMm - etcMm));
    const storageEndMm = Number(updatedStorage.toFixed(1));
    const depletionMm = Number(Math.max(0, tawMm - storageEndMm).toFixed(1));
    const irrigationDeficitMm = Number(Math.max(0, depletionMm - rawMm).toFixed(1));
    const storagePct = Math.round((storageEndMm / tawMm) * 100);

    if (daysUntilStress === null && depletionMm >= rawMm) {
      daysUntilStress = i;
    }

    const label =
      i === 0
        ? language === 'hi'
          ? 'आज'
          : 'Today'
        : language === 'hi'
          ? d.dayNameHi
          : d.dayNameEn;

    days.push({
      date: d.date,
      label,
      tempMax,
      tempMin,
      tempMean,
      relativeHumidity: estRh,
      windSpeedKmh,
      solarRadiationMj: et0Calc.solarRadiationMj,
      rainMm,
      effectiveRainMm,
      et0PenmanMm: Number(penmanMm.toFixed(1)),
      et0HargreavesMm: Number(et0Calc.hargreavesMm.toFixed(1)),
      et0Mm: Number(et0Mm.toFixed(1)),
      etcMm,
      dailyNetBalanceMm,
      storageStartMm,
      storageEndMm,
      depletionMm,
      irrigationDeficitMm,
      storagePct,
    });

    runningStorage = updatedStorage;
  }

  const today = days[0];
  const lastDay = days[days.length - 1];

  const total7dEtcMm = Number(days.reduce((sum, d) => sum + d.etcMm, 0).toFixed(1));
  const total7dRainMm = Number(days.reduce((sum, d) => sum + d.rainMm, 0).toFixed(1));
  const total7dEffectiveRainMm = Number(days.reduce((sum, d) => sum + d.effectiveRainMm, 0).toFixed(1));
  const net7dBalanceMm = Number((total7dEffectiveRainMm - total7dEtcMm).toFixed(1));

  const currentStorageMm = today?.storageEndMm ?? initialStorageMm;
  const projectedEndStorageMm = lastDay?.storageEndMm ?? initialStorageMm;
  const currentDepletionMm = Number(Math.max(0, tawMm - currentStorageMm).toFixed(1));
  const projected7dDepletionMm = Number(Math.max(0, tawMm - projectedEndStorageMm).toFixed(1));

  // Exact irrigation deficit in mm:
  // If root-zone depletion exceeds Readily Available Water (RAW), irrigation required to restore Field Capacity = projected depletion.
  // Otherwise, if 7-day net crop demand exceeds effective rainfall, show the net moisture deficit or 0 if surplus.
  const exactIrrigationDeficitMm =
    projected7dDepletionMm > rawMm
      ? projected7dDepletionMm
      : Math.max(0, Number((total7dEtcMm - total7dEffectiveRainMm).toFixed(1)));

  let status: SoilWaterBalanceSummary['status'] = 'optimal';
  if (projected7dDepletionMm >= rawMm * 1.15) {
    status = 'deficit-critical';
  } else if (projected7dDepletionMm >= rawMm * 0.85 || exactIrrigationDeficitMm >= 18) {
    status = 'irrigate-soon';
  } else if (net7dBalanceMm > 5) {
    status = 'surplus';
  }

  return {
    method,
    crop,
    stage,
    kc,
    tawMm,
    rawMm,
    initialStorageMm,
    currentStorageMm,
    projectedEndStorageMm,
    todayEt0Mm: today?.et0Mm ?? Number((weather.current?.evapotranspiration ?? 4.1).toFixed(1)),
    todayEt0PenmanMm: today?.et0PenmanMm ?? Number((weather.current?.evapotranspiration ?? 4.1).toFixed(1)),
    todayEt0HargreavesMm: today?.et0HargreavesMm ?? 3.8,
    todayEtcMm: today?.etcMm ?? 4.2,
    todayRainMm: today?.rainMm ?? 0,
    todayEffectiveRainMm: today?.effectiveRainMm ?? 0,
    total7dEtcMm,
    total7dRainMm,
    total7dEffectiveRainMm,
    net7dBalanceMm,
    currentDepletionMm,
    projected7dDepletionMm,
    exactIrrigationDeficitMm,
    daysUntilStress,
    status,
    days,
  };
}
