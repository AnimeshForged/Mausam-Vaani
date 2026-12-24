'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { EwsGatewayCapabilities, GovernmentAlert, LocationInfo } from '@/types';
import { SpeechHandler } from '@/lib/speechService';

interface EarlyWarningSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: GovernmentAlert[];
  initialAlertId?: string | null;
  location: LocationInfo;
}

type BroadcastChannel = 'cell-broadcast' | 'whatsapp' | 'sms' | 'ivr';

interface DispatchResponse {
  dispatched: boolean;
  mode: 'live' | 'unconfigured' | 'error';
  channel?: BroadcastChannel;
  provider?: string | null;
  httpStatus?: number;
  externalId?: string;
  recipientsCount?: number;
  latencyMs?: number;
  timestamp?: string;
  message?: string;
  error?: string;
  missingEnvVars?: string[];
  payloadPreview?: string;
  whatsappDeepLink?: string;
  capXml?: string;
}

export default function EarlyWarningSimulatorModal({
  isOpen,
  onClose,
  alerts,
  initialAlertId,
  location,
}: EarlyWarningSimulatorModalProps) {
  const availableAlerts = useMemo(() => {
    const highPriority = alerts.filter(a => a.severity === 'red' || a.severity === 'orange');
    return highPriority.length > 0 ? highPriority : alerts;
  }, [alerts]);

  const [selectedAlertId, setSelectedAlertId] = useState<string>(
    initialAlertId || availableAlerts[0]?.id || ''
  );
  const [channel, setChannel] = useState<BroadcastChannel>('cell-broadcast');
  const [lang, setLang] = useState<'hi' | 'en'>('hi');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedTehsils, setSelectedTehsils] = useState<string[]>([]);
  const [recipientInput, setRecipientInput] = useState('');
  const [customWebhookUrl, setCustomWebhookUrl] = useState('');
  const [capabilities, setCapabilities] = useState<EwsGatewayCapabilities | null>(null);
  const [isLoadingCaps, setIsLoadingCaps] = useState(false);
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<DispatchResponse | null>(null);
  const [isPlayingVoicePreview, setIsPlayingVoicePreview] = useState(false);
  const [browserNoticeStatus, setBrowserNoticeStatus] = useState<string | null>(null);

  const currentAlert = useMemo(
    () =>
      alerts.find(a => a.id === selectedAlertId) ||
      availableAlerts.find(a => a.id === selectedAlertId) ||
      availableAlerts[0],
    [alerts, availableAlerts, selectedAlertId]
  );

  useEffect(() => {
    if (initialAlertId) {
      setSelectedAlertId(initialAlertId);
    } else if (availableAlerts[0]?.id) {
      setSelectedAlertId(availableAlerts[0].id);
    }
  }, [initialAlertId, availableAlerts]);

  useEffect(() => {
    if (currentAlert?.affectedTehsils) {
      setSelectedTehsils(currentAlert.affectedTehsils);
    }
    setDispatchResult(null);
    setBrowserNoticeStatus(null);
  }, [currentAlert]);

  useEffect(() => {
    if (!isOpen) {
      SpeechHandler.stopSpeaking();
      setIsPlayingVoicePreview(false);
      return;
    }

    let cancelled = false;
    setIsLoadingCaps(true);
    fetch('/api/ews/broadcast')
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!cancelled && data?.capabilities) {
          setCapabilities(data.capabilities);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingCaps(false);
      });

    return () => {
      cancelled = true;
      SpeechHandler.stopSpeaking();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !currentAlert) return null;

  const playEmergencyTone = () => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(853, ctx.currentTime);
      osc.frequency.setValueAtTime(960, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {
      // Ignore AudioContext restriction errors
    }
  };

  const activeChannelCap =
    channel === 'whatsapp'
      ? capabilities?.whatsapp
      : channel === 'sms'
      ? capabilities?.sms
      : channel === 'ivr'
      ? capabilities?.ivr
      : capabilities?.cellBroadcast;

  const isGatewayReady = Boolean(activeChannelCap?.configured || customWebhookUrl.trim());

  const handleDispatchBroadcast = async () => {
    setIsDispatching(true);
    setDispatchResult(null);
    setBrowserNoticeStatus(null);

    try {
      const recipients = recipientInput
        .split(/[\s,;]+/)
        .map(s => s.trim())
        .filter(Boolean);

      const res = await fetch('/api/ews/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert: currentAlert,
          channel,
          lang,
          recipients,
          tehsils: selectedTehsils,
          location,
          customWebhookUrl: customWebhookUrl.trim() || undefined,
        }),
      });

      const data: DispatchResponse = await res.json();
      setDispatchResult(data);

      if (data.dispatched && soundEnabled) {
        playEmergencyTone();
      }
    } catch (err: any) {
      setDispatchResult({
        dispatched: false,
        mode: 'error',
        error: err?.message || 'Network error while contacting EWS broadcast API.',
      });
    } finally {
      setIsDispatching(false);
    }
  };

  const handleLocalBrowserPreview = async () => {
    playEmergencyTone();
    const title = lang === 'hi' ? currentAlert.titleHi : currentAlert.titleEn;
    const body = lang === 'hi' ? currentAlert.hindiSummary : currentAlert.englishSummary;

    if (channel === 'ivr') {
      if (isPlayingVoicePreview) {
        SpeechHandler.stopSpeaking();
        setIsPlayingVoicePreview(false);
      } else {
        SpeechHandler.prewarmAudio();
        SpeechHandler.speak(
          lang === 'hi' ? currentAlert.audioScriptHi : currentAlert.audioScriptEn,
          lang === 'hi' ? 'hi-IN' : 'en-IN',
          () => setIsPlayingVoicePreview(true),
          () => setIsPlayingVoicePreview(false)
        );
      }
      setBrowserNoticeStatus('Local TTS voice preview triggered in browser.');
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        let perm = Notification.permission;
        if (perm === 'default') {
          perm = await Notification.requestPermission();
        }
        if (perm === 'granted') {
          new Notification(`[LOCAL PREVIEW] ${title}`, { body });
          setBrowserNoticeStatus('Local browser Notification API preview displayed (not a telecom BTS push).');
          return;
        }
      } catch {
        // Fallback notice below
      }
    }
    setBrowserNoticeStatus('Local emergency tone played in browser (no external telecom dispatch).');
  };

  const downloadCapXml = () => {
    if (!dispatchResult?.capXml) return;
    const blob = new Blob([dispatchResult.capXml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CAP12_${currentAlert.id}.xml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const toggleTehsil = (tehsil: string) => {
    setSelectedTehsils(prev =>
      prev.includes(tehsil) ? prev.filter(t => t !== tehsil) : [...prev, tehsil]
    );
  };

  const smsPreviewText =
    lang === 'hi'
      ? `[चेतावनी: ${currentAlert.source}] ${currentAlert.titleHi}। ${currentAlert.hindiSummary} -मौसम-वाणी`
      : `[ALERT: ${currentAlert.source}] ${currentAlert.titleEn}. ${currentAlert.englishSummary} -MausamVaani`;

  const whatsappPreviewText =
    lang === 'hi'
      ? `🚨 *मौसम वाणी अलर्ट (${currentAlert.severityLabelHi})*\n*विषय:* ${currentAlert.titleHi}\n*क्षेत्र:* ${selectedTehsils.join(', ') || location.name}\n\n${currentAlert.hindiSummary}`
      : `🚨 *Mausam Vaani Alert (${currentAlert.severityLabelEn})*\n*Event:* ${currentAlert.titleEn}\n*Region:* ${selectedTehsils.join(', ') || location.name}\n\n${currentAlert.englishSummary}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-scrim/70 backdrop-blur-md animate-fadeIn">
      <div
        className="flex flex-col bg-surface-container-lowest w-full max-w-4xl max-h-[92vh] rounded-3xl shadow-2xl border border-surface-container-high overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-surface-container-low border-b border-surface-container-high">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold shadow-xs ${
                currentAlert.severity === 'red'
                  ? 'bg-red-500 text-white animate-pulse'
                  : currentAlert.severity === 'orange'
                  ? 'bg-amber-500 text-white'
                  : 'bg-primary text-white'
              }`}
            >
              <span className="material-symbols-outlined text-[1.4rem]" aria-hidden="true">cell_tower</span>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-on-surface leading-tight">
                  Early Warning System (EWS) Broadcast Gateway
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                    currentAlert.isLiveCap
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-slate-100 text-slate-700 border border-slate-300'
                  }`}
                >
                  {currentAlert.isLiveCap ? 'Live NDMA/IMD CAP Alert' : 'Local Telemetry Advisory'}
                </span>
              </div>
              <p className="text-[11px] text-on-surface-variant font-medium">
                CAP 1.2 XML Gateway • WhatsApp (Meta / Twilio) • SMS (MSG91 / Twilio / Fast2SMS) • Voice IVR
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`p-2 rounded-full border transition-all text-xs font-semibold flex items-center gap-1 ${
                soundEnabled
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-surface-container-high bg-surface-container text-outline'
              }`}
              title={soundEnabled ? 'Mute Tone' : 'Enable Alert Tone'}
            >
              <span className="material-symbols-outlined text-[1.1rem]" aria-hidden="true">
                {soundEnabled ? 'volume_up' : 'volume_off'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors"
              aria-label="Close"
            >
              <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">close</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 flex flex-col gap-3.5">
            <div className="bg-surface-container-low p-3.5 rounded-2xl border border-surface-container-high">
              <label className="text-[11px] uppercase font-bold text-on-surface-variant tracking-wider block mb-1.5">
                Target Alert Dossier
              </label>
              <select
                value={currentAlert.id}
                onChange={e => setSelectedAlertId(e.target.value)}
                className="w-full bg-surface-container-lowest border border-surface-container-high rounded-xl px-3 py-2 text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {alerts.map(a => (
                  <option key={a.id} value={a.id}>
                    [{a.isLiveCap ? 'LIVE CAP' : 'LOCAL'}] [{a.severity.toUpperCase()}] {a.titleEn}
                  </option>
                ))}
              </select>
              <div className="flex flex-col gap-0.5 text-[11px] text-on-surface-variant mt-2">
                <span>Source: <strong>{currentAlert.source}</strong></span>
                <span>Window: <strong>{currentAlert.expiresInText}</strong></span>
              </div>
            </div>

            <div className="bg-surface-container-low p-3.5 rounded-2xl border border-surface-container-high">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] uppercase font-bold text-on-surface-variant tracking-wider">
                  Transmission Channel
                </label>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isLoadingCaps
                      ? 'bg-slate-200 text-slate-600'
                      : isGatewayReady
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {isLoadingCaps
                    ? 'Checking gateway...'
                    : activeChannelCap?.configured
                    ? `Live: ${activeChannelCap.provider}`
                    : customWebhookUrl.trim()
                    ? 'Custom Webhook Ready'
                    : 'Dry-Run (No Gateway Env)'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setChannel('cell-broadcast')}
                  className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all ${
                    channel === 'cell-broadcast'
                      ? 'border-primary bg-primary/10 text-primary font-bold shadow-xs'
                      : 'border-surface-container-high bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">emergency</span>
                  <span className="text-[10px] mt-1">CAP / Broadcast</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('whatsapp')}
                  className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all ${
                    channel === 'whatsapp'
                      ? 'border-[#25D366] bg-[#25D366]/10 text-[#128C7E] dark:text-[#25D366] font-bold shadow-xs'
                      : 'border-surface-container-high bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">chat</span>
                  <span className="text-[10px] mt-1">WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('sms')}
                  className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all ${
                    channel === 'sms'
                      ? 'border-primary bg-primary/10 text-primary font-bold shadow-xs'
                      : 'border-surface-container-high bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">sms</span>
                  <span className="text-[10px] mt-1">Kisan SMS</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('ivr')}
                  className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all ${
                    channel === 'ivr'
                      ? 'border-primary bg-primary/10 text-primary font-bold shadow-xs'
                      : 'border-surface-container-high bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">ring_volume</span>
                  <span className="text-[10px] mt-1">Voice IVR</span>
                </button>
              </div>
            </div>

            {(channel === 'whatsapp' || channel === 'sms' || channel === 'ivr') && (
              <div className="bg-surface-container-low p-3.5 rounded-2xl border border-surface-container-high">
                <label className="text-[11px] uppercase font-bold text-on-surface-variant tracking-wider block mb-1">
                  Recipient Mobile Number(s)
                </label>
                <input
                  type="text"
                  value={recipientInput}
                  onChange={e => setRecipientInput(e.target.value)}
                  placeholder="+919876543210, 9876543211"
                  className="w-full bg-surface-container-lowest border border-surface-container-high rounded-xl px-3 py-2 text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <p className="text-[10px] text-on-surface-variant mt-1">
                  10-digit Indian mobile numbers or E.164 (+91...) up to 10 recipients.
                </p>
              </div>
            )}

            <div className="bg-surface-container-low p-3.5 rounded-2xl border border-surface-container-high">
              <label className="text-[11px] uppercase font-bold text-on-surface-variant tracking-wider block mb-1">
                Optional HTTPS Gateway / Webhook Relay URL
              </label>
              <input
                type="url"
                value={customWebhookUrl}
                onChange={e => setCustomWebhookUrl(e.target.value)}
                placeholder="https://ntfy.sh/your-topic or SEOC webhook"
                className="w-full bg-surface-container-lowest border border-surface-container-high rounded-xl px-3 py-2 text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <p className="text-[10px] text-on-surface-variant mt-1">
                Leave blank to use server-configured Twilio / MSG91 / Fast2SMS / Exotel / CAP gateway, or inspect dry-run payload.
              </p>
            </div>

            <div className="bg-surface-container-low p-3.5 rounded-2xl border border-surface-container-high">
              <div className="flex items-center justify-between mb-2">
                <label className="text-[11px] uppercase font-bold text-on-surface-variant tracking-wider">
                  Target Areas / Tehsils
                </label>
                <span className="text-[10px] font-bold text-primary">
                  {selectedTehsils.length} selected
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {currentAlert.affectedTehsils.map(tehsil => {
                  const isChecked = selectedTehsils.includes(tehsil);
                  return (
                    <button
                      key={tehsil}
                      type="button"
                      onClick={() => toggleTehsil(tehsil)}
                      className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                        isChecked
                          ? 'bg-surface-container-lowest border-primary text-primary font-bold'
                          : 'bg-surface-container-high border-transparent text-outline'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[0.9rem]" aria-hidden="true">
                        {isChecked ? 'check_box' : 'check_box_outline_blank'}
                      </span>
                      <span>{tehsil}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-surface-container-low p-3.5 rounded-2xl border border-surface-container-high flex flex-col gap-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDispatchBroadcast}
                  disabled={isDispatching || selectedTehsils.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-primary text-on-primary font-extrabold text-xs shadow-md hover:bg-primary/90 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  <span className={`material-symbols-outlined text-[1.1rem] ${isDispatching ? 'animate-spin' : ''}`} aria-hidden="true">
                    {isDispatching ? 'sync' : 'send'}
                  </span>
                  <span>{isDispatching ? 'Dispatching...' : 'Dispatch via Gateway'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLocalBrowserPreview}
                  className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-surface-container-lowest border border-surface-container-high text-on-surface font-bold text-xs hover:bg-surface-container transition-all active:scale-95 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[1.1rem]" aria-hidden="true">
                    {channel === 'ivr' && isPlayingVoicePreview ? 'stop_circle' : 'volume_up'}
                  </span>
                  <span>{channel === 'ivr' ? (isPlayingVoicePreview ? 'Stop Voice' : 'Preview Voice') : 'Local Alert Preview'}</span>
                </button>
              </div>

              {browserNoticeStatus && (
                <div className="text-[11px] text-primary bg-primary/10 border border-primary/20 rounded-xl p-2 font-medium">
                  {browserNoticeStatus}
                </div>
              )}

              {dispatchResult && (
                <div
                  className={`p-3 rounded-xl border text-[11px] space-y-1.5 animate-fadeIn ${
                    dispatchResult.mode === 'live'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : dispatchResult.mode === 'unconfigured'
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-red-50 border-red-300 text-red-900'
                  }`}
                >
                  <div className="font-extrabold flex items-center justify-between gap-2">
                    <span>
                      {dispatchResult.mode === 'live'
                        ? `Dispatched via ${dispatchResult.provider}`
                        : dispatchResult.mode === 'unconfigured'
                        ? 'Dry-Run Only — Gateway Not Configured'
                        : 'Gateway Dispatch Failed'}
                    </span>
                    {dispatchResult.httpStatus && (
                      <span className="font-mono text-[10px]">HTTP {dispatchResult.httpStatus}</span>
                    )}
                  </div>

                  {dispatchResult.mode === 'live' && (
                    <div className="text-[10px] space-y-0.5 font-mono">
                      <div>Receipt ID: {dispatchResult.externalId}</div>
                      {typeof dispatchResult.recipientsCount === 'number' && (
                        <div>Recipients accepted: {dispatchResult.recipientsCount}</div>
                      )}
                      <div>Latency: {dispatchResult.latencyMs}ms</div>
                    </div>
                  )}

                  {dispatchResult.mode === 'unconfigured' && (
                    <div className="space-y-1">
                      <p>{dispatchResult.message}</p>
                      {dispatchResult.missingEnvVars && (
                        <div className="font-mono text-[10px] bg-white/70 p-1.5 rounded border border-amber-200 break-all">
                          Required env: {dispatchResult.missingEnvVars.join('; ')}
                        </div>
                      )}
                    </div>
                  )}

                  {dispatchResult.mode === 'error' && (
                    <p className="font-medium">{dispatchResult.error}</p>
                  )}

                  {dispatchResult.whatsappDeepLink && (
                    <a
                      href={dispatchResult.whatsappDeepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25D366] text-white text-[10px] font-bold hover:opacity-90 mr-1.5"
                    >
                      <span className="material-symbols-outlined text-[13px]" aria-hidden="true">open_in_new</span>
                      <span>Open in WhatsApp</span>
                    </a>
                  )}

                  {dispatchResult.capXml && (
                    <button
                      type="button"
                      onClick={downloadCapXml}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-current/20 text-[10px] font-bold hover:opacity-80 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[13px]" aria-hidden="true">download</span>
                      <span>Download Generated CAP 1.2 XML</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 flex flex-col items-center justify-center bg-slate-900 rounded-3xl p-5 border border-slate-800 relative overflow-hidden">
            <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />

            <div className="self-end mb-3 flex items-center gap-1 bg-slate-800/80 backdrop-blur-md p-1 rounded-full border border-slate-700 z-10">
              <span className="text-[10px] text-slate-400 font-bold px-2">Message Script:</span>
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold transition-all ${
                  lang === 'hi' ? 'bg-primary text-white shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
              >
                हिंदी
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold transition-all ${
                  lang === 'en' ? 'bg-primary text-white shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
              >
                English
              </button>
            </div>

            <div className="w-full max-w-sm bg-black rounded-[2.5rem] p-3 shadow-2xl border-4 border-slate-700 relative z-10">
              <div className="w-24 h-4 bg-slate-800 rounded-full mx-auto mb-3 flex items-center justify-center">
                <div className="w-2 h-2 rounded-full bg-slate-900 mr-2" />
                <div className="w-8 h-1.5 rounded-full bg-slate-900" />
              </div>

              <div className="bg-slate-950 rounded-[2rem] p-4 text-white min-h-[380px] flex flex-col justify-between border border-slate-800">
                <div className="flex items-center justify-between text-[11px] text-slate-400 px-1 mb-3">
                  <span>{new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">network_cell</span>
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">wifi</span>
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">battery_full</span>
                  </div>
                </div>

                {channel === 'cell-broadcast' && (
                  <div
                    className={`p-4 rounded-2xl border-2 ${
                      currentAlert.severity === 'red'
                        ? 'bg-red-950/80 border-red-500 shadow-lg shadow-red-900/30'
                        : 'bg-amber-950/80 border-amber-500 shadow-lg shadow-amber-900/30'
                    } space-y-2.5 my-auto animate-fadeIn`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-red-400 text-[1.4rem] animate-bounce" aria-hidden="true">
                        warning
                      </span>
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-red-300">
                        {currentAlert.isLiveCap
                          ? currentAlert.source
                          : lang === 'hi'
                          ? 'स्थानीय मौसम चेतावनी (CAP 1.2 ड्राफ्ट)'
                          : 'LOCAL EWS CAP 1.2 PAYLOAD'}
                      </span>
                    </div>

                    <div className="font-extrabold text-sm text-white leading-snug">
                      {lang === 'hi' ? currentAlert.titleHi : currentAlert.titleEn}
                    </div>

                    <div className="text-xs text-slate-200 leading-relaxed font-medium">
                      {lang === 'hi' ? currentAlert.hindiSummary : currentAlert.englishSummary}
                    </div>

                    <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-800 flex justify-between gap-2">
                      <span className="truncate">क्षेत्र: {selectedTehsils.slice(0, 3).join(', ')}</span>
                      <span className="shrink-0">CAP 1.2</span>
                    </div>
                  </div>
                )}

                {channel === 'whatsapp' && (
                  <div className="my-auto space-y-3 animate-fadeIn">
                    <div className="text-center text-[10px] text-[#25D366] font-bold">
                      WhatsApp • {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </div>

                    <div className="bg-[#075E54]/40 rounded-2xl rounded-tl-sm p-3.5 border border-[#25D366]/40 text-xs space-y-1.5 shadow-md">
                      <div className="flex items-center justify-between text-[10px] text-[#25D366] font-bold">
                        <span>Mausam Vaani Official</span>
                        <span>{capabilities?.whatsapp?.provider || 'Cloud / Deep-Link'}</span>
                      </div>
                      <p className="text-white text-xs leading-relaxed whitespace-pre-line">{whatsappPreviewText}</p>
                      <div className="text-[9px] text-slate-300 text-right">
                        {whatsappPreviewText.length} chars • Verified Template Preview
                      </div>
                    </div>
                  </div>
                )}

                {channel === 'sms' && (
                  <div className="my-auto space-y-3 animate-fadeIn">
                    <div className="text-center text-[10px] text-slate-400">
                      SMS • {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </div>

                    <div className="bg-slate-800 rounded-2xl rounded-tl-sm p-3.5 border border-slate-700 text-xs space-y-1.5 shadow-md">
                      <div className="flex items-center justify-between text-[10px] text-emerald-400 font-bold">
                        <span>MAUSAM-EWS</span>
                        <span>{capabilities?.sms.provider || 'Dry-Run'}</span>
                      </div>
                      <p className="text-white text-xs leading-relaxed">{smsPreviewText}</p>
                      <div className="text-[9px] text-slate-400 text-right">
                        {smsPreviewText.length} Chars • {Math.max(1, Math.ceil(smsPreviewText.length / 153))} SMS segment(s)
                      </div>
                    </div>
                  </div>
                )}

                {channel === 'ivr' && (
                  <div className="my-auto flex flex-col items-center text-center space-y-3 animate-fadeIn">
                    <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                      <span className="material-symbols-outlined text-[2rem]" aria-hidden="true">call</span>
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-white">IVR VOICE DISPATCH</div>
                      <div className="text-xs text-emerald-400 font-mono">
                        {capabilities?.ivr.provider || 'TwiML Dry-Run Preview'}
                      </div>
                    </div>
                    <div className="bg-slate-800/90 p-3 rounded-xl text-left border border-slate-700 text-[11px] text-slate-200 w-full">
                      <div className="text-[10px] text-slate-400 mb-1">Spoken Voice Script ({lang === 'hi' ? 'hi-IN' : 'en-IN'}):</div>
                      &quot;{lang === 'hi' ? currentAlert.audioScriptHi : currentAlert.audioScriptEn}&quot;
                    </div>
                  </div>
                )}

                <div className="w-28 h-1 bg-slate-600 rounded-full mx-auto mt-4" />
              </div>
            </div>

            <div className="text-[11px] text-slate-400 text-center mt-3">
              Sector: <strong>{location.name}</strong> • CAP ID: <strong>{currentAlert.capIdentifier || currentAlert.id}</strong>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 bg-surface-container-low border-t border-surface-container-high flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                isGatewayReady ? 'bg-green-500' : 'bg-amber-500'
              }`}
            />
            <span>
              {isGatewayReady
                ? `Live EWS Gateway Ready (${activeChannelCap?.provider || 'Custom Webhook'})`
                : 'Dry-Run Mode: Configure SMS/IVR/CAP env vars or supply a webhook URL for live delivery'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-full border border-surface-container-highest text-on-surface text-xs font-bold hover:bg-surface-container transition-all"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
