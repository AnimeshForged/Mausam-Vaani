import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildRouteSegments,
  calculateBearing,
  fetchJourneyCorridorData,
  getGreatCircleDistance,
  getVehicleDurationMins,
  JourneyCorridorData,
  RouteLegTelemetry,
} from '@/lib/journeyWeatherService';

function makeLeg(overrides: Partial<RouteLegTelemetry> = {}): RouteLegTelemetry {
  return {
    fromName: 'Alpha',
    toName: 'Beta',
    fromCoord: { lat: 22.0, lng: 75.0 },
    toCoord: { lat: 22.0, lng: 76.0 },
    midpointCoord: { lat: 22.0, lng: 75.5 },
    distanceKm: 120,
    baseCarDurationMins: 100,
    bearing: 90,
    isOsrmRoad: true,
    ...overrides,
  };
}

describe('journeyWeatherService', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('calculates great-circle distance and cardinal bearings accurately', () => {
    expect(getGreatCircleDistance(22.7196, 75.8577, 22.7196, 75.8577)).toBe(0);

    const indoreToBhopalKm = getGreatCircleDistance(22.7196, 75.8577, 23.2599, 77.4126);
    expect(indoreToBhopalKm).toBeGreaterThan(165);
    expect(indoreToBhopalKm).toBeLessThan(175);

    expect(calculateBearing({ lat: 20, lng: 75 }, { lat: 21, lng: 75 })).toBeCloseTo(0, 1);
    expect(calculateBearing({ lat: 0, lng: 75 }, { lat: 0, lng: 76 })).toBeCloseTo(90, 1);
    expect(calculateBearing({ lat: 21, lng: 75 }, { lat: 20, lng: 75 })).toBeCloseTo(180, 1);
    expect(calculateBearing({ lat: 0, lng: 76 }, { lat: 0, lng: 75 })).toBeCloseTo(270, 1);
  });

  it('scales vehicle durations for OSRM road legs and falls back to speed calculation', () => {
    const osrmLeg = makeLeg({ baseCarDurationMins: 100, isOsrmRoad: true });
    expect(getVehicleDurationMins(osrmLeg, 'car', 60)).toBe(100);
    expect(getVehicleDurationMins(osrmLeg, 'truck', 60)).toBe(145);
    expect(getVehicleDurationMins(osrmLeg, 'bike', 60)).toBe(120);

    const fallbackLeg = makeLeg({ distanceKm: 120, isOsrmRoad: false });
    expect(getVehicleDurationMins(fallbackLeg, 'truck', 40)).toBe(180);
    expect(getVehicleDurationMins(makeLeg({ distanceKm: 1, isOsrmRoad: false }), 'car', 80)).toBe(5);
  });

  it('builds live route segments with waterlogged/severe risk and offline fallback segments', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-10T08:00:00.000Z'));

    const corridor: JourneyCorridorData = {
      legs: [makeLeg(), makeLeg({ fromName: 'Beta', toName: 'Gamma', distanceKm: 80, baseCarDurationMins: 60 })],
      segmentForecasts: [
        {
          time: ['2026-04-10T08:00:00.000Z', '2026-04-10T09:00:00.000Z'],
          temperature_2m: [25, 29],
          precipitation: [0, 8.2],
          precipitation_probability: [10, 90],
          weather_code: [1, 95],
          wind_speed_10m: [10, 40],
          wind_direction_10m: [0, 0], // perpendicular to bearing 90 => full crosswind
          wind_gusts_10m: [15, 55],
          visibility: [10000, 1000],
        },
        null,
      ],
      isOsrmLive: true,
      isWeatherLive: true,
      resolvedStops: {},
    };

    const result = buildRouteSegments({
      corridor,
      vehicle: 'car',
      fallbackSpeedKmh: 60,
      departureOffsetHours: 0,
      language: 'en',
      fallbackCurrentWeather: {
        temperature: 26,
        apparentTemperature: 26,
        relativeHumidity: 60,
        precipitation: 0.8,
        weatherCode: 2,
        conditionEn: 'Partly Cloudy',
        conditionHi: 'आंशिक बादल',
        icon: 'partly_cloudy_day',
        windSpeed: 10,
        windDirection: 90, // aligned with bearing => zero crosswind
        windCompass: 'E',
        surfacePressure: 1012,
        uvIndex: 4,
        uvLabel: 'Moderate',
        soilMoisture: 60,
        solarIrradiance: 360,
        evapotranspiration: 2.9,
        vaporPressureDeficit: 0.9,
        updatedAt: '2026-04-10T08:00:00.000Z',
      },
    });

    expect(result.totalDistanceKm).toBe(200);
    expect(result.totalMinutes).toBe(160);

    const liveSeg = result.segments[0];
    expect(liveSeg.name).toBe('Alpha → Beta');
    expect(liveSeg.temperature).toBe(29);
    expect(liveSeg.surfaceStatus).toBe('Waterlogged');
    expect(liveSeg.riskLevel).toBe('severe');
    expect(liveSeg.visibilityKm).toBe(1.0);
    expect(liveSeg.windGustKm).toBe(55);

    const offlineSeg = result.segments[1];
    expect(offlineSeg.name).toBe('Beta → Gamma');
    expect(offlineSeg.condition).toContain('(Offline)');
    expect(offlineSeg.surfaceStatus).toBe('Damp');
    expect(offlineSeg.visibilityKm).toBe(10);
    expect(offlineSeg.windGustKm).toBe(0);
    expect(offlineSeg.riskLevel).toBe('low');
  });

  it('returns an empty corridor without fetching when fewer than two stops are given', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const corridor = await fetchJourneyCorridorData({ stops: ['Indore'], customCoords: {} });
    expect(corridor).toEqual({
      legs: [],
      segmentForecasts: [],
      isOsrmLive: false,
      isWeatherLive: false,
      resolvedStops: {},
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('uses live OSRM and Open-Meteo responses when available and falls back gracefully on failure', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('router.project-osrm.org')) {
        return new Response(
          JSON.stringify({
            code: 'Ok',
            routes: [{ legs: [{ distance: 152400, duration: 7560 }] }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('api.open-meteo.com')) {
        return new Response(
          JSON.stringify({
            hourly: {
              time: ['2026-04-10T10:00'],
              temperature_2m: [31],
              precipitation: [0],
              precipitation_probability: [5],
              weather_code: [1],
              wind_speed_10m: [12],
              wind_direction_10m: [180],
              wind_gusts_10m: [18],
              visibility: [12000],
            },
          }),
          { status: 200 }
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const live = await fetchJourneyCorridorData({
      stops: ['TestStartLive', 'TestEndLive'],
      customCoords: {
        teststartlive: { lat: 21.1111, lng: 74.1111 },
        testendlive: { lat: 21.9999, lng: 74.9999 },
      },
    });

    expect(live.isOsrmLive).toBe(true);
    expect(live.isWeatherLive).toBe(true);
    expect(live.legs[0].distanceKm).toBe(152);
    expect(live.legs[0].baseCarDurationMins).toBe(126);
    expect(live.segmentForecasts[0]?.temperature_2m).toEqual([31]);

    // Now simulate upstream failure with distinct coordinates so caches do not hit
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 })));

    const fallback = await fetchJourneyCorridorData({
      stops: ['TestStartOffline', 'TestEndOffline'],
      customCoords: {
        teststartoffline: { lat: 20.1111, lng: 73.1111 },
        testendoffline: { lat: 20.9999, lng: 73.9999 },
      },
    });

    expect(fallback.isOsrmLive).toBe(false);
    expect(fallback.isWeatherLive).toBe(false);
    expect(fallback.legs[0].isOsrmRoad).toBe(false);
    expect(fallback.legs[0].distanceKm).toBeGreaterThan(100);
    expect(fallback.segmentForecasts).toEqual([null]);
  });
});
