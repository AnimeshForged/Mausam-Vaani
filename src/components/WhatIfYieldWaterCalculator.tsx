'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { SpeechHandler } from '@/lib/speechService';
import {
  IRRIGATION_METHODS,
  IrrigationMethodId,
  WHAT_IF_CROPS,
  compareWhatIfSwitch,
  simulateTodayIrrigation,
  toAcres,
} from '@/lib/whatIfCalculatorService';

type CalculatorMode = 'switch' | 'today';

interface SwitchPreset {
  id: string;
  labelEn: string;
  labelHi: string;
  fromCropId: string;
  toCropId: string;
  fromMethodId: IrrigationMethodId;
  toMethodId: IrrigationMethodId;
}

const SWITCH_PRESETS: SwitchPreset[] = [
  {
    id: 'flood-to-drip-wheat',
    labelEn: 'Flood → Drip (Wheat)',
    labelHi: 'फ्लड → ड्रिप (गेहूं)',
    fromCropId: 'wheat',
    toCropId: 'wheat',
    fromMethodId: 'flood',
    toMethodId: 'drip',
  },
  {
    id: 'paddy-to-maize',
    labelEn: 'Paddy → Maize',
    labelHi: 'धान → मक्का',
    fromCropId: 'rice',
    toCropId: 'maize',
    fromMethodId: 'flood',
    toMethodId: 'furrow',
  },
  {
    id: 'flood-to-sprinkler',
    labelEn: 'Flood → Sprinkler (Mustard)',
    labelHi: 'फ्लड → फव्वारा (सरसों)',
    fromCropId: 'mustard',
    toCropId: 'mustard',
    fromMethodId: 'flood',
    toMethodId: 'sprinkler',
  },
  {
    id: 'paddy-to-soybean',
    labelEn: 'Paddy → Soybean (Drip)',
    labelHi: 'धान → सोयाबीन (ड्रिप)',
    fromCropId: 'rice',
    toCropId: 'soybean',
    fromMethodId: 'flood',
    toMethodId: 'drip',
  },
];

