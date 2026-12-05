import { Language, RouteWaypoint, WeatherCurrent } from '@/types';
import {
  Coord,
  DYNAMIC_GEOCODE_CACHE,
  findCityCoords,
  hasKnownCityCoords,
} from './indiaLocations';
import { getWeatherCondition } from './weatherService';

export type VehicleType = 'car' | 'truck' | 'bike';

export interface RouteLegTelemetry {
  fromName: string;
  toName: string;
  fromCoord: Coord;
  toCoord: Coord;
  midpointCoord: Coord;
  distanceKm: number;
  baseCarDurationMins: number;
  bearing: number;
  isOsrmRoad: boolean;
}

export interface SegmentHourlySeries {
  time: string[];
  temperature_2m: number[];
  precipitation: number[];
  precipitation_probability: number[];
  weather_code: number[];
  wind_speed_10m: number[];
  wind_direction_10m: number[];
  wind_gusts_10m: number[];
  visibility: number[];
}

export interface JourneyCorridorData {
  legs: RouteLegTelemetry[];
  segmentForecasts: Array<SegmentHourlySeries | null>;
  isOsrmLive: boolean;
  isWeatherLive: boolean;
  resolvedStops: Record<string, Coord>;
}

const OSRM_CACHE_TTL_MS = 15 * 60 * 1000;
const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;

const osrmCache = new Map<
  string,
  { fetchedAt: number; legs: Array<{ distanceKm: number; durationMins: number }> }
>();
const forecastCache = new Map<
  string,
  { fetchedAt: number; series: Array<SegmentHourlySeries | null> }
>();

export function getGreatCircleDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function calculateBearing(c1: Coord, c2: Coord): number {
  const dLon = ((c2.lng - c1.lng) * Math.PI) / 180;
  const lat1 = (c1.lat * Math.PI) / 180;
  const lat2 = (c2.lat * Math.PI) / 180;

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

async function geocodeStopName(
  name: string,
  customCoords: Record<string, Coord>,
  signal?: AbortSignal
): Promise<Coord> {
  const clean = name.toLowerCase().trim();
  if (hasKnownCityCoords(name, customCoords)) {
    return findCityCoords(name, customCoords);
  }

  const fetchGeo = async (withCountryFilter: boolean): Promise<Coord | null> => {
    try {
      const countryParam = withCountryFilter ? '&countryCode=IN' : '';
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        name.trim()
      )}&count=3&language=en&format=json${countryParam}`;
      const res = await fetch(url, { signal });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        results?: Array<{ latitude: number; longitude: number }>;
      };
      const first = data.results?.[0];
      if (first && Number.isFinite(first.latitude) && Number.isFinite(first.longitude)) {
        const coord = { lat: first.latitude, lng: first.longitude };
        DYNAMIC_GEOCODE_CACHE[clean] = coord;
        return coord;
      }
      return null;
    } catch {
      return null;
    }
  };

  const inResult = await fetchGeo(true);
  if (inResult) return inResult;

  const globalResult = await fetchGeo(false);
  if (globalResult) return globalResult;

  return findCityCoords(name, customCoords);
}

async function fetchOsrmLegs(
  coords: Coord[],
  signal?: AbortSignal
): Promise<Array<{ distanceKm: number; durationMins: number }> | null> {
  if (coords.length < 2) return [];

  const coordsKey = coords.map(c => `${c.lng.toFixed(4)},${c.lat.toFixed(4)}`).join(';');
  const cached = osrmCache.get(coordsKey);
  if (cached && Date.now() - cached.fetchedAt < OSRM_CACHE_TTL_MS) {
    return cached.legs;
  }

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${coordsKey}?overview=false&steps=false`;
    const res = await fetch(url, { signal });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        legs?: Array<{ distance?: number; duration?: number }>;
      }>;
    };

    const rawLegs = data.routes?.[0]?.legs;
    if (data.code !== 'Ok' || !rawLegs || rawLegs.length < coords.length - 1) {
      return null;
    }

    const legs = rawLegs.slice(0, coords.length - 1).map(leg => ({
      distanceKm: Math.max(1, Math.round((leg.distance ?? 0) / 1000)),
      durationMins: Math.max(1, Math.round((leg.duration ?? 0) / 60)),
    }));

    osrmCache.set(coordsKey, { fetchedAt: Date.now(), legs });
    return legs;
  } catch {
    return null;
  }
}

