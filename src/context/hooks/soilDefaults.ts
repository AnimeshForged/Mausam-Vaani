import { SoilConfig } from '@/types';
import { STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';

export function buildSoilConfigFromPreset(
  soilTypeId?: string,
  overrides: Partial<Pick<SoilConfig, 'waterSource' | 'landArea' | 'landUnit'>> = {}
): SoilConfig {
  const preset =
    STANDARD_SOIL_TYPES.find((s) => s.id === soilTypeId) || STANDARD_SOIL_TYPES[0];

  return {
    soilType: preset.id,
    soilNameEn: preset.nameEn,
    soilNameHi: preset.nameHi,
    soilClass: preset.classType,
    moistureCapacity: preset.moistureCapacity,
    moisturePercentage: preset.moisturePercentage,
    organicContent: preset.organicContent,
    phValue: preset.ph,
    drainageRate: preset.drainageRate,
    nitrogenStatus: preset.nitrogenStatus,
    phosphorusStatus: preset.phosphorusStatus,
    potassiumStatus: preset.potassiumStatus,
    organicCarbonPct: preset.organicCarbonPct,
    electricalConductivity: preset.electricalConductivity,
    micronutrientSummary: preset.micronutrientSummary,
    waterSource: overrides.waterSource ?? 'tubewell',
    landArea: overrides.landArea ?? 5,
    landUnit: overrides.landUnit ?? 'acres',
  };
}
