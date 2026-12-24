'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  CROP_KC_PROFILES,
  CropGrowthStage,
  Et0Method,
  computeSoilWaterBalance,
} from '@/lib/evapotranspirationService';

const STAGE_OPTIONS: Array<{ id: CropGrowthStage; labelEn: string; labelHi: string }> = [
  { id: 'initial', labelEn: 'Initial', labelHi: 'प्रारंभिक' },
  { id: 'mid', labelEn: 'Mid-Season', labelHi: 'मध्य चरण' },
  { id: 'late', labelEn: 'Late', labelHi: 'अंतिम चरण' },
];

export default function SoilWaterBalanceTracker() {
  const { weather, location, soilConfig, language } = useApp();

  const [selectedCropId, setSelectedCropId] = useState<string>('wheat');
  const [growthStage, setGrowthStage] = useState<CropGrowthStage>('mid');
  const [et0Method, setEt0Method] = useState<Et0Method>('penman-monteith');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const balance = useMemo(
    () =>
      computeSoilWaterBalance({
        weather,
        soilConfig,
        lat: location.lat,
        elevationM: location.elevation,
        cropId: selectedCropId,
        stage: growthStage,
        method: et0Method,
        language,
      }),
    [weather, soilConfig, location.lat, location.elevation, selectedCropId, growthStage, et0Method, language]
  );

  const statusMeta = useMemo(() => {
    switch (balance.status) {
      case 'deficit-critical':
        return {
          badgeEn: 'Irrigate Now',
          badgeHi: 'तुरंत सिंचाई करें',
          classes: 'text-red-700 bg-red-100 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
        };
      case 'irrigate-soon':
        return {
          badgeEn: 'Schedule Irrigation',
          badgeHi: 'सिंचाई की योजना बनाएं',
          classes: 'text-amber-800 bg-amber-100 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
        };
      case 'surplus':
        return {
          badgeEn: 'Moisture Surplus',
          badgeHi: 'पर्याप्त नमी (अतिरिक्त)',
          classes: 'text-primary bg-primary/15 border-primary/30',
        };
      default:
        return {
          badgeEn: 'Optimal Balance',
          badgeHi: 'संतुलित नमी',
          classes: 'text-primary bg-primary/15 border-primary/30',
        };
    }
  }, [balance.status]);

  // 1 mm depth = 10,000 L/ha = 4,047 L/acre
  const landArea = soilConfig.landArea || 1;
  const landUnit = soilConfig.landUnit || 'acres';
  const areaAcres = landUnit === 'bigha' ? landArea * 0.62 : landArea;
  const deficitLitersPlot = Math.round(balance.exactIrrigationDeficitMm * 4047 * Math.max(0.1, areaAcres));
  const todayDay = balance.days[0];

  // Chart geometry
  const maxBarMm = Math.max(
    8,
    ...balance.days.map(d => Math.max(d.etcMm, d.effectiveRainMm, d.rainMm))
  );
  const svgW = 760;
  const padLeft = 38;
  const padRight = 38;
  const plotW = svgW - padLeft - padRight;
  const plotTop = 22;
  const plotBottom = 158;
  const plotH = plotBottom - plotTop;
  const n = Math.max(1, balance.days.length);
  const step = plotW / n;
  const barW = Math.max(10, Math.min(20, step * 0.24));

  const getX = (i: number) => padLeft + step * (i + 0.5);
  const getBarH = (mm: number) => (mm > 0 ? Math.max(3, (mm / maxBarMm) * (plotH * 0.85)) : 0);
  const getStorageY = (pct: number) => plotTop + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;
  const rawThresholdPct = Math.round(((balance.tawMm - balance.rawMm) / balance.tawMm) * 100);
  const rawThresholdY = getStorageY(rawThresholdPct);

  return (
    <section className="bg-surface-container-lowest rounded-3xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-space-sm pb-space-sm border-b border-surface-container">
        <div className="flex flex-col">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-primary text-[1.375rem]" aria-hidden="true">water_ec</span>
            <h2 className="font-headline-sm text-lg sm:text-xl font-extrabold text-on-surface">
              {language === 'hi'
                ? 'मृदा जल संतुलन एवं वाष्पोत्सर्जन (ET₀) ट्रैकर'
                : 'Soil Water Balance & Evapotranspiration (ET₀) Tracker'}
            </h2>
          </div>
          <p className="font-body-sm text-xs sm:text-sm text-on-surface-variant mt-0.5">
            {language === 'hi'
              ? `तापमान, हवा, आर्द्रता, सौर विकिरण और वर्षा से दैनिक फसल जल हानि (${et0Method === 'penman-monteith' ? 'FAO-56 पेनमैन-मोंटीथ' : 'हारग्रीव्स'}) व सटीक सिंचाई घाटा (mm)`
              : `Combines temperature, wind, humidity, solar radiation & rainfall (${et0Method === 'penman-monteith' ? 'FAO-56 Penman-Monteith' : 'Hargreaves-Samani'}) to compute daily crop water loss & exact irrigation deficit`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start xl:self-center">
          <select
            value={selectedCropId}
            onChange={(e) => setSelectedCropId(e.target.value)}
            aria-label={language === 'hi' ? 'फसल चुनें' : 'Select crop'}
            className="px-3 py-1.5 bg-surface-container text-on-surface font-bold text-xs rounded-xl border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
          >
            {CROP_KC_PROFILES.map(crop => (
              <option key={crop.id} value={crop.id}>
                {language === 'hi' ? crop.nameHi : crop.nameEn} (Kc {crop.kcByStage[growthStage].toFixed(2)})
              </option>
            ))}
          </select>

          <div className="flex items-center bg-surface-container p-0.5 rounded-xl text-xs font-bold">
            {STAGE_OPTIONS.map(st => (
              <button
                key={st.id}
                type="button"
                onClick={() => setGrowthStage(st.id)}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  growthStage === st.id
                    ? 'bg-surface-container-lowest text-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {language === 'hi' ? st.labelHi : st.labelEn}
              </button>
            ))}
          </div>

          <div className="flex items-center bg-surface-container p-0.5 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setEt0Method('penman-monteith')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                et0Method === 'penman-monteith'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              FAO-56 PM
            </button>
            <button
              type="button"
              onClick={() => setEt0Method('hargreaves')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                et0Method === 'hargreaves'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Hargreaves
            </button>
          </div>
        </div>
      </div>

      {/* Live Inputs Strip */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] bg-surface-container-low px-3 py-2 rounded-2xl border border-outline-variant/20 text-on-surface-variant">
        <span className="font-bold text-on-surface">
          {language === 'hi' ? 'इनपुट डेटा:' : 'Model Inputs:'}
        </span>
        <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest font-semibold">
          {todayDay ? `${todayDay.tempMin}°–${todayDay.tempMax}°C` : `${weather.current.temperature}°C`}
        </span>
        <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest font-semibold">
          RH {todayDay?.relativeHumidity ?? weather.current.relativeHumidity}%
        </span>
        <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest font-semibold">
          {language === 'hi' ? 'हवा' : 'Wind'} {todayDay?.windSpeedKmh ?? weather.current.windSpeed} km/h
        </span>
        <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest font-semibold">
          {language === 'hi' ? 'सौर' : 'Solar'} {todayDay?.solarRadiationMj ?? '—'} MJ/m²/d ({weather.current.solarIrradiance} W/m²)
        </span>
        <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest font-semibold">
          {language === 'hi' ? soilConfig.soilNameHi : soilConfig.soilNameEn} • TAW {balance.tawMm} mm
        </span>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-sm">
        <div className="bg-surface-container-low p-space-md rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {language === 'hi' ? 'दैनिक फसल जल हानि (ETc)' : 'Daily Crop Water Loss'}
            </span>
            <span className="material-symbols-outlined text-secondary text-[1.125rem]" aria-hidden="true">ev_shadow</span>
          </div>
          <div className="mt-space-xs">
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-black text-on-surface">{balance.todayEtcMm}</span>
              <span className="text-xs font-bold text-on-surface-variant">mm/day</span>
            </div>
            <div className="text-[0.7rem] text-on-surface-variant mt-1">
              ET₀ {balance.todayEt0Mm} mm/d × Kc {balance.kc.toFixed(2)}
            </div>
            <div className="text-[0.65rem] text-outline mt-0.5">
              PM: {balance.todayEt0PenmanMm} mm • Hargreaves: {balance.todayEt0HargreavesMm} mm
            </div>
          </div>
        </div>

        <div className={`p-space-md rounded-2xl flex flex-col justify-between border ${statusMeta.classes}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider">
              {language === 'hi' ? 'सटीक सिंचाई घाटा' : 'Exact Irrigation Deficit'}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest text-[10px] font-extrabold shadow-xs shrink-0">
              {language === 'hi' ? statusMeta.badgeHi : statusMeta.badgeEn}
            </span>
          </div>
          <div className="mt-space-xs">
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-black">
                {balance.exactIrrigationDeficitMm.toFixed(1)}
              </span>
              <span className="text-xs font-bold">mm</span>
            </div>
            <div className="text-[0.7rem] opacity-90 mt-1">
              {balance.exactIrrigationDeficitMm > 0
                ? language === 'hi'
                  ? `प्लॉट (${landArea} ${landUnit}): ~${deficitLitersPlot.toLocaleString('en-IN')} लीटर आवश्यक`
                  : `Plot (${landArea} ${landUnit}): ~${deficitLitersPlot.toLocaleString('en-IN')} L required`
                : language === 'hi'
                  ? 'अगले 7 दिनों में अतिरिक्त सिंचाई की आवश्यकता नहीं'
                  : 'No immediate irrigation deficit over 7-day window'}
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low p-space-md rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {language === 'hi' ? '7-दिन शुद्ध जल संतुलन' : '7-Day Net Balance'}
            </span>
            <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">balance</span>
          </div>
          <div className="mt-space-xs">
            <div className="flex items-baseline gap-1">
              <span
                className={`text-2xl font-black ${
                  balance.net7dBalanceMm >= 0 ? 'text-primary' : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {balance.net7dBalanceMm > 0 ? `+${balance.net7dBalanceMm}` : balance.net7dBalanceMm}
              </span>
              <span className="text-xs font-bold text-on-surface-variant">mm</span>
            </div>
            <div className="text-[0.7rem] text-on-surface-variant mt-1">
              {language === 'hi'
                ? `प्रभावी वर्षा: ${balance.total7dEffectiveRainMm} mm बनाम ETc: ${balance.total7dEtcMm} mm`
                : `Eff. Rain: ${balance.total7dEffectiveRainMm} mm vs ETc: ${balance.total7dEtcMm} mm`}
            </div>
            <div className="text-[0.65rem] text-outline mt-0.5">
              {language === 'hi'
                ? `कुल अनुमानित वर्षा: ${balance.total7dRainMm} mm`
                : `Gross forecast rain: ${balance.total7dRainMm} mm`}
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low p-space-md rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {language === 'hi' ? 'जड़-क्षेत्र नमी भंडार' : 'Root-Zone Storage'}
            </span>
            <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">water_drop</span>
          </div>
          <div className="mt-space-xs">
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-black text-on-surface">{balance.projectedEndStorageMm}</span>
              <span className="text-xs font-bold text-on-surface-variant">/ {balance.tawMm} mm</span>
            </div>
            <div className="w-full bg-surface-container-highest h-2 rounded-full overflow-hidden mt-2">
              <div
                className={`h-full rounded-full transition-all ${
                  balance.projected7dDepletionMm >= balance.rawMm ? 'bg-amber-600' : 'bg-primary'
                }`}
                style={{
                  width: `${Math.min(100, Math.round((balance.projectedEndStorageMm / balance.tawMm) * 100))}%`,
                }}
              />
            </div>
            <div className="text-[0.68rem] text-on-surface-variant mt-1">
              {balance.daysUntilStress != null
                ? language === 'hi'
                  ? `दिन ${balance.daysUntilStress + 1} पर RAW सीमा (${balance.rawMm} mm) पार होगी`
                  : `Hits RAW trigger (${balance.rawMm} mm) on Day ${balance.daysUntilStress + 1}`
                : language === 'hi'
                  ? `तनाव सीमा (RAW ${balance.rawMm} mm) के अंदर सुरक्षित`
                  : `Safe above RAW threshold (${balance.rawMm} mm depletion limit)`}
            </div>
          </div>
        </div>
      </div>

      {/* 7-Day Water Balance SVG Chart */}
      <div className="bg-surface-container-low rounded-2xl p-space-md border border-outline-variant/20 flex flex-col gap-space-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-bold text-on-surface">
            {hoveredDayIdx != null && balance.days[hoveredDayIdx] ? (
              <span>
                {balance.days[hoveredDayIdx].label} ({balance.days[hoveredDayIdx].date}): ET₀{' '}
                {balance.days[hoveredDayIdx].et0Mm} mm • ETc {balance.days[hoveredDayIdx].etcMm} mm • Eff. Rain{' '}
                {balance.days[hoveredDayIdx].effectiveRainMm} mm • Storage{' '}
                {balance.days[hoveredDayIdx].storageEndMm} mm ({balance.days[hoveredDayIdx].storagePct}%)
              </span>
            ) : (
              <span>
                {language === 'hi'
                  ? '7-दिवसीय दैनिक जल हानि (ETc), प्रभावी वर्षा एवं मृदा नमी प्रक्षेपवक्र'
                  : '7-Day Daily Crop Loss (ETc) vs Effective Rain & Soil Storage Trajectory'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-space-md font-semibold">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-secondary/75"></span>
              <span>{language === 'hi' ? 'फसल हानि ETc (mm)' : 'Crop Loss ETc (mm)'}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-primary/75"></span>
              <span>{language === 'hi' ? 'प्रभावी वर्षा (mm)' : 'Eff. Rain (mm)'}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-amber-600"></span>
              <span>{language === 'hi' ? 'नमी भंडार (%)' : 'Soil Storage (%)'}</span>
            </span>
          </div>
        </div>

        <div className="w-full h-52 overflow-hidden">
          <svg className="w-full h-full overflow-visible" viewBox="0 0 760 190">
            {[0, 0.5, 1].map((frac, idx) => {
              const mmVal = Number((maxBarMm * frac).toFixed(1));
              const pctVal = Math.round(frac * 100);
              const y = plotTop + plotH - frac * plotH;
              return (
                <g key={`wb-grid-${idx}`}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgW - padRight}
                    y2={y}
                    stroke="#dbe5e0"
                    strokeWidth="1"
                    strokeDasharray="4 4"
                  />
                  <text x={padLeft - 6} y={y + 4} textAnchor="end" className="text-[10px] font-semibold fill-outline">
                    {mmVal}mm
                  </text>
                  <text x={svgW - padRight + 6} y={y + 4} textAnchor="start" className="text-[10px] font-semibold fill-outline">
                    {pctVal}%
                  </text>
                </g>
              );
            })}

            {/* RAW Stress Threshold Line */}
            <line
              x1={padLeft}
              y1={rawThresholdY}
              x2={svgW - padRight}
              y2={rawThresholdY}
              stroke="#d97706"
              strokeWidth="1.2"
              strokeDasharray="5 3"
            />
            <text
              x={svgW - padRight - 4}
              y={Math.max(14, rawThresholdY - 4)}
              textAnchor="end"
              className="text-[9px] font-bold fill-amber-700"
            >
              RAW {rawThresholdPct}%
            </text>

            {/* Bars for ETc & Effective Rain */}
            {balance.days.map((d, i) => {
              const cx = getX(i);
              const etcH = getBarH(d.etcMm);
              const rainH = getBarH(d.effectiveRainMm);
              return (
                <g key={`wb-bars-${i}`}>
                  <rect
                    x={cx - barW - 2}
                    y={plotBottom - etcH}
                    width={barW}
                    height={etcH}
                    rx="3"
                    className="fill-secondary/75"
                  />
                  <rect
                    x={cx + 2}
                    y={plotBottom - rainH}
                    width={barW}
                    height={rainH}
                    rx="3"
                    className="fill-primary/75"
                  />
                </g>
              );
            })}

            {/* Soil Storage % Trend Line */}
            {balance.days.length > 0 && (
              <polyline
                fill="none"
                stroke="#d97706"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={balance.days
                  .map((d, i) => `${getX(i).toFixed(1)},${getStorageY(d.storagePct).toFixed(1)}`)
                  .join(' ')}
              />
            )}

            {balance.days.map((d, i) => {
              const cx = getX(i);
              const sy = getStorageY(d.storagePct);
              const isHovered = hoveredDayIdx === i;
              return (
                <g key={`wb-pt-${i}`}>
                  <circle
                    cx={cx}
                    cy={sy}
                    r={isHovered ? 6 : 4.2}
                    className="fill-amber-600 stroke-white stroke-2 transition-all"
                  />
                  <text x={cx} y={178} textAnchor="middle" className="text-[10px] font-bold fill-outline">
                    {d.label}
                  </text>
                  <rect
                    x={cx - step / 2}
                    y={plotTop - 10}
                    width={step}
                    height={plotH + 35}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredDayIdx(i)}
                    onMouseLeave={() => setHoveredDayIdx(null)}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* 7-Day Daily Breakdown Table */}
        <div className="overflow-x-auto pt-1 border-t border-outline-variant/20">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-outline border-b border-outline-variant/20">
                <th className="py-2 pr-3 font-bold">{language === 'hi' ? 'दिन' : 'Day'}</th>
                <th className="py-2 px-2 font-bold">{language === 'hi' ? 'ताप / RH / हवा' : 'Temp / RH / Wind'}</th>
                <th className="py-2 px-2 font-bold text-right">ET₀ (mm)</th>
                <th className="py-2 px-2 font-bold text-right">ETc (mm)</th>
                <th className="py-2 px-2 font-bold text-right">{language === 'hi' ? 'प्रभावी वर्षा' : 'Eff. Rain'}</th>
                <th className="py-2 px-2 font-bold text-right">{language === 'hi' ? 'शुद्ध संतुलन' : 'Net Bal.'}</th>
                <th className="py-2 pl-2 font-bold text-right">{language === 'hi' ? 'सिंचाई घाटा' : 'Irrig. Deficit'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/15">
              {balance.days.map((d, idx) => (
                <tr key={d.date || idx} className="hover:bg-surface-container-lowest/70 transition-colors">
                  <td className="py-2 pr-3 font-bold text-on-surface whitespace-nowrap">
                    {d.label} <span className="text-[10px] font-normal text-outline">({d.date.slice(5)})</span>
                  </td>
                  <td className="py-2 px-2 text-on-surface-variant whitespace-nowrap">
                    {d.tempMin}–{d.tempMax}°C • {d.relativeHumidity}% • {d.windSpeedKmh} km/h
                  </td>
                  <td className="py-2 px-2 text-right font-semibold text-on-surface">{d.et0Mm.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right font-bold text-secondary">{d.etcMm.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right font-semibold text-primary">
                    {d.effectiveRainMm.toFixed(1)}{' '}
                    {d.rainMm > 0 && (
                      <span className="text-[10px] text-outline font-normal">({d.rainMm})</span>
                    )}
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-bold ${
                      d.dailyNetBalanceMm >= 0 ? 'text-primary' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {d.dailyNetBalanceMm > 0 ? `+${d.dailyNetBalanceMm.toFixed(1)}` : d.dailyNetBalanceMm.toFixed(1)}
                  </td>
                  <td className="py-2 pl-2 text-right font-extrabold">
                    {d.irrigationDeficitMm > 0 ? (
                      <span className="text-red-700 dark:text-red-400">{d.irrigationDeficitMm.toFixed(1)} mm</span>
                    ) : (
                      <span className="text-outline font-semibold">0.0 mm</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
