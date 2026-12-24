'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { INDIA_LOCATIONS } from '@/lib/indiaLocations';
import { MonsoonDeficitData, fetchMonsoonDeficitData } from '@/lib/climateAnalyticsService';

interface StationOption {
  key: string;
  label: string;
  lat: number;
  lng: number;
  state: string;
}

const STATE_BASIN_OPTIONS: StationOption[] = (() => {
  const seen = new Set<string>();
  const list: StationOption[] = [];
  for (const loc of INDIA_LOCATIONS) {
    if (seen.has(loc.state)) continue;
    seen.add(loc.state);
    list.push({
      key: `state:${loc.state}`,
      label: `${loc.state} (${loc.name})`,
      lat: loc.lat,
      lng: loc.lng,
      state: loc.state,
    });
  }
  return list.sort((a, b) => a.state.localeCompare(b.state));
})();

export default function MonsoonDeficitTracker() {
  const { location, weather, language } = useApp();

  const [selectedStationKey, setSelectedStationKey] = useState<string>('__active__');
  const [selectedEpoch, setSelectedEpoch] = useState<'30y' | '10y'>('30y');
  const [monsoonData, setMonsoonData] = useState<MonsoonDeficitData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);
  const [retryCounter, setRetryCounter] = useState<number>(0);

  // Reset to active user location whenever the global location changes
  useEffect(() => {
    setSelectedStationKey('__active__');
  }, [location.lat, location.lng, location.name]);

  const activeTarget = useMemo(() => {
    if (selectedStationKey === '__active__') {
      return {
        label: `${location.name} (${location.state || 'India'})`,
        lat: location.lat,
        lng: location.lng,
      };
    }
    const found = STATE_BASIN_OPTIONS.find(s => s.key === selectedStationKey);
    if (found) {
      return {
        label: found.label,
        lat: found.lat,
        lng: found.lng,
      };
    }
    return {
      label: `${location.name} (${location.state || 'India'})`,
      lat: location.lat,
      lng: location.lng,
    };
  }, [selectedStationKey, location.lat, location.lng, location.name, location.state]);

  const referenceToday = weather.daily?.[0]?.date || new Date().toISOString().split('T')[0];

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setHasError(false);

    fetchMonsoonDeficitData(activeTarget.lat, activeTarget.lng, referenceToday, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        if (data) {
          setMonsoonData(data);
          setHasError(false);
        } else {
          setMonsoonData(null);
          setHasError(true);
        }
        setIsLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setMonsoonData(null);
        setHasError(true);
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [activeTarget.lat, activeTarget.lng, referenceToday, retryCounter]);

  const epochView = useMemo(() => {
    if (!monsoonData) {
      return {
        baselineNormalMm: 0,
        currentRecordedMm: 0,
        departurePercent: 0,
        epochRange: '',
        epochShortLabel: selectedEpoch === '30y' ? '30-Yr LPA' : '10-Yr Epoch',
        drySpellAvgDays: 0,
        heavyRainAvgDays: 0,
        monthlyData: [
          { month: 'June', monthHi: 'जून', lpaMm: 0, recordedMm: 0, departurePct: 0 },
          { month: 'July', monthHi: 'जुलाई', lpaMm: 0, recordedMm: 0, departurePct: 0 },
          { month: 'August', monthHi: 'अगस्त', lpaMm: 0, recordedMm: 0, departurePct: 0 },
          { month: 'September', monthHi: 'सितंबर', lpaMm: 0, recordedMm: 0, departurePct: 0 },
        ],
      };
    }

    const is30y = selectedEpoch === '30y';
    const baselineNormalMm = is30y ? monsoonData.lpa30TotalMm : monsoonData.lpa10TotalMm;
    const departurePercent =
      baselineNormalMm > 0
        ? Number((((monsoonData.currentRecordedMm - baselineNormalMm) / baselineNormalMm) * 100).toFixed(1))
        : 0;

    const monthlyData = monsoonData.months.map(m => {
      const lpaMm = is30y ? m.lpa30Mm : m.lpa10Mm;
      const departurePct =
        lpaMm > 0 ? Number((((m.recordedMm - lpaMm) / lpaMm) * 100).toFixed(1)) : 0;
      return {
        month: m.month,
        monthHi: m.monthHi,
        lpaMm,
        recordedMm: m.recordedMm,
        departurePct,
      };
    });

    return {
      baselineNormalMm,
      currentRecordedMm: monsoonData.currentRecordedMm,
      departurePercent,
      epochRange: is30y ? monsoonData.epoch30Range : monsoonData.epoch10Range,
      epochShortLabel: is30y ? '30-Yr LPA' : '10-Yr Epoch',
      drySpellAvgDays: is30y ? monsoonData.drySpell30AvgDays : monsoonData.drySpell10AvgDays,
      heavyRainAvgDays: is30y ? monsoonData.heavyRain30AvgDays : monsoonData.heavyRain10AvgDays,
      monthlyData,
    };
  }, [monsoonData, selectedEpoch]);

  const imdCategory = useMemo(() => {
    const dep = epochView.departurePercent;
    if (!monsoonData) {
      return {
        labelEn: isLoading ? 'Syncing Open-Meteo Archive...' : 'Archive Unavailable',
        labelHi: isLoading ? 'ओपन-मीटियो डेटा लोड हो रहा है...' : 'ऐतिहासिक डेटा उपलब्ध नहीं',
        color: 'text-on-surface bg-surface-container border-surface-container-high',
        badge: isLoading ? 'Loading' : 'Offline',
        descEn: isLoading
          ? 'Computing 30-year and 10-year historical rainfall baselines from ERA5 archive.'
          : 'Unable to fetch Open-Meteo Historical Archive for this station.',
        descHi: isLoading
          ? '30-वर्षीय और 10-वर्षीय ऐतिहासिक वर्षा औसत की गणना हो रही है।'
          : 'इस स्थान के लिए ओपन-मीटियो ऐतिहासिक डेटा प्राप्त नहीं हो सका।',
      };
    }
    if (dep > 19) {
      return {
        labelEn: `Excess (> +19% vs ${epochView.epochShortLabel})`,
        labelHi: `अत्यधिक वर्षा (+19% से ऊपर)`,
        color: 'text-secondary bg-secondary/15 border-secondary/30',
        badge: 'Flood Watch',
        descEn: `Monsoon precipitation exceeds ${epochView.epochShortLabel} (${epochView.epochRange}). Monitor low-lying field drainage and fungal rot.`,
        descHi: `${epochView.epochShortLabel} से अधिक वर्षा दर्ज की गई है। खेतों में जलभराव एवं जड़ सड़न से बचाव की व्यवस्था करें।`,
      };
    }
    if (dep >= -19 && dep <= 19) {
      return {
        labelEn: `Normal (Within ±19% of ${epochView.epochShortLabel})`,
        labelHi: `सामान्य वर्षा (±19% ${epochView.epochShortLabel} के भीतर)`,
        color: 'text-primary bg-primary/15 border-primary/30',
        badge: 'Normal Monsoon',
        descEn: `Rainfall distribution coherent with ${epochView.epochShortLabel} (${epochView.epochRange}). Moisture adequate for Kharif maturation.`,
        descHi: `मानसूनी वर्षा ${epochView.epochShortLabel} औसत के अनुरूप है। खरीफ फसलों के विकास हेतु नमी पर्याप्त है।`,
      };
    }
    if (dep >= -59 && dep < -19) {
      return {
        labelEn: `Deficient (-20% to -59% vs ${epochView.epochShortLabel})`,
        labelHi: `अल्प वर्षा / कमी (-20% से -59%)`,
        color: 'text-amber-700 bg-amber-100 border-amber-300',
        badge: 'Drought Warning',
        descEn: `Rainfall deficit detected against ${epochView.epochShortLabel} (${epochView.epochRange}). Conserve supplemental irrigation and apply mulch.`,
        descHi: `सामान्य से कम बारिश दर्ज। टपक या स्प्रिंकलर सिंचाई द्वारा नमी संरक्षित करें।`,
      };
    }
    return {
      labelEn: `Large Deficient (≤ -60% vs ${epochView.epochShortLabel})`,
      labelHi: `गंभीर सूखा संकट (≤ -60%)`,
      color: 'text-red-700 bg-red-100 border-red-300',
      badge: 'Severe Drought',
      descEn: `Critical agro-meteorological drought threshold triggered vs ${epochView.epochShortLabel}. Emergency tubewell rationing advised.`,
      descHi: `गंभीर सूखा चेतावनी। आपातकालीन भूजल सिंचाई एवं जीवन-रक्षक सिंचाई प्रबंधन लागू करें।`,
    };
  }, [epochView, monsoonData, isLoading]);

  const cumulativePoints = useMemo(() => {
    let cumLpa = 0;
    let cumActual = 0;
    return epochView.monthlyData.map(m => {
      cumLpa += m.lpaMm;
      cumActual += m.recordedMm;
      return {
        month: language === 'hi' ? m.monthHi : m.month,
        cumLpa,
        cumActual,
        departure: m.departurePct,
        upperBand: Math.round(cumLpa * 1.19),
        lowerBand: Math.round(cumLpa * 0.81),
      };
    });
  }, [epochView.monthlyData, language]);

  const chartMaxMm = useMemo(() => {
    const rawMax = Math.max(
      200,
      ...cumulativePoints.map(p => Math.max(p.cumActual, p.upperBand, p.cumLpa))
    );
    return Math.ceil(rawMax / 100) * 100;
  }, [cumulativePoints]);

  const xCoords = [100, 300, 500, 720];
  const yFromMm = (mm: number) => 178 - (mm / chartMaxMm) * 148;

  return (
    <section className="bg-surface-container-lowest rounded-3xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-sm pb-space-sm border-b border-surface-container">
        <div className="flex flex-col">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-primary text-[1.375rem]" aria-hidden="true">water</span>
            <h2 className="font-headline-sm text-lg sm:text-xl font-extrabold text-on-surface">
              {language === 'hi'
                ? 'ऐतिहासिक जलवायु तुलना एवं मानसून घाटा ट्रैकर'
                : 'Historical Climate Comparison & Monsoon Deficit Tracker'}
            </h2>
          </div>
          <p className="font-body-sm text-xs sm:text-sm text-on-surface-variant mt-0.5">
            {monsoonData
              ? language === 'hi'
                ? `ओपन-मीटियो ERA5 ऐतिहासिक डेटा (${epochView.epochShortLabel}: ${epochView.epochRange}) बनाम ${monsoonData.monsoonYear} मानसून वर्षा`
                : `Live Open-Meteo ERA5 rainfall for ${activeTarget.label} vs. ${epochView.epochShortLabel} (${epochView.epochRange})`
              : language === 'hi'
                ? `${activeTarget.label} के लिए 30-वर्षीय ऐतिहासिक वर्षा डेटा सिंक हो रहा है...`
                : `Syncing 30-year seasonal precipitation archive for ${activeTarget.label}...`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
          <select
            value={selectedStationKey}
            onChange={(e) => setSelectedStationKey(e.target.value)}
            aria-label="Select region or state station"
            className="px-3 py-1.5 bg-surface-container text-primary font-bold text-xs rounded-xl border border-outline-variant/30 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer max-w-[260px]"
          >
            <option value="__active__">
              Active: {location.name} ({location.state || 'India'})
            </option>
            {STATE_BASIN_OPTIONS.map(s => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>

          <div className="flex items-center bg-surface-container p-0.5 rounded-xl text-xs font-bold">
            <button
              onClick={() => setSelectedEpoch('30y')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                selectedEpoch === '30y' ? 'bg-surface-container-lowest text-primary shadow-xs' : 'text-on-surface-variant'
              }`}
              type="button"
            >
              30-Yr LPA
            </button>
            <button
              onClick={() => setSelectedEpoch('10y')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                selectedEpoch === '10y' ? 'bg-surface-container-lowest text-primary shadow-xs' : 'text-on-surface-variant'
              }`}
              type="button"
            >
              10-Yr Epoch
            </button>
          </div>
        </div>
      </div>

      {hasError && !isLoading && (
        <div className="flex items-center justify-between bg-surface-container-low border border-outline-variant/30 px-space-md py-2.5 rounded-2xl text-xs">
          <span className="text-on-surface-variant">
            {language === 'hi'
              ? 'ओपन-मीटियो ऐतिहासिक वर्षा संग्रह अभी उपलब्ध नहीं है।'
              : 'Could not reach Open-Meteo Historical Archive API for this station.'}
          </span>
          <button
            type="button"
            onClick={() => setRetryCounter(c => c + 1)}
            className="px-3 py-1 rounded-full bg-primary text-on-primary font-bold cursor-pointer"
          >
            {language === 'hi' ? 'पुनः प्रयास करें' : 'Retry'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-sm">
        <div className="bg-surface-container-low p-space-md rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-xs font-semibold uppercase tracking-wider">Cumulative Monsoon Rain</span>
            <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">rainy</span>
          </div>
          <div className="mt-space-xs">
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-black text-on-surface">
                {monsoonData ? epochView.currentRecordedMm : isLoading ? '...' : '—'}
              </span>
              <span className="text-xs font-bold text-on-surface-variant">
                / {monsoonData ? `${epochView.baselineNormalMm} mm` : '—'}
              </span>
            </div>
            <div className="text-xs text-on-surface-variant mt-1">
              Departure vs {epochView.epochShortLabel}:{' '}
              <b className={epochView.departurePercent >= 0 ? 'text-primary' : 'text-amber-700'}>
                {monsoonData
                  ? epochView.departurePercent > 0
                    ? `+${epochView.departurePercent}%`
                    : `${epochView.departurePercent}%`
                  : '—'}
              </b>
            </div>
          </div>
          <div className="w-full bg-surface-container-highest h-2 rounded-full overflow-hidden mt-2">
            <div
              className={`h-full rounded-full transition-all ${epochView.departurePercent < -19 ? 'bg-amber-600' : 'bg-primary'}`}
              style={{
                width: `${
                  monsoonData && epochView.baselineNormalMm > 0
                    ? Math.min(100, Math.round((epochView.currentRecordedMm / epochView.baselineNormalMm) * 100))
                    : 0
                }%`,
              }}
            />
          </div>
        </div>

        <div className={`p-space-md rounded-2xl flex flex-col justify-between border ${imdCategory.color}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider">IMD Status</span>
            <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest text-xs font-bold shadow-xs">
              {imdCategory.badge}
            </span>
          </div>
          <div className="mt-space-xs">
            <div className="text-base font-black leading-tight">
              {language === 'hi' ? imdCategory.labelHi : imdCategory.labelEn}
            </div>
            <p className="text-[0.68rem] opacity-90 mt-1 line-clamp-2">
              {language === 'hi' ? imdCategory.descHi : imdCategory.descEn}
            </p>
          </div>
        </div>

        <div className="bg-surface-container-low p-space-md rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-xs font-semibold uppercase tracking-wider">Dry Spell Streak</span>
            <span className="material-symbols-outlined text-amber-600 text-[1.125rem]" aria-hidden="true">wb_sunny</span>
          </div>
          <div className="mt-space-xs">
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-black text-amber-700">
                {monsoonData ? monsoonData.drySpellMaxDays : isLoading ? '...' : '—'}
              </span>
              <span className="text-xs font-bold text-on-surface-variant">days consecutive</span>
            </div>
            <div className="text-[0.68rem] text-on-surface-variant mt-1">
              {monsoonData
                ? `${epochView.epochShortLabel} avg: ${epochView.drySpellAvgDays}d • ${
                    monsoonData.drySpellMaxDays > 10 ? 'Warning (<2.5mm/d)' : 'Normal (<2.5mm/d)'
                  }`
                : 'Days <2.5 mm/day'}
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low p-space-md rounded-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span className="text-xs font-semibold uppercase tracking-wider">Root-Zone Moisture Depletion</span>
            <span className="material-symbols-outlined text-secondary text-[1.125rem]" aria-hidden="true">psychology_alt</span>
          </div>
          <div className="mt-space-xs">
            <div className="text-base font-black text-on-surface">
              {monsoonData
                ? `${monsoonData.soilDepletionPctPerDay}% / day (${
                    language === 'hi' ? monsoonData.soilDepletionLabelHi : monsoonData.soilDepletionLabelEn
                  })`
                : isLoading
                  ? '...'
                  : '—'}
            </div>
            <div className="text-[0.68rem] text-on-surface-variant mt-1">
              {monsoonData
                ? `Mean ET₀: ${monsoonData.meanDailyEt0Mm} mm/d • Heavy rain (≥64.5mm): ${monsoonData.heavyRainDays}d (${epochView.epochShortLabel} avg: ${epochView.heavyRainAvgDays}d)`
                : 'Penman-Monteith ET₀ baseline'}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-surface-container-low rounded-2xl p-space-md border border-outline-variant/20 flex flex-col gap-space-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-on-surface">
            Cumulative Rainfall Progression Curve (June – September){isLoading ? ' • Syncing...' : ''}
          </span>

          <div className="flex flex-wrap items-center gap-space-md font-semibold">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-primary"></span>
              <span>Recorded {monsoonData?.monsoonYear ?? new Date().getFullYear()}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-b-2 border-dashed border-outline"></span>
              <span>{epochView.epochShortLabel} ({epochView.epochRange || 'ERA5'})</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-500/30 border border-amber-500"></span>
              <span>Normal Band (±19%)</span>
            </span>
          </div>
        </div>

        <div className="w-full h-56 overflow-hidden relative">
          <svg className="w-full h-full" viewBox="0 0 800 205" preserveAspectRatio="none">
            {[chartMaxMm, Math.round(chartMaxMm * 0.66), Math.round(chartMaxMm * 0.33), 0].map((tick, idx) => {
              const y = yFromMm(tick);
              return (
                <g key={`tick-${idx}`}>
                  <line x1="48" y1={y} x2="770" y2={y} stroke="#d5e0da" strokeWidth="1" strokeDasharray="3 3" />
                  <text x="42" y={y + 4} textAnchor="end" className="text-[10px] font-semibold fill-outline">
                    {tick}
                  </text>
                </g>
              );
            })}

            {monsoonData && (
              <>
                <polygon
                  fill="rgba(25, 135, 84, 0.08)"
                  points={[
                    ...cumulativePoints.map((pt, i) => `${xCoords[i]},${yFromMm(pt.lowerBand).toFixed(1)}`),
                    ...cumulativePoints
                      .slice()
                      .reverse()
                      .map((pt, idx) => {
                        const i = cumulativePoints.length - 1 - idx;
                        return `${xCoords[i]},${yFromMm(pt.upperBand).toFixed(1)}`;
                      }),
                  ].join(' ')}
                />

                <polyline
                  fill="none"
                  stroke="#707973"
                  strokeWidth="2.5"
                  strokeDasharray="5 5"
                  points={cumulativePoints
                    .map((pt, i) => `${xCoords[i]},${yFromMm(pt.cumLpa).toFixed(1)}`)
                    .join(' ')}
                />

                <polyline
                  fill="none"
                  stroke="#0f5238"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={cumulativePoints
                    .map((pt, i) => `${xCoords[i]},${yFromMm(pt.cumActual).toFixed(1)}`)
                    .join(' ')}
                />

                {cumulativePoints.map((pt, i) => {
                  const cx = xCoords[i];
                  const cy = yFromMm(pt.cumActual);
                  return (
                    <g key={`point-${i}`}>
                      <circle cx={cx} cy={cy} r="6" className="fill-primary stroke-white stroke-2" />
                      <text x={cx} y={Math.max(14, cy - 10)} textAnchor="middle" className="text-[11px] font-black fill-on-surface">
                        {pt.cumActual} mm
                      </text>
                      <text x={cx} y="198" textAnchor="middle" className="text-[11px] font-bold fill-outline">
                        {pt.month}
                      </text>
                    </g>
                  );
                })}
              </>
            )}
          </svg>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-outline-variant/20">
          {epochView.monthlyData.map((m, idx) => (
            <div key={idx} className="bg-surface-container-lowest p-2 rounded-xl flex flex-col items-center text-center">
              <span className="text-[0.7rem] font-semibold text-outline">
                {language === 'hi' ? m.monthHi : m.month}
              </span>
              <span className="text-xs font-bold text-on-surface">
                {monsoonData ? `${m.recordedMm} mm` : '—'}{' '}
                <span className="text-[0.65rem] text-outline font-normal">
                  ({monsoonData ? `${m.lpaMm} ${selectedEpoch === '30y' ? '30Y' : '10Y'}` : '—'})
                </span>
              </span>
              <span className={`text-[0.68rem] font-bold mt-0.5 ${m.departurePct >= 0 ? 'text-primary' : 'text-amber-700'}`}>
                {monsoonData ? (m.departurePct > 0 ? `+${m.departurePct}%` : `${m.departurePct}%`) : '—'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
