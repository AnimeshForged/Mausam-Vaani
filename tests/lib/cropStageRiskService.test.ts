import { describe, expect, it } from 'vitest';
import {
  CROP_RISK_PROFILES,
  estimateRadiativeCanopyMin,
  evaluateCropStageRiskMatrix,
  maxRiskTier,
} from '@/lib/cropStageRiskService';
import { WeatherDaily, WeatherData } from '@/types';

function makeDaily(overrides: Partial<WeatherDaily> = {}, index = 0): WeatherDaily {
  const day = String(index + 1).padStart(2, '0');
  return {
    date: `2026-03-${day}`,
    dayNameEn: `Day ${index + 1}`,
    dayNameHi: `दिन ${index + 1}`,
    tempMax: 27,
    tempMin: 12,
    precipitationProbability: 10,
    weatherCode: 2,
    conditionEn: 'Partly Cloudy',
    conditionHi: 'आंशिक बादल',
    icon: 'partly_cloudy_day',
    windSpeedMax: 12,
    ...overrides,
  };
}

function makeWeather(daily: WeatherDaily[]): WeatherData {
  return {
    current: {
      temperature: 24,
      apparentTemperature: 24,
      relativeHumidity: 50,
      precipitation: 0,
      weatherCode: 1,
      conditionEn: 'Mainly Clear',
      conditionHi: 'मुख्यतः साफ़',
      icon: 'wb_sunny',
      windSpeed: 10,
      windDirection: 270,
      windCompass: 'W',
      surfacePressure: 1013,
      uvIndex: 5,
      uvLabel: 'Moderate',
      soilMoisture: 55,
      solarIrradiance: 420,
      evapotranspiration: 3.4,
      vaporPressureDeficit: 1.1,
      updatedAt: '2026-03-01T06:00:00.000Z',
    },
    hourly: [],
    daily,
    consensus: {
      confidenceScore: 92,
      confidenceLevel: 'High',
      primarySource: 'Open-Meteo',
      secondarySource: 'ECMWF',
      temperatureDelta: 0.4,
      precipitationConsensus: true,
      statusTextEn: 'High consensus',
      statusTextHi: 'उच्च सहमति',
    },
  };
}

describe('cropStageRiskService', () => {
  it('ranks risk tiers accurately with maxRiskTier', () => {
    expect(maxRiskTier('safe', 'watch')).toBe('watch');
    expect(maxRiskTier('high', 'watch')).toBe('high');
    expect(maxRiskTier('high', 'critical')).toBe('critical');
    expect(maxRiskTier('critical', 'safe')).toBe('critical');
  });

  it('applies radiative cooling offset only on clear nights', () => {
    // Clear + calm (WMO <= 1, wind <= 12) => -1.8°C
    expect(estimateRadiativeCanopyMin(3.0, 0, 8)).toBe(1.2);
    // Clear + breezy (WMO <= 1, wind > 12) => -0.8°C
    expect(estimateRadiativeCanopyMin(3.0, 1, 18)).toBe(2.2);
    // Cloudy (WMO > 1) => 0°C offset
    expect(estimateRadiativeCanopyMin(3.0, 3, 6)).toBe(3.0);
  });

  it('evaluates live safe conditions and computes cross-stage comparison', () => {
    const weather = makeWeather([
      makeDaily({ tempMax: 26, tempMin: 12, windSpeedMax: 10, weatherCode: 2 }, 0),
      makeDaily({ tempMax: 27, tempMin: 11, windSpeedMax: 14, weatherCode: 2 }, 1),
    ]);

    const report = evaluateCropStageRiskMatrix({
      weather,
      cropId: 'wheat',
      stageId: 'flowering-grain-filling',
      scenario: 'live',
    });

    expect(report.crop.id).toBe('wheat');
    expect(report.stage.id).toBe('flowering-grain-filling');
    expect(report.evaluationMonth).toBe(3);
    expect(report.overallPeakTier).toBe('safe');
    expect(report.days).toHaveLength(2);
    expect(report.days[0].activeHazardCount).toBe(0);
    expect(report.crossStageComparison).toHaveLength(
      CROP_RISK_PROFILES.find(c => c.id === 'wheat')!.stages.length
    );
    expect(report.crossStageComparison.every(row => row.worstTier === 'safe')).toBe(true);
  });

  it('triggers critical heatwave with seasonal note in march-heat scenario', () => {
    const report = evaluateCropStageRiskMatrix({
      weather: makeWeather([]),
      cropId: 'wheat',
      stageId: 'flowering-grain-filling',
      scenario: 'march-heat',
    });

    expect(report.evaluationMonth).toBe(3);
    expect(report.days).toHaveLength(7);
    expect(report.peakHeatwave.tier).toBe('critical');
    expect(report.peakHeatwave.isSeasonalPeakWindow).toBe(true);
    expect(report.peakHeatwave.damageMechanismEn).toContain('Terminal heat > 34°C in March');
    expect(report.overallPeakTier).toBe('critical');
  });

  it('triggers critical frost and hail under jan-frost and hail-squall scenarios', () => {
    const frostReport = evaluateCropStageRiskMatrix({
      weather: makeWeather(Array.from({ length: 7 }, (_, i) => makeDaily({}, i))),
      cropId: 'wheat',
      scenario: 'jan-frost',
    });
    expect(frostReport.evaluationMonth).toBe(1);
    expect(frostReport.peakFrost.tier).toBe('critical');
    expect(frostReport.days[0].radiativeCanopyMinC).toBeCloseTo(2.2, 1);
    expect(frostReport.days[2].radiativeCanopyMinC).toBeCloseTo(-0.8, 1);

    const hailReport = evaluateCropStageRiskMatrix({
      weather: makeWeather(Array.from({ length: 7 }, (_, i) => makeDaily({}, i))),
      cropId: 'wheat',
      stageId: 'maturity-harvest',
      scenario: 'hail-squall',
      overrideMonth: 4,
    });
    expect(hailReport.evaluationMonth).toBe(4);
    expect(hailReport.peakHail.tier).toBe('critical');
    expect(hailReport.peakHail.observedValueLabel).toContain('Code 96');
    expect(hailReport.days[3].hail.observedValueLabel).toContain('Code 99');
  });

  it('falls back to the first crop profile when cropId is unknown', () => {
    const report = evaluateCropStageRiskMatrix({
      weather: makeWeather([makeDaily()]),
      cropId: 'unknown-crop',
    });
    expect(report.crop.id).toBe(CROP_RISK_PROFILES[0].id);
    expect(report.stage.id).toBe(CROP_RISK_PROFILES[0].defaultStageId);
  });
});
