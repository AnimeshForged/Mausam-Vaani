import { WeatherDaily, WeatherData } from '@/types';
import {
  CROP_RISK_PROFILES,
  CropRiskProfile,
  CropStageThreshold,
  FALLBACK_DAY_NAMES_EN,
  FALLBACK_DAY_NAMES_HI,
  RISK_RANK,
  RiskTier,
  STRESS_SCENARIO_CURVES,
  StressScenarioPreset,
} from './cropStageRiskData';

export { CROP_RISK_PROFILES };
export type {
  CropRiskProfile,
  CropStageThreshold,
  FrostThresholdRule,
  HailThresholdRule,
  HazardType,
  HeatwaveThresholdRule,
  RiskTier,
  StressScenarioPreset,
} from './cropStageRiskData';

export interface HazardAssessment {
  hazard: 'frost' | 'hail' | 'heatwave';
  tier: RiskTier;
  observedValueLabel: string;
  thresholdLabelEn: string;
  thresholdLabelHi: string;
  triggeredRuleEn: string;
  triggeredRuleHi: string;
  damageMechanismEn: string;
  damageMechanismHi: string;
  actionProtocolEn: string;
  actionProtocolHi: string;
  isSeasonalPeakWindow: boolean;
}

export interface DailyCropRiskCell {
  date: string;
  dayLabelEn: string;
  dayLabelHi: string;
  tempMin: number;
  tempMax: number;
  radiativeCanopyMinC: number;
  windSpeedMax: number;
  precipProb: number;
  weatherCode: number;
  frost: HazardAssessment;
  hail: HazardAssessment;
  heatwave: HazardAssessment;
  overallTier: RiskTier;
  activeHazardCount: number;
}

export interface CrossStageComparisonRow {
  stage: CropStageThreshold;
  frostTier: RiskTier;
  hailTier: RiskTier;
  heatTier: RiskTier;
  worstTier: RiskTier;
}

export interface CropStageRiskMatrixReport {
  crop: CropRiskProfile;
  stage: CropStageThreshold;
  evaluationMonth: number;
  scenario: StressScenarioPreset;
  days: DailyCropRiskCell[];
  peakFrost: HazardAssessment;
  peakHail: HazardAssessment;
  peakHeatwave: HazardAssessment;
  overallPeakTier: RiskTier;
  crossStageComparison: CrossStageComparisonRow[];
}

export function maxRiskTier(a: RiskTier, b: RiskTier): RiskTier {
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b;
}

/**
 * Computes effective radiative canopy temperature at dawn.
 * On clear calm nights (WMO <= 1, wind <= 12 km/h), crop canopy cools ~1.8°C below 2m screen air temperature.
 */
export function estimateRadiativeCanopyMin(
  tempMin2m: number,
  weatherCode: number,
  windSpeedKmh: number
): number {
  const isClearNight = weatherCode <= 1;
  const isCalm = windSpeedKmh <= 12;
  const coolingOffset = isClearNight && isCalm ? 1.8 : isClearNight ? 0.8 : 0;
  return Number((tempMin2m - coolingOffset).toFixed(1));
}

