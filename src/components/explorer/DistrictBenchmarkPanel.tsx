'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { INDIA_LOCATIONS, IndiaLocation } from '@/lib/indiaLocations';
import {
  DistrictBenchmarkMetrics,
  PinnedDistrictTarget,
  fetchDistrictBenchmark,
} from '@/lib/climateAnalyticsService';

type CompareMetricTab = 'overview' | 'monsoon' | 'gdd' | 'heat';

const STORAGE_KEY = 'akash_vaani_compare_districts_v1';
const MAX_PINNED = 3;

function toPinnedTarget(loc: {
  name: string;
  nameHi: string;
  district?: string;
  state: string;
  stateHi?: string;
  lat: number;
  lng: number;
  elevation?: number;
}): PinnedDistrictTarget {
  const district = loc.district || loc.name;
  return {
    id: `${district.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${loc.lat.toFixed(2)}-${loc.lng.toFixed(2)}`,
    name: loc.name,
    nameHi: loc.nameHi,
    district,
    state: loc.state,
    stateHi: loc.stateHi,
    lat: loc.lat,
    lng: loc.lng,
    elevation: loc.elevation ?? 300,
  };
}

const DISTRICT_CATALOG: PinnedDistrictTarget[] = (() => {
  const seen = new Set<string>();
  const list: PinnedDistrictTarget[] = [];
  for (const loc of INDIA_LOCATIONS as IndiaLocation[]) {
    const labelKey = `${(loc.district || loc.name).toLowerCase()}|${loc.state.toLowerCase()}`;
    if (seen.has(labelKey)) continue;
    seen.add(labelKey);
    list.push(toPinnedTarget(loc));
  }
  return list.sort((a, b) => a.district.localeCompare(b.district));
})();

function buildInitialPinned(activeLoc: {
  name: string;
  nameHi: string;
  district: string;
  state: string;
  lat: number;
  lng: number;
  elevation: number;
}): PinnedDistrictTarget[] {
  const primary = toPinnedTarget(activeLoc);
  const seedNames = ['Karnal', 'Nagpur', 'Jodhpur', 'Patna'];
  const picks: PinnedDistrictTarget[] = [primary];

  for (const seed of seedNames) {
    if (picks.length >= MAX_PINNED) break;
    const match = DISTRICT_CATALOG.find(
      d => d.district.toLowerCase() === seed.toLowerCase() || d.name.toLowerCase() === seed.toLowerCase()
    );
    if (match && !picks.some(p => p.district.toLowerCase() === match.district.toLowerCase())) {
      picks.push(match);
    }
  }
  return picks;
}

