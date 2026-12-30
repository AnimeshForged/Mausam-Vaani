import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOCATION,
  calculateAqiDetails,
  calculateDewPoint,
  fetchWeatherData,
  getFallbackWeatherData,
  getWeatherCondition,
  resolveCurrentHourIndex,
} from '@/lib/weatherService';

afterEach(() => {
  vi.restoreAllMocks();
});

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

  describe('resolveCurrentHourIndex', () => {
    it('matches the target location hour from current.time instead of browser hour', () => {
      const times = ['2026-12-30T00:00', '2026-12-30T01:00', '2026-12-30T02:00', '2026-12-30T14:00'];
      expect(resolveCurrentHourIndex(times, '2026-12-30T14:30')).toBe(3);
      expect(resolveCurrentHourIndex(times, '2026-12-30T01:15')).toBe(1);
    });
  });

  describe('fetchWeatherData consensus', () => {
    it('reports Low confidence when ECMWF and GFS strongly diverge', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((input: string | URL) => {
          const url = String(input);
          if (url.includes('models=ecmwf_ifs025')) {
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  hourly: {
                    time: ['2026-12-30T12:00'],
                    temperature_2m_ecmwf_ifs025: [36],
                    temperature_2m_gfs_seamless: [28],
                    precipitation_probability_ecmwf_ifs025: [80],
                    precipitation_probability_gfs_seamless: [10],
                  },
                }),
                { status: 200 }
              )
            );
          }
          if (url.includes('air-quality-api')) {
            return Promise.resolve(
              new Response(JSON.stringify({ current: { us_aqi: 55 } }), { status: 200 })
            );
          }
          return Promise.resolve(
            new Response(
              JSON.stringify({
                current: {
                  time: '2026-12-30T12:15',
                  temperature_2m: 32,
                  apparent_temperature: 34,
                  relative_humidity_2m: 50,
                  precipitation: 0,
                  weather_code: 2,
                  surface_pressure: 1012,
                  wind_speed_10m: 12,
                  wind_direction_10m: 270,
                },
                hourly: {
                  time: ['2026-12-30T12:00'],
                  temperature_2m: [32],
                  relative_humidity_2m: [50],
                  precipitation_probability: [20],
                  precipitation: [0],
                  weather_code: [2],
                  uv_index: [5],
                  wind_speed_10m: [12],
                },
                daily: {
                  time: ['2026-12-30'],
                  weather_code: [2],
                  temperature_2m_max: [34],
                  temperature_2m_min: [20],
                  precipitation_probability_max: [20],
                  precipitation_sum: [0],
                },
              }),
              { status: 200 }
            )
          );
        })
      );

      const data = await fetchWeatherData(22.72, 75.86);
      expect(data.consensus.temperatureDelta).toBe(8);
      expect(data.consensus.precipitationConsensus).toBe(false);
      expect(data.consensus.confidenceScore).toBeLessThan(80);
      expect(data.consensus.confidenceLevel).toBe('Low');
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
      expect(data.current.updatedAt).toContain('Offline Baseline Estimate');
      expect(DEFAULT_LOCATION.district).toBe('Indore');
    });
  });
});
