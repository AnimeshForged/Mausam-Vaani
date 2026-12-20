import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCATION,
  calculateAqiDetails,
  calculateDewPoint,
  getFallbackWeatherData,
  getWeatherCondition,
} from '@/lib/weatherService';

describe('weatherService', () => {
  describe('getWeatherCondition', () => {
    it('maps known WMO weather codes in English and Hindi', () => {
      const clear = getWeatherCondition(0, 'en');
      expect(clear.en).toBe('Clear Sky');
      expect(clear.hi).toBe('साफ़ आसमान');
      expect(clear.icon).toBe('wb_sunny');

      const hail = getWeatherCondition(96, 'hi');
      expect(hail.hi).toBe('ओलावृष्टि के साथ तूफ़ान');
      expect(hail.icon).toBe('weather_hail');
    });

    it('falls back to Partly Cloudy for unknown weather codes', () => {
      const unknown = getWeatherCondition(999);
      expect(unknown.en).toBe('Partly Cloudy');
      expect(unknown.icon).toBe('partly_cloudy_day');
    });
  });

  describe('calculateDewPoint', () => {
    it('computes accurate Magnus dew point temperature', () => {
      expect(calculateDewPoint(30, 50)).toBeCloseTo(18.4, 1);
      expect(calculateDewPoint(25, 100)).toBeCloseTo(25.0, 1);
    });

    it('clamps out-of-range relative humidity safely', () => {
      const low = calculateDewPoint(25, -10);
      const high = calculateDewPoint(25, 150);
      expect(Number.isFinite(low)).toBe(true);
      expect(high).toBeCloseTo(25.0, 1);
    });
  });

  describe('calculateAqiDetails', () => {
    it('classifies each AQI severity band correctly', () => {
      expect(calculateAqiDetails(35).categoryEn).toBe('Good');
      expect(calculateAqiDetails(75).categoryEn).toBe('Satisfactory');
      expect(calculateAqiDetails(150).categoryEn).toBe('Moderate');
      expect(calculateAqiDetails(250, 70, 120, 30).categoryEn).toBe('Poor');
      expect(calculateAqiDetails(250, 70, 120, 30).stubbleSmokeRisk).toBe('Moderate');
      expect(calculateAqiDetails(350).categoryEn).toBe('Very Poor');
      expect(calculateAqiDetails(350).stubbleSmokeRisk).toBe('High');
      expect(calculateAqiDetails(450).categoryEn).toBe('Severe');
      expect(calculateAqiDetails(450).stubbleSmokeRisk).toBe('Severe');
    });

    it('estimates AQI from PM2.5 when rawAqi is zero', () => {
      const details = calculateAqiDetails(0, 40, 80, 12, 500, 30);
      expect(details.aqi).toBe(Math.round(40 * 2.1));
      expect(details.pm25).toBe(40);
      expect(details.carbonMonoxide).toBe(500);
    });
  });

  describe('getFallbackWeatherData', () => {
    it('returns a complete 24-hour and 7-day baseline payload', () => {
      const data = getFallbackWeatherData();
      expect(data.hourly).toHaveLength(24);
      expect(data.daily).toHaveLength(7);
      expect(data.daily[0].dayNameEn).toBe('Today');
      expect(data.consensus.confidenceLevel).toBe('High');
      expect(data.airQuality.aqi).toBeGreaterThan(0);
      expect(DEFAULT_LOCATION.district).toBe('Indore');
    });
  });
});
