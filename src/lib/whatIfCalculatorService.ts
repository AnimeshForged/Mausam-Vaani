import { SoilConfig, WeatherData } from '@/types';

export type IrrigationMethodId = 'flood' | 'furrow' | 'sprinkler' | 'drip';

export interface IrrigationMethodProfile {
  id: IrrigationMethodId;
  nameEn: string;
  nameHi: string;
  /** Fraction of pumped water reaching root zone (0..1) */
  applicationEfficiency: number;
  /** Yield improvement factor relative to surface flood irrigation */
  yieldMultiplier: number;
  /** Labor & weeding savings in INR per acre per season */
  seasonalLaborSavingInrPerAcre: number;
  /** Annualized drip/sprinkler hardware upkeep (after govt PMKSY subsidy) in INR/acre/season */
  annualizedSystemCostInrPerAcre: number;
}

export interface WhatIfCropProfile {
  id: string;
  nameEn: string;
  nameHi: string;
  /** Net crop evapotranspiration / irrigation water requirement across season (mm) */
  seasonalNetWaterMm: number;
  /** Expected baseline yield under flood irrigation (quintals / acre) */
  baseYieldQPerAcre: number;
  /** Indicative MSP / Mandi price (INR / quintal) */
  priceInrPerQ: number;
  /** Seed + fertilizer + operation cost excluding irrigation pumping (INR / acre) */
  baseInputCostInrPerAcre: number;
  /** FAO Ky yield response factor to water deficit */
  kyFactor: number;
}

export interface TodayIrrigationSimulationInput {
  cropId: string;
  methodId: IrrigationMethodId;
  irrigationDepthMm: number;
  areaAcres: number;
  waterSource: SoilConfig['waterSource'];
  soilType: string;
  weather?: WeatherData;
}

export interface TodayIrrigationSimulationResult {
  crop: WhatIfCropProfile;
  method: IrrigationMethodProfile;
  netRootZoneAddedMm: number;
  grossAppliedMm: number;
  grossWaterLiters: number;
  grossWaterCubicM: number;
  pumpingCostInr: number;
  projected7dEtcMm: number;
  projected7dRainMm: number;
  leachingLossMm: number;
  yieldProtectedPct: number;
  estimatedRevenueProtectedInr: number;
  recommendationEn: string;
  recommendationHi: string;
}

export interface SwitchComparisonInput {
  fromCropId: string;
  toCropId: string;
  fromMethodId: IrrigationMethodId;
  toMethodId: IrrigationMethodId;
  areaAcres: number;
  waterSource: SoilConfig['waterSource'];
  effectiveSeasonRainMm?: number;
}

export interface ScenarioOutcome {
  crop: WhatIfCropProfile;
  method: IrrigationMethodProfile;
  netIrrigationMm: number;
  grossPumpedMm: number;
  grossWaterLakhLiters: number;
  pumpingCostInr: number;
  totalCultivationCostInr: number;
  estimatedYieldQ: number;
  grossRevenueInr: number;
  netProfitInr: number;
}

export interface SwitchComparisonResult {
  baseline: ScenarioOutcome;
  alternative: ScenarioOutcome;
  waterSavedMm: number;
  waterSavedLakhLiters: number;
  waterSavedPct: number;
  pumpingCostSavedInr: number;
  netBenefitDeltaInr: number;
  totalMoneySavedOrGainedInr: number;
  yieldDeltaQ: number;
  summaryEn: string;
  summaryHi: string;
}

export const IRRIGATION_METHODS: IrrigationMethodProfile[] = [
  {
    id: 'flood',
    nameEn: 'Flood / Basin',
    nameHi: 'खुली क्यारी (फ्लड)',
    applicationEfficiency: 0.48,
    yieldMultiplier: 1.0,
    seasonalLaborSavingInrPerAcre: 0,
    annualizedSystemCostInrPerAcre: 0,
  },
  {
    id: 'furrow',
    nameEn: 'Ridge & Furrow',
    nameHi: 'मेड़-नाली सिंचाई',
    applicationEfficiency: 0.62,
    yieldMultiplier: 1.06,
    seasonalLaborSavingInrPerAcre: 500,
    annualizedSystemCostInrPerAcre: 400,
  },
  {
    id: 'sprinkler',
    nameEn: 'Sprinkler',
    nameHi: 'फव्वारा (स्प्रिंकलर)',
    applicationEfficiency: 0.78,
    yieldMultiplier: 1.12,
    seasonalLaborSavingInrPerAcre: 1400,
    annualizedSystemCostInrPerAcre: 1800,
  },
  {
    id: 'drip',
    nameEn: 'Drip / Micro-Irrigation',
    nameHi: 'टपक (ड्रिप) सिंचाई',
    applicationEfficiency: 0.92,
    yieldMultiplier: 1.2,
    seasonalLaborSavingInrPerAcre: 2400,
    annualizedSystemCostInrPerAcre: 3200,
  },
];

