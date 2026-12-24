'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useApp } from '@/context/AppContext';
import { buildCap12Xml } from '@/lib/capBuilder';
import { GovernmentAlert } from '@/types';
import CropStageRiskMatrix from './CropStageRiskMatrix';
import ShareableAdvisoryBar from '../ShareableAdvisoryBar';

// Load simulator modal chunk only when ?demo=1 is active
const EarlyWarningSimulatorModal = dynamic(() => import('./EarlyWarningSimulatorModal'), {
  ssr: false,
});

export default function ExplorerAlertsCenter() {
  const { alerts, nationalCapAlerts, capFeedMetadata, refreshAlerts, location, isDemoMode } = useApp();

  const [feedTab, setFeedTab] = useState<'regional' | 'national'>('regional');
  const [activeFilter, setActiveFilter] = useState('all');
  const [selectedThreat, setSelectedThreat] = useState<string | null>(null);
  const [acknowledgedAlerts, setAcknowledgedAlerts] = useState<string[]>([]);
  const [showSimulatorModal, setShowSimulatorModal] = useState(false);
  const [simulatorAlertId, setSimulatorAlertId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const toggleAcknowledge = (id: string) => {
    setAcknowledgedAlerts(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleRefreshFeed = async () => {
    setIsRefreshing(true);
    try {
      await refreshAlerts();
    } finally {
      setIsRefreshing(false);
    }
  };

  const exportCapXml = async (alertObj: GovernmentAlert) => {
    let xml = '';
    if (alertObj.isLiveCap && alertObj.capIdentifier) {
      try {
        const res = await fetch(`/api/alerts/cap?identifier=${encodeURIComponent(alertObj.capIdentifier)}`);
        if (res.ok) {
          const text = await res.text();
          if (text.includes('<cap:alert') || text.includes('<alert')) {
            xml = text;
          }
        }
      } catch {
        // Fallback to generated CAP 1.2 XML below
      }
    }

    if (!xml) {
      xml = buildCap12Xml(alertObj, location);
    }

    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CAP12_alert_${alertObj.id}.xml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const openEwsModal = (alertId?: string) => {
    if (alertId) {
      setSimulatorAlertId(alertId);
    } else if (activeAlertSource[0]?.id) {
      setSimulatorAlertId(activeAlertSource[0].id);
    }
    setShowSimulatorModal(true);
  };

  const activeAlertSource = useMemo(() => {
    if (feedTab === 'national') {
      return nationalCapAlerts.length > 0 ? nationalCapAlerts : alerts;
    }
    return alerts;
  }, [feedTab, nationalCapAlerts, alerts]);

  const counts = useMemo(() => {
    const red = activeAlertSource.filter(a => a.severity === 'red').length;
    const orange = activeAlertSource.filter(a => a.severity === 'orange').length;
    const yellow = activeAlertSource.filter(a => a.severity === 'yellow').length;
    const liveCap = activeAlertSource.filter(a => a.isLiveCap).length;
    const convective = activeAlertSource.filter(a =>
      /thunder|lightning|hail/i.test(`${a.disasterType} ${a.titleEn}`)
    ).length;
    const windOrFog = activeAlertSource.filter(a =>
      /wind|squall|fog|cyclone/i.test(`${a.disasterType} ${a.titleEn} ${a.englishSummary}`)
    ).length;
    const agri = activeAlertSource.filter(a => a.farmerDirectives.length > 0).length;
    return { red, orange, yellow, liveCap, convective, windOrFog, agri };
  }, [activeAlertSource]);

  const filteredAlerts = useMemo(() => {
    return activeAlertSource.filter(a => {
      const hay = `${a.disasterType || ''} ${a.titleEn} ${a.englishSummary}`.toLowerCase();
      if (selectedThreat) {
        if (selectedThreat.includes('Hailstorm') || selectedThreat.includes('Convective')) {
          return hay.includes('thunderstorm') || hay.includes('hail') || hay.includes('lightning');
        }
        if (selectedThreat.includes('Squall')) {
          return hay.includes('wind') || hay.includes('squall');
        }
        if (selectedThreat.includes('Heat')) {
          return hay.includes('heat') || hay.includes('thi');
        }
        if (selectedThreat.includes('Fog')) {
          return hay.includes('fog');
        }
      }
      if (activeFilter === 'convective') {
        return hay.includes('thunderstorm') || hay.includes('lightning') || hay.includes('hail');
      }
      if (activeFilter === 'wind') {
        return hay.includes('wind') || hay.includes('fog') || hay.includes('squall');
      }
      if (activeFilter === 'agri') return a.farmerDirectives.length > 0;
      return true;
    });
  }, [activeAlertSource, selectedThreat, activeFilter]);

  const modalAlerts = useMemo(() => {
    const map = new Map<string, GovernmentAlert>();
    for (const a of [...alerts, ...nationalCapAlerts]) {
      if (!map.has(a.id)) map.set(a.id, a);
    }
    return Array.from(map.values());
  }, [alerts, nationalCapAlerts]);

  const fetchedTimeLabel = useMemo(() => {
    try {
      return new Date(capFeedMetadata.fetchedAt).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }) + ' IST';
    } catch {
      return 'Now';
    }
  }, [capFeedMetadata.fetchedAt]);

  return (
    <div className="flex flex-col gap-space-lg w-full max-w-7xl mx-auto">
      <section className="relative overflow-hidden rounded-3xl bg-surface-container-lowest p-space-lg shadow-sm border border-surface-container-high">
        <div className="absolute -right-16 -top-16 w-80 h-80 rounded-full bg-secondary-fixed/20 blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col gap-space-md">
          <div className="flex flex-wrap items-center justify-between gap-space-sm text-xs">
            <div className="flex items-center gap-space-xs flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-semibold ${
                  capFeedMetadata.feedStatus === 'live'
                    ? 'bg-emerald-100 text-emerald-800'
                    : capFeedMetadata.feedStatus === 'loading'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-error-container text-on-error-container'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    capFeedMetadata.feedStatus === 'live'
                      ? 'bg-emerald-600 animate-ping'
                      : 'bg-amber-600'
                  }`}
                ></span>
                {capFeedMetadata.feedStatus === 'live'
                  ? 'NDMA SACHET CAP 1.2 LIVE'
                  : capFeedMetadata.feedStatus === 'loading'
                  ? 'SYNCING CAP FEED...'
                  : 'LOCAL TELEMETRY FALLBACK'}
              </span>
              <span className="text-outline">•</span>
              <span className="text-on-surface-variant font-semibold tracking-wide">
                {capFeedMetadata.feedSource}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-space-sm text-on-surface-variant text-xs">
              <span>
                Last Synced: <strong className="text-on-surface">{fetchedTimeLabel}</strong>
              </span>
              <button
                type="button"
                onClick={handleRefreshFeed}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-high hover:bg-surface-container text-on-surface font-bold text-[11px] transition-all cursor-pointer disabled:opacity-50"
              >
                <span className={`material-symbols-outlined text-[14px] ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true">
                  refresh
                </span>
                <span>{isRefreshing ? 'Refreshing...' : 'Refresh CAP Feed'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md">
            <div className="max-w-3xl min-w-0">
              <h1 className="font-headline-lg text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
                Regional Meteorological Advisory & Live CAP Threat Matrix
              </h1>
              <p className="font-body-md text-xs sm:text-sm text-on-surface-variant mt-1">
                {location.district || location.name} ({location.state}) • Live NDMA SACHET / IMD CAP 1.2 Feed ({capFeedMetadata.regionalMatchedCount} regional match{capFeedMetadata.regionalMatchedCount === 1 ? '' : 'es'}, {capFeedMetadata.nationalActiveCount} pan-India active)
              </p>
            </div>

            <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-full text-xs shrink-0 self-start lg:self-auto">
              <button
                className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                  feedTab === 'regional'
                    ? 'bg-surface-container-lowest text-primary font-bold shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                onClick={() => setFeedTab('regional')}
                type="button"
              >
                Regional + Local ({alerts.length})
              </button>
              <button
                className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                  feedTab === 'national'
                    ? 'bg-surface-container-lowest text-primary font-bold shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
                onClick={() => setFeedTab('national')}
                type="button"
              >
                All-India Live CAP ({nationalCapAlerts.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-space-sm pt-space-xs">
            <div className="p-space-md rounded-2xl bg-surface-container-low flex items-center justify-between border border-secondary/20 min-w-0">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="text-[0.7rem] font-bold text-secondary uppercase tracking-wider truncate">Red Warnings</span>
                <span className="text-2xl font-extrabold text-secondary mt-0.5">{String(counts.red).padStart(2, '0')}</span>
                <span className="text-[0.65rem] text-on-surface-variant truncate">Immediate hazard alerts</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed shrink-0">
                <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">bolt</span>
              </div>
            </div>

            <div className="p-space-md rounded-2xl bg-surface-container-low flex items-center justify-between border border-tertiary/20 min-w-0">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="text-[0.7rem] font-bold text-tertiary uppercase tracking-wider truncate">Orange Alerts</span>
                <span className="text-2xl font-extrabold text-tertiary mt-0.5">{String(counts.orange).padStart(2, '0')}</span>
                <span className="text-[0.65rem] text-on-surface-variant truncate">Active alerts & agromet risks</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed shrink-0">
                <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">warning</span>
              </div>
            </div>

            <div className="p-space-md rounded-2xl bg-surface-container-low flex items-center justify-between border border-outline-variant/30 min-w-0">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="text-[0.7rem] font-bold text-outline uppercase tracking-wider truncate">Watch Notices</span>
                <span className="text-2xl font-extrabold text-on-surface mt-0.5">{String(counts.yellow).padStart(2, '0')}</span>
                <span className="text-[0.65rem] text-on-surface-variant truncate">Yellow watches & monitoring</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-surface-container-high flex items-center justify-center text-outline shrink-0">
                <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">visibility</span>
              </div>
            </div>

            <div className="p-space-md rounded-2xl bg-surface-container-low flex items-center justify-between border border-primary/20 min-w-0">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="text-[0.7rem] font-bold text-primary uppercase tracking-wider truncate">Live CAP Alerts</span>
                <span className="text-2xl font-extrabold text-primary mt-0.5">{String(counts.liveCap).padStart(2, '0')}</span>
                <span className="text-[0.65rem] text-on-surface-variant truncate">
                  {capFeedMetadata.nationalActiveCount} active across India
                </span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center text-on-primary-fixed shrink-0">
                <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">verified</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-space-xs pt-space-2xs text-xs">
            <span className="font-bold text-on-surface-variant mr-1">Filter Hazard:</span>
            {[
              { id: 'all', label: `All Severities (${activeAlertSource.length})` },
              { id: 'convective', label: `Convective / Lightning (${counts.convective})` },
              { id: 'wind', label: `Wind / Fog (${counts.windOrFog})` },
              { id: 'agri', label: `Agricultural Impact (${counts.agri})` },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setActiveFilter(f.id)}
                className={`px-3 py-1 rounded-full font-semibold transition-all cursor-pointer ${
                  activeFilter === f.id
                    ? 'bg-primary-container text-on-primary font-bold shadow-xs'
                    : 'bg-surface-container-high text-on-surface-variant hover:bg-surface-container'
                }`}
                type="button"
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <CropStageRiskMatrix />

      <ShareableAdvisoryBar />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-7 flex flex-col gap-space-md">
          <div className="flex items-baseline justify-between">
            <div className="flex items-center gap-space-xs">
              <h2 className="font-headline-sm text-base font-bold text-on-surface">
                {feedTab === 'national' ? 'All-India Live NDMA / IMD CAP Dossiers' : 'Regional CAP & Local Agromet Dossiers'}
              </h2>
              <span className="w-5 h-5 rounded-full bg-surface-container-high text-on-surface font-bold text-xs flex items-center justify-center">
                {filteredAlerts.length}
              </span>
            </div>
            <span className="text-xs text-on-surface-variant">Ranked by Operational Urgency</span>
          </div>

          {filteredAlerts.length === 0 && (
            <div className="bg-surface-container-lowest rounded-3xl p-space-lg border border-surface-container-high text-sm text-on-surface-variant">
              No alerts match the current filter. Clear the filter or switch to All-India Live CAP to inspect active national bulletins.
            </div>
          )}

          {filteredAlerts.map(alert => (
            <div
              key={alert.id}
              className="bg-surface-container-lowest rounded-3xl p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md relative overflow-hidden"
            >
              <div
                className={`absolute left-0 top-0 bottom-0 w-2.5 ${
                  alert.severity === 'red'
                    ? 'bg-secondary'
                    : alert.severity === 'orange'
                    ? 'bg-tertiary-container'
                    : alert.severity === 'yellow'
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
                }`}
              ></div>

              <div className="flex flex-col gap-1 pl-2">
                <div className="flex flex-wrap items-center justify-between gap-space-xs text-xs">
                  <div className="flex items-center gap-space-xs flex-wrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wide ${
                        alert.severity === 'red'
                          ? 'bg-secondary-fixed text-on-secondary-fixed'
                          : alert.severity === 'orange'
                          ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                          : alert.severity === 'yellow'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {alert.severityLabelEn}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                        alert.isLiveCap
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {alert.isLiveCap ? 'LIVE CAP FEED' : 'LOCAL THRESHOLD'}
                    </span>
                    <span className="text-on-surface-variant font-semibold">ID: {alert.id}</span>
                  </div>
                  <span className="font-bold text-secondary">{alert.expiresInText}</span>
                </div>

                <h3 className="font-headline-md text-base sm:text-lg font-bold text-on-surface mt-1">
                  {alert.titleEn}
                </h3>
                <p className="font-body-md text-xs sm:text-sm text-on-surface-variant">
                  {alert.englishSummary}
                </p>
                <div className="text-[11px] text-on-surface-variant font-medium flex flex-wrap gap-2 mt-0.5">
                  <span>Source: <strong>{alert.source}</strong></span>
                  {typeof alert.distanceKm === 'number' && (
                    <span>• ~{alert.distanceKm} km from {location.district || location.name}</span>
                  )}
                </div>
              </div>

              <div className="bg-surface-container-low rounded-2xl p-space-md flex flex-col gap-2">
                <span className="text-xs font-bold text-outline uppercase tracking-wider">
                  Operational Directives:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {alert.farmerDirectives.slice(0, 2).map(dir => (
                    <div key={dir.step} className="bg-surface-container-lowest p-2.5 rounded-xl flex items-start gap-2 border border-outline-variant/30">
                      <span className="material-symbols-outlined text-secondary text-[1.25rem] mt-0.5" aria-hidden="true">
                        {dir.icon}
                      </span>
                      <div className="flex flex-col">
                        <span className="font-bold text-xs text-on-surface">{dir.titleEn}</span>
                        <span className="text-[0.65rem] text-on-surface-variant mt-0.5">{dir.descriptionEn}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/30 text-xs">
                  <button
                    type="button"
                    onClick={() => toggleAcknowledge(alert.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all active:scale-95 cursor-pointer ${
                      acknowledgedAlerts.includes(alert.id)
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'bg-surface-container-highest hover:bg-surface-container text-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">
                      {acknowledgedAlerts.includes(alert.id) ? 'task_alt' : 'radio_button_unchecked'}
                    </span>
                    <span>{acknowledgedAlerts.includes(alert.id) ? 'Acknowledged' : 'Acknowledge'}</span>
                  </button>

                  <div className="flex items-center gap-2 flex-wrap">
                    {isDemoMode && (
                      <button
                        type="button"
                        onClick={() => openEwsModal(alert.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all active:scale-95 cursor-pointer ${
                          alert.severity === 'red'
                            ? 'bg-red-500/10 hover:bg-red-500/20 text-red-700 border border-red-200'
                            : alert.severity === 'orange'
                            ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 border border-amber-200'
                            : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
                        }`}
                        title="Open EWS SMS / IVR / CAP 1.2 Gateway Console"
                      >
                        <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">cell_tower</span>
                        <span>EWS Dispatch</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => exportCapXml(alert)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-bold transition-all active:scale-95 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">code</span>
                      <span>{alert.isLiveCap ? 'Official CAP XML' : 'Export CAP XML'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-5 bg-surface-container-lowest rounded-3xl p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs uppercase font-bold text-primary tracking-wider">Risk Diagnostic</span>
              <h3 className="font-headline-sm text-base font-bold text-on-surface mt-0.5">
                3x3 Mesoscale Threat Matrix (Probability vs Impact)
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Click any cell to filter and isolate active hazard vectors.
              </p>
            </div>
            {selectedThreat && (
              <button
                type="button"
                onClick={() => setSelectedThreat(null)}
                className="text-xs text-secondary font-bold hover:underline shrink-0 cursor-pointer"
              >
                Clear Filter
              </button>
            )}
          </div>

          <div className="space-y-1.5 bg-surface-container-low p-space-md rounded-2xl border border-outline-variant/20">
            <div className="grid grid-cols-3 gap-1.5 text-center text-xs font-bold">
              {[
                { label: 'High Prob / Low Imp', title: 'Light Showers', bg: 'bg-secondary-fixed/40 text-on-secondary-fixed' },
                { label: 'High Prob / Med Imp', title: 'Wind Squall', bg: 'bg-secondary-fixed text-on-secondary-fixed' },
                { label: 'High Prob / High Imp', title: 'Severe Hailstorm', bg: 'bg-secondary text-on-secondary' },
                { label: 'Med / Low', title: 'Overcast', bg: 'bg-surface-container-lowest text-on-surface-variant' },
                { label: 'Med / Med', title: 'Heat Stress', bg: 'bg-tertiary-fixed text-on-tertiary-fixed' },
                { label: 'Med / High', title: 'Microburst', bg: 'bg-secondary-fixed text-on-secondary-fixed' },
                { label: 'Low / Low', title: 'Clear', bg: 'bg-surface-container-lowest text-on-surface-variant' },
                { label: 'Low / Med', title: 'Dense Fog', bg: 'bg-surface-container-lowest text-on-surface-variant' },
                { label: 'Low / High', title: 'Tornado Shear', bg: 'bg-tertiary-fixed text-on-tertiary-fixed' },
              ].map((cell, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedThreat(selectedThreat === cell.title ? null : cell.title)}
                  className={`${cell.bg} p-3 rounded-xl flex flex-col items-center justify-center transition-all active:scale-95 cursor-pointer ${
                    selectedThreat === cell.title ? 'ring-2 ring-primary shadow-md scale-105' : 'hover:opacity-90'
                  }`}
                >
                  <span className="text-[0.65rem] opacity-75">{cell.label}</span>
                  <span className="font-bold text-xs mt-1">{cell.title}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[0.7rem] text-outline pt-2 px-1">
              <span>← Low Severity</span>
              <span className="font-bold text-secondary">High Critical Impact →</span>
            </div>
          </div>

          {isDemoMode && (
            <div className="p-space-sm bg-surface-container-low rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-space-sm">
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined text-primary text-[1.5rem]" aria-hidden="true">shield</span>
                <div className="flex flex-col text-xs">
                  <span className="font-bold text-on-surface">CAP 1.2 Gateway Dispatch Console</span>
                  <span className="text-on-surface-variant">Dispatch via SMS (MSG91/Twilio), Voice IVR, or CAP 1.2 HTTP Gateway.</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openEwsModal()}
                className="px-3 py-1.5 rounded-xl bg-secondary text-on-secondary font-bold text-xs hover:bg-secondary-container transition-all active:scale-95 cursor-pointer shrink-0 shadow-xs"
              >
                Open EWS Gateway
              </button>
            </div>
          )}
        </div>
      </div>

      {isDemoMode && showSimulatorModal && (
        <EarlyWarningSimulatorModal
          isOpen={showSimulatorModal}
          onClose={() => setShowSimulatorModal(false)}
          alerts={modalAlerts}
          initialAlertId={simulatorAlertId}
          location={location}
        />
      )}
    </div>
  );
}
