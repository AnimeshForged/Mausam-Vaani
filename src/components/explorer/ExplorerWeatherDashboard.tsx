'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useApp } from '@/context/AppContext';
import { translations } from '@/lib/translations';
import { INDIA_LOCATIONS } from '@/lib/indiaLocations';
import { LocationInfo } from '@/types';

const InteractiveRadarMap = dynamic(() => import('./InteractiveRadarMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[520px] rounded-3xl bg-surface-container-low flex flex-col items-center justify-center gap-3 border border-surface-container-high">
      <span className="material-symbols-outlined text-primary text-4xl animate-spin" aria-hidden="true">radar</span>
      <span className="text-sm font-semibold text-on-surface-variant">Initializing Doppler Radar Telemetry Engine...</span>
    </div>
  ),
});

export default function ExplorerWeatherDashboard() {
  const {
    weather,
    location,
    setLocation,
    language,
    setActiveExplorerTab,
    refreshWeather,
    isLoadingWeather,
    networkMode,
  } = useApp();

  const [hourlyRange, setHourlyRange] = React.useState<12 | 24>(12);

  const { stationsByState, stateNames, stateLabelsHi } = React.useMemo(() => {
    const grouped: Record<string, LocationInfo[]> = {};
    const labelsHi: Record<string, string> = {};

    for (const loc of INDIA_LOCATIONS) {
      if (!grouped[loc.state]) {
        grouped[loc.state] = [];
        labelsHi[loc.state] = loc.stateHi;
      }
      grouped[loc.state].push({
        name: loc.name,
        nameHi: loc.nameHi,
        district: loc.district || loc.name,
        state: loc.state,
        lat: loc.lat,
        lng: loc.lng,
        elevation: loc.elevation ?? 0,
      });
    }

    const sortedStates = Object.keys(grouped).sort((a, b) => a.localeCompare(b));
    return {
      stationsByState: grouped,
      stateNames: sortedStates,
      stateLabelsHi: labelsHi,
    };
  }, []);

  const detectedRegion = React.useMemo(() => {
    const rawState = (location.state || '').trim().toLowerCase();
    const directMatch = stateNames.find((state) => state.toLowerCase() === rawState);
    if (directMatch) return directMatch;

    if (rawState.includes('ncr') || rawState.includes('delhi')) {
      const delhiMatch = stateNames.find((state) => state.toLowerCase() === 'delhi');
      if (delhiMatch) return delhiMatch;
    }

    const rawName = (location.name || '').trim().toLowerCase();
    const locMatch = INDIA_LOCATIONS.find(
      (loc) => loc.name.toLowerCase() === rawName || loc.nameHi === location.name
    );
    if (locMatch && stationsByState[locMatch.state]) {
      return locMatch.state;
    }

    return stationsByState['Madhya Pradesh'] ? 'Madhya Pradesh' : stateNames[0] || '';
  }, [location.state, location.name, stateNames, stationsByState]);

  const [selectedRegion, setSelectedRegion] = React.useState<string>(detectedRegion);

  React.useEffect(() => {
    setSelectedRegion(detectedRegion);
  }, [detectedRegion]);

  const activeStations = stationsByState[selectedRegion] || stationsByState[detectedRegion] || [];

  const agroZoneName = React.useMemo(() => {
    const s = `${location.state || ''} ${location.name || ''}`.toLowerCase();
    if (s.includes('uttar pradesh') || s.includes('lucknow')) return 'Gangetic Alluvial Plains Zone (Agro-Met IV)';
    if (s.includes('delhi') || s.includes('ncr')) return 'Upper Indo-Gangetic Basin • Northern Plains';
    if (s.includes('madhya pradesh') || s.includes('indore') || s.includes('bhopal')) return 'Malwa & Central Narmada Plateau Zone';
    if (s.includes('maharashtra') || s.includes('pune') || s.includes('mumbai')) return 'Western Deccan Agro-Climatic Zone';
    if (s.includes('rajasthan')) return 'Semi-Arid Western Basin Zone';
    if (s.includes('bihar')) return 'Middle Gangetic Agro-Climatic Zone';
    return `${location.state || 'Regional'} Agro-Met Observation Zone`;
  }, [location.state, location.name]);

  const coordLabel = `${location.lat.toFixed(2)}°N, ${location.lng.toFixed(2)}°E`;

  const corridorDesc = React.useMemo(() => {
    const stateOrRegion = location.state || 'Regional';
    return `${stateOrRegion} Meteorological Corridor • Lat ${location.lat.toFixed(2)}°N, Long ${location.lng.toFixed(2)}°E`;
  }, [location.state, location.lat, location.lng]);

  const t = translations[language];

  return (
    <div className="flex flex-col gap-space-lg w-full max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm bg-surface-container-lowest p-space-sm rounded-2xl border border-surface-container-high shadow-xs">
        <div className="flex items-center gap-2 shrink-0">
          <span className="material-symbols-outlined text-primary text-[1.25rem]" aria-hidden="true">cell_tower</span>
          <span className="font-label-md text-xs font-bold text-on-surface whitespace-nowrap">
            {language === 'hi' ? 'क्षेत्रीय स्थान:' : 'Regional Station:'}
          </span>
          <select
            value={selectedRegion}
            onChange={(e) => setSelectedRegion(e.target.value)}
            className="px-2 py-1 bg-surface-container text-primary font-bold text-xs rounded-lg border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
          >
            {stateNames.map((state) => (
              <option key={state} value={state}>
                {language === 'hi' ? stateLabelsHi[state] || state : state}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0">
          {activeStations.map((stn) => {
            const isSelected = location.name.toLowerCase() === stn.name.toLowerCase();
            return (
              <button
                key={`${stn.state}-${stn.name}`}
                type="button"
                onClick={() => {
                  setLocation(stn);
                  refreshWeather();
                }}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'bg-surface-container hover:bg-surface-container-high text-on-surface-variant'
                }`}
              >
                {language === 'hi' ? stn.nameHi : stn.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-xs text-on-surface-variant text-xs">
          <span className="font-label-sm uppercase tracking-wider text-outline font-semibold">
            {agroZoneName}
          </span>
          <span className="text-outline">•</span>
          <span className="font-label-sm font-semibold text-primary">
            {language === 'hi' ? 'निर्देशांक' : 'Coords'}: {coordLabel}
          </span>
          <span className="text-outline">•</span>
          <span className="font-label-sm text-on-surface-variant">
            {weather.current.updatedAt}
          </span>
        </div>

        <div className="flex items-center gap-space-sm bg-surface-container-lowest px-space-md py-1 rounded-full shadow-xs border border-surface-container-high">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary"></span>
          </span>
          <span className="font-label-sm text-xs text-on-surface font-semibold">
            Telemetry Synchronized
          </span>
          <span className="text-outline text-xs">|</span>
          <span className="font-label-sm text-xs text-on-surface-variant">
            ECMWF ERA5 + IMD Mesh
          </span>
          <button
            onClick={() => refreshWeather()}
            disabled={isLoadingWeather}
            className="p-1 text-primary hover:text-primary-container active:scale-95 transition-transform cursor-pointer"
            title="Refresh weather data"
            type="button"
          >
            <span className={`material-symbols-outlined text-[1rem] ${isLoadingWeather ? 'animate-spin' : ''}`} aria-hidden="true">
              refresh
            </span>
          </button>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-surface-container-low via-surface-container to-surface-container-high p-space-lg md:p-space-xl shadow-md border border-surface-container-high">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-primary-fixed-dim/30 blur-3xl pointer-events-none"></div>
        <div className="absolute -bottom-32 -left-20 w-80 h-80 rounded-full bg-secondary-fixed/30 blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col gap-space-lg">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
            <div className="flex flex-col">
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary text-[1.5rem]" aria-hidden="true">location_on</span>
                <h1 className="font-headline-lg text-2xl sm:text-3xl text-on-surface font-extrabold tracking-tight">
                  {location.name}
                </h1>
                <span className="px-space-xs py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant font-label-sm text-xs font-semibold">
                  {location.elevation}m MSL
                </span>
              </div>
              <p className="font-body-md text-xs sm:text-sm text-on-surface-variant mt-1">
                {corridorDesc}
              </p>
            </div>

            <div className="flex items-center gap-space-sm bg-surface-container-lowest/90 backdrop-blur-md px-space-md py-space-sm rounded-2xl shadow-sm self-start lg:self-auto border border-primary/20">
              <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 text-primary">
                <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">verified</span>
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-space-xs">
                  <span className="font-label-md text-xs font-bold text-on-surface">
                    {weather.consensus.primarySource}
                  </span>
                  <span className="font-label-sm text-[0.7rem] px-2 py-0.5 rounded-full bg-primary/15 text-primary font-bold">
                    {weather.consensus.confidenceScore}% Consensus
                  </span>
                </div>
                <span className="font-body-sm text-[0.7rem] text-on-surface-variant">
                  {weather.consensus.secondarySource} (±{weather.consensus.temperatureDelta}°C)
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-space-lg items-center">
            <div className="xl:col-span-5 flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-start gap-space-md sm:gap-space-lg min-w-0">
              <div className="flex flex-col min-w-0">
                <div className="flex items-start">
                  <span className="font-display-lg text-4xl sm:text-5xl lg:text-6xl text-on-surface font-extrabold tracking-tight">
                    {weather.current.temperature}
                  </span>
                  <span className="font-headline-lg text-2xl text-outline font-semibold mt-1">°C</span>
                </div>
                <div className="flex flex-wrap items-center gap-space-xs text-on-surface font-headline-sm text-sm sm:text-base font-bold">
                  <span>{language === 'hi' ? weather.current.conditionHi : weather.current.conditionEn}</span>
                  <span className="text-outline">•</span>
                  <span className="font-body-md text-on-surface-variant font-normal">
                    {language === 'hi' ? 'महसूस' : 'RealFeel'} {weather.current.apparentTemperature}°C
                  </span>
                </div>
                <span className="font-body-sm text-xs text-on-surface-variant mt-1">
                  Slight afternoon convective cumulus buildup
                </span>
              </div>

              <div className="flex flex-col items-center justify-center p-space-md rounded-2xl bg-surface-container-lowest/80 backdrop-blur shadow-xs shrink-0">
                <span className="material-symbols-outlined text-[3rem] sm:text-[3.5rem] text-tertiary-container animate-pulse" aria-hidden="true">
                  {weather.current.icon}
                </span>
                <span className="font-label-sm text-[0.7rem] text-on-surface-variant mt-1 font-semibold">
                  Moderate Insolation
                </span>
              </div>
            </div>

            <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-space-sm min-w-0">
              <div className="bg-surface-container-lowest/90 backdrop-blur p-space-md rounded-2xl flex flex-col justify-between shadow-xs border border-surface-container-high min-w-0">
                <div className="flex items-center justify-between text-on-surface-variant gap-1">
                  <span className="font-label-sm text-[0.68rem] uppercase tracking-wider font-semibold truncate">Surface Wind</span>
                  <span className="material-symbols-outlined text-[1.125rem] text-primary shrink-0" aria-hidden="true">air</span>
                </div>
                <div className="mt-space-sm min-w-0">
                  <span className="font-data-metric text-lg sm:text-xl font-bold text-on-surface">{weather.current.windSpeed}</span>
                  <span className="font-label-sm text-xs text-on-surface-variant ml-1">km/h</span>
                  <div className="font-body-sm text-[0.68rem] text-on-surface-variant truncate">{weather.current.windCompass} ({weather.current.windDirection}°)</div>
                </div>
              </div>

              <div className="bg-surface-container-lowest/90 backdrop-blur p-space-md rounded-2xl flex flex-col justify-between shadow-xs border border-surface-container-high min-w-0">
                <div className="flex items-center justify-between text-on-surface-variant gap-1">
                  <span className="font-label-sm text-[0.68rem] uppercase tracking-wider font-semibold truncate">Rel. Humidity</span>
                  <span className="material-symbols-outlined text-[1.125rem] text-primary shrink-0" aria-hidden="true">humidity_percentage</span>
                </div>
                <div className="mt-space-sm min-w-0">
                  <span className="font-data-metric text-lg sm:text-xl font-bold text-on-surface">{weather.current.relativeHumidity}%</span>
                  <div className="font-body-sm text-[0.68rem] text-on-surface-variant truncate">Dew Pt: 21°C</div>
                </div>
              </div>

              <div className="bg-surface-container-lowest/90 backdrop-blur p-space-md rounded-2xl flex flex-col justify-between shadow-xs border border-surface-container-high min-w-0">
                <div className="flex items-center justify-between text-on-surface-variant gap-1">
                  <span className="font-label-sm text-[0.68rem] uppercase tracking-wider font-semibold truncate">Barometer</span>
                  <span className="material-symbols-outlined text-[1.125rem] text-primary shrink-0" aria-hidden="true">compress</span>
                </div>
                <div className="mt-space-sm min-w-0">
                  <span className="font-data-metric text-lg sm:text-xl font-bold text-on-surface">{weather.current.surfacePressure}</span>
                  <span className="font-label-sm text-xs text-on-surface-variant ml-1">hPa</span>
                  <div className="font-body-sm text-[0.68rem] text-on-surface-variant truncate">Steady Trend</div>
                </div>
              </div>

              <div className="bg-surface-container-lowest/90 backdrop-blur p-space-md rounded-2xl flex flex-col justify-between shadow-xs border border-surface-container-high min-w-0">
                <div className="flex items-center justify-between text-on-surface-variant gap-1">
                  <span className="font-label-sm text-[0.68rem] uppercase tracking-wider font-semibold truncate">UV Index</span>
                  <span className="material-symbols-outlined text-[1.125rem] text-tertiary shrink-0" aria-hidden="true">wb_sunny</span>
                </div>
                <div className="mt-space-sm min-w-0">
                  <span className="font-data-metric text-lg sm:text-xl font-bold text-tertiary">{weather.current.uvIndex}</span>
                  <span className="font-label-sm text-xs text-on-surface-variant ml-1">{weather.current.uvLabel}</span>
                  <div className="font-body-sm text-[0.68rem] text-on-surface-variant truncate">Peak 11:30-14:00</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {weather.airQuality && (
        <section className="bg-surface-container-lowest rounded-3xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm pb-space-sm border-b border-surface-container-high">
            <div className="flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-primary text-[1.5rem]" aria-hidden="true">airwave</span>
              <div>
                <h2 className="font-headline-sm text-base sm:text-lg font-bold text-on-surface">
                  {language === 'hi' ? 'राष्ट्रीय वायु गुणवत्ता सूचकांक (AQI) व पराली धुआं निगरानी' : 'National Air Quality Index (AQI) & Stubble/Dust Monitor'}
                </h2>
                <p className="font-body-sm text-xs text-on-surface-variant">
                  {language === 'hi'
                    ? 'CPCB मानक • PM2.5, PM10, खनिज धूल एवं पराली/बायोमास धुआं स्तर'
                    : 'CPCB Guidelines • PM2.5, PM10, Mineral Dust & Agricultural Biomass Smoke'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                style={{ backgroundColor: `${weather.airQuality.color}22`, color: weather.airQuality.color }}
                className="px-3 py-1 rounded-full text-xs font-bold border"
              >
                {language === 'hi' ? weather.airQuality.categoryHi : weather.airQuality.categoryEn} (AQI: {weather.airQuality.aqi})
              </span>
              <span className="text-xs text-on-surface-variant hidden md:inline">
                Open-Meteo Air Quality Mesh
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md items-center">
            <div className="lg:col-span-4 bg-surface-container-low p-space-md rounded-2xl flex flex-col justify-between border border-outline-variant/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-outline uppercase tracking-wider">
                  {language === 'hi' ? 'समग्र वायु गुणवत्ता' : 'Overall Air Quality'}
                </span>
                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface">
                  NAQI / CPCB
                </span>
              </div>

              <div className="flex items-baseline gap-2 my-space-sm">
                <span
                  style={{ color: weather.airQuality.color }}
                  className="font-display-lg text-4xl sm:text-5xl font-extrabold tracking-tight"
                >
                  {weather.airQuality.aqi}
                </span>
                <div className="flex flex-col">
                  <span className="font-bold text-sm text-on-surface">
                    {language === 'hi' ? weather.airQuality.categoryHi : weather.airQuality.categoryEn}
                  </span>
                  <span className="text-[0.7rem] text-on-surface-variant">
                    {weather.airQuality.aqi <= 100 ? (language === 'hi' ? 'सुरक्षित सीमा' : 'Within Safe Limit') : (language === 'hi' ? 'चेतावनी स्तर' : 'Caution Level')}
                  </span>
                </div>
              </div>

              <div className="w-full">
                <div className="flex justify-between text-[0.65rem] text-outline font-semibold mb-1">
                  <span>0 (Good)</span>
                  <span>100</span>
                  <span>200</span>
                  <span>300</span>
                  <span>500+ (Severe)</span>
                </div>
                <div className="w-full h-2 rounded-full overflow-hidden bg-surface-container-highest relative flex">
                  <div className="h-full bg-emerald-500 w-[20%]"></div>
                  <div className="h-full bg-lime-500 w-[20%]"></div>
                  <div className="h-full bg-yellow-500 w-[20%]"></div>
                  <div className="h-full bg-orange-500 w-[20%]"></div>
                  <div className="h-full bg-red-600 w-[20%]"></div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-surface-container-low p-2.5 rounded-xl border border-outline-variant/30 flex flex-col justify-between">
                <span className="text-[0.68rem] text-outline font-bold uppercase">PM 2.5</span>
                <div className="my-1">
                  <span className="text-lg font-bold text-on-surface">{weather.airQuality.pm25}</span>
                  <span className="text-[0.65rem] text-on-surface-variant ml-1">μg/m³</span>
                </div>
                <span className="text-[0.65rem] text-on-surface-variant font-medium">Fine Smoke</span>
              </div>

              <div className="bg-surface-container-low p-2.5 rounded-xl border border-outline-variant/30 flex flex-col justify-between">
                <span className="text-[0.68rem] text-outline font-bold uppercase">PM 10</span>
                <div className="my-1">
                  <span className="text-lg font-bold text-on-surface">{weather.airQuality.pm10}</span>
                  <span className="text-[0.65rem] text-on-surface-variant ml-1">μg/m³</span>
                </div>
                <span className="text-[0.65rem] text-on-surface-variant font-medium">Inhalable Dust</span>
              </div>

              <div className="bg-surface-container-low p-2.5 rounded-xl border border-outline-variant/30 flex flex-col justify-between">
                <span className="text-[0.68rem] text-outline font-bold uppercase">Dust Field</span>
                <div className="my-1">
                  <span className="text-lg font-bold text-primary">{weather.airQuality.dust}</span>
                  <span className="text-[0.65rem] text-on-surface-variant ml-1">μg/m³</span>
                </div>
                <span className="text-[0.65rem] text-on-surface-variant font-medium">Surface Soil</span>
              </div>

              <div className="bg-surface-container-low p-2.5 rounded-xl border border-outline-variant/30 flex flex-col justify-between">
                <span className="text-[0.68rem] text-outline font-bold uppercase">NO₂ / CO</span>
                <div className="my-1">
                  <span className="text-sm font-bold text-on-surface">{weather.airQuality.nitrogenDioxide}</span>
                  <span className="text-[0.65rem] text-on-surface-variant ml-1">ppb</span>
                </div>
                <span className="text-[0.65rem] text-on-surface-variant font-medium">Combustion</span>
              </div>
            </div>

            <div className="lg:col-span-3 bg-surface-container-low p-space-md rounded-2xl border border-outline-variant/30 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-outline uppercase tracking-wider flex items-center gap-1">
                  <span className="material-symbols-outlined text-[1rem] text-secondary" aria-hidden="true">local_fire_department</span>
                  <span>{language === 'hi' ? 'पराली / धुआं जोखिम' : 'Stubble Smoke Risk'}</span>
                </span>
                <span className={`text-[0.7rem] px-2 py-0.5 rounded-full font-bold ${
                  weather.airQuality.stubbleSmokeRisk === 'Severe'
                    ? 'bg-red-600 text-white animate-pulse'
                    : weather.airQuality.stubbleSmokeRisk === 'High'
                    ? 'bg-orange-500 text-white'
                    : weather.airQuality.stubbleSmokeRisk === 'Moderate'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {language === 'hi' ? weather.airQuality.stubbleSmokeRiskHi : weather.airQuality.stubbleSmokeRisk}
                </span>
              </div>

              <p className="text-xs text-on-surface mt-2 font-medium leading-relaxed">
                {language === 'hi' ? weather.airQuality.healthAdvisoryHi : weather.airQuality.healthAdvisoryEn}
              </p>

              <div className="mt-2 pt-2 border-t border-outline-variant/30 flex items-center justify-between text-[0.68rem] text-on-surface-variant">
                <span>Field Tillage: {weather.airQuality.aqi > 250 ? 'Postpone' : 'Safe'}</span>
                <span>Drone Spray: {weather.airQuality.dust > 30 ? 'Caution' : 'Optimal'}</span>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-space-sm">
        <div className="flex flex-wrap items-center justify-between gap-space-xs">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-primary text-[1.375rem]" aria-hidden="true">radar</span>
            <h2 className="font-headline-sm text-base sm:text-lg font-bold text-on-surface">
              Live Doppler Weather Radar & Wind Streamline Telemetry
            </h2>
          </div>
          <span className="text-xs text-on-surface-variant font-medium">
            Real-Time DWR Reflectivity & RainViewer Mesh
          </span>
        </div>
        <InteractiveRadarMap />
      </section>

      <section className="bg-surface-container-lowest rounded-3xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-sm">
        <div className="flex flex-wrap items-center justify-between gap-space-xs">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-primary text-[1.25rem]" aria-hidden="true">schedule</span>
            <h2 className="font-headline-sm text-base font-bold text-on-surface">
              {hourlyRange}-Hour Synoptic Timeline & Precipitation Probability
            </h2>
          </div>
          <div className="flex items-center gap-1 bg-surface-container p-1 rounded-full text-xs font-bold">
            <button
              onClick={() => setHourlyRange(12)}
              type="button"
              className={`px-3 py-0.5 rounded-full transition-all active:scale-95 cursor-pointer ${
                hourlyRange === 12
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              12 Hours
            </button>
            <button
              onClick={() => setHourlyRange(24)}
              type="button"
              className={`px-3 py-0.5 rounded-full transition-all active:scale-95 cursor-pointer ${
                hourlyRange === 24
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              24 Hours
            </button>
          </div>
        </div>

        <div className="flex gap-space-sm overflow-x-auto no-scrollbar pb-space-xs pt-space-xs" style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>
          {weather.hourly.slice(0, hourlyRange).map((h, i) => (
            <div
              key={i}
              className={`min-w-[100px] flex-1 p-space-sm rounded-2xl flex flex-col items-center justify-between text-center transition-all ${
                i === 0
                  ? 'bg-primary-container text-on-primary font-bold shadow-xs'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
              }`}
            >
              <span className="text-xs font-semibold">{h.hour}</span>
              <span className="material-symbols-outlined text-[1.75rem] my-2" aria-hidden="true">
                {h.icon}
              </span>
              <span className="text-base font-bold">{h.temperature}°</span>

              <div className="w-full mt-2 pt-2 border-t border-outline-variant/30 flex flex-col items-center">
                <span className="text-[0.65rem] opacity-90">{h.precipitationProbability}% Rain</span>
                <div className="w-full bg-surface-container-highest h-1.5 rounded-full overflow-hidden mt-1">
                  <div
                    className="bg-secondary h-full rounded-full"
                    style={{ width: `${h.precipitationProbability}%` }}
                  ></div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-surface-container-lowest rounded-3xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-primary text-[1.25rem]" aria-hidden="true">calendar_view_week</span>
            <h2 className="font-headline-sm text-base font-bold text-on-surface">
              7-Day Synoptic Meteorological Outlook
            </h2>
          </div>
          <span className="font-label-sm text-xs text-outline">Multi-Model Ensemble</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-space-xs">
          {weather.daily.map((d, i) => (
            <div
              key={i}
              className={`p-space-sm rounded-2xl flex flex-col items-center text-center justify-between border min-w-0 ${
                i === 0
                  ? 'bg-surface-container-low border-primary/30 font-bold'
                  : 'bg-surface-container-lowest border-surface-container-high'
              }`}
            >
              <span className="text-xs font-semibold text-on-surface-variant truncate w-full">
                {language === 'hi' ? d.dayNameHi : d.dayNameEn}
              </span>
              <span className="material-symbols-outlined text-[1.75rem] sm:text-[2rem] my-2 text-primary shrink-0" aria-hidden="true">
                {d.icon}
              </span>
              <span className="text-xs text-on-surface-variant truncate w-full">
                {language === 'hi' ? d.conditionHi : d.conditionEn}
              </span>
              <div className="flex items-center gap-1 mt-2 text-xs">
                <span className="font-bold text-on-surface">{d.tempMax}°</span>
                <span className="text-outline">/</span>
                <span className="text-on-surface-variant">{d.tempMin}°</span>
              </div>
              <span className="text-[0.65rem] text-secondary font-semibold mt-1 truncate">
                {d.precipitationProbability}% {language === 'hi' ? 'वर्षा' : 'precip'}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-space-md">
        <div
          onClick={() => setActiveExplorerTab('trends')}
          className="cursor-pointer bg-surface-container-lowest hover:bg-surface-container-low p-space-md rounded-2xl shadow-sm border border-surface-container-high flex items-center gap-space-sm transition-all group min-w-0"
        >
          <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <span className="material-symbols-outlined text-[1.375rem]" aria-hidden="true">monitoring</span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-headline-sm text-sm font-bold text-on-surface truncate">{t.detailedTrends}</span>
            <span className="text-xs text-on-surface-variant line-clamp-1">Multi-decadal trends & soil physics</span>
          </div>
        </div>

        <div
          onClick={() => setActiveExplorerTab('journey')}
          className="cursor-pointer bg-surface-container-lowest hover:bg-surface-container-low p-space-md rounded-2xl shadow-sm border border-surface-container-high flex items-center gap-space-sm transition-all group min-w-0"
        >
          <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <span className="material-symbols-outlined text-[1.375rem]" aria-hidden="true">route</span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-headline-sm text-sm font-bold text-on-surface truncate">{t.journeyPlanner}</span>
            <span className="text-xs text-on-surface-variant line-clamp-1">Point A to Point B corridor weather</span>
          </div>
        </div>

        <div
          onClick={() => setActiveExplorerTab('work-safety')}
          className="cursor-pointer bg-surface-container-lowest hover:bg-surface-container-low p-space-md rounded-2xl shadow-sm border border-surface-container-high flex items-center gap-space-sm transition-all group min-w-0"
        >
          <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <span className="material-symbols-outlined text-[1.375rem]" aria-hidden="true">health_and_safety</span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-headline-sm text-sm font-bold text-on-surface truncate">{t.workSafety}</span>
            <span className="text-xs text-on-surface-variant line-clamp-1">WBGT thermal strain & safer labor windows</span>
          </div>
        </div>

        <div
          onClick={() => setActiveExplorerTab('climate-ai')}
          className="cursor-pointer bg-surface-container-lowest hover:bg-surface-container-low p-space-md rounded-2xl shadow-sm border border-surface-container-high flex items-center gap-space-sm transition-all group min-w-0"
        >
          <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <span className="material-symbols-outlined text-[1.375rem]" aria-hidden="true">psychology</span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-headline-sm text-sm font-bold text-on-surface truncate">{t.climateAI}</span>
            <span className="text-xs text-on-surface-variant line-clamp-1">Agronomic conversational copilot</span>
          </div>
        </div>
      </section>
    </div>
  );
}