export const WHAT_IF_CROPS: WhatIfCropProfile[] = [
  {
    id: 'rice',
    nameEn: 'Paddy / Rice',
    nameHi: 'धान (चावल)',
    seasonalNetWaterMm: 1150,
    baseYieldQPerAcre: 22,
    priceInrPerQ: 2300,
    baseInputCostInrPerAcre: 18500,
    kyFactor: 1.15,
  },
  {
    id: 'maize',
    nameEn: 'Maize (Corn)',
    nameHi: 'मक्का',
    seasonalNetWaterMm: 480,
    baseYieldQPerAcre: 24,
    priceInrPerQ: 2225,
    baseInputCostInrPerAcre: 14500,
    kyFactor: 1.1,
  },
  {
    id: 'wheat',
    nameEn: 'Wheat',
    nameHi: 'गेहूं',
    seasonalNetWaterMm: 420,
    baseYieldQPerAcre: 21,
    priceInrPerQ: 2425,
    baseInputCostInrPerAcre: 15000,
    kyFactor: 1.05,
  },
  {
    id: 'soybean',
    nameEn: 'Soybean',
    nameHi: 'सोयाबीन',
    seasonalNetWaterMm: 430,
    baseYieldQPerAcre: 9.5,
    priceInrPerQ: 4892,
    baseInputCostInrPerAcre: 13200,
    kyFactor: 0.95,
  },
  {
    id: 'cotton',
    nameEn: 'Cotton',
    nameHi: 'कपास',
    seasonalNetWaterMm: 720,
    baseYieldQPerAcre: 10,
    priceInrPerQ: 7121,
    baseInputCostInrPerAcre: 24000,
    kyFactor: 0.9,
  },
  {
    id: 'chickpea',
    nameEn: 'Chickpea (Gram)',
    nameHi: 'चना',
    seasonalNetWaterMm: 260,
    baseYieldQPerAcre: 8.5,
    priceInrPerQ: 5650,
    baseInputCostInrPerAcre: 12000,
    kyFactor: 0.85,
  },
  {
    id: 'mustard',
    nameEn: 'Mustard',
    nameHi: 'सरसों',
    seasonalNetWaterMm: 250,
    baseYieldQPerAcre: 8.2,
    priceInrPerQ: 5950,
    baseInputCostInrPerAcre: 11200,
    kyFactor: 0.85,
  },
  {
    id: 'vegetables',
    nameEn: 'Vegetables (Tomato/Chilli)',
    nameHi: 'सब्जियां (टमाटर/मिर्च)',
    seasonalNetWaterMm: 540,
    baseYieldQPerAcre: 95,
    priceInrPerQ: 1150,
    baseInputCostInrPerAcre: 36000,
    kyFactor: 1.1,
  },
];

// 1 mm depth over 1 acre = 4,046.86 liters (~4.047 m³)
const LITERS_PER_MM_ACRE = 4046.86;

const PUMPING_COST_PER_M3_INR: Record<SoilConfig['waterSource'], number> = {
  tubewell: 2.35, // Diesel / submersible pumping cost (~₹2.35 per 1,000 L)
  canal: 0.55,    // Canal lift / distribution fee
  rainfed: 2.8,   // Tanker / hired diesel pump backup cost
};

const SOIL_MAX_SINGLE_DOSE_MM: Record<string, number> = {
  black: 65,
  medium: 50,
  sandy: 32,
  red: 28,
};

export function toAcres(area: number, unit: SoilConfig['landUnit']): number {
  const safeArea = Math.max(0.25, Number.isFinite(area) ? area : 1);
  return unit === 'bigha' ? safeArea * 0.62 : safeArea;
}