function evaluateSingleDayHazards(
  day: WeatherDaily,
  stage: CropStageThreshold,
  evaluationMonth: number
): Omit<DailyCropRiskCell, 'date' | 'dayLabelEn' | 'dayLabelHi'> {
  const windSpeedMax = day.windSpeedMax ?? 16;
  const precipProb = day.precipitationProbability ?? 0;
  const weatherCode = day.weatherCode ?? 2;
  const radiativeCanopyMinC = estimateRadiativeCanopyMin(day.tempMin, weatherCode, windSpeedMax);
  const isSeasonalPeakWindow = stage.criticalMonths.includes(evaluationMonth);

  // 1. Frost / Cold Wave Assessment (uses worst of 2m air min and radiative canopy min)
  const effectiveFrostC = Math.min(day.tempMin, radiativeCanopyMinC);
  let frostTier: RiskTier = 'safe';
  let frostRuleEn = `Tmin ${day.tempMin}°C (Canopy ~${radiativeCanopyMinC}°C) stays safely above ${stage.frost.watchBelowC}°C watch threshold.`;
  let frostRuleHi = `न्यूनतम ताप ${day.tempMin}°C (पत्ती स्तर ~${radiativeCanopyMinC}°C) सुरक्षित सीमा (${stage.frost.watchBelowC}°C से ऊपर) में है।`;

  if (effectiveFrostC <= stage.frost.criticalBelowC) {
    frostTier = 'critical';
    frostRuleEn = `CRITICAL FROST: Canopy/2m min ${effectiveFrostC}°C ≤ ${stage.frost.criticalBelowC}°C damage threshold!`;
    frostRuleHi = `गंभीर पाला खतरा: तापमान ${effectiveFrostC}°C जो नुकसान सीमा (≤${stage.frost.criticalBelowC}°C) से नीचे है!`;
  } else if (effectiveFrostC <= stage.frost.watchBelowC) {
    frostTier = effectiveFrostC <= stage.frost.criticalBelowC + 1.2 ? 'high' : 'watch';
    frostRuleEn = `${frostTier === 'high' ? 'HIGH COLD' : 'FROST WATCH'}: Effective min ${effectiveFrostC}°C ≤ ${stage.frost.watchBelowC}°C watch threshold.`;
    frostRuleHi = `${frostTier === 'high' ? 'उच्च शीत जोखिम' : 'पाला सतर्कता'}: तापमान ${effectiveFrostC}°C, सतर्क सीमा ≤${stage.frost.watchBelowC}°C के भीतर।`;
  }

  const frost: HazardAssessment = {
    hazard: 'frost',
    tier: frostTier,
    observedValueLabel: `${effectiveFrostC}°C`,
    thresholdLabelEn: `Watch ≤${stage.frost.watchBelowC}°C • Critical ≤${stage.frost.criticalBelowC}°C`,
    thresholdLabelHi: `सतर्क ≤${stage.frost.watchBelowC}°C • गंभीर ≤${stage.frost.criticalBelowC}°C`,
    triggeredRuleEn: frostRuleEn,
    triggeredRuleHi: frostRuleHi,
    damageMechanismEn: stage.frost.damageNoteEn,
    damageMechanismHi: stage.frost.damageNoteHi,
    actionProtocolEn: stage.frost.actionEn,
    actionProtocolHi: stage.frost.actionHi,
    isSeasonalPeakWindow,
  };

  // 2. Hail & Convective Squall Assessment
  const isDirectHailCode = weatherCode === 96 || weatherCode === 99;
  const isThunderSquallCode = weatherCode === 95 || weatherCode === 82;
  const isConvectiveProxy = precipProb >= 60 && windSpeedMax >= stage.hail.watchWindKmh;

  let hailTier: RiskTier = 'safe';
  let hailRuleEn = `No hail signal (${windSpeedMax} km/h wind, ${precipProb}% precip) — below ${stage.hail.watchWindKmh} km/h squall threshold.`;
  let hailRuleHi = `ओलावृष्टि संकेत नहीं (हवा ${windSpeedMax} किमी/घं, वर्षा ${precipProb}%) — सुरक्षित।`;

  if (weatherCode === 99 || (isDirectHailCode && stage.hail.sensitivity === 'extreme') || (isDirectHailCode && windSpeedMax >= stage.hail.criticalWindKmh)) {
    hailTier = 'critical';
    hailRuleEn = `CRITICAL HAILSTORM: WMO Code ${weatherCode} + ${windSpeedMax} km/h gusts (${stage.hail.sensitivity.toUpperCase()} stage sensitivity)!`;
    hailRuleHi = `अति-गंभीर ओलावृष्टि: मौसम कोड ${weatherCode} व ${windSpeedMax} किमी/घं हवा (अत्यधिक संवेदनशील चरण)!`;
  } else if (isDirectHailCode || (isThunderSquallCode && windSpeedMax >= stage.hail.criticalWindKmh) || windSpeedMax >= stage.hail.criticalWindKmh) {
    hailTier = stage.hail.sensitivity === 'low' ? 'watch' : 'critical';
    hailRuleEn = `${hailTier === 'critical' ? 'CRITICAL SQUALL / HAIL' : 'CONVECTIVE WATCH'}: ${isDirectHailCode ? 'Hail Code 96' : `Wind ${windSpeedMax} km/h ≥ ${stage.hail.criticalWindKmh} km/h`} threshold.`;
    hailRuleHi = `${hailTier === 'critical' ? 'गंभीर आंधी/ओला खतरा' : 'तूफान सतर्कता'}: ${isDirectHailCode ? 'ओला कोड 96' : `हवा ${windSpeedMax} किमी/घं ≥ ${stage.hail.criticalWindKmh} किमी/घं`} सीमा पार।`;
  } else if (isThunderSquallCode || isConvectiveProxy || windSpeedMax >= stage.hail.watchWindKmh) {
    hailTier = stage.hail.sensitivity === 'extreme' ? 'high' : 'watch';
    hailRuleEn = `${hailTier === 'high' ? 'HIGH LODGING / HAIL RISK' : 'CONVECTIVE WATCH'}: ${isThunderSquallCode ? 'Thunderstorm risk' : `Gusts ${windSpeedMax} km/h`} (Watch ≥${stage.hail.watchWindKmh} km/h).`;
    hailRuleHi = `${hailTier === 'high' ? 'उच्च लॉजिंग/ओला जोखिम' : 'गरज-चमक सतर्कता'}: हवा ${windSpeedMax} किमी/घं (सीमा ≥${stage.hail.watchWindKmh} किमी/घं)।`;
  }

  const hail: HazardAssessment = {
    hazard: 'hail',
    tier: hailTier,
    observedValueLabel: isDirectHailCode ? `Code ${weatherCode} • ${windSpeedMax} km/h` : `${windSpeedMax} km/h`,
    thresholdLabelEn: `Watch ≥${stage.hail.watchWindKmh} km/h or Storm • Critical ≥${stage.hail.criticalWindKmh} km/h / Code 96-99`,
    thresholdLabelHi: `सतर्क ≥${stage.hail.watchWindKmh} किमी/घं • गंभीर ≥${stage.hail.criticalWindKmh} किमी/घं / ओला कोड 96-99`,
    triggeredRuleEn: hailRuleEn,
    triggeredRuleHi: hailRuleHi,
    damageMechanismEn: stage.hail.damageNoteEn,
    damageMechanismHi: stage.hail.damageNoteHi,
    actionProtocolEn: stage.hail.actionEn,
    actionProtocolHi: stage.hail.actionHi,
    isSeasonalPeakWindow,
  };

  // 3. Heatwave & Terminal Heat Assessment
  let heatTier: RiskTier = 'safe';
  let heatRuleEn = `Tmax ${day.tempMax}°C remains below ${stage.heatwave.watchAboveC}°C heat-stress watch.`;
  let heatRuleHi = `अधिकतम ताप ${day.tempMax}°C सतर्क सीमा (${stage.heatwave.watchAboveC}°C) से कम है।`;

  if (day.tempMax > stage.heatwave.criticalAboveC) {
    heatTier = 'critical';
    heatRuleEn = `CRITICAL HEAT THRESHOLD: Tmax ${day.tempMax}°C > ${stage.heatwave.criticalAboveC}°C critical damage limit!`;
    heatRuleHi = `गंभीर ताप सीमा पार: अधिकतम ताप ${day.tempMax}°C > ${stage.heatwave.criticalAboveC}°C नुकसान सीमा!`;
  } else if (day.tempMax >= stage.heatwave.watchAboveC) {
    heatTier = day.tempMax >= stage.heatwave.criticalAboveC - 1.0 ? 'high' : 'watch';
    heatRuleEn = `${heatTier === 'high' ? 'HIGH HEAT STRESS' : 'HEAT WATCH'}: Tmax ${day.tempMax}°C ≥ ${stage.heatwave.watchAboveC}°C watch threshold.`;
    heatRuleHi = `${heatTier === 'high' ? 'उच्च ताप तनाव' : 'गर्मी सतर्कता'}: अधिकतम ताप ${day.tempMax}°C ≥ ${stage.heatwave.watchAboveC}°C सीमा पर।`;
  }

  const heatwave: HazardAssessment = {
    hazard: 'heatwave',
    tier: heatTier,
    observedValueLabel: `${day.tempMax}°C`,
    thresholdLabelEn: `Watch ≥${stage.heatwave.watchAboveC}°C • Critical >${stage.heatwave.criticalAboveC}°C`,
    thresholdLabelHi: `सतर्क ≥${stage.heatwave.watchAboveC}°C • गंभीर >${stage.heatwave.criticalAboveC}°C`,
    triggeredRuleEn: heatRuleEn,
    triggeredRuleHi: heatRuleHi,
    damageMechanismEn:
      isSeasonalPeakWindow && stage.heatwave.seasonalNoteEn
        ? stage.heatwave.seasonalNoteEn
        : stage.heatwave.damageNoteEn,
    damageMechanismHi:
      isSeasonalPeakWindow && stage.heatwave.seasonalNoteHi
        ? stage.heatwave.seasonalNoteHi
        : stage.heatwave.damageNoteHi,
    actionProtocolEn: stage.heatwave.actionEn,
    actionProtocolHi: stage.heatwave.actionHi,
    isSeasonalPeakWindow,
  };

  const overallTier = maxRiskTier(frostTier, maxRiskTier(hailTier, heatTier));
  const activeHazardCount = [frostTier, hailTier, heatTier].filter(t => t !== 'safe').length;

  return {
    tempMin: day.tempMin,
    tempMax: day.tempMax,
    radiativeCanopyMinC,
    windSpeedMax,
    precipProb,
    weatherCode,
    frost,
    hail,
    heatwave,
    overallTier,
    activeHazardCount,
  };
}

