import { describe, expect, it } from 'vitest';
import { buildSevenDayFarmCalendar } from '@/lib/farmCalendarService';
import { SoilConfig, WeatherData, WeatherDaily } from '@/types';

const baseSoil: SoilConfig = {
  soilType: 'medium',
  soilNameEn: 'Medium Loam',
  soilNameHi: 'मध्यम दोमट',
  soilClass: 'Inceptisol',
  phValue: 7.0,
  moistureCapacity: 'Medium',
  moisturePercentage: 50,
  organicContent: 'Medium',
  drainageRate: 'Moderate',
  waterSource: 'tubewell',
  landArea: 3,
  landUnit: 'acres',
};

function makeDay(overrides: Partial<WeatherDaily>, idx: number): WeatherDaily {
  return {
    date: `2026-04-${String(10 + idx).padStart(2, '0')}`,
    dayNameEn: idx === 0 ? 'Today' : `Day${idx}`,
    dayNameHi: idx === 0 ? 'आज' : `दिन${idx}`,
    tempMax: 31,
    tempMin: 19,
    precipitationProbability: 10,
    precipitationSum: 0,
    weatherCode: 1,
    conditionEn: 'Mainly Clear',
    conditionHi: 'मुख्यतः साफ़',
    icon: 'wb_sunny',
    ...overrides,
  };
}

function makeWeather(daily: WeatherDaily[], currentMoisture = 38, currentWind = 10): WeatherData {
  return {
    current: {
      temperature: 29,
      apparentTemperature: 30,
      relativeHumidity: 50,
      precipitation: 0,
      weatherCode: 1,
      conditionEn: 'Clear',
      conditionHi: 'साफ़',
      icon: 'wb_sunny',
      windSpeed: currentWind,
      windDirection: 270,
      windCompass: 'W',
      surfacePressure: 1012,
      uvIndex: 6,
      uvLabel: 'High',
      soilMoisture: currentMoisture,
      solarIrradiance: 720,
      evapotranspiration: 4.1,
      vaporPressureDeficit: 1.2,
      dewPoint: 17,
      updatedAt: '08:00 IST',
    },
    hourly: [
      {
        time: '2026-04-10T06:00',
        hour: '06:00',
        temperature: 22,
        precipitationProbability: 5,
        precipitation: 0,
        weatherCode: 1,
        condition: 'Clear',
        icon: 'wb_sunny',
        uvIndex: 1,
        windSpeed: 8,
      },
      {
        time: '2026-04-10T07:00',
        hour: '07:00',
        temperature: 24,
        precipitationProbability: 5,
        precipitation: 0,
        weatherCode: 1,
        condition: 'Clear',
        icon: 'wb_sunny',
        uvIndex: 2,
        windSpeed: 10,
      },
    ],
    daily,
    consensus: {
      confidenceScore: 96,
      confidenceLevel: 'High',
      primarySource: 'ECMWF',
      secondarySource: 'GFS',
      temperatureDelta: 0.3,
      precipitationConsensus: true,
      statusTextEn: 'OK',
      statusTextHi: 'सही',
    },
  };
}

describe('farmCalendarService', () => {
  it('marks calm dry days as go for spraying and harvesting', () => {
    const days = Array.from({ length: 7 }, (_, i) => makeDay({}, i));
    const calendar = buildSevenDayFarmCalendar(makeWeather(days, 38, 10), baseSoil);

    expect(calendar).toHaveLength(7);
    expect(calendar[0].tasks.spray.status).toBe('go');
    expect(calendar[0].tasks.spray.windowEn).toBe('06:00–07:00');
    expect(calendar[0].tasks.irrigation.status).toBe('go');
    expect(calendar[0].tasks.harvest.status).toBe('go');
    expect(calendar[0].overallStatus).toBe('go');
  });

  it('avoids spraying, fertilizer, and harvest during heavy storm and skips irrigation', () => {
    const stormDay = makeDay(
      {
        weatherCode: 95,
        precipitationProbability: 85,
        precipitationSum: 14,
      },
      0
    );
    const calendar = buildSevenDayFarmCalendar(
      makeWeather([stormDay, makeDay({}, 1)], 55, 14),
      baseSoil
    );

    expect(calendar[0].tasks.spray.status).toBe('avoid');
    expect(calendar[0].tasks.fertilizer.status).toBe('avoid');
    expect(calendar[0].tasks.harvest.status).toBe('avoid');
    expect(calendar[0].tasks.irrigation.status).toBe('skip');
    expect(calendar[0].overallStatus).toBe('avoid');
  });

  it('blocks spraying when wind speed exceeds drift threshold', () => {
    const calendar = buildSevenDayFarmCalendar(
      makeWeather([makeDay({}, 0)], 68, 25),
      baseSoil
    );
    expect(calendar[0].tasks.spray.status).toBe('avoid');
    expect(calendar[0].tasks.irrigation.status).toBe('skip');
  });
});