export function getCropProfile(id: string): WhatIfCropProfile {
  return WHAT_IF_CROPS.find(c => c.id === id) || WHAT_IF_CROPS[0];
}

export function getMethodProfile(id: IrrigationMethodId): IrrigationMethodProfile {
  return IRRIGATION_METHODS.find(m => m.id === id) || IRRIGATION_METHODS[0];
}

export function simulateTodayIrrigation(
  input: TodayIrrigationSimulationInput
): TodayIrrigationSimulationResult {
  const crop = getCropProfile(input.cropId);
  const method = getMethodProfile(input.methodId);
  const areaAcres = Math.max(0.25, input.areaAcres);
  const depthMm = Math.max(0, Math.min(120, input.irrigationDepthMm));

  // Estimate 7-day crop ET and rain from live WeatherData
  const daily = input.weather?.daily || [];
  const baseEt0 = input.weather?.current?.evapotranspiration ?? 4.2;
  const projected7dEtcMm = Number((Math.max(12, baseEt0 * 7 * 0.95)).toFixed(1));
  const projected7dRainMm = Number(
    daily
      .slice(0, 7)
      .reduce((sum, d) => sum + (d.precipitationSum ?? 0), 0)
      .toFixed(1)
  );

  const maxDose = SOIL_MAX_SINGLE_DOSE_MM[input.soilType] ?? 50;
  const totalAvailableMm = depthMm + projected7dRainMm * 0.75;
  const leachingLossMm = Number(Math.max(0, totalAvailableMm - maxDose).toFixed(1));
  const netRootZoneAddedMm = Number(Math.max(0, depthMm - leachingLossMm * 0.5).toFixed(1));

  const grossAppliedMm = Number((depthMm / method.applicationEfficiency).toFixed(1));
  const grossWaterLiters = Math.round(grossAppliedMm * LITERS_PER_MM_ACRE * areaAcres);
  const grossWaterCubicM = Number((grossWaterLiters / 1000).toFixed(1));

  const unitCost = PUMPING_COST_PER_M3_INR[input.waterSource] ?? 2.35;
  const pumpingCostInr = Math.round(grossWaterCubicM * unitCost);

  // Yield protection using FAO water-response sensitivity
  const etGapMm = Math.max(0, projected7dEtcMm - projected7dRainMm * 0.75);
  const gapCoveredRatio = etGapMm > 0 ? Math.min(1, netRootZoneAddedMm / etGapMm) : 0;
  // Each week of covered stress protects up to ~7-10% of seasonal yield
  const rawProtectedPct = etGapMm > 4 ? gapCoveredRatio * crop.kyFactor * 7.5 : 0;
  const yieldProtectedPct = Number(Math.min(10, rawProtectedPct).toFixed(1));
  const grossCropValueInr = crop.baseYieldQPerAcre * crop.priceInrPerQ * areaAcres;
  const estimatedRevenueProtectedInr = Math.round((yieldProtectedPct / 100) * grossCropValueInr);

  let recommendationEn = '';
  let recommendationHi = '';

  if (depthMm === 0) {
    recommendationEn = `0 mm applied: Relying on ${projected7dRainMm} mm forecast rain against ${projected7dEtcMm} mm 7-day crop demand.`;
    recommendationHi = `0 मिमी सिंचाई: अगले 7 दिनों की ${projected7dEtcMm} मिमी फसल मांग के लिए ${projected7dRainMm} मिमी संभावित वर्षा पर निर्भर।`;
  } else if (leachingLossMm >= 12) {
    recommendationEn = `Over-irrigation alert: ${leachingLossMm} mm exceeds ${input.soilType} soil holding limit (${maxDose} mm), risking fertilizer leaching. Split dose or reduce to ~${Math.max(15, Math.round(maxDose - projected7dRainMm * 0.6))} mm.`;
    recommendationHi = `अधिक सिंचाई चेतावनी: ${leachingLossMm} मिमी पानी जड़ों से नीचे बहकर खाद बहा सकता है। खुराक घटाकर ~${Math.max(15, Math.round(maxDose - projected7dRainMm * 0.6))} मिमी करें।`;
  } else if (projected7dRainMm >= 25 && depthMm > 20) {
    recommendationEn = `${projected7dRainMm} mm rain is forecast this week — skip or halve irrigation to save ~${Math.round(grossWaterLiters * 0.5).toLocaleString('en-IN')} L and ₹${Math.round(pumpingCostInr * 0.5).toLocaleString('en-IN')}.`;
    recommendationHi = `इस सप्ताह ${projected7dRainMm} मिमी बारिश संभावित है — सिंचाई आधी करें या टालें, इससे ~${Math.round(grossWaterLiters * 0.5).toLocaleString('en-IN')} लीटर पानी और ₹${Math.round(pumpingCostInr * 0.5).toLocaleString('en-IN')} बचेंगे।`;
  } else {
    recommendationEn = `Applying ${depthMm} mm via ${method.nameEn} covers ${Math.round(gapCoveredRatio * 100)}% of weekly ET demand, protecting ~₹${estimatedRevenueProtectedInr.toLocaleString('en-IN')} in yield value at ₹${pumpingCostInr.toLocaleString('en-IN')} pumping cost.`;
    recommendationHi = `${method.nameHi} से ${depthMm} मिमी सिंचाई साप्ताहिक जल मांग का ${Math.round(gapCoveredRatio * 100)}% पूरा करती है, जिससे ₹${pumpingCostInr.toLocaleString('en-IN')} पंपिंग खर्च पर ~₹${estimatedRevenueProtectedInr.toLocaleString('en-IN')} की उपज सुरक्षित होती है।`;
  }

  return {
    crop,
    method,
    netRootZoneAddedMm,
    grossAppliedMm,
    grossWaterLiters,
    grossWaterCubicM,
    pumpingCostInr,
    projected7dEtcMm,
    projected7dRainMm,
    leachingLossMm,
    yieldProtectedPct,
    estimatedRevenueProtectedInr,
    recommendationEn,
    recommendationHi,
  };
}

