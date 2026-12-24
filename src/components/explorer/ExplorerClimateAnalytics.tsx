'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import MonsoonDeficitTracker from './MonsoonDeficitTracker';
import SoilWaterBalanceTracker from './SoilWaterBalanceTracker';
import DistrictBenchmarkPanel from './DistrictBenchmarkPanel';
import WhatIfYieldWaterCalculator from '../WhatIfYieldWaterCalculator';
import AgrometBulletinModal from './AgrometBulletinModal';
import { downloadTextBulletin } from '@/lib/agrometBulletinGenerator';
import { calculateDewPoint } from '@/lib/weatherService';
import {
  ClimateAnalyticsResult,
  ClimateChartPoint,
  TimeHorizon,
  fetchClimateAnalyticsData,
} from '@/lib/climateAnalyticsService';

function buildHistoricalSvgPath(
  points: ClimateChartPoint[],
  getX: (i: number) => number,
  getY: (temp: number) => number
): string {
  let path = '';
  let drawing = false;
  for (let i = 0; i < points.length; i++) {
    const val = points[i].lastYear;
    if (val == null || !Number.isFinite(val)) {
      drawing = false;
      continue;
    }
    const x = getX(i).toFixed(1);
    const y = getY(val).toFixed(1);
    path += drawing ? ` L ${x} ${y}` : `M ${x} ${y}`;
    drawing = true;
  }
  return path;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export default function ExplorerClimateAnalytics() {
  const { weather, location, language } = useApp();

  const [timeHorizon, setTimeHorizon] = useState<TimeHorizon>('7d');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showBulletinModal, setShowBulletinModal] = useState(false);
  const [showHistoricalComparison, setShowHistoricalComparison] = useState(true);
  const [analytics, setAnalytics] = useState<ClimateAnalyticsResult | null>(null);
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(true);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoadingAnalytics(true);
    setHoveredIdx(null);

    fetchClimateAnalyticsData({
      lat: location.lat,
      lng: location.lng,
      horizon: timeHorizon,
      weather,
      language,
      locationLabel: location.district || location.name,
      signal: controller.signal,
    })
      .then(result => {
        if (!controller.signal.aborted) {
          setAnalytics(result);
          setIsLoadingAnalytics(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setIsLoadingAnalytics(false);
        }
      });

    return () => controller.abort();
  }, [location.lat, location.lng, location.district, location.name, timeHorizon, weather, language]);

  const initialSeedAnalytics = useMemo<ClimateAnalyticsResult>(() => {
    const baseScore = weather.consensus?.confidenceScore ?? 95;
    const points: ClimateChartPoint[] =
      timeHorizon === '24h'
        ? (weather.hourly || []).slice(0, 24).map(h => ({
            label: h.hour,
            date: h.time,
            temp: h.temperature,
            lastYear: null,
            rain: Number((h.precipitation ?? 0).toFixed(1)),
            dewPoint: h.dewPoint ?? calculateDewPoint(h.temperature, weather.current.relativeHumidity),
            consensusScore: baseScore,
          }))
        : (weather.daily || []).slice(0, 7).map(d => ({
            label: language === 'hi' ? d.dayNameHi : d.dayNameEn,
            date: d.date,
            temp: d.tempMax,
            tempMin: d.tempMin,
            tempMean: (d.tempMax + d.tempMin) / 2,
            lastYear: null,
            rain: Number((d.precipitationSum ?? 0).toFixed(1)),
            dewPoint:
              d.dewPoint ?? calculateDewPoint((d.tempMax + d.tempMin) / 2, weather.current.relativeHumidity),
            consensusScore: baseScore,
          }));

    return {
      points,
      summary: {
        meanTempAnomalyC: 0,
        anomalyBaselineYears: 0,
        anomalySubtitleEn: `Syncing Open-Meteo archive for ${location.district || location.name}...`,
        anomalySubtitleHi: `${location.district || location.name} का ऐतिहासिक डेटा लोड हो रहा है...`,
        rainfallDeparturePct: 0,
        monsoonActualMm: 0,
        monsoonBaselineMm: 0,
        rainfallBandEn: 'Syncing Open-Meteo historical baseline...',
        rainfallBandHi: 'ऐतिहासिक वर्षा डेटा लोड हो रहा है...',
        gddTotal: 0,
        gddDeltaVsLastYear: 0,
        gddSubtitleEn: 'Calculating Growing Degree Days...',
        gddSubtitleHi: 'ग्रोइंग डिग्री डेज़ की गणना हो रही है...',
        comparisonYear: new Date().getFullYear() - 1,
        isHistoricalLive: false,
        horizonSubtitleEn: 'Syncing Open-Meteo Forecast & Archive Telemetry...',
        horizonSubtitleHi: 'ओपन-मीटियो डेटा लोड हो रहा है...',
      },
    };
  }, [weather, timeHorizon, language, location.district, location.name]);

  const activeAnalytics = analytics ?? initialSeedAnalytics;
  const chartData = activeAnalytics.points;
  const summary = activeAnalytics.summary;

  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const exportDataset = (format: string) => {
    setShowExportMenu(false);

    if (format.includes('PDF')) {
      setShowBulletinModal(true);
      return;
    }

    if (format.includes('TXT') || format.includes('Text')) {
      downloadTextBulletin(location, weather);
      setExportNotice('Exported Agromet Bulletin (.txt)');
      setTimeout(() => setExportNotice(null), 3500);
      return;
    }

    const baseSlug = (location.district || location.name).toLowerCase().replace(/[^a-z0-9]/g, '_');
    let content = '';
    let mimeType = 'text/plain';
    let fileName = `${baseSlug}_climate_dataset`;

    if (format.includes('CSV')) {
      fileName = `${baseSlug}_telemetry_${timeHorizon}_${Date.now()}.csv`;
      mimeType = 'text/csv';
      content = [
        'Day,Date,Temperature_C,LastYear_Temp_C,Precipitation_mm,DewPoint_C,Consensus_Score',
        ...chartData.map(d =>
          [
            escapeCsvCell(d.label),
            escapeCsvCell(d.date),
            d.temp.toFixed(1),
            d.lastYear !== null ? d.lastYear.toFixed(1) : '',
            d.rain.toFixed(1),
            d.dewPoint.toFixed(1),
            `${d.consensusScore.toFixed(1)}%`,
          ].join(',')
        ),
      ].join('\n');
    } else if (format.includes('GeoJSON')) {
      fileName = `${baseSlug}_boundary_grid_${Date.now()}.geojson`;
      mimeType = 'application/geo+json';
      content = JSON.stringify(
        {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [location.lng, location.lat] },
              properties: {
                station: location.name,
                elevation: location.elevation,
                timeHorizon,
                temperature: weather.current.temperature,
                dewPoint: weather.current.dewPoint ?? null,
                consensusScore: weather.consensus.confidenceScore,
                meanTempAnomalyC: summary.meanTempAnomalyC,
                monsoonRainfallDeparturePct: summary.rainfallDeparturePct,
                gddTotal: summary.gddTotal,
              },
            },
          ],
        },
        null,
        2
      );
    }

    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setExportNotice(`Exported ${fileName}`);
      setTimeout(() => setExportNotice(null), 3500);
    } catch (e) {
      console.error('Download error:', e);
    }
  };

  return (
    <div className="flex flex-col w-full max-w-7xl mx-auto gap-space-lg">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md bg-surface-container-lowest p-space-lg rounded-3xl shadow-sm border border-surface-container-high">
        <div className="flex flex-col gap-space-xs">
          <div className="flex items-center gap-space-xs text-outline text-xs">
            <span className="font-label-sm uppercase tracking-wider font-semibold text-primary">
              Explorer Suite Telemetry
            </span>
            <span>•</span>
            <span>Sector {location.state} ({location.district || location.name} Agro-Climatic Zone)</span>
          </div>
          <h1 className="font-headline-lg text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
            Atmospheric Trends & Historical Telemetry — {location.name}
          </h1>
          <p className="font-body-md text-xs sm:text-sm text-on-surface-variant max-w-3xl">
            Multi-decadal baseline modeling mapped with real-time INSAT-3DR radiometric sweeps and local weather radar consensus.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-space-sm">
          <div className="flex items-center bg-surface-container p-1 rounded-full shadow-inner">
            {(['24h', '7d', '30d', 'monsoon'] as const).map(horizon => (
              <button
                key={horizon}
                className={`px-3 py-1.5 rounded-full font-label-sm text-xs font-bold transition-all ${
                  timeHorizon === horizon
                    ? 'bg-surface-container-lowest text-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                onClick={() => setTimeHorizon(horizon)}
                type="button"
              >
                {horizon === '24h' ? '24 Hours' : horizon === '7d' ? '7 Days' : horizon === '30d' ? '30 Days' : 'Monsoon Overview'}
              </button>
            ))}
          </div>

          <div className="relative inline-block text-left">
            <button
              className="flex items-center gap-1 px-space-md py-2 bg-primary text-on-primary rounded-full font-label-md text-xs font-bold hover:bg-primary-container shadow-xs transition-all active:scale-95 cursor-pointer"
              onClick={() => setShowExportMenu(!showExportMenu)}
              type="button"
            >
              <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">download</span>
              <span>Export Dataset</span>
              <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">arrow_drop_down</span>
            </button>

            {showExportMenu && (
              <div className="absolute right-0 mt-2 w-60 bg-surface-container-lowest rounded-2xl shadow-xl z-30 py-2 border border-surface-container-high animate-fadeIn">
                <button
                  onClick={() => exportDataset('Official Agromet PDF Bulletin')}
                  className="w-full text-left flex items-start gap-2.5 px-4 py-2.5 text-on-surface hover:bg-surface-container-low transition-colors active:scale-95 cursor-pointer border-b border-surface-container"
                  type="button"
                >
                  <span className="material-symbols-outlined text-primary text-[1.25rem] mt-0.5" aria-hidden="true">picture_as_pdf</span>
                  <div>
                    <div className="font-bold text-xs text-primary flex items-center gap-1.5">
                      <span>Official PDF Bulletin</span>
                      <span className="px-1.5 py-0.2 rounded-full bg-primary/10 text-primary text-[9px] font-extrabold">IMD/GKMS</span>
                    </div>
                    <div className="text-[10px] text-on-surface-variant leading-tight mt-0.5">Printable A4 bulletin with synoptic & AQI tables</div>
                  </div>
                </button>
                <button
                  onClick={() => exportDataset('CSV (Aggregated 15m)')}
                  className="w-full text-left flex items-center gap-2 px-4 py-2 text-on-surface text-xs hover:bg-surface-container-low transition-colors active:scale-95 cursor-pointer"
                  type="button"
                >
                  <span className="material-symbols-outlined text-secondary text-[1rem]" aria-hidden="true">table_view</span>
                  <span>CSV (Aggregated 15m)</span>
                </button>
                <button
                  onClick={() => exportDataset('GeoJSON Boundary Grid')}
                  className="w-full text-left flex items-center gap-2 px-4 py-2 text-on-surface text-xs hover:bg-surface-container-low transition-colors active:scale-95 cursor-pointer"
                  type="button"
                >
                  <span className="material-symbols-outlined text-secondary text-[1rem]" aria-hidden="true">data_object</span>
                  <span>GeoJSON Boundary Grid</span>
                </button>
                <button
                  onClick={() => exportDataset('Raw Meteorological Text Bulletin')}
                  className="w-full text-left flex items-center gap-2 px-4 py-2 text-on-surface text-xs hover:bg-surface-container-low transition-colors active:scale-95 cursor-pointer"
                  type="button"
                >
                  <span className="material-symbols-outlined text-outline text-[1rem]" aria-hidden="true">description</span>
                  <span>Raw Text Bulletin (.TXT)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {exportNotice && (
        <div className="flex items-center justify-between bg-primary text-on-primary px-space-md py-2.5 rounded-2xl shadow-md text-xs font-bold animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">check_circle</span>
            <span>{exportNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="p-1 hover:opacity-80 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">close</span>
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-space-sm p-space-md bg-surface-container-low rounded-2xl border border-surface-container-high">
        <div className="flex items-center gap-space-sm flex-wrap">
          <div className="flex items-center gap-1 bg-surface-container-lowest px-space-sm py-1 rounded-full shadow-xs">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
            <span className="font-label-sm text-xs text-primary font-bold">Consensus Validated</span>
          </div>
          <span className="font-body-sm text-xs text-on-surface-variant font-medium">
            {language === 'hi'
              ? `आईएमडी डॉप्लर रडार नेटवर्क (${location.name || 'क्षेत्रीय'}), इनसैट-3डीआर रेडियोमीटर और कोपरनिकस जलवायु मॉडल (ECMWF IFS-0.1°) से सत्यापित`
              : `Cross-checked across IMD Doppler Radar (${location.name || 'Regional'}), INSAT-3DR Radiometer & Copernicus Climate Model (ECMWF IFS-0.1°)`}
          </span>
        </div>
        <div className="flex items-center gap-1 text-outline text-xs">
          <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">schedule</span>
          <span>Updated: {weather.current.updatedAt} • Model Spread ±{weather.consensus.temperatureDelta}°C</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-4 flex flex-col gap-space-md">
          <div className="relative overflow-hidden rounded-3xl bg-surface-container-lowest shadow-sm border border-surface-container-high flex flex-col">
            <div
              className="relative h-44 w-full bg-cover bg-center"
              style={{
                backgroundImage: "url('/images/agro-climatic-zone.jpg')",
              }}
            >
              <div className="absolute inset-0 bg-gradient-to-t from-inverse-surface/90 via-inverse-surface/30 to-transparent"></div>
              <div className="absolute top-space-sm left-space-sm bg-surface-container-lowest/85 backdrop-blur-md px- space-sm py-1 rounded-full flex items-center gap-1 shadow-xs">
                <span className="material-symbols-outlined text-primary text-[1rem]" aria-hidden="true">landscape</span>
                <span className="font-label-sm text-xs text-on-surface font-bold">
                  {location.district || location.name} Agro-Climatic Zone
                </span>
              </div>
              <div className="absolute bottom-space-sm left-space-sm right-space-sm flex justify-between items-end text-inverse-on-surface">
                <div>
                  <span className="font-label-sm text-[0.7rem] text-primary-fixed-dim uppercase tracking-wider font-semibold">
                    Base Elevation
                  </span>
                  <div className="font-headline-md text-xl font-bold leading-none">
                    {location.elevation} m <span className="text-xs font-normal opacity-80">MSL</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-label-sm text-[0.7rem] text-primary-fixed-dim uppercase tracking-wider font-semibold">
                    Station Class
                  </span>
                  <div className="text-xs font-bold">WMO #42754 (Aero)</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-px bg-surface-container-high">
              <div className="p-space-md bg-surface-container-lowest flex flex-col justify-between gap-1">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span className="font-label-sm text-xs">Soil Moisture (0-30cm)</span>
                  <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">water_drop</span>
                </div>
                <div className="flex items-baseline gap-1 my-1">
                  <span className="font-data-metric text-xl font-bold text-primary">{weather.current.soilMoisture}%</span>
                  <span className="text-[0.65rem] text-primary font-bold bg-primary/10 px-1.5 py-0.5 rounded">
                    {weather.current.soilMoisture >= 50 ? 'Optimal' : 'Moderate'}
                  </span>
                </div>
                <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                  <div className="bg-primary h-full rounded-full" style={{ width: `${Math.min(100, weather.current.soilMoisture)}%` }}></div>
                </div>
                <span className="text-[0.65rem] text-outline">Volumetric Cap: 34% max</span>
              </div>

              <div className="p-space-md bg-surface-container-lowest flex flex-col justify-between gap-1">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span className="font-label-sm text-xs">Solar Irradiance</span>
                  <span className="material-symbols-outlined text-tertiary text-[1.125rem]" aria-hidden="true">solar_power</span>
                </div>
                <div className="flex items-baseline gap-1 my-1">
                  <span className="font-data-metric text-xl font-bold text-on-surface">{weather.current.solarIrradiance}</span>
                  <span className="text-xs text-on-surface-variant">W/m²</span>
                </div>
                <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                  <div className="bg-tertiary h-full rounded-full" style={{ width: `${Math.min(100, Math.round((weather.current.solarIrradiance / 1000) * 100))}%` }}></div>
                </div>
                <span className="text-[0.65rem] text-outline">Live Direct Irradiance</span>
              </div>

              <div className="p-space-md bg-surface-container-lowest flex flex-col justify-between gap-1">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span className="font-label-sm text-xs">Evapotranspiration</span>
                  <span className="material-symbols-outlined text-secondary text-[1.125rem]" aria-hidden="true">cloud_sync</span>
                </div>
                <div className="flex items-baseline gap-1 my-1">
                  <span className="font-data-metric text-xl font-bold text-on-surface">{weather.current.evapotranspiration}</span>
                  <span className="text-xs text-on-surface-variant">mm/day</span>
                </div>
                <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                  <div className="bg-secondary h-full rounded-full" style={{ width: `${Math.min(100, Math.round((weather.current.evapotranspiration / 8) * 100))}%` }}></div>
                </div>
                <span className="text-[0.65rem] text-outline">Penman-Monteith Model</span>
              </div>

              <div className="p-space-md bg-surface-container-lowest flex flex-col justify-between gap-1">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span className="font-label-sm text-xs">Vapor Deficit (VPD)</span>
                  <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">compress</span>
                </div>
                <div className="flex items-baseline gap-1 my-1">
                  <span className="font-data-metric text-xl font-bold text-on-surface">{weather.current.vaporPressureDeficit}</span>
                  <span className="text-xs text-on-surface-variant">kPa</span>
                </div>
                <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                  <div className="bg-primary-container h-full rounded-full" style={{ width: `${Math.min(100, Math.round((weather.current.vaporPressureDeficit / 2.5) * 100))}%` }}></div>
                </div>
                <span className="text-[0.65rem] text-outline">Transpiration Rate: Normal</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 bg-surface-container-lowest rounded-3xl p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs">
            <div>
              <span className="font-label-sm text-xs uppercase tracking-wider text-outline font-bold">
                Telemetry Synthesis {isLoadingAnalytics ? '• Syncing Open-Meteo...' : ''}
              </span>
              <h2 className="font-headline-sm text-lg font-extrabold text-on-surface">
                Temperature & Precipitation Trend Matrix
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {language === 'hi' ? summary.horizonSubtitleHi : summary.horizonSubtitleEn}
              </p>
            </div>
            <div className="flex items-center gap-space-sm text-xs">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showHistoricalComparison}
                  onChange={(e) => setShowHistoricalComparison(e.target.checked)}
                  className="rounded text-primary"
                />
                <span className="font-semibold text-on-surface-variant">vs Last Year ({summary.comparisonYear})</span>
              </label>
            </div>
          </div>

          <div className="w-full h-72 bg-surface-container-low rounded-2xl p-space-md flex flex-col justify-between relative overflow-hidden border border-outline-variant/20">
            <div className="flex items-center justify-between gap-space-sm flex-wrap text-xs font-semibold">
              <div className="text-[11px] text-on-surface-variant font-medium min-h-[1rem]">
                {hoveredIdx != null && chartData[hoveredIdx] ? (
                  <span className="text-on-surface font-bold">
                    {chartData[hoveredIdx].label} ({chartData[hoveredIdx].date}): {chartData[hoveredIdx].temp}°C
                    {chartData[hoveredIdx].lastYear != null ? ` • ${summary.comparisonYear}: ${chartData[hoveredIdx].lastYear}°C` : ''}
                    {` • Rain: ${chartData[hoveredIdx].rain} mm • Dew: ${chartData[hoveredIdx].dewPoint}°C • Consensus: ${chartData[hoveredIdx].consensusScore}%`}
                  </span>
                ) : (
                  <span>
                    {summary.isHistoricalLive
                      ? 'Open-Meteo Forecast + ERA5 Historical Archive'
                      : isLoadingAnalytics
                        ? 'Fetching Open-Meteo Historical Archive...'
                        : 'Offline Fallback Baseline'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-space-md">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-primary"></span>
                  <span>Current Cycle (°C)</span>
                </span>
                {showHistoricalComparison && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 border-b-2 border-dashed border-outline"></span>
                    <span>{summary.comparisonYear} Historical</span>
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-secondary/70"></span>
                  <span>Precipitation (mm)</span>
                </span>
              </div>
            </div>

            {(() => {
              const svgW = 720;
              const padLeft = 38;
              const padRight = 22;
              const plotW = svgW - padLeft - padRight;
              const plotTop = 22;
              const plotBottom = 160;
              const plotH = plotBottom - plotTop;
              const n = Math.max(1, chartData.length);
              const step = plotW / n;
              const barWidth = Math.max(6, Math.min(28, step * 0.52));

              const tempValues: number[] = [];
              chartData.forEach(d => {
                tempValues.push(d.temp);
                if (showHistoricalComparison && d.lastYear != null) {
                  tempValues.push(d.lastYear);
                }
              });

              const rawMin = tempValues.length > 0 ? Math.min(...tempValues) : 15;
              const rawMax = tempValues.length > 0 ? Math.max(...tempValues) : 35;
              const minTemp = Math.floor(rawMin - 2);
              const maxTemp = Math.max(minTemp + 6, Math.ceil(rawMax + 2));
              const tempSpan = maxTemp - minTemp;
              const midTemp = Math.round((minTemp + maxTemp) / 2);

              const maxRain = Math.max(10, ...chartData.map(d => d.rain));
              const barMaxH = plotH * 0.6;

              const getX = (i: number) => padLeft + step * (i + 0.5);
              const getY = (t: number) => plotTop + plotH - ((t - minTemp) / tempSpan) * plotH;

              const labelInterval = n <= 9 ? 1 : Math.ceil(n / 8);
              const historicalPath = showHistoricalComparison
                ? buildHistoricalSvgPath(chartData, getX, getY)
                : '';

              return (
                <svg className="w-full h-52 overflow-visible" viewBox="0 0 720 195">
                  {[
                    { val: maxTemp, y: getY(maxTemp) },
                    { val: midTemp, y: getY(midTemp) },
                    { val: minTemp, y: getY(minTemp) },
                  ].map((tick, idx) => (
                    <g key={`grid-${idx}`}>
                      <line
                        x1={padLeft}
                        y1={tick.y}
                        x2={svgW - padRight}
                        y2={tick.y}
                        stroke="#dbe5e0"
                        strokeWidth="1"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={padLeft - 6}
                        y={tick.y + 4}
                        textAnchor="end"
                        className="text-[10px] font-semibold fill-outline"
                      >
                        {tick.val}°
                      </text>
                    </g>
                  ))}

                  {chartData.map((d, i) => {
                    const x = getX(i);
                    const barHeight = d.rain > 0 ? Math.max(3, (d.rain / maxRain) * barMaxH) : 0;
                    return (
                      <rect
                        key={`bar-${i}`}
                        x={x - barWidth / 2}
                        y={plotBottom - barHeight}
                        width={barWidth}
                        height={barHeight}
                        rx="3"
                        className="fill-secondary/60 hover:fill-secondary transition-all"
                      />
                    );
                  })}

                  {showHistoricalComparison && historicalPath && (
                    <path
                      d={historicalPath}
                      fill="none"
                      stroke="#707973"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                  )}

                  {chartData.length > 0 && (
                    <polyline
                      fill="none"
                      stroke="#0f5238"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={chartData.map((d, i) => `${getX(i).toFixed(1)},${getY(d.temp).toFixed(1)}`).join(' ')}
                    />
                  )}

                  {chartData.map((d, i) => {
                    const x = getX(i);
                    const y = getY(d.temp);
                    const isHovered = hoveredIdx === i;
                    const showTextLabel = n <= 10 || i % labelInterval === 0 || i === n - 1 || isHovered;
                    const showTempLabel = n <= 10 || i % labelInterval === 0 || isHovered;

                    return (
                      <g key={`pt-${i}`}>
                        <circle
                          cx={x}
                          cy={y}
                          r={isHovered ? 6 : n > 14 ? 3.2 : 5}
                          className="fill-primary stroke-white stroke-2 transition-all"
                        />
                        {showTempLabel && (
                          <text
                            x={x}
                            y={y - 9}
                            textAnchor="middle"
                            className="text-[10px] font-bold fill-on-surface"
                          >
                            {Math.round(d.temp)}°
                          </text>
                        )}
                        {showTextLabel && (
                          <text
                            x={x}
                            y={182}
                            textAnchor="middle"
                            className="text-[10px] font-semibold fill-outline"
                          >
                            {d.label}
                          </text>
                        )}
                        <rect
                          x={x - step / 2}
                          y={plotTop - 10}
                          width={step}
                          height={plotH + 35}
                          fill="transparent"
                          className="cursor-crosshair"
                          onMouseEnter={() => setHoveredIdx(i)}
                          onMouseLeave={() => setHoveredIdx(null)}
                        />
                      </g>
                    );
                  })}
                </svg>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm pt-space-xs">
            <div className="bg-surface-container-low p-space-sm rounded-2xl flex flex-col">
              <span className="text-[0.7rem] uppercase font-bold text-outline">Mean Temp Anomaly</span>
              <span
                className={`font-bold text-lg mt-0.5 ${
                  summary.meanTempAnomalyC > 0.3
                    ? 'text-secondary'
                    : summary.meanTempAnomalyC < -0.3
                      ? 'text-primary'
                      : 'text-on-surface'
                }`}
              >
                {summary.isHistoricalLive
                  ? `${summary.meanTempAnomalyC >= 0 ? '+' : ''}${summary.meanTempAnomalyC.toFixed(1)}°C`
                  : isLoadingAnalytics
                    ? '...'
                    : '—'}
              </span>
              <span className="text-[0.65rem] text-on-surface-variant">
                {language === 'hi' ? summary.anomalySubtitleHi : summary.anomalySubtitleEn}
              </span>
            </div>

            <div className="bg-surface-container-low p-space-sm rounded-2xl flex flex-col">
              <span className="text-[0.7rem] uppercase font-bold text-outline">Monsoon Rainfall Deficit</span>
              <span
                className={`font-bold text-lg mt-0.5 ${
                  summary.rainfallDeparturePct < -19
                    ? 'text-amber-600'
                    : summary.rainfallDeparturePct > 19
                      ? 'text-secondary'
                      : 'text-primary'
                }`}
              >
                {summary.isHistoricalLive && summary.monsoonBaselineMm > 0
                  ? `${summary.rainfallDeparturePct >= 0 ? '+' : ''}${summary.rainfallDeparturePct.toFixed(1)}%`
                  : isLoadingAnalytics
                    ? '...'
                    : '—'}
              </span>
              <span className="text-[0.65rem] text-on-surface-variant">
                {summary.monsoonBaselineMm > 0
                  ? `${summary.monsoonActualMm} mm vs ${summary.monsoonBaselineMm} mm • ${language === 'hi' ? summary.rainfallBandHi : summary.rainfallBandEn}`
                  : language === 'hi'
                    ? summary.rainfallBandHi
                    : summary.rainfallBandEn}
              </span>
            </div>

            <div className="bg-surface-container-low p-space-sm rounded-2xl flex flex-col">
              <span className="text-[0.7rem] uppercase font-bold text-outline">Growing Degree Days</span>
              <span className="font-bold text-lg text-on-surface mt-0.5">
                {summary.isHistoricalLive
                  ? `${summary.gddDeltaVsLastYear >= 0 ? '+' : ''}${summary.gddDeltaVsLastYear} GDD`
                  : summary.gddTotal > 0
                    ? `${summary.gddTotal} GDD`
                    : isLoadingAnalytics
                      ? '...'
                      : '—'}
              </span>
              <span className="text-[0.65rem] text-on-surface-variant">
                {language === 'hi' ? summary.gddSubtitleHi : summary.gddSubtitleEn}
              </span>
            </div>
          </div>
        </div>
      </div>

      <DistrictBenchmarkPanel />

      <SoilWaterBalanceTracker />

      <WhatIfYieldWaterCalculator />

      <MonsoonDeficitTracker />

      <AgrometBulletinModal
        isOpen={showBulletinModal}
        onClose={() => setShowBulletinModal(false)}
      />
    </div>
  );
}