function buildScenarioAdjustedDaily(
  baseDaily: WeatherDaily[],
  scenario: StressScenarioPreset
): WeatherDaily[] {
  if (scenario === 'live') return baseDaily;

  return baseDaily.map((d, idx) => {
    if (scenario === 'march-heat') {
      const { heatCurve, minCurve } = STRESS_SCENARIO_CURVES['march-heat'];
      return {
        ...d,
        tempMax: heatCurve[idx] ?? 35,
        tempMin: minCurve[idx] ?? 18,
        weatherCode: idx >= 1 && idx <= 4 ? 0 : 1,
        precipitationProbability: 5,
        windSpeedMax: idx >= 1 && idx <= 3 ? 24 : 15,
      };
    }

    if (scenario === 'jan-frost') {
      const { minCurve, maxCurve } = STRESS_SCENARIO_CURVES['jan-frost'];
      return {
        ...d,
        tempMin: minCurve[idx] ?? 2,
        tempMax: maxCurve[idx] ?? 17,
        weatherCode: 0,
        precipitationProbability: 5,
        windSpeedMax: idx >= 1 && idx <= 3 ? 6 : 11,
      };
    }

    const { codes, winds, probs } = STRESS_SCENARIO_CURVES['hail-squall'];
    return {
      ...d,
      weatherCode: codes[idx] ?? 2,
      windSpeedMax: winds[idx] ?? 20,
      precipitationProbability: probs[idx] ?? 20,
    };
  });
}