function evaluateSeasonScenario(
  crop: WhatIfCropProfile,
  method: IrrigationMethodProfile,
  areaAcres: number,
  waterSource: SoilConfig['waterSource'],
  effectiveSeasonRainMm: number
): ScenarioOutcome {
  // Effective seasonal rainfall offsets part of net crop water demand
  const rainCreditMm = Math.min(crop.seasonalNetWaterMm * 0.68, effectiveSeasonRainMm);
  const netIrrigationMm = Math.max(40, Math.round(crop.seasonalNetWaterMm - rainCreditMm));
  const grossPumpedMm = Math.round(netIrrigationMm / method.applicationEfficiency);
  const grossWaterLiters = grossPumpedMm * LITERS_PER_MM_ACRE * areaAcres;
  const grossWaterLakhLiters = Number((grossWaterLiters / 100000).toFixed(2));
  const cubicM = grossWaterLiters / 1000;

  const unitCost = PUMPING_COST_PER_M3_INR[waterSource] ?? 2.35;
  const pumpingCostInr = Math.round(cubicM * unitCost);

  const totalCultivationCostInr = Math.round(
    (crop.baseInputCostInrPerAcre +
      method.annualizedSystemCostInrPerAcre -
      method.seasonalLaborSavingInrPerAcre) *
      areaAcres +
      pumpingCostInr
  );

  // Paddy retains flooded cultural practice; drip/sprinkler lift applies strongly to row/horticulture/rabi crops
  const effectiveMultiplier =
    crop.id === 'rice' && method.id === 'flood' ? 1.0 : method.yieldMultiplier;
  const estimatedYieldQ = Number((crop.baseYieldQPerAcre * effectiveMultiplier * areaAcres).toFixed(1));
  const grossRevenueInr = Math.round(estimatedYieldQ * crop.priceInrPerQ);
  const netProfitInr = grossRevenueInr - totalCultivationCostInr;

  return {
    crop,
    method,
    netIrrigationMm,
    grossPumpedMm,
    grossWaterLakhLiters,
    pumpingCostInr,
    totalCultivationCostInr,
    estimatedYieldQ,
    grossRevenueInr,
    netProfitInr,
  };
}

