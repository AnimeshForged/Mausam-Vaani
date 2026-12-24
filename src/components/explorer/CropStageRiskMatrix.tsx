'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  CROP_RISK_PROFILES,
  HazardAssessment,
  HazardType,
  RiskTier,
  StressScenarioPreset,
  evaluateCropStageRiskMatrix,
} from '@/lib/cropStageRiskService';

const MONTH_OPTIONS: Array<{ value: number; labelEn: string; labelHi: string }> = [
  { value: 0, labelEn: 'Auto (Forecast Date)', labelHi: 'स्वतः (पूर्वानुमान माह)' },
  { value: 1, labelEn: 'January (Rabi Frost)', labelHi: 'जनवरी (शीतलहर/पाला)' },
  { value: 2, labelEn: 'February (Anthesis)', labelHi: 'फरवरी (फूल अवस्था)' },
  { value: 3, labelEn: 'March (Terminal Heat)', labelHi: 'मार्च (टर्मिनल हीट)' },
  { value: 4, labelEn: 'April (Harvest/Squall)', labelHi: 'अप्रैल (कटाई/आंधी)' },
  { value: 5, labelEn: 'May (Pre-Monsoon)', labelHi: 'मई (लू/मानसून पूर्व)' },
  { value: 6, labelEn: 'June (Kharif Sowing)', labelHi: 'जून (खरीफ बुवाई)' },
  { value: 9, labelEn: 'September (Kharif Pod)', labelHi: 'सितंबर (फली/बाली)' },
  { value: 10, labelEn: 'October (Harvest)', labelHi: 'अक्टूबर (कटाई)' },
  { value: 12, labelEn: 'December (Early Cold)', labelHi: 'दिसंबर (प्रारंभिक ठंड)' },
];

const SCENARIO_PRESETS: Array<{
  id: StressScenarioPreset;
  labelEn: string;
  labelHi: string;
  icon: string;
}> = [
  { id: 'live', labelEn: 'Live 7-Day Telemetry', labelHi: 'लाइव 7-दिन पूर्वानुमान', icon: 'sensors' },
  { id: 'march-heat', labelEn: 'March Terminal Heat (>34°C)', labelHi: 'मार्च टर्मिनल हीट (>34°C)', icon: 'local_fire_department' },
  { id: 'jan-frost', labelEn: 'Radiative Frost (1°C)', labelHi: 'पाला / शीतलहर (1°C)', icon: 'ac_unit' },
  { id: 'hail-squall', labelEn: 'Hailstorm Squall (Code 96)', labelHi: 'ओलावृष्टि तूफ़ान (Code 96)', icon: 'weather_hail' },
];

const HAZARD_META: Record<
  HazardType,
  { icon: string; titleEn: string; titleHi: string; accent: string }
> = {
  frost: {
    icon: 'ac_unit',
    titleEn: 'Frost & Cold Wave',
    titleHi: 'पाला एवं शीतलहर',
    accent: 'text-sky-700 dark:text-sky-300',
  },
  hail: {
    icon: 'weather_hail',
    titleEn: 'Hail & Squall Lodging',
    titleHi: 'ओलावृष्टि एवं आंधी',
    accent: 'text-indigo-700 dark:text-indigo-300',
  },
  heatwave: {
    icon: 'local_fire_department',
    titleEn: 'Heatwave & Terminal Heat',
    titleHi: 'लू एवं टर्मिनल हीट',
    accent: 'text-orange-700 dark:text-orange-300',
  },
};

const TIER_STYLES: Record<
  RiskTier,
  {
    labelEn: string;
    labelHi: string;
    badge: string;
    cell: string;
    border: string;
  }