export default function DistrictBenchmarkPanel() {
  const { location, weather, language } = useApp();

  const [pinnedDistricts, setPinnedDistricts] = useState<PinnedDistrictTarget[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PinnedDistrictTarget[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.slice(0, MAX_PINNED);
          }
        }
      } catch {
        // Ignore malformed localStorage
      }
    }
    return buildInitialPinned(location);
  });

  const [activeMetric, setActiveMetric] = useState<CompareMetricTab>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [metricsById, setMetricsById] = useState<Record<string, DistrictBenchmarkMetrics>>({});
  const [loadingIds, setLoadingIds] = useState<Record<string, boolean>>({});

  // Persist pinned districts
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pinnedDistricts));
    } catch {
      // Ignore storage quota errors
    }
  }, [pinnedDistricts]);

  const referenceToday = weather.daily?.[0]?.date || new Date().toISOString().split('T')[0];

  // Fetch benchmarking metrics for all pinned districts
  useEffect(() => {
    const controller = new AbortController();

    pinnedDistricts.forEach(target => {
      setLoadingIds(prev => ({ ...prev, [target.id]: true }));
      fetchDistrictBenchmark(target, referenceToday, controller.signal)
        .then(data => {
          if (controller.signal.aborted) return;
          setMetricsById(prev => ({ ...prev, [target.id]: data }));
          setLoadingIds(prev => ({ ...prev, [target.id]: false }));
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setLoadingIds(prev => ({ ...prev, [target.id]: false }));
        });
    });

    return () => controller.abort();
  }, [pinnedDistricts, referenceToday]);

  const currentLocationTarget = useMemo(() => toPinnedTarget(location), [location]);
  const isCurrentPinned = useMemo(
    () =>
      pinnedDistricts.some(
        p =>
          p.id === currentLocationTarget.id ||
          p.district.toLowerCase() === currentLocationTarget.district.toLowerCase()
      ),
    [pinnedDistricts, currentLocationTarget]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const pinnedSet = new Set(pinnedDistricts.map(p => p.district.toLowerCase()));
    return DISTRICT_CATALOG.filter(item => {
      if (pinnedSet.has(item.district.toLowerCase())) return false;
      if (!q) return true;
      return (
        item.district.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.state.toLowerCase().includes(q) ||
        item.nameHi.includes(q)
      );
    }).slice(0, 24);
  }, [searchQuery, pinnedDistricts]);

  const pinDistrict = (target: PinnedDistrictTarget) => {
    if (pinnedDistricts.length >= MAX_PINNED) return;
    if (pinnedDistricts.some(p => p.id === target.id || p.district.toLowerCase() === target.district.toLowerCase())) {
      return;
    }
    setPinnedDistricts(prev => [...prev, target]);
    setSearchQuery('');
    setShowPicker(false);
  };

  const unpinDistrict = (id: string) => {
    setPinnedDistricts(prev => prev.filter(p => p.id !== id));
  };

  const resetDefaults = () => {
    setPinnedDistricts(buildInitialPinned(location));
  };

  const loadedMetrics = useMemo(
    () =>
      pinnedDistricts
        .map(d => metricsById[d.id])
        .filter((m): m is DistrictBenchmarkMetrics => Boolean(m)),
    [pinnedDistricts, metricsById]
  );

  // Extremes & scaling for relative bars
  const maxGdd30d = Math.max(100, ...loadedMetrics.map(m => m.gdd30d));
  const maxHeatYtd = Math.max(10, ...loadedMetrics.map(m => m.heatStressDaysYtd));
  const maxAbsDeparture = Math.max(30, ...loadedMetrics.map(m => Math.abs(m.monsoonDeparturePct)));

  const driestDistrict = useMemo(() => {
    if (loadedMetrics.length < 2) return null;
    return loadedMetrics.reduce((min, cur) =>
      cur.monsoonDeparturePct < min.monsoonDeparturePct ? cur : min
    );
  }, [loadedMetrics]);

  const highestGddDistrict = useMemo(() => {
    if (loadedMetrics.length < 2) return null;
    return loadedMetrics.reduce((max, cur) => (cur.gdd30d > max.gdd30d ? cur : max));
  }, [loadedMetrics]);

  const hottestDistrict = useMemo(() => {
    if (loadedMetrics.length < 2) return null;
    return loadedMetrics.reduce((max, cur) =>
      cur.heatStressDaysYtd > max.heatStressDaysYtd ? cur : max
    );
  }, [loadedMetrics]);

  const metricTabs: Array<{ id: CompareMetricTab; labelEn: string; labelHi: string; icon: string }> = [
    { id: 'overview', labelEn: 'All Metrics', labelHi: 'सभी संकेतक', icon: 'compare' },
    { id: 'monsoon', labelEn: 'Monsoon Deficit', labelHi: 'मानसून कमी (%)', icon: 'rainy' },
    { id: 'gdd', labelEn: 'GDD (Base 10°C)', labelHi: 'GDD संचय', icon: 'thermostat' },
    { id: 'heat', labelEn: 'Heat-Stress Days', labelHi: 'हीट-स्ट्रेस दिन', icon: 'local_fire_department' },
  ];

  return (
    <section className="bg-surface-container-lowest rounded-3xl p-space-md sm:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      {/* Header & Pinning Bar */}
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-space-md pb-space-sm border-b border-surface-container">
        <div className="flex flex-col gap-1 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold uppercase tracking-wider">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">push_pin</span>
              {language === 'hi' ? 'सहेजे गए तुलना जिले' : 'Saved Compare Locations'}
            </span>
            <span className="text-[11px] font-semibold text-on-surface-variant">
              {pinnedDistricts.length} / {MAX_PINNED} {language === 'hi' ? 'पिन किए गए' : 'districts pinned'}
            </span>
          </div>
          <h2 className="font-headline-md text-lg sm:text-xl font-extrabold text-on-surface">
            {language === 'hi'
              ? 'जिला-बनाम-जिला जलवायु बेंचमार्किंग'
              : 'District-vs-District Agromet Benchmarking'}
          </h2>
          <p className="font-body-sm text-xs sm:text-sm text-on-surface-variant">
            {language === 'hi'
              ? 'मानसून वर्षा कमी, ग्रोइंग डिग्री डेज़ (GDD) और हीट-स्ट्रेस दिनों (≥35°C) की तुलना के लिए 2–3 जिले पिन करें।'
              : 'Pin 2–3 Indian districts side by side to benchmark seasonal monsoon deficit, Growing Degree Days (GDD), and heat-stress days (≥35°C).'}
          </p>
        </div>

        {/* Metric Switcher */}
        <div className="flex flex-wrap items-center gap-1 bg-surface-container-low p-1 rounded-2xl border border-outline-variant/20 self-start">
          {metricTabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveMetric(tab.id)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                activeMetric === tab.id
                  ? 'bg-surface-container-lowest text-primary shadow-xs border border-primary/20'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">{tab.icon}</span>
              <span>{language === 'hi' ? tab.labelHi : tab.labelEn}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Pinned Chips + Add District Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {pinnedDistricts.map((d, idx) => (
            <div
              key={d.id}
              className="inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full bg-surface-container text-on-surface border border-outline-variant/40 text-xs font-bold"
            >
              <span className="w-4 h-4 rounded-full bg-primary text-on-primary text-[10px] flex items-center justify-center font-mono">
                {idx + 1}
              </span>
              <span>
                {language === 'hi' ? d.nameHi : d.district}
                <span className="text-on-surface-variant font-medium"> ({d.state})</span>
              </span>
              <button
                type="button"
                onClick={() => unpinDistrict(d.id)}
                disabled={pinnedDistricts.length <= 1}
                title={
                  pinnedDistricts.length <= 1
                    ? language === 'hi'
                      ? 'कम से कम 1 जिला आवश्यक है'
                      : 'Keep at least 1 district'
                    : language === 'hi'
                    ? 'हटाएं'
                    : 'Unpin district'
                }
                className="p-0.5 rounded-full hover:bg-surface-container-highest text-outline hover:text-secondary transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
              </button>
            </div>
          ))}

          {!isCurrentPinned && pinnedDistricts.length < MAX_PINNED && (
            <button
              type="button"
              onClick={() => pinDistrict(currentLocationTarget)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">my_location</span>
              <span>
                {language === 'hi'
                  ? `वर्तमान पिन करें (${location.district || location.name})`
                  : `Pin Current (${location.district || location.name})`}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 relative">
          <button
            type="button"
            onClick={() => setShowPicker(v => !v)}
            disabled={pinnedDistricts.length >= MAX_PINNED}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add_location_alt</span>
            <span>
              {pinnedDistricts.length >= MAX_PINNED
                ? language === 'hi'
                  ? 'अधिकतम 3 जिले पिन हैं'
                  : 'Max 3 Pinned'
                : language === 'hi'
                ? 'जिला जोड़ें'
                : 'Pin District'}
            </span>
          </button>

          <button
            type="button"
            onClick={resetDefaults}
            className="px-2.5 py-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container text-on-surface-variant text-xs font-semibold transition-colors cursor-pointer"
            title={language === 'hi' ? 'डिफ़ॉल्ट बेंचमार्क रीसेट करें' : 'Reset comparison presets'}
          >
            {language === 'hi' ? 'रीसेट' : 'Reset'}
          </button>

          {showPicker && pinnedDistricts.length < MAX_PINNED && (
            <div className="absolute right-0 top-10 z-30 w-72 sm:w-80 bg-surface-container-lowest rounded-2xl shadow-xl border border-surface-container-high p-3 flex flex-col gap-2">
              <div className="flex items-center gap-2 bg-surface-container-low px-2.5 py-1.5 rounded-xl border border-outline-variant/30">
                <span className="material-symbols-outlined text-outline text-[18px]" aria-hidden="true">search</span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={language === 'hi' ? 'जिला या राज्य खोजें...' : 'Search district or state...'}
                  autoFocus
                  className="w-full bg-transparent text-xs text-on-surface focus:outline-none"
                />
              </div>
              <div className="max-h-56 overflow-y-auto flex flex-col gap-1">
                {filteredCatalog.length === 0 ? (
                  <span className="text-xs text-outline p-2 text-center">
                    {language === 'hi' ? 'कोई जिला नहीं मिला' : 'No matching district found'}
                  </span>
                ) : (
                  filteredCatalog.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => pinDistrict(item)}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-surface-container-low flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-on-surface truncate">
                          {language === 'hi' ? item.nameHi : item.district}
                        </span>
                        <span className="text-[10px] text-outline truncate">{item.state}</span>
                      </div>
                      <span className="material-symbols-outlined text-primary text-[16px] shrink-0" aria-hidden="true">
                        add_circle
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Benchmark Highlights Strip (when >= 2 districts loaded) */}
      {loadedMetrics.length >= 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-xs bg-surface-container-low rounded-2xl p-space-sm border border-outline-variant/20 text-xs">
          {driestDistrict && (
            <div className="flex items-center gap-2 px-2 py-1">
              <span className="material-symbols-outlined text-amber-700 text-[1.15rem]" aria-hidden="true">water_loss</span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] uppercase font-bold text-outline">
                  {language === 'hi' ? 'सर्वाधिक मानसून कमी' : 'Highest Monsoon Deficit'}
                </span>
                <span className="font-bold text-on-surface truncate">
                  {language === 'hi' ? driestDistrict.target.nameHi : driestDistrict.target.district} (
                  {driestDistrict.monsoonDeparturePct >= 0 ? '+' : ''}
                  {driestDistrict.monsoonDeparturePct}%)
                </span>
              </div>
            </div>
          )}
          {highestGddDistrict && (
            <div className="flex items-center gap-2 px-2 py-1">
              <span className="material-symbols-outlined text-primary text-[1.15rem]" aria-hidden="true">bolt</span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] uppercase font-bold text-outline">
                  {language === 'hi' ? 'तेज़ थर्मल GDD संचय' : 'Peak Thermal GDD (30d)'}
                </span>
                <span className="font-bold text-on-surface truncate">
                  {language === 'hi' ? highestGddDistrict.target.nameHi : highestGddDistrict.target.district} (
                  {highestGddDistrict.gdd30d} GDD)
                </span>
              </div>
            </div>
          )}
          {hottestDistrict && (
            <div className="flex items-center gap-2 px-2 py-1">
              <span className="material-symbols-outlined text-secondary text-[1.15rem]" aria-hidden="true">local_fire_department</span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] uppercase font-bold text-outline">
                  {language === 'hi' ? 'अधिकतम हीट-स्ट्रेस दिन' : 'Most Heat-Stress Days (YTD)'}
                </span>
                <span className="font-bold text-on-surface truncate">
                  {language === 'hi' ? hottestDistrict.target.nameHi : hottestDistrict.target.district} (
                  {hottestDistrict.heatStressDaysYtd} {language === 'hi' ? 'दिन ≥35°C' : 'days ≥35°C'})
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Side-by-Side District Comparison Cards */}
      <div
        className={`grid grid-cols-1 gap-space-md ${
          pinnedDistricts.length === 2
            ? 'md:grid-cols-2'
            : pinnedDistricts.length >= 3
            ? 'md:grid-cols-2 xl:grid-cols-3'
            : 'md:grid-cols-1'
        }`}
      >
        {pinnedDistricts.map(target => {
          const data = metricsById[target.id];
          const isLoading = loadingIds[target.id] && !data;

          if (isLoading || !data) {
            return (
              <div
                key={target.id}
                className="rounded-2xl bg-surface-container-low p-space-md border border-surface-container-high flex flex-col gap-3 animate-pulse min-h-[210px]"
              >
                <div className="h-5 w-2/3 bg-surface-container-high rounded" />
                <div className="h-3 w-1/2 bg-surface-container-high rounded" />
                <div className="h-16 w-full bg-surface-container-high rounded-xl mt-2" />
                <div className="h-16 w-full bg-surface-container-high rounded-xl" />
              </div>
            );
          }

          const isDeficit = data.monsoonDeparturePct < -19;
          const isExcess = data.monsoonDeparturePct > 19;
          const monsoonWidthPct = Math.min(100, Math.round((Math.abs(data.monsoonDeparturePct) / maxAbsDeparture) * 100));
          const gddWidthPct = Math.min(100, Math.round((data.gdd30d / maxGdd30d) * 100));
          const heatWidthPct = Math.min(100, Math.round((data.heatStressDaysYtd / maxHeatYtd) * 100));

          const showMonsoon = activeMetric === 'overview' || activeMetric === 'monsoon';
          const showGdd = activeMetric === 'overview' || activeMetric === 'gdd';
          const showHeat = activeMetric === 'overview' || activeMetric === 'heat';

          return (
            <div
              key={target.id}
              className="rounded-2xl bg-surface-container-low p-space-md border border-outline-variant/30 flex flex-col justify-between gap-3"
            >
              {/* Card Title */}
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-outline-variant/25">
                <div className="min-w-0">
                  <h3 className="font-headline-sm text-base font-extrabold text-on-surface truncate">
                    {language === 'hi' ? target.nameHi : target.district}
                  </h3>
                  <p className="text-[11px] text-on-surface-variant truncate">
                    {target.state} • {target.elevation}m MSL • {data.meanTemp30dC}°C avg
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    data.isLive
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                  }`}
                >
                  {data.isLive ? 'Open-Meteo' : 'Baseline'}
                </span>
              </div>

              {/* Metrics */}
              <div className="flex flex-col gap-3">
                {showMonsoon && (
                  <div className="bg-surface-container-lowest rounded-xl p-3 border border-outline-variant/20 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-on-surface-variant flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">rainy</span>
                        {language === 'hi' ? 'मानसून वर्षा अंतर' : 'Monsoon Deficit / Departure'}
                      </span>
                      <span
                        className={`font-mono font-extrabold text-sm ${
                          isDeficit ? 'text-secondary' : isExcess ? 'text-sky-700' : 'text-primary'
                        }`}
                      >
                        {data.monsoonDeparturePct >= 0 ? '+' : ''}
                        {data.monsoonDeparturePct}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isDeficit ? 'bg-secondary' : isExcess ? 'bg-sky-600' : 'bg-primary'
                        }`}
                        style={{ width: `${Math.max(8, monsoonWidthPct)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-outline">
                      <span>
                        {data.monsoonActualMm} mm vs {data.monsoonBaselineMm} mm
                      </span>
                      <span className="truncate ml-2 font-medium text-on-surface-variant">
                        {language === 'hi' ? data.monsoonBandHi : data.monsoonBandEn}
                      </span>
                    </div>
                  </div>
                )}

                {showGdd && (
                  <div className="bg-surface-container-lowest rounded-xl p-3 border border-outline-variant/20 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-on-surface-variant flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px] text-tertiary" aria-hidden="true">thermostat</span>
                        {language === 'hi' ? '30-दिवसीय GDD (Base 10°C)' : '30-Day GDD (Base 10°C)'}
                      </span>
                      <span className="font-mono font-extrabold text-sm text-on-surface">
                        {data.gdd30d} <span className="text-[10px] font-normal text-outline">GDD</span>
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                      <div
                        className="h-full rounded-full bg-tertiary transition-all"
                        style={{ width: `${Math.max(10, gddWidthPct)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-outline">
                      <span>
                        {language === 'hi'
                          ? `गत वर्ष से: ${data.gdd30dDeltaVsLastYear >= 0 ? '+' : ''}${data.gdd30dDeltaVsLastYear} GDD`
                          : `vs Last Yr: ${data.gdd30dDeltaVsLastYear >= 0 ? '+' : ''}${data.gdd30dDeltaVsLastYear} GDD`}
                      </span>
                      <span className="font-medium text-on-surface-variant">
                        {language === 'hi'
                          ? `मानसून: ${data.gddMonsoonTotal}`
                          : `Monsoon: ${data.gddMonsoonTotal} GDD`}
                      </span>
                    </div>
                  </div>
                )}

                {showHeat && (
                  <div className="bg-surface-container-lowest rounded-xl p-3 border border-outline-variant/20 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-on-surface-variant flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px] text-secondary" aria-hidden="true">
                          local_fire_department
                        </span>
                        {language === 'hi' ? 'हीट-स्ट्रेस दिन (≥35°C)' : 'Heat-Stress Days (≥35°C)'}
                      </span>
                      <span className="font-mono font-extrabold text-sm text-secondary">
                        {data.heatStressDaysYtd}{' '}
                        <span className="text-[10px] font-normal text-outline">
                          {language === 'hi' ? 'दिन (YTD)' : 'days YTD'}
                        </span>
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                      <div
                        className="h-full rounded-full bg-secondary transition-all"
                        style={{ width: `${Math.max(6, heatWidthPct)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-outline">
                      <span>
                        {language === 'hi'
                          ? `30 दिन: ${data.heatStressDays30d} • पीक ${data.peakTempMax30dC}°C`
                          : `30d: ${data.heatStressDays30d}d • Peak ${data.peakTempMax30dC}°C`}
                      </span>
                      <span className="font-medium text-on-surface-variant">
                        {language === 'hi'
                          ? `10-वर्ष औसत: ${data.heatStress10YrAvgYtd}d (≥40°C: ${data.extremeHeatDaysYtd})`
                          : `10y Avg: ${data.heatStress10YrAvgYtd}d (≥40°C: ${data.extremeHeatDaysYtd})`}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