export function compareWhatIfSwitch(input: SwitchComparisonInput): SwitchComparisonResult {
  const fromCrop = getCropProfile(input.fromCropId);
  const toCrop = getCropProfile(input.toCropId);
  const fromMethod = getMethodProfile(input.fromMethodId);
  const toMethod = getMethodProfile(input.toMethodId);
  const areaAcres = Math.max(0.25, input.areaAcres);
  const effectiveSeasonRainMm = input.effectiveSeasonRainMm ?? 220;

  const baseline = evaluateSeasonScenario(
    fromCrop,
    fromMethod,
    areaAcres,
    input.waterSource,
    effectiveSeasonRainMm
  );
  const alternative = evaluateSeasonScenario(
    toCrop,
    toMethod,
    areaAcres,
    input.waterSource,
    effectiveSeasonRainMm
  );

  const waterSavedMm = baseline.grossPumpedMm - alternative.grossPumpedMm;
  const waterSavedLakhLiters = Number(
    (baseline.grossWaterLakhLiters - alternative.grossWaterLakhLiters).toFixed(2)
  );
  const waterSavedPct =
    baseline.grossPumpedMm > 0
      ? Number(((waterSavedMm / baseline.grossPumpedMm) * 100).toFixed(1))
      : 0;

  const pumpingCostSavedInr = baseline.pumpingCostInr - alternative.pumpingCostInr;
  const netBenefitDeltaInr = alternative.netProfitInr - baseline.netProfitInr;
  const totalMoneySavedOrGainedInr = netBenefitDeltaInr;
  const yieldDeltaQ = Number((alternative.estimatedYieldQ - baseline.estimatedYieldQ).toFixed(1));

  const switchLabelEn =
    fromCrop.id === toCrop.id
      ? `Switching ${fromCrop.nameEn} from ${fromMethod.nameEn} to ${toMethod.nameEn}`
      : `Switching ${fromCrop.nameEn} (${fromMethod.nameEn}) to ${toCrop.nameEn} (${toMethod.nameEn})`;

  const switchLabelHi =
    fromCrop.id === toCrop.id
      ? `${fromCrop.nameHi} में ${fromMethod.nameHi} से ${toMethod.nameHi} अपनाने पर`
      : `${fromCrop.nameHi} (${fromMethod.nameHi}) से ${toCrop.nameHi} (${toMethod.nameHi}) में बदलने पर`;

  const summaryEn =
    waterSavedLakhLiters >= 0
      ? `${switchLabelEn} on ${areaAcres.toFixed(1)} acre(s) saves ${waterSavedLakhLiters} Lakh L (${waterSavedPct}%) water, cuts pumping spend by ₹${pumpingCostSavedInr.toLocaleString('en-IN')}, and changes net season profit by ${netBenefitDeltaInr >= 0 ? '+' : ''}₹${netBenefitDeltaInr.toLocaleString('en-IN')}.`
      : `${switchLabelEn} uses ${Math.abs(waterSavedLakhLiters)} Lakh L more water and shifts net profit by ${netBenefitDeltaInr >= 0 ? '+' : ''}₹${netBenefitDeltaInr.toLocaleString('en-IN')}.`;

  const summaryHi =
    waterSavedLakhLiters >= 0
      ? `${areaAcres.toFixed(1)} एकड़ में ${switchLabelHi} ${waterSavedLakhLiters} लाख लीटर (${waterSavedPct}%) पानी की बचत, पंपिंग खर्च में ₹${pumpingCostSavedInr.toLocaleString('en-IN')} की कमी और शुद्ध लाभ में ${netBenefitDeltaInr >= 0 ? '+' : ''}₹${netBenefitDeltaInr.toLocaleString('en-IN')} का बदलाव होगा।`
      : `${areaAcres.toFixed(1)} एकड़ में ${switchLabelHi} ${Math.abs(waterSavedLakhLiters)} लाख लीटर अतिरिक्त पानी लगेगा और शुद्ध लाभ ${netBenefitDeltaInr >= 0 ? '+' : ''}₹${netBenefitDeltaInr.toLocaleString('en-IN')} रहेगा।`;

  return {
    baseline,
    alternative,
    waterSavedMm,
    waterSavedLakhLiters,
    waterSavedPct,
    pumpingCostSavedInr,
    netBenefitDeltaInr,
    totalMoneySavedOrGainedInr,
    yieldDeltaQ,
    summaryEn,
    summaryHi,
  };
}