> = {
  safe: {
    labelEn: 'Safe',
    labelHi: 'सुरक्षित',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    cell: 'bg-emerald-50/70 text-emerald-900 border-emerald-200/80 hover:bg-emerald-100/80',
    border: 'border-emerald-200',
  },
  watch: {
    labelEn: 'Watch',
    labelHi: 'सतर्क',
    badge: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    cell: 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100',
    border: 'border-amber-300',
  },
  high: {
    labelEn: 'High Risk',
    labelHi: 'उच्च जोखिम',
    badge: 'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
    cell: 'bg-orange-100/90 text-orange-950 border-orange-300 hover:bg-orange-200/70',
    border: 'border-orange-300',
  },
  critical: {
    labelEn: 'Critical Damage',
    labelHi: 'गंभीर क्षति',
    badge: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
    cell: 'bg-red-100 text-red-950 border-red-400 hover:bg-red-200/80 font-bold',
    border: 'border-red-300',
  },
};

function formatShortDate(isoDate: string): string {
  try {
    const dt = new Date(isoDate);
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  } catch {
    return isoDate;
  }
}

export default function CropStageRiskMatrix() {
  const { weather, location, language } = useApp();

  const [selectedCropId, setSelectedCropId] = useState<string>('wheat');
  const [selectedStageId, setSelectedStageId] = useState<string>('flowering-grain-filling');
  const [scenario, setScenario] = useState<StressScenarioPreset>('live');
  const [overrideMonth, setOverrideMonth] = useState<number>(0);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);

  const selectedCropProfile = useMemo(
    () => CROP_RISK_PROFILES.find(c => c.id === selectedCropId) || CROP_RISK_PROFILES[0],
    [selectedCropId]
  );

  const handleCropChange = (cropId: string) => {
    setSelectedCropId(cropId);
    const nextCrop = CROP_RISK_PROFILES.find(c => c.id === cropId);
    if (nextCrop) {
      setSelectedStageId(nextCrop.defaultStageId);
    }
    setSelectedDayIdx(0);
  };

  const report = useMemo(
    () =>
      evaluateCropStageRiskMatrix({
        weather,
        cropId: selectedCropId,
        stageId: selectedStageId,
        scenario,
        overrideMonth: overrideMonth > 0 ? overrideMonth : null,
      }),
    [weather, selectedCropId, selectedStageId, scenario, overrideMonth]
  );

  const activeDay = report.days[selectedDayIdx] || report.days[0];
  const monthName = new Date(2026, report.evaluationMonth - 1, 1).toLocaleString(
    language === 'hi' ? 'hi-IN' : 'en-IN',
    { month: 'long' }
  );

  const peakCards: HazardAssessment[] = [
    report.peakFrost,
    report.peakHail,
    report.peakHeatwave,
  ];

  const triggeredPeakHazards = peakCards.filter(h => h.tier !== 'safe');
  const overallStyle = TIER_STYLES[report.overallPeakTier];

  return (
    <section className="bg-surface-container-lowest rounded-3xl p-space-md sm:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      {/* Header & Crop/Stage Controls */}
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-space-md pb-space-sm border-b border-surface-container">
        <div className="flex flex-col gap-1 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold uppercase tracking-wider">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">grid_on</span>
              {language === 'hi' ? 'फसल-अवस्था जोखिम मैट्रिक्स' : 'Agronomist Phenology Risk Matrix'}
            </span>
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${overallStyle.badge}`}>
              {language === 'hi' ? overallStyle.labelHi : overallStyle.labelEn}
            </span>
            {report.stage.criticalMonths.includes(report.evaluationMonth) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[11px] font-bold">
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">event_busy</span>
                {language === 'hi'
                  ? `${monthName}: संवेदनशील अवस्था अवधि`
                  : `${monthName}: Peak Sensitivity Window`}
              </span>
            )}
          </div>

          <h2 className="font-headline-md text-lg sm:text-xl font-extrabold text-on-surface mt-0.5">
            {language === 'hi'
              ? 'पाला, ओलावृष्टि एवं हीटवेव फसल-अवस्था जोखिम मैट्रिक्स'
              : 'Frost, Hail & Heatwave Crop-Stage Risk Matrix'}
          </h2>
          <p className="font-body-sm text-xs sm:text-sm text-on-surface-variant">
            {language === 'hi'
              ? `${location.district || location.name} के लिए सामान्य अलर्ट की बजाय फसल और उसकी अवस्था के सटीक जैविक क्षति सीमा (Thresholds) की जांच करें।`
              : `Evaluates stage-specific biological damage thresholds (e.g., terminal heat > 34°C in March for Wheat flowering) against 7-day telemetry for ${location.district || location.name}.`}
          </p>
        </div>

        {/* Selectors */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 shrink-0">
          <div className="flex flex-col gap-0.5">
            <label
              htmlFor="crop-risk-select"
              className="text-[10px] font-bold uppercase tracking-wider text-outline px-1"
            >
              {language === 'hi' ? 'फसल चुनें' : 'Select Crop'}
            </label>
            <select
              id="crop-risk-select"
              value={selectedCropId}
              onChange={e => handleCropChange(e.target.value)}
              className="px-3 py-2 bg-surface-container text-on-surface font-bold text-xs rounded-xl border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
            >
              {CROP_RISK_PROFILES.map(c => (
                <option key={c.id} value={c.id}>
                  {language === 'hi' ? c.nameHi : c.nameEn} ({language === 'hi' ? c.seasonHi : c.seasonEn})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-0.5">
            <label
              htmlFor="crop-month-context"
              className="text-[10px] font-bold uppercase tracking-wider text-outline px-1"
            >
              {language === 'hi' ? 'माह संदर्भ (ऋतु)' : 'Month Context'}
            </label>
            <select
              id="crop-month-context"
              value={overrideMonth}
              onChange={e => setOverrideMonth(Number(e.target.value))}
              className="px-3 py-2 bg-surface-container text-on-surface font-semibold text-xs rounded-xl border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
            >
              {MONTH_OPTIONS.map(m => (
                <option key={m.value} value={m.value}>
                  {language === 'hi' ? m.labelHi : m.labelEn}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Stage Pills & Scenario Stress-Test Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-on-surface-variant mr-1">
            {language === 'hi' ? 'फसल अवस्था:' : 'Growth Stage:'}
          </span>
          {selectedCropProfile.stages.map(st => {
            const active = st.id === report.stage.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStageId(st.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high border border-outline-variant/30'
                }`}
              >
                <span>{language === 'hi' ? st.nameHi : st.nameEn}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-md ${active ? 'bg-white/20 text-white' : 'bg-surface-container text-outline'}`}>
                  {language === 'hi' ? st.typicalWindowHi : st.typicalWindowEn}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-surface-container-low p-1 rounded-2xl border border-outline-variant/20">
          {SCENARIO_PRESETS.map(p => {
            const active = scenario === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setScenario(p.id);
                  if (p.id === 'march-heat') setOverrideMonth(3);
                  else if (p.id === 'jan-frost') setOverrideMonth(1);
                  else if (p.id === 'live') setOverrideMonth(0);
                }}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  active
                    ? 'bg-surface-container-lowest text-primary shadow-xs border border-primary/20'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">{p.icon}</span>
                <span>{language === 'hi' ? p.labelHi : p.labelEn}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Triggered Damage Flag Banner */}
      {triggeredPeakHazards.length > 0 ? (
        <div className="rounded-2xl p-space-sm sm:p-space-md bg-secondary-fixed/50 border border-secondary/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-secondary text-[1.4rem] mt-0.5 shrink-0" aria-hidden="true">
              warning
            </span>
            <div className="flex flex-col text-xs">
              <span className="font-extrabold text-on-secondary-fixed">
                {language === 'hi'
                  ? `${report.crop.nameHi} (${report.stage.nameHi}) में ${triggeredPeakHazards.length} क्षति सीमा पार`
                  : `Stage Threshold Alert: ${report.crop.nameEn} – ${report.stage.nameEn} (${monthName})`}
              </span>
              <span className="text-on-secondary-fixed-variant font-medium mt-0.5">
                {triggeredPeakHazards
                  .map(h => (language === 'hi' ? h.triggeredRuleHi : h.triggeredRuleEn))
                  .join(' • ')}
              </span>
            </div>
          </div>
          {scenario !== 'live' && (
            <button
              type="button"
              onClick={() => {
                setScenario('live');
                setOverrideMonth(0);
              }}
              className="px-3 py-1 rounded-xl bg-surface-container-lowest text-secondary font-bold text-[11px] border border-secondary/30 hover:bg-white cursor-pointer shrink-0 self-start sm:self-center"
            >
              {language === 'hi' ? 'लाइव डेटा पर लौटें' : 'Reset to Live Forecast'}
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl p-space-sm bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
          <span className="material-symbols-outlined text-emerald-700 text-[1.25rem]" aria-hidden="true">verified</span>
          <span>
            {language === 'hi'
              ? `वर्तमान 7-दिवसीय पूर्वानुमान में ${report.crop.nameHi} (${report.stage.nameHi}) के लिए पाला, ओला या लू की कोई क्षति सीमा पार नहीं हुई है।`
              : `No frost, hail, or terminal heat thresholds breached in the active 7-day window for ${report.crop.nameEn} (${report.stage.nameEn}).`}
          </span>
        </div>
      )}

      {/* 3-Hazard Stage Threshold Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-space-sm">
        {peakCards.map(item => {
          const meta = HAZARD_META[item.hazard];
          const tierUi = TIER_STYLES[item.tier];
          return (
            <div
              key={item.hazard}
              className={`rounded-2xl p-space-md bg-surface-container-low border ${tierUi.border} flex flex-col justify-between gap-2`}
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`material-symbols-outlined text-[1.25rem] ${meta.accent}`} aria-hidden="true">
                      {meta.icon}
                    </span>
                    <span className="font-bold text-xs sm:text-sm text-on-surface truncate">
                      {language === 'hi' ? meta.titleHi : meta.titleEn}
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${tierUi.badge}`}>
                    {language === 'hi' ? tierUi.labelHi : tierUi.labelEn}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2 pt-1">
                  <span className="font-mono font-extrabold text-lg text-on-surface">
                    {item.observedValueLabel}
                  </span>
                  <span className="text-[11px] font-semibold text-on-surface-variant text-right">
                    {language === 'hi' ? item.thresholdLabelHi : item.thresholdLabelEn}
                  </span>
                </div>

                <p className="text-xs font-semibold text-on-surface leading-snug">
                  {language === 'hi' ? item.damageMechanismHi : item.damageMechanismEn}
                </p>
              </div>

              <div className="pt-2 border-t border-outline-variant/30 text-[11px] text-primary font-medium flex items-start gap-1.5">
                <span className="material-symbols-outlined text-[15px] shrink-0 mt-0.5" aria-hidden="true">
                  medical_services
                </span>
                <span>{language === 'hi' ? item.actionProtocolHi : item.actionProtocolEn}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 7-Day x 3-Hazard Crop-Stage Risk Matrix Grid */}
      <div className="flex flex-col gap-space-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold text-on-surface flex items-center gap-1.5">
            <span className="material-symbols-outlined text-primary text-[1.1rem]" aria-hidden="true">table_chart</span>
            {language === 'hi'
              ? '7-दिवसीय क्षति सीमा मैट्रिक्स (विवरण हेतु किसी दिन पर क्लिक करें)'
              : '7-Day Crop-Stage Risk Matrix (Click any day to inspect thresholds)'}
          </h3>
          <span className="text-[11px] text-on-surface-variant">
            {scenario === 'live'
              ? language === 'hi'
                ? 'स्रोत: Open-Meteo 7-दिन ग्रिड'
                : 'Source: Open-Meteo 7-Day Forecast'
              : language === 'hi'
              ? 'सिमुलेटेड तनाव परीक्षण मोड'
              : 'Simulated Agronomic Stress-Test Mode'}
          </span>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-surface-container-high">
          <table className="w-full min-w-[680px] text-left border-collapse">
            <thead>
              <tr className="bg-surface-container text-[11px] text-on-surface-variant">
                <th className="p-2.5 font-bold uppercase tracking-wider w-44">
                  {language === 'hi' ? 'जोखिम प्रकार / सीमा' : 'Hazard / Threshold'}
                </th>
                {report.days.map((d, idx) => {
                  const isSelected = idx === selectedDayIdx;
                  return (
                    <th key={d.date} className="p-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => setSelectedDayIdx(idx)}
                        className={`w-full px-2 py-1.5 rounded-xl flex flex-col items-center transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-primary text-on-primary shadow-xs'
                            : 'hover:bg-surface-container-high text-on-surface'
                        }`}
                      >
                        <span className="font-bold text-xs">
                          {language === 'hi' ? d.dayLabelHi : d.dayLabelEn}
                        </span>
                        <span className={`text-[10px] ${isSelected ? 'text-white/80' : 'text-outline'}`}>
                          {formatShortDate(d.date)}
                        </span>
                        <span className={`text-[10px] font-mono mt-0.5 ${isSelected ? 'text-white' : 'text-on-surface-variant'}`}>
                          {d.tempMin}° / {d.tempMax}°
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container text-xs">
              {(['frost', 'hail', 'heatwave'] as HazardType[]).map(hType => {
                const meta = HAZARD_META[hType];
                const thresholdText =
                  hType === 'frost'
                    ? `≤${report.stage.frost.criticalBelowC}°C`
                    : hType === 'hail'
                    ? `≥${report.stage.hail.criticalWindKmh} km/h / 96`
                    : `>${report.stage.heatwave.criticalAboveC}°C`;

                return (
                  <tr key={hType} className="bg-surface-container-lowest">
                    <td className="p-2.5">
                      <div className="flex items-center gap-2">
                        <span className={`material-symbols-outlined text-[1.15rem] ${meta.accent}`} aria-hidden="true">
                          {meta.icon}
                        </span>
                        <div className="flex flex-col">
                          <span className="font-bold text-on-surface text-xs">
                            {language === 'hi' ? meta.titleHi : meta.titleEn}
                          </span>
                          <span className="text-[10px] font-mono text-outline">
                            {language === 'hi' ? `सीमा: ${thresholdText}` : `Crit: ${thresholdText}`}
                          </span>
                        </div>
                      </div>
                    </td>
                    {report.days.map((d, idx) => {
                      const cell = d[hType];
                      const style = TIER_STYLES[cell.tier];
                      const isColSelected = idx === selectedDayIdx;
                      return (
                        <td key={`${hType}-${d.date}`} className="p-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedDayIdx(idx)}
                            className={`w-full py-2 px-1.5 rounded-xl border text-center flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${style.cell} ${
                              isColSelected ? 'ring-2 ring-primary ring-offset-1' : ''
                            }`}
                          >
                            <span className="text-[11px] font-bold">
                              {language === 'hi' ? style.labelHi : style.labelEn}
                            </span>
                            <span className="text-[10px] font-mono opacity-85 truncate max-w-[82px]">
                              {cell.observedValueLabel}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Day Drilldown + Cross-Stage Vulnerability Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md pt-space-2xs">
        {activeDay && (
          <div className="lg:col-span-6 rounded-2xl bg-surface-container-low p-space-md border border-outline-variant/30 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-primary">
                {language === 'hi'
                  ? `दैनिक निरीक्षण: ${activeDay.dayLabelHi} (${formatShortDate(activeDay.date)})`
                  : `Day Drilldown: ${activeDay.dayLabelEn} (${formatShortDate(activeDay.date)})`}
              </span>
              <span className="text-[11px] font-mono font-semibold text-on-surface-variant">
                Tmin {activeDay.tempMin}°C • Canopy {activeDay.radiativeCanopyMinC}°C • Tmax {activeDay.tempMax}°C • {activeDay.windSpeedMax} km/h
              </span>
            </div>

            <div className="flex flex-col gap-2 mt-1">
              {[activeDay.frost, activeDay.hail, activeDay.heatwave].map(h => {
                const style = TIER_STYLES[h.tier];
                const meta = HAZARD_META[h.hazard];
                return (
                  <div
                    key={h.hazard}
                    className="bg-surface-container-lowest rounded-xl p-2.5 border border-outline-variant/20 flex items-start gap-2"
                  >
                    <span className={`material-symbols-outlined text-[1.15rem] mt-0.5 ${meta.accent}`} aria-hidden="true">
                      {meta.icon}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-on-surface">
                          {language === 'hi' ? meta.titleHi : meta.titleEn}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${style.badge}`}>
                          {language === 'hi' ? style.labelHi : style.labelEn}
                        </span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant mt-0.5">
                        {language === 'hi' ? h.triggeredRuleHi : h.triggeredRuleEn}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="lg:col-span-6 rounded-2xl bg-surface-container-low p-space-md border border-outline-variant/30 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">
              {language === 'hi'
                ? `${report.crop.nameHi}: सभी अवस्थाओं की तुलना`
                : `${report.crop.nameEn}: All-Stage Sensitivity Comparison`}
            </span>
            <span className="text-[11px] text-on-surface-variant">
              {language === 'hi' ? 'चयन हेतु क्लिक करें' : 'Click row to switch stage'}
            </span>
          </div>

          <div className="flex flex-col gap-1.5 mt-1">
            {report.crossStageComparison.map(row => {
              const isCurrent = row.stage.id === report.stage.id;
              return (
                <button
                  key={row.stage.id}
                  type="button"
                  onClick={() => setSelectedStageId(row.stage.id)}
                  className={`w-full text-left rounded-xl p-2.5 border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    isCurrent
                      ? 'bg-surface-container-lowest border-primary shadow-xs ring-1 ring-primary/30'
                      : 'bg-surface-container-lowest/70 border-outline-variant/20 hover:bg-surface-container-lowest'
                  }`}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-bold text-on-surface truncate">
                      {language === 'hi' ? row.stage.nameHi : row.stage.nameEn}
                    </span>
                    <span className="text-[10px] text-outline">
                      {language === 'hi' ? row.stage.typicalWindowHi : row.stage.typicalWindowEn} •{' '}
                      {language === 'hi'
                        ? `पाला ≤${row.stage.frost.criticalBelowC}° • हीट >${row.stage.heatwave.criticalAboveC}°`
                        : `Frost ≤${row.stage.frost.criticalBelowC}° • Heat >${row.stage.heatwave.criticalAboveC}°`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-bold">
                    <span className={`px-2 py-0.5 rounded-full border ${TIER_STYLES[row.frostTier].badge}`}>
                      {language === 'hi' ? 'पाला' : 'Frost'}: {language === 'hi' ? TIER_STYLES[row.frostTier].labelHi : TIER_STYLES[row.frostTier].labelEn}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full border ${TIER_STYLES[row.hailTier].badge}`}>
                      {language === 'hi' ? 'ओला' : 'Hail'}: {language === 'hi' ? TIER_STYLES[row.hailTier].labelHi : TIER_STYLES[row.hailTier].labelEn}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full border ${TIER_STYLES[row.heatTier].badge}`}>
                      {language === 'hi' ? 'लू' : 'Heat'}: {language === 'hi' ? TIER_STYLES[row.heatTier].labelHi : TIER_STYLES[row.heatTier].labelEn}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
