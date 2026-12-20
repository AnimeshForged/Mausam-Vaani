import { describe, expect, it } from 'vitest';
import {
  CROP_KC_PROFILES,
  calculateEffectiveRainfall,
  computeDailyEt0,
  computeSoilWaterBalance,
  getSoilWaterProfile,
} from '@/lib/evapotranspirationService';
import { SoilConfig, WeatherData } from '@/types';

const sampleSoil: SoilConfig = {
  soilType: 'black',
  soilNameEn: 'Black Cotton Soil',
  soilNameHi: 'काली मिट्टी',
  soilClass: 'Vertisol',
  phValue: 7.4,
  moistureCapacity: 'High',
  moisturePercentage: 55,
  organicContent: 'High',
  drainageRate: 'Slow',
  waterSource: 'tubewell',
  landArea: 5,
  landUnit: 'acres',
};

function makeWeather(rainMm: number, tempMax = 35, tempMin = 21, moisture = 55): WeatherData {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: `2026-04-${String(10 + i).padStart(2, '0')}`,
    dayNameEn: i === 0 ? 'Today' : `D${i}`,
    dayNameHi: i === 0 ? 'आज' : `दिन${i}`,
    tempMax,
    tempMin,
    precipitationProbability: rainMm > 0 ? 70 : 5,
    precipitationSum: rainMm,
    weatherCode: rainMm > 0 ? 63 : 1,
    conditionEn: rainMm > 0 ? 'Moderate Rain' : 'Clear',
    conditionHi: rainMm > 0 ? 'मध्यम बारिश' : 'साफ़',
    icon: rainMm > 0 ? 'rainy' : 'wb_sunny',
    windSpeedMax: 12,
  }));

  return {
    current: {
      temperature: tempMax - 2,
      apparentTemperature: tempMax,
      relativeHumidity: 45,
      precipitation: rainMm,
      weatherCode: rainMm > 0 ? 63 : 1,
      conditionEn: 'Clear',
      conditionHi: 'साफ़',
      icon: 'wb_sunny',
      windSpeed: 12,
      windDirection: 270,
      windCompass: 'W',
      surfacePressure: 1012,
      uvIndex: 7,
      uvLabel: 'High',
      soilMoisture: moisture,
      solarIrradiance: 760,
      evapotranspiration: 5.0,
      vaporPressureDeficit: 1.5,
      dewPoint: 16,
      updatedAt: '10:00 IST',
    },
    hourly: [],
    daily: days,
    consensus: {
      confidenceScore: 95,
      confidenceLevel: 'High',
      primarySource: 'ECMWF',
      secondarySource: 'GFS',
      temperatureDelta: 0.4,
      precipitationConsensus: true,
      statusTextEn: 'Verified',
      statusTextHi: 'सत्यापित',
    },
  };
}

describe('evapotranspirationService', () => {
  describe('calculateEffectiveRainfall', () => {
    it('returns 0 for non-positive or invalid values', () => {
      expect(calculateEffectiveRainfall(0)).toBe(0);
      expect(calculateEffectiveRainfall(-5)).toBe(0);
      expect(calculateEffectiveRainfall(Number.NaN)).toBe(0);
    });

    it('applies 80% factor up to 75mm and 50% beyond 75mm', () => {
      expect(calculateEffectiveRainfall(25)).toBe(20);
      expect(calculateEffectiveRainfall(75)).toBe(60);
      expect(calculateEffectiveRainfall(95)).toBe(70);
    });
  });

  describe('computeDailyEt0', () => {
    it('computes realistic Penman-Monteith and Hargreaves values', () => {
      const result = computeDailyEt0({
        date: '2026-04-15',
        lat: 22.72,
        elevationM: 553,
        tempMax: 36,
        tempMin: 21,
        relativeHumidity: 35,
        windSpeedKmh: 12,
      });

      expect(result.penmanMonteithMm).toBeGreaterThan(2);
      expect(result.penmanMonteithMm).toBeLessThan(12);
      expect(result.hargreavesMm).toBeGreaterThan(2);
      expect(result.hargreavesMm).toBeLessThan(12);
      expect(result.solarRadiationMj).toBeGreaterThan(10);
    });

    it('reduces solar radiation under stormy clouds', () => {
      const clear = computeDailyEt0({
        date: '2026-06-15',
        lat: 22.72,
        elevationM: 553,
        tempMax: 34,
        tempMin: 24,
        relativeHumidity: 50,
        windSpeedKmh: 10,
        precipitationProb: 0,
        weatherCode: 0,
      });
      const storm = computeDailyEt0({
        date: '2026-06-15',
        lat: 22.72,
        elevationM: 553,
        tempMax: 34,
        tempMin: 24,
        relativeHumidity: 85,
        windSpeedKmh: 10,
        precipitationProb: 90,
        weatherCode: 95,
      });
      expect(storm.solarRadiationMj).toBeLessThan(clear.solarRadiationMj);
    });
  });

  describe('getSoilWaterProfile', () => {
    it('returns higher TAW for black soil than sandy soil', () => {
      const wheat = CROP_KC_PROFILES.find((c) => c.id === 'wheat')!;
      const black = getSoilWaterProfile('black', wheat);
      const sandy = getSoilWaterProfile('sandy', wheat);
      const unknown = getSoilWaterProfile('unknown', wheat);

      expect(black.tawMm).toBeGreaterThan(sandy.tawMm);
      expect(unknown.awcMmPerM).toBe(150);
    });
  });

  describe('computeSoilWaterBalance', () => {
    it('flags deficit when 7 dry hot days deplete root zone storage', () => {
      const summary = computeSoilWaterBalance({
        weather: makeWeather(0, 38, 23, 35),
        soilConfig: sampleSoil,
        lat: 22.72,
        elevationM: 553,
        cropId: 'wheat',
        stage: 'mid',
        method: 'penman-monteith',
        language: 'en',
      });

      expect(summary.days).toHaveLength(7);
      expect(summary.total7dRainMm).toBe(0);
      expect(summary.exactIrrigationDeficitMm).toBeGreaterThan(0);
      expect(['irrigate-soon', 'deficit-critical']).toContain(summary.status);
    });

    it('reports surplus when sustained rainfall exceeds crop demand', () => {
      const summary = computeSoilWaterBalance({
        weather: makeWeather(20, 28, 22, 85),
        soilConfig: sampleSoil,
        lat: 22.72,
        elevationM: 553,
        cropId: 'wheat',
        stage: 'initial',
        method: 'hargreaves',
        language: 'hi',
      });

      expect(summary.method).toBe('hargreaves');
      expect(summary.days[0].label).toBe('आज');
      expect(summary.net7dBalanceMm).toBeGreaterThan(0);
      expect(summary.status).toBe('surplus');
    });
  });
});