export default function WhatIfYieldWaterCalculator() {
  const {
    language,
    soilConfig,
    weather,
    playSpeech,
    stopSpeech,
    isPlayingAudio,
  } = useApp();

  const initialAcres = useMemo(
    () => Number(toAcres(soilConfig.landArea || 2, soilConfig.landUnit || 'acres').toFixed(1)),
    [soilConfig.landArea, soilConfig.landUnit]
  );

  const [calcMode, setCalcMode] = useState<CalculatorMode>('switch');
  const [areaAcres, setAreaAcres] = useState<number>(initialAcres);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Switch Mode state
  const [fromCropId, setFromCropId] = useState<string>('rice');
  const [toCropId, setToCropId] = useState<string>('maize');
  const [fromMethodId, setFromMethodId] = useState<IrrigationMethodId>('flood');
  const [toMethodId, setToMethodId] = useState<IrrigationMethodId>('furrow');

  // Today's X mm Irrigation Mode state
  const [todayCropId, setTodayCropId] = useState<string>('wheat');
  const [todayMethodId, setTodayMethodId] = useState<IrrigationMethodId>('flood');
  const [irrigationDepthMm, setIrrigationDepthMm] = useState<number>(35);

  const switchResult = useMemo(
    () =>
      compareWhatIfSwitch({
        fromCropId,
        toCropId,
        fromMethodId,
        toMethodId,
        areaAcres,
        waterSource: soilConfig.waterSource || 'tubewell',
      }),
    [fromCropId, toCropId, fromMethodId, toMethodId, areaAcres, soilConfig.waterSource]
  );

  const todayResult = useMemo(
    () =>
      simulateTodayIrrigation({
        cropId: todayCropId,
        methodId: todayMethodId,
        irrigationDepthMm,
        areaAcres,
        waterSource: soilConfig.waterSource || 'tubewell',
        soilType: soilConfig.soilType || 'medium',
        weather,
      }),
    [todayCropId, todayMethodId, irrigationDepthMm, areaAcres, soilConfig.waterSource, soilConfig.soilType, weather]
  );

  const applyPreset = (preset: SwitchPreset) => {
    setFromCropId(preset.fromCropId);
    setToCropId(preset.toCropId);
    setFromMethodId(preset.fromMethodId);
    setToMethodId(preset.toMethodId);
  };

  const toggleVoiceSummary = () => {
    SpeechHandler.prewarmAudio();
    if (isSpeaking && isPlayingAudio) {
      stopSpeech();
      setIsSpeaking(false);
      return;
    }
    setIsSpeaking(true);
    const script =
      calcMode === 'switch'
        ? language === 'hi'
          ? switchResult.summaryHi
          : switchResult.summaryEn
        : language === 'hi'
        ? todayResult.recommendationHi
        : todayResult.recommendationEn;

    playSpeech(script, language === 'hi' ? 'hi-IN' : 'en-IN');
  };

  const maxWaterBar = Math.max(
    0.5,
    switchResult.baseline.grossWaterLakhLiters,
    switchResult.alternative.grossWaterLakhLiters
  );
  const maxProfitBar = Math.max(
    1000,
    Math.abs(switchResult.baseline.netProfitInr),
    Math.abs(switchResult.alternative.netProfitInr)
  );

  return (
    <section className="bg-surface-container-lowest rounded-3xl p-space-md sm:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-sm pb-space-sm border-b border-surface-container">
        <div className="flex items-start gap-space-sm">
          <div className="w-11 h-11 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">calculate</span>
          </div>
          <div className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                {language === 'hi' ? 'निर्णय सिम्युलेटर' : 'What-If Simulator'}
              </span>
              <span className="text-[11px] text-outline font-medium">
                {soilConfig.soilNameEn} • {soilConfig.waterSource}
              </span>
            </div>
            <h2 className="font-headline-md text-lg sm:text-xl font-extrabold text-on-surface mt-0.5">
              {language === 'hi'
                ? '"यदि मैं बदलूं या X मिमी सिंचाई करूं" — जल एवं आय कैलकुलेटर'
                : 'Interactive "What-If" Yield & Water Savings Calculator'}
            </h2>
            <p className="font-body-sm text-xs sm:text-sm text-on-surface-variant">
              {language === 'hi'
                ? 'देखें कि फ्लड से ड्रिप, धान से मक्का बदलने या आज X मिमी सिंचाई करने पर कितना पानी और पैसा बचेगा।'
                : 'Calculate exact water (Liters), pumping cost (₹), and net yield return when switching Flood → Drip, Paddy → Maize, or irrigating X mm today.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
          <div className="flex items-center bg-surface-container p-1 rounded-2xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setCalcMode('switch')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                calcMode === 'switch'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">swap_horiz</span>
              <span>{language === 'hi' ? 'फसल / विधि बदलें' : 'Switch Method / Crop'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCalcMode('today')}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                calcMode === 'today'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">water_drop</span>
              <span>{language === 'hi' ? 'आज X मिमी सिंचाई' : 'Irrigate X mm Today'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={toggleVoiceSummary}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              isSpeaking && isPlayingAudio
                ? 'bg-red-600 text-white animate-pulse'
                : 'bg-surface-container-high hover:bg-surface-container text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {isSpeaking && isPlayingAudio ? 'stop_circle' : 'volume_up'}
            </span>
            <span>{language === 'hi' ? 'सुनें' : 'Listen'}</span>
          </button>
        </div>
      </div>

      {/* Shared Plot Size Input */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-container-low px-space-md py-2.5 rounded-2xl border border-outline-variant/25 text-xs">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[18px]" aria-hidden="true">straighten</span>
          <span className="font-bold text-on-surface">
            {language === 'hi' ? 'खेत का क्षेत्रफल (एकड़):' : 'Plot Area (Acres):'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {[1, 2, 5, 10].map(presetAc => (
            <button
              key={presetAc}
              type="button"
              onClick={() => setAreaAcres(presetAc)}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                areaAcres === presetAc
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              {presetAc} {language === 'hi' ? 'एकड़' : 'ac'}
            </button>
          ))}
          <input
            type="number"
            min={0.25}
            max={250}
            step={0.5}
            value={areaAcres}
            onChange={e => setAreaAcres(Math.max(0.25, Number(e.target.value) || 0.25))}
            aria-label={language === 'hi' ? 'एकड़' : 'Acres'}
            className="w-20 px-2.5 py-1 rounded-lg bg-surface-container-lowest border border-outline-variant/40 font-mono font-bold text-on-surface text-center focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      {calcMode === 'switch' ? (
        <div className="flex flex-col gap-space-md">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-on-surface-variant mr-1">
              {language === 'hi' ? 'त्वरित विकल्प:' : 'Quick Scenarios:'}
            </span>
            {SWITCH_PRESETS.map(p => {
              const isActive =
                fromCropId === p.fromCropId &&
                toCropId === p.toCropId &&
                fromMethodId === p.fromMethodId &&
                toMethodId === p.toMethodId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high border border-outline-variant/30'
                  }`}
                >
                  {language === 'hi' ? p.labelHi : p.labelEn}
                </button>
              );
            })}
          </div>

          {/* From vs To Selectors */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm">
            <div className="rounded-2xl p-space-md bg-surface-container-low border border-outline-variant/30 flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-outline">
                {language === 'hi' ? 'वर्तमान तरीका (Baseline)' : 'Current Practice (Baseline)'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={fromCropId}
                  onChange={e => setFromCropId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-xs font-bold text-on-surface cursor-pointer"
                >
                  {WHAT_IF_CROPS.map(c => (
                    <option key={c.id} value={c.id}>
                      {language === 'hi' ? c.nameHi : c.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={fromMethodId}
                  onChange={e => setFromMethodId(e.target.value as IrrigationMethodId)}
                  className="px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-xs font-bold text-on-surface cursor-pointer"
                >
                  {IRRIGATION_METHODS.map(m => (
                    <option key={m.id} value={m.id}>
                      {language === 'hi' ? m.nameHi : m.nameEn} ({Math.round(m.applicationEfficiency * 100)}%)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-2xl p-space-md bg-primary/5 border border-primary/25 flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                {language === 'hi' ? 'प्रस्तावित बदलाव (What-If Target)' : 'Proposed Switch (What-If Target)'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={toCropId}
                  onChange={e => setToCropId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-surface-container-lowest border border-primary/30 text-xs font-bold text-on-surface cursor-pointer"
                >
                  {WHAT_IF_CROPS.map(c => (
                    <option key={c.id} value={c.id}>
                      {language === 'hi' ? c.nameHi : c.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  value={toMethodId}
                  onChange={e => setToMethodId(e.target.value as IrrigationMethodId)}
                  className="px-3 py-2 rounded-xl bg-surface-container-lowest border border-primary/30 text-xs font-bold text-on-surface cursor-pointer"
                >
                  {IRRIGATION_METHODS.map(m => (
                    <option key={m.id} value={m.id}>
                      {language === 'hi' ? m.nameHi : m.nameEn} ({Math.round(m.applicationEfficiency * 100)}%)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Headline Savings KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
            <div className="rounded-2xl p-space-md bg-sky-50/70 border border-sky-200 flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-800">
                {language === 'hi' ? 'बचाया गया पानी' : 'Water Saved'}
              </span>
              <span className="font-mono font-extrabold text-xl sm:text-2xl text-sky-900">
                {switchResult.waterSavedLakhLiters >= 0 ? '' : '+'}
                {Math.abs(switchResult.waterSavedLakhLiters)} {language === 'hi' ? 'लाख ली.' : 'Lakh L'}
              </span>
              <span className="text-xs text-sky-800 font-semibold">
                {switchResult.waterSavedMm >= 0
                  ? `${switchResult.waterSavedMm} mm (${switchResult.waterSavedPct}% ${language === 'hi' ? 'कम पंपिंग' : 'less pumped'})`
                  : `${Math.abs(switchResult.waterSavedMm)} mm ${language === 'hi' ? 'अधिक' : 'extra'}`}
              </span>
            </div>

            <div className="rounded-2xl p-space-md bg-emerald-50/70 border border-emerald-200 flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                {language === 'hi' ? 'पंपिंग व शुद्ध आय लाभ' : 'Net Money Saved / Gained'}
              </span>
              <span className="font-mono font-extrabold text-xl sm:text-2xl text-emerald-900">
                {switchResult.netBenefitDeltaInr >= 0 ? '+' : '-'}₹
                {Math.abs(switchResult.netBenefitDeltaInr).toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-emerald-800 font-semibold">
                {language === 'hi'
                  ? `पंपिंग बचत: ₹${switchResult.pumpingCostSavedInr.toLocaleString('en-IN')}`
                  : `Pumping saved: ₹${switchResult.pumpingCostSavedInr.toLocaleString('en-IN')} / season`}
              </span>
            </div>

            <div className="rounded-2xl p-space-md bg-surface-container-low border border-outline-variant/30 flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-outline">
                {language === 'hi' ? 'अनुमानित उपज अंतर' : 'Estimated Yield Impact'}
              </span>
              <span className="font-mono font-extrabold text-xl sm:text-2xl text-on-surface">
                {switchResult.alternative.estimatedYieldQ} {language === 'hi' ? 'क्विं.' : 'Q'}
              </span>
              <span className="text-xs text-on-surface-variant font-semibold">
                {language === 'hi'
                  ? `बनाम ${switchResult.baseline.estimatedYieldQ} क्विं. (${switchResult.yieldDeltaQ >= 0 ? '+' : ''}${switchResult.yieldDeltaQ})`
                  : `vs ${switchResult.baseline.estimatedYieldQ} Q baseline (${switchResult.yieldDeltaQ >= 0 ? '+' : ''}${switchResult.yieldDeltaQ} Q)`}
              </span>
            </div>
          </div>

          {/* Visual Comparison Bars */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm bg-surface-container-low rounded-2xl p-space-md border border-outline-variant/25">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-bold text-on-surface">
                {language === 'hi' ? 'मौसमी जल उपयोग (लाख लीटर)' : 'Seasonal Water Pumped (Lakh Liters)'}
              </span>
              {[
                { label: language === 'hi' ? 'वर्तमान' : 'Current', val: switchResult.baseline.grossWaterLakhLiters, color: 'bg-outline/70' },
                { label: language === 'hi' ? 'प्रस्तावित' : 'Proposed', val: switchResult.alternative.grossWaterLakhLiters, color: 'bg-sky-600' },
              ].map(row => (
                <div key={row.label} className="flex items-center gap-2 text-xs">
                  <span className="w-20 font-semibold text-on-surface-variant truncate">{row.label}</span>
                  <div className="flex-1 h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${Math.max(6, Math.round((row.val / maxWaterBar) * 100))}%` }}
                    />
                  </div>
                  <span className="w-16 text-right font-mono font-bold text-on-surface">{row.val} L</span>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-bold text-on-surface">
                {language === 'hi' ? 'अनुमानित शुद्ध लाभ (₹ / सीजन)' : 'Estimated Net Return (₹ / Season)'}
              </span>
              {[
                { label: language === 'hi' ? 'वर्तमान' : 'Current', val: switchResult.baseline.netProfitInr, color: 'bg-outline/70' },
                { label: language === 'hi' ? 'प्रस्तावित' : 'Proposed', val: switchResult.alternative.netProfitInr, color: 'bg-primary' },
              ].map(row => (
                <div key={row.label} className="flex items-center gap-2 text-xs">
                  <span className="w-20 font-semibold text-on-surface-variant truncate">{row.label}</span>
                  <div className="flex-1 h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${Math.max(8, Math.round((Math.max(0, row.val) / maxProfitBar) * 100))}%` }}
                    />
                  </div>
                  <span className="w-24 text-right font-mono font-bold text-on-surface">
                    ₹{row.val.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs font-medium text-primary bg-primary/8 px-3.5 py-2.5 rounded-xl border border-primary/20">
            {language === 'hi' ? switchResult.summaryHi : switchResult.summaryEn}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-space-md">
          {/* Today X mm Controls */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-space-sm bg-surface-container-low p-space-md rounded-2xl border border-outline-variant/30">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold uppercase text-outline">
                {language === 'hi' ? 'फसल चुनें' : 'Select Crop'}
              </label>
              <select
                value={todayCropId}
                onChange={e => setTodayCropId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-xs font-bold text-on-surface cursor-pointer"
              >
                {WHAT_IF_CROPS.map(c => (
                  <option key={c.id} value={c.id}>
                    {language === 'hi' ? c.nameHi : c.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold uppercase text-outline">
                {language === 'hi' ? 'सिंचाई विधि' : 'Irrigation Method'}
              </label>
              <select
                value={todayMethodId}
                onChange={e => setTodayMethodId(e.target.value as IrrigationMethodId)}
                className="px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-xs font-bold text-on-surface cursor-pointer"
              >
                {IRRIGATION_METHODS.map(m => (
                  <option key={m.id} value={m.id}>
                    {language === 'hi' ? m.nameHi : m.nameEn} ({Math.round(m.applicationEfficiency * 100)}%)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase text-outline">
                <span>{language === 'hi' ? 'आज सिंचाई गहराई' : 'Irrigation Depth Today'}</span>
                <span className="font-mono text-primary text-xs">{irrigationDepthMm} mm</span>
              </div>
              <input
                type="range"
                min={0}
                max={80}
                step={5}
                value={irrigationDepthMm}
                onChange={e => setIrrigationDepthMm(Number(e.target.value))}
                className="w-full accent-primary cursor-pointer mt-1.5"
              />
              <div className="flex justify-between text-[10px] text-outline font-mono">
                <span>0 mm</span>
                <span>40 mm</span>
                <span>80 mm</span>
              </div>
            </div>
          </div>

          {/* Today Simulation Outputs */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-space-sm">
            <div className="rounded-2xl p-space-md bg-sky-50/70 border border-sky-200 flex flex-col gap-0.5">
              <span className="text-[10px] font-bold uppercase text-sky-800">
                {language === 'hi' ? 'कुल पंप पानी' : 'Gross Water Pumped'}
              </span>
              <span className="font-mono font-extrabold text-lg text-sky-900">
                {todayResult.grossWaterLiters.toLocaleString('en-IN')} L
              </span>
              <span className="text-[11px] text-sky-800">
                {todayResult.grossAppliedMm} mm ({todayResult.grossWaterCubicM} m³)
              </span>
            </div>

            <div className="rounded-2xl p-space-md bg-surface-container-low border border-outline-variant/30 flex flex-col gap-0.5">
              <span className="text-[10px] font-bold uppercase text-outline">
                {language === 'hi' ? 'पंपिंग लागत' : 'Pumping Cost'}
              </span>
              <span className="font-mono font-extrabold text-lg text-on-surface">
                ₹{todayResult.pumpingCostInr.toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-on-surface-variant">
                {soilConfig.waterSource} • {areaAcres} {language === 'hi' ? 'एकड़' : 'acres'}
              </span>
            </div>

            <div className="rounded-2xl p-space-md bg-emerald-50/70 border border-emerald-200 flex flex-col gap-0.5">
              <span className="text-[10px] font-bold uppercase text-emerald-800">
                {language === 'hi' ? 'संरक्षित उपज मूल्य' : 'Yield Value Protected'}
              </span>
              <span className="font-mono font-extrabold text-lg text-emerald-900">
                ₹{todayResult.estimatedRevenueProtectedInr.toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-emerald-800">
                +{todayResult.yieldProtectedPct}% {language === 'hi' ? 'उपज सुरक्षा' : 'stress buffer'}
              </span>
            </div>

            <div className="rounded-2xl p-space-md bg-amber-50/70 border border-amber-200 flex flex-col gap-0.5">
              <span className="text-[10px] font-bold uppercase text-amber-900">
                {language === 'hi' ? '7-दिन मांग बनाम वर्षा' : '7d ET Demand vs Rain'}
              </span>
              <span className="font-mono font-extrabold text-lg text-amber-950">
                {todayResult.projected7dEtcMm} / {todayResult.projected7dRainMm} mm
              </span>
              <span className="text-[11px] text-amber-900">
                {todayResult.leachingLossMm > 0
                  ? `${todayResult.leachingLossMm} mm ${language === 'hi' ? 'रिसाव हानि' : 'leach loss'}`
                  : language === 'hi'
                  ? 'जड़ क्षेत्र में सुरक्षित'
                  : 'Retained in root zone'}
              </span>
            </div>
          </div>

          <p className="text-xs font-medium text-primary bg-primary/8 px-3.5 py-2.5 rounded-xl border border-primary/20">
            {language === 'hi' ? todayResult.recommendationHi : todayResult.recommendationEn}
          </p>
        </div>
      )}
    </section>
  );
}
