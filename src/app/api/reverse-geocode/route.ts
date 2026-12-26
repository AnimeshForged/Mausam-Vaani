import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

interface GeoResult {
  name: string;
  nameHi: string;
  locality: string;
  city: string;
  district: string;
  state: string;
  postcode?: string;
  lat: number;
  lng: number;
  elevation: number;
}

interface CachedGeoEntry {
  data: GeoResult;
  expiresAt: number;
}

const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_GEO_CACHE_ENTRIES = 500;
const FETCH_TIMEOUT_MS = 5000;
const geoCache = new Map<string, CachedGeoEntry>();

function getCachedGeo(key: string): GeoResult | null {
  const entry = geoCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    geoCache.delete(key);
    return null;
  }
  geoCache.delete(key);
  geoCache.set(key, entry);
  return entry.data;
}

function setCachedGeo(key: string, data: GeoResult): void {
  const now = Date.now();
  geoCache.delete(key);
  if (geoCache.size >= MAX_GEO_CACHE_ENTRIES) {
    for (const [k, v] of geoCache.entries()) {
      if (v.expiresAt <= now) {
        geoCache.delete(k);
      }
    }
    while (geoCache.size >= MAX_GEO_CACHE_ENTRIES) {
      const oldestKey = geoCache.keys().next().value;
      if (oldestKey === undefined) break;
      geoCache.delete(oldestKey);
    }
  }
  geoCache.set(key, { data, expiresAt: now + GEO_CACHE_TTL_MS });
}

async function fetchElevationMeters(lat: number, lng: number): Promise<number> {
  try {
    const res = await fetchWithTimeout(
      `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`,
      {},
      3500
    );
    if (!res.ok) return 0;
    const data = await res.json();
    const raw = Array.isArray(data?.elevation) ? data.elevation[0] : data?.elevation;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return Math.round(raw);
    }
    return 0;
  } catch {
    return 0;
  }
}

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, 'reverse-geocode', { limit: 30 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  const { searchParams } = new URL(req.url);
  const latStr = searchParams.get('lat');
  const lngStr = searchParams.get('lng');

  if (!latStr?.trim() || !lngStr?.trim()) {
    return NextResponse.json({ error: 'lat and lng parameters are required' }, { status: 400 });
  }

  const lat = Number(latStr);
  const lng = Number(lngStr);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return NextResponse.json(
      { error: 'Invalid coordinates: lat must be between -90 and 90, lng between -180 and 180' },
      { status: 400 }
    );
  }

  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = getCachedGeo(cacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  const elevationPromise = fetchElevationMeters(lat, lng);

  try {
    const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=en&addressdetails=1`;
    const res = await fetchWithTimeout(
      nominatimUrl,
      {
        headers: {
          'User-Agent': 'MausamVaaniApp/1.0 (DisasterManagementAgroClimaticPlatform; contact: support@mausamvaani.in)',
        },
        next: { revalidate: 86400 },
      },
      FETCH_TIMEOUT_MS
    );

    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};

      const locality =
        addr.suburb ||
        addr.neighbourhood ||
        addr.residential ||
        addr.housing_estate ||
        addr.village ||
        addr.town ||
        addr.city_district ||
        '';

      const city =
        addr.city ||
        addr.town ||
        addr.county ||
        addr.state_district ||
        addr.district ||
        'Local Area';

      const state = addr.state || 'India';
      const postcode = addr.postcode || '';

      let formattedName = '';
      if (locality && locality.toLowerCase() !== city.toLowerCase()) {
        formattedName = `${locality}, ${city}`;
      } else {
        formattedName = `${city}, ${state}`;
      }

      const result: GeoResult = {
        name: formattedName,
        nameHi: formattedName,
        locality: locality || city,
        city: city,
        district: city,
        state: state,
        postcode: postcode,
        lat: Number(lat.toFixed(4)),
        lng: Number(lng.toFixed(4)),
        elevation: await elevationPromise,
      };

      setCachedGeo(cacheKey, result);
      return NextResponse.json(result);
    }
  } catch (nomErr) {
    console.warn('[ReverseGeocode] Nominatim failed, trying BigDataCloud fallback:', nomErr);
  }

  try {
    const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`;
    const res = await fetchWithTimeout(bdcUrl, {}, FETCH_TIMEOUT_MS);
    if (res.ok) {
      const data = await res.json();
      const locality = data.locality || '';
      const city = data.city || data.principalSubdivision || 'Local Area';
      const state = data.principalSubdivision || 'India';

      const formattedName = locality && locality !== city ? `${locality}, ${city}` : `${city}, ${state}`;
      const result: GeoResult = {
        name: formattedName,
        nameHi: formattedName,
        locality: locality || city,
        city: city,
        district: city,
        state: state,
        lat: Number(lat.toFixed(4)),
        lng: Number(lng.toFixed(4)),
        elevation: await elevationPromise,
      };

      setCachedGeo(cacheKey, result);
      return NextResponse.json(result);
    }
  } catch (bdcErr) {
    console.warn('[ReverseGeocode] BigDataCloud fallback failed:', bdcErr);
  }

  const fallback = {
    name: `GPS Point (${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E)`,
    nameHi: `GPS स्थान (${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E)`,
    city: 'Local Region',
    district: 'Local Region',
    state: 'India',
    lat: Number(lat.toFixed(4)),
    lng: Number(lng.toFixed(4)),
    elevation: await elevationPromise,
  };

  return NextResponse.json(fallback);
}