async function fetchSegmentHourlyForecasts(
  midpoints: Coord[],
  signal?: AbortSignal
): Promise<Array<SegmentHourlySeries | null> | null> {
  if (midpoints.length === 0) return [];

  const lats = midpoints.map(m => m.lat.toFixed(4)).join(',');
  const lngs = midpoints.map(m => m.lng.toFixed(4)).join(',');
  const cacheKey = `${lats}|${lngs}`;

  const cached = forecastCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < WEATHER_CACHE_TTL_MS) {
    return cached.series;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&hourly=temperature_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility&forecast_days=3&timezone=auto`;
    const res = await fetch(url, { signal });
    if (!res.ok) return null;

    const raw = (await res.json()) as
      | { hourly?: Partial<SegmentHourlySeries> }
      | Array<{ hourly?: Partial<SegmentHourlySeries> }>;

    const items = Array.isArray(raw) ? raw : [raw];
    const series: Array<SegmentHourlySeries | null> = midpoints.map((_, idx) => {
      const h = items[idx]?.hourly;
      if (!h?.time?.length || !h.temperature_2m?.length) return null;
      return {
        time: h.time,
        temperature_2m: h.temperature_2m,
        precipitation: h.precipitation ?? [],
        precipitation_probability: h.precipitation_probability ?? [],
        weather_code: h.weather_code ?? [],
        wind_speed_10m: h.wind_speed_10m ?? [],
        wind_direction_10m: h.wind_direction_10m ?? [],
        wind_gusts_10m: h.wind_gusts_10m ?? [],
        visibility: h.visibility ?? [],
      };
    });

    if (series.every(s => s === null)) return null;
    forecastCache.set(cacheKey, { fetchedAt: Date.now(), series });
    return series;
  } catch {
    return null;
  }
}

export async function fetchJourneyCorridorData(params: {
  stops: string[];
  customCoords: Record<string, Coord>;
  signal?: AbortSignal;
}): Promise<JourneyCorridorData> {
  const { stops, customCoords, signal } = params;
  if (stops.length < 2) {
    return {
      legs: [],
      segmentForecasts: [],
      isOsrmLive: false,
      isWeatherLive: false,
      resolvedStops: {},
    };
  }

  const resolvedCoordsList = await Promise.all(
    stops.map(stop => geocodeStopName(stop, customCoords, signal))
  );

  const resolvedStops: Record<string, Coord> = {};
  stops.forEach((s, idx) => {
    resolvedStops[s.toLowerCase().trim()] = resolvedCoordsList[idx];
  });

  const osrmLegs = await fetchOsrmLegs(resolvedCoordsList, signal);
  const isOsrmLive = Boolean(osrmLegs);

  const legs: RouteLegTelemetry[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const c1 = resolvedCoordsList[i];
    const c2 = resolvedCoordsList[i + 1];
    const straight = getGreatCircleDistance(c1.lat, c1.lng, c2.lat, c2.lng);

    const distanceKm = osrmLegs
      ? osrmLegs[i].distanceKm
      : straight < 1
        ? 0
        : Math.max(5, Math.round(straight));

    const baseCarDurationMins = osrmLegs
      ? osrmLegs[i].durationMins
      : Math.max(5, Math.round((distanceKm / 70) * 60));

    legs.push({
      fromName: stops[i],
      toName: stops[i + 1],
      fromCoord: c1,
      toCoord: c2,
      midpointCoord: {
        lat: (c1.lat + c2.lat) / 2,
        lng: (c1.lng + c2.lng) / 2,
      },
      distanceKm,
      baseCarDurationMins,
      bearing: Math.round(calculateBearing(c1, c2)),
      isOsrmRoad: isOsrmLive,
    });
  }

  const segmentForecasts =
    (await fetchSegmentHourlyForecasts(
      legs.map(l => l.midpointCoord),
      signal
    )) ?? legs.map(() => null);

  return {
    legs,
    segmentForecasts,
    isOsrmLive,
    isWeatherLive: segmentForecasts.some(Boolean),
    resolvedStops,
  };
}

export function getVehicleDurationMins(
  leg: RouteLegTelemetry,
  vehicle: VehicleType,
  fallbackSpeedKmh: number
): number {
  if (leg.isOsrmRoad) {
    if (vehicle === 'car') return leg.baseCarDurationMins;
    if (vehicle === 'truck') return Math.max(5, Math.round(leg.baseCarDurationMins * 1.45));
    return Math.max(5, Math.round(leg.baseCarDurationMins * 1.2));
  }
  return Math.max(5, Math.round((leg.distanceKm / fallbackSpeedKmh) * 60));
}

function findHourlyIndexForTarget(times: string[], targetDate: Date): number {
  if (times.length === 0) return 0;
  const targetMs = targetDate.getTime();
  let bestIdx = 0;
  let bestDiff = Infinity;

  for (let i = 0; i < times.length; i++) {
    const tMs = new Date(times[i]).getTime();
    if (!Number.isFinite(tMs)) continue;
    const diff = Math.abs(tMs - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function formatEtaTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function buildRouteSegments(params: {
  corridor: JourneyCorridorData;
  vehicle: VehicleType;
  fallbackSpeedKmh: number;
  departureOffsetHours: number;
  language: Language;
  fallbackCurrentWeather?: WeatherCurrent;
}): {
  segments: RouteWaypoint[];
  totalDistanceKm: number;
  totalMinutes: number;
} {
  const {
    corridor,
    vehicle,
    fallbackSpeedKmh,
    departureOffsetHours,
    language,
    fallbackCurrentWeather,
  } = params;

  const now = new Date();
  const baseDepartureMs = now.getTime() + Math.round(departureOffsetHours * 60) * 60 * 1000;
  let cumulativeMins = 0;

  const segments: RouteWaypoint[] = corridor.legs.map((leg, idx) => {
    const segMins = getVehicleDurationMins(leg, vehicle, fallbackSpeedKmh);
    const startMs = baseDepartureMs + cumulativeMins * 60 * 1000;
    const midMs = startMs + Math.round(segMins / 2) * 60 * 1000;
    cumulativeMins += segMins;
    const endMs = baseDepartureMs + cumulativeMins * 60 * 1000;

    const eta = `${formatEtaTime(new Date(startMs))} - ${formatEtaTime(new Date(endMs))}`;
    const hourly = corridor.segmentForecasts[idx];

    if (hourly && hourly.time.length > 0) {
      const hIdx = findHourlyIndexForTarget(hourly.time, new Date(midMs));
      const temp = Math.round(hourly.temperature_2m[hIdx] ?? fallbackCurrentWeather?.temperature ?? 28);
      const precip = hourly.precipitation[hIdx] ?? 0;
      const precipProb = hourly.precipitation_probability[hIdx] ?? 0;
      const weatherCode = hourly.weather_code[hIdx] ?? 1;
      const windSpeed = hourly.wind_speed_10m[hIdx] ?? 12;
      const windDir = hourly.wind_direction_10m[hIdx] ?? 270;
      const rawGust = hourly.wind_gusts_10m[hIdx] ?? windSpeed * 1.3;
      const rawVisMeters = hourly.visibility[hIdx];

      const angleDiffRad = ((leg.bearing - windDir) * Math.PI) / 180;
      const sinFactor = Math.abs(Math.sin(angleDiffRad));
      const crosswindSpeed = windSpeed * sinFactor;
      const crosswindGust = Math.round(
        Math.max(crosswindSpeed, rawGust * Math.max(0.35, sinFactor))
      );

      let visibilityKm =
        rawVisMeters != null && Number.isFinite(rawVisMeters)
          ? Number(Math.min(24, Math.max(0.2, rawVisMeters / 1000)).toFixed(1))
          : 10;

      // Surface grip state from Open-Meteo precipitation & weather code
      let surfaceStatus: 'Dry' | 'Damp' | 'Waterlogged' = 'Dry';
      const isHeavyPrecipCode = [65, 82, 95, 96, 99].includes(weatherCode);
      const isWetCode = [51, 53, 55, 61, 63, 80, 81].includes(weatherCode);
      if (precip >= 4.0 || isHeavyPrecipCode) {
        surfaceStatus = 'Waterlogged';
      } else if (precip >= 0.3 || precipProb >= 55 || isWetCode) {
        surfaceStatus = 'Damp';
      }

      const windSevereThreshold = vehicle === 'car' ? 45 : 35;
      const windModerateThreshold = vehicle === 'car' ? 28 : 22;

      let riskLevel: 'low' | 'moderate' | 'severe' = 'low';
      if (
        weatherCode >= 95 ||
        precip >= 7.5 ||
        isHeavyPrecipCode ||
        visibilityKm < 1.5 ||
        crosswindGust >= windSevereThreshold
      ) {
        riskLevel = 'severe';
      } else if (
        precip >= 0.5 ||
        precipProb >= 50 ||
        weatherCode === 45 ||
        weatherCode === 48 ||
        visibilityKm < 4.0 ||
        crosswindGust >= windModerateThreshold
      ) {
        riskLevel = 'moderate';
      }

      const cond = getWeatherCondition(weatherCode, language);

      return {
        name: `${leg.fromName} → ${leg.toName}`,
        distanceKm: leg.distanceKm,
        eta,
        temperature: temp,
        condition: language === 'hi' ? cond.hi : cond.en,
        icon: cond.icon,
        windGustKm: crosswindGust,
        visibilityKm,
        surfaceStatus,
        riskLevel,
      };
    }

    // Offline fallback using base current weather without synthetic storm overrides
    const baseWind = fallbackCurrentWeather?.windSpeed ?? 14;
    const baseWindDir = fallbackCurrentWeather?.windDirection ?? 270;
    const angleDiffRad = ((leg.bearing - baseWindDir) * Math.PI) / 180;
    const crosswind = Math.round(Math.abs(baseWind * Math.sin(angleDiffRad)));
    const baseCode = fallbackCurrentWeather?.weatherCode ?? 2;
    const cond = getWeatherCondition(baseCode, language);

    return {
      name: `${leg.fromName} → ${leg.toName}`,
      distanceKm: leg.distanceKm,
      eta,
      temperature: fallbackCurrentWeather?.temperature ?? 28,
      condition: `${language === 'hi' ? cond.hi : cond.en} (${language === 'hi' ? 'ऑफ़लाइन' : 'Offline'})`,
      icon: cond.icon,
      windGustKm: crosswind,
      visibilityKm: 10,
      surfaceStatus: (fallbackCurrentWeather?.precipitation ?? 0) > 0.3 ? 'Damp' : 'Dry',
      riskLevel: crosswind >= 35 ? 'moderate' : 'low',
    };
  });

  const totalDistanceKm = segments.reduce((acc, s) => acc + s.distanceKm, 0);
  return {
    segments,
    totalDistanceKm,
    totalMinutes: cumulativeMins,
  };
}