function buildFallbackDays(): WeatherDaily[] {
  const now = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(now.getTime() + i * 86400 * 1000);
    return {
      date: dt.toISOString().split('T')[0],
      dayNameEn: i === 0 ? 'Today' : FALLBACK_DAY_NAMES_EN[dt.getDay()],
      dayNameHi: i === 0 ? 'आज' : FALLBACK_DAY_NAMES_HI[dt.getDay()],
      tempMax: 31,
      tempMin: 16,
      precipitationProbability: 15,
      weatherCode: 1,
      conditionEn: 'Mainly Clear',
      conditionHi: 'मुख्यतः साफ़',
      icon: 'wb_sunny',
      windSpeedMax: 14,
    };
  });
}

function pickPeakHazard(assessments: HazardAssessment[]): HazardAssessment {
  return assessments.reduce((best, curr) => {
    if (RISK_RANK[curr.tier] > RISK_RANK[best.tier]) return curr;
    return best;
  }, assessments[0]);
}

export function evaluateCropStageRiskMatrix(params: {
  weather: WeatherData;
  cropId: string;
  stageId?: string;
  scenario?: StressScenarioPreset;
  overrideMonth?: number | null;
}): CropStageRiskMatrixReport {
  const crop = CROP_RISK_PROFILES.find(c => c.id === params.cropId) || CROP_RISK_PROFILES[0];
  const stage =
    crop.stages.find(s => s.id === params.stageId) ||
    crop.stages.find(s => s.id === crop.defaultStageId) ||
    crop.stages[0];

  const scenario: StressScenarioPreset = params.scenario || 'live';
  const rawDaily =
    params.weather?.daily && params.weather.daily.length > 0
      ? params.weather.daily.slice(0, 7)
      : buildFallbackDays();

  const defaultMonthFromScenario =
    scenario === 'march-heat'
      ? 3
      : scenario === 'jan-frost'
      ? 1
      : rawDaily[0]?.date
      ? new Date(rawDaily[0].date).getMonth() + 1
      : new Date().getMonth() + 1;

  const evaluationMonth =
    params.overrideMonth && params.overrideMonth >= 1 && params.overrideMonth <= 12
      ? params.overrideMonth
      : defaultMonthFromScenario;

  const adjustedDaily = buildScenarioAdjustedDaily(rawDaily, scenario);

  const days: DailyCropRiskCell[] = adjustedDaily.map(d => {
    const evalDay = evaluateSingleDayHazards(d, stage, evaluationMonth);
    return {
      date: d.date,
      dayLabelEn: d.dayNameEn,
      dayLabelHi: d.dayNameHi,
      ...evalDay,
    };
  });

  const peakFrost = pickPeakHazard(days.map(d => d.frost));
  const peakHail = pickPeakHazard(days.map(d => d.hail));
  const peakHeatwave = pickPeakHazard(days.map(d => d.heatwave));
  const overallPeakTier = maxRiskTier(
    peakFrost.tier,
    maxRiskTier(peakHail.tier, peakHeatwave.tier)
  );

  const crossStageComparison: CrossStageComparisonRow[] = crop.stages.map(st => {
    const stageEvals = adjustedDaily.map(d => evaluateSingleDayHazards(d, st, evaluationMonth));
    const frostTier = stageEvals.reduce<RiskTier>((acc, e) => maxRiskTier(acc, e.frost.tier), 'safe');
    const hailTier = stageEvals.reduce<RiskTier>((acc, e) => maxRiskTier(acc, e.hail.tier), 'safe');
    const heatTier = stageEvals.reduce<RiskTier>((acc, e) => maxRiskTier(acc, e.heatwave.tier), 'safe');
    return {
      stage: st,
      frostTier,
      hailTier,
      heatTier,
      worstTier: maxRiskTier(frostTier, maxRiskTier(hailTier, heatTier)),
    };
  });

  return {
    crop,
    stage,
    evaluationMonth,
    scenario,
    days,
    peakFrost,
    peakHail,
    peakHeatwave,
    overallPeakTier,
    crossStageComparison,
  };
}
