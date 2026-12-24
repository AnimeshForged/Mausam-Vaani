'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { translations } from '@/lib/translations';
import { calculateHeatStressAndLivestockIndices } from '@/lib/alertService';
import WhatsAppAlertSubscriptionCard from './WhatsAppAlertSubscriptionCard';

export default function KisanAlerts() {
  const {
    language,
    alerts,
    capFeedMetadata,
    playSpeech,
    stopSpeech,
    isPlayingAudio,
    weather,
    location,
  } = useApp();

  const t = translations[language];
  const primaryAlert = alerts[0];
  const [isPlayingAlertAudio, setIsPlayingAlertAudio] = useState(false);
  const [isPlayingLivestockAudio, setIsPlayingLivestockAudio] = useState(false);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [livestockDoneSteps, setLivestockDoneSteps] = useState<number[]>([]);
  const [isSirenActive, setIsSirenActive] = useState(false);

  const currentTemp = weather?.current?.temperature ?? 32;
  const currentHumidity = weather?.current?.relativeHumidity ?? 62;
  const livestockIndices = calculateHeatStressAndLivestockIndices(currentTemp, currentHumidity);

  const toggleLivestockStep = (step: number) => {
    setLivestockDoneSteps(prev =>
      prev.includes(step) ? prev.filter(s => s !== step) : [...prev, step]
    );
  };

  const toggleLivestockAudio = () => {
    if (isPlayingLivestockAudio || isPlayingAudio) {
      stopSpeech();
      setIsPlayingLivestockAudio(false);
    } else {
      setIsPlayingLivestockAudio(true);
      const text = language === 'hi'
        ? `किसान भाइयों, वर्तमान में ${location.district || location.name} में तापमान ${currentTemp} डिग्री और आर्द्रता ${currentHumidity} प्रतिशत है। पशुओं का ताप सूचकांक यानी टीएचआई ${livestockIndices.thi} और वेट-बल्ब तापमान ${livestockIndices.wbgt} डिग्री है। यह ${livestockIndices.livestockStatusHi} की स्थिति है। दुधारू गायों व भैंसों को दिन में तीन बार ठंडा पानी पिलाएं, शेड पर गीली बोरियां डालें और चारे में 50 ग्राम मीठा सोडा मिलाएं। दोपहर 12 से 4 बजे के बीच खुले खेत में भारी शारीरिक श्रम न करें।`
        : `Farmer advisory for ${location.district || location.name}: Current temperature is ${currentTemp}°C with ${currentHumidity}% humidity. The Livestock THI is ${livestockIndices.thi} and Wet-Bulb Globe Temperature is ${livestockIndices.wbgt}°C, indicating ${livestockIndices.livestockStatus}. Provide cold water thrice daily, wet shed curtains, and add mineral buffers. Refrain from heavy outdoor labor during peak midday heat.`;
      playSpeech(text, language === 'hi' ? 'hi-IN' : 'en-IN');
    }
  };

  const toggleEmergencyAudio = () => {
    if (isPlayingAlertAudio || isPlayingAudio) {
      stopSpeech();
      setIsPlayingAlertAudio(false);
    } else {
      setIsPlayingAlertAudio(true);
      playSpeech(
        language === 'hi' ? primaryAlert.audioScriptHi : primaryAlert.audioScriptEn,
        language === 'hi' ? 'hi-IN' : 'en-IN'
      );
    }
  };

  const toggleStepCompleted = (step: number) => {
    setCompletedSteps(prev =>
      prev.includes(step) ? prev.filter(s => s !== step) : [...prev, step]
    );
  };

  const toggleSiren = () => {
    if (isSirenActive) {
      setIsSirenActive(false);
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(880, ctx.currentTime + 0.3);
        osc.frequency.linearRampToValueAtTime(520, ctx.currentTime + 0.6);
        osc.frequency.linearRampToValueAtTime(880, ctx.currentTime + 0.9);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        setIsSirenActive(true);
        setTimeout(() => {
          try {
            osc.stop();
            ctx.close();
          } catch (_) {}
          setIsSirenActive(false);
        }, 1500);
      }
    } catch (_) {
      setIsSirenActive(false);
    }
  };

  const shareAlertWhatsApp = () => {
    const text = language === 'hi'
      ? `🚨 *मौसम वाणी मौसम आपातकाल अलर्ट: ${primaryAlert.titleHi}*\nसमय: ${primaryAlert.validTo}\nविवरण: ${primaryAlert.hindiSummary}\nप्रभावित तहसीलें: ${primaryAlert.affectedTehsils.join(', ')}\n\nतुरंत सुरक्षित स्थान पर जाएं। 100% नि:शुल्क किसान मौसम सेवा।`
      : `🚨 *Mausam-Vaani Weather Emergency Warning: ${primaryAlert.titleEn}*\nValid: ${primaryAlert.validTo}\nSummary: ${primaryAlert.englishSummary}\nAffected: ${primaryAlert.affectedTehsils.join(', ')}\n\nMove to safe shelter immediately.`;
    if (typeof window !== 'undefined') {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
    }
  };

  return (
    <div className="flex flex-col w-full max-w-6xl mx-auto gap-space-lg">
      <div className="flex flex-wrap items-center justify-between gap-space-sm bg-secondary-fixed text-on-secondary-fixed p-space-sm rounded-2xl shadow-xs border border-secondary/20">
        <div className="flex items-center gap-space-xs">
          <span className="material-symbols-outlined text-secondary text-[1.75rem] animate-bounce" aria-hidden="true">
            crisis_alert
          </span>
          <div className="flex flex-col">
            <span className="font-headline-sm text-sm sm:text-base font-bold leading-tight">
              {language === 'hi' ? 'मौसम आपातकाल सूचना • Urgent Weather Dispatch' : 'Emergency Meteorological Dispatch'}
            </span>
            <span className="font-body-sm text-xs text-on-secondary-fixed-variant">
              {primaryAlert.source}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-space-xs bg-surface-container-lowest px-space-md py-1 rounded-full shadow-xs">
          <span className={`w-2.5 h-2.5 rounded-full ${primaryAlert.isLiveCap ? 'bg-emerald-600 animate-ping' : 'bg-secondary animate-ping'}`}></span>
          <span className="font-label-md text-xs text-secondary font-bold tracking-wide">
            {primaryAlert.isLiveCap
              ? (language === 'hi' ? 'लाइव सरकारी CAP फ़ीड (NDMA/IMD)' : 'Live NDMA / IMD CAP Feed')
              : (language === 'hi' ? `स्थानीय मौसम सलाह (NDMA CAP सक्रिय: ${capFeedMetadata.nationalActiveCount})` : `Local Telemetry Advisory (${capFeedMetadata.nationalActiveCount} National CAP Active)`)}
          </span>
        </div>
      </div>

      <div className="relative overflow-hidden bg-secondary text-on-secondary rounded-3xl shadow-xl p-space-lg md:p-space-xl">
        <div className="absolute -right-16 -top-16 w-80 h-80 rounded-full bg-secondary-container opacity-40 blur-3xl pointer-events-none"></div>
        <div className="absolute right-12 bottom-0 w-64 h-64 rounded-full bg-tertiary-fixed opacity-15 blur-2xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col gap-space-md">
          <div className="flex flex-wrap items-center justify-between gap-space-sm">
            <div className="flex items-center gap-space-xs flex-wrap">
              <span className="flex items-center gap-1 bg-surface-container-lowest text-secondary px-space-md py-1 rounded-full font-label-md text-xs font-bold shadow-sm">
                <span className={`w-2.5 h-2.5 rounded-full ${
                  primaryAlert.severity === 'red'
                    ? 'bg-red-600'
                    : primaryAlert.severity === 'orange'
                    ? 'bg-amber-500'
                    : primaryAlert.severity === 'yellow'
                    ? 'bg-yellow-500'
                    : 'bg-emerald-500'
                }`}></span>
                {language === 'hi' ? primaryAlert.severityLabelHi : primaryAlert.severityLabelEn}
              </span>
              <span className="bg-secondary-container text-on-secondary-container px-space-sm py-1 rounded-full font-label-sm text-xs font-semibold">
                {primaryAlert.isLiveCap
                  ? (language === 'hi' ? 'NDMA SACHET CAP 1.2' : 'NDMA SACHET CAP 1.2')
                  : (language === 'hi' ? 'Open-Meteo स्थानीय थ्रेशोल्ड' : 'Open-Meteo Local Threshold')}
              </span>
            </div>
            <div className="flex items-center gap-space-xs bg-surface-container-lowest/15 px-space-md py-1 rounded-full backdrop-blur-md text-xs font-medium">
              <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">schedule</span>
              <span>{language === 'hi' ? `समय सीमा: ${primaryAlert.validFrom} से ${primaryAlert.validTo}` : `Valid: ${primaryAlert.validFrom} to ${primaryAlert.validTo}`}</span>
            </div>
          </div>

          <div className="flex flex-col gap-1 max-w-4xl">
            <h1 className="font-display-lg text-xl sm:text-2xl md:text-3xl font-extrabold leading-tight text-on-secondary">
              {language === 'hi' ? primaryAlert.titleHi : primaryAlert.titleEn}
            </h1>
            <p className="font-body-lg text-sm sm:text-base text-secondary-fixed opacity-95">
              {language === 'hi' ? primaryAlert.hindiSummary : primaryAlert.englishSummary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-space-sm pt-space-xs">
            <button
              onClick={toggleSiren}
              type="button"
              className={`h-11 px-4 rounded-2xl font-bold text-xs flex items-center gap-2 transition-all active:scale-95 cursor-pointer shadow-md ${
                isSirenActive
                  ? 'bg-red-600 text-white animate-bounce'
                  : 'bg-surface-container-lowest text-secondary hover:bg-surface-container-low'
              }`}
            >
              <span className={`material-symbols-outlined text-[1.25rem] ${isSirenActive ? 'animate-spin' : ''}`} aria-hidden="true">
                emergency
              </span>
              <span>{isSirenActive ? (language === 'hi' ? 'सायरन बज रहा है!' : 'Siren Sounding!') : (language === 'hi' ? 'खेत सायरन बजाएं' : 'Sound Alarm Siren')}</span>
            </button>

            <button
              onClick={shareAlertWhatsApp}
              type="button"
              className="h-11 px-4 rounded-2xl bg-[#25D366] text-white font-bold text-xs flex items-center gap-2 hover:bg-[#1EBE5D] transition-all active:scale-95 cursor-pointer shadow-md"
            >
              <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">share</span>
              <span>{language === 'hi' ? 'व्हाट्सएप पर शेयर करें' : 'Share Alert on WhatsApp'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md pt-space-xs items-center">
            <div className="lg:col-span-7 bg-surface-container-lowest text-on-surface rounded-2xl p-space-md shadow-md flex flex-col sm:flex-row items-center justify-between gap-space-md">
              <div className="flex items-center gap-space-sm w-full sm:w-auto">
                <button
                  className="shrink-0 w-12 h-12 rounded-full bg-secondary text-on-secondary flex items-center justify-center shadow-md hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                  onClick={toggleEmergencyAudio}
                  type="button"
                  aria-label="Play Emergency Audio"
                >
                  <span className="material-symbols-outlined text-[1.75rem]" aria-hidden="true">
                    {isPlayingAlertAudio ? 'pause' : 'volume_up'}
                  </span>
                </button>
                <div className="flex flex-col">
                  <span className="font-headline-sm text-sm font-bold text-secondary">
                    {language === 'hi' ? 'आपातकालीन आवाज सुनें' : 'Listen Emergency Audio'}
                  </span>
                  <span className="font-body-sm text-xs text-on-surface-variant">
                    {language === 'hi' ? 'सरल हिन्दी व क्षेत्रीय भाषा में उद्घोषणा' : 'Spoken Audio Broadcast in English & Hindi'}
                  </span>
                </div>
              </div>

              <div className="w-full sm:w-44 flex flex-col gap-1">
                <div className="flex justify-between items-center text-outline font-label-sm text-[0.7rem]">
                  <span>{isPlayingAlertAudio ? (language === 'hi' ? 'प्रसारण जारी...' : 'Broadcasting...') : (language === 'hi' ? 'ऑडियो तैयार' : 'Ready')}</span>
                  <span className="text-secondary font-bold">
                    {isPlayingAlertAudio ? 'लाइव (LIVE)' : 'वॉइस'}
                  </span>
                </div>
                <div className="w-full h-2 bg-surface-container-high rounded-full overflow-hidden">
                  <div
                    className={`h-full bg-secondary rounded-full transition-all duration-300 ${
                      isPlayingAlertAudio ? 'w-full animate-pulse' : 'w-0'
                    }`}
                  ></div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-surface-container-lowest/15 backdrop-blur-md rounded-2xl p-space-md flex flex-col gap-1 text-on-secondary">
              <span className="font-label-sm text-[0.7rem] uppercase tracking-wider font-semibold text-secondary-fixed">
                {language === 'hi' ? 'प्रभावित तहसीलें (Critical High Risk Zones)' : 'Affected Tehsils'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {primaryAlert.affectedTehsils.map((tehsil, idx) => (
                  <span
                    key={idx}
                    className="bg-surface-container-lowest text-secondary px-2.5 py-1 rounded-lg font-bold text-xs shadow-xs"
                  >
                    {tehsil}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <section className="bg-surface-container-lowest rounded-3xl p-space-md md:p-space-lg shadow-sm border border-secondary/20 flex flex-col gap-space-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs border-b border-surface-container-high pb-3">
          <div className="flex items-center gap-space-xs">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">pets</span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <h2 className="font-headline-md text-base sm:text-lg font-extrabold text-on-surface">
                  {language === 'hi' ? 'पशुधन एवं श्रमिक ताप तनाव सुरक्षा (THI & WBGT)' : 'Livestock & Field Labor Heat Stress Index'}
                </h2>
                <span className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[0.65rem] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Live Index
                </span>
              </div>
              <span className="text-xs text-on-surface-variant font-medium">
                {language === 'hi'
                  ? `वर्तमान तापमान ${currentTemp}°C व आर्द्रता ${currentHumidity}% पर आधारित वैज्ञानिक सुरक्षा सूचकांक`
                  : `Real-time physiological strain calculated at ${currentTemp}°C & ${currentHumidity}% RH`}
              </span>
            </div>
          </div>

          <button
            onClick={toggleLivestockAudio}
            type="button"
            className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold text-xs transition-all active:scale-95 cursor-pointer self-start sm:self-auto border border-amber-500/30 shadow-xs"
          >
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">
              {isPlayingLivestockAudio ? 'pause' : 'volume_up'}
            </span>
            <span>
              {isPlayingLivestockAudio
                ? (language === 'hi' ? 'रोकें' : 'Pause')
                : (language === 'hi' ? 'पशु सुरक्षा संदेश सुनें' : 'Listen Livestock Advisory')}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-surface-container-low border border-surface-container-high flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-xs text-on-surface-variant font-bold">
              <span>{language === 'hi' ? 'पशुधन THI सूचकांक' : 'Livestock THI Score'}</span>
              <span className="material-symbols-outlined text-amber-600 text-[1.125rem]" aria-hidden="true">pets</span>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-on-surface">{livestockIndices.thi}</span>
                <span className="text-xs font-bold text-on-surface-variant">THI</span>
              </div>
              <span className={`text-[0.7rem] font-bold px-2 py-0.5 rounded-full inline-block mt-1 ${
                livestockIndices.thi >= 89
                  ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                  : livestockIndices.thi >= 78
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : livestockIndices.thi >= 72
                  ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              }`}>
                {language === 'hi' ? livestockIndices.livestockStatusHi : livestockIndices.livestockStatus}
              </span>
            </div>
            <span className="text-[0.68rem] text-on-surface-variant leading-tight">
              {livestockIndices.thi >= 78
                ? (language === 'hi' ? 'दूध उत्पादन में 15-25% तक कमी संभव' : 'Expected 15-25% milk depression')
                : (language === 'hi' ? 'सामान्य शारीरिक अवस्था' : 'Optimum thermal comfort')}
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-surface-container-low border border-surface-container-high flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-xs text-on-surface-variant font-bold">
              <span>{language === 'hi' ? 'श्रमिक वेट-बल्ब (WBGT)' : 'Worker WBGT Metric'}</span>
              <span className="material-symbols-outlined text-rose-600 text-[1.125rem]" aria-hidden="true">engineering</span>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-on-surface">{livestockIndices.wbgt}</span>
                <span className="text-xs font-bold text-on-surface-variant">°C</span>
              </div>
              <span className={`text-[0.7rem] font-bold px-2 py-0.5 rounded-full inline-block mt-1 ${
                livestockIndices.wbgt >= 31.5
                  ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                  : livestockIndices.wbgt >= 28.5
                  ? 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300'
                  : livestockIndices.wbgt >= 26.0
                  ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              }`}>
                {language === 'hi' ? livestockIndices.laborStatusHi : livestockIndices.laborStatus}
              </span>
            </div>
            <span className="text-[0.68rem] text-on-surface-variant leading-tight">
              {livestockIndices.wbgt >= 28.5
                ? (language === 'hi' ? 'प्रत्येक घंटे में 30 मिनट छाया में आराम' : 'Mandatory 30m shaded rest / hour')
                : (language === 'hi' ? 'सामान्य खेत कार्य सुरक्षित' : 'Safe for field operations')}
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-surface-container-low border border-surface-container-high flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-xs text-on-surface-variant font-bold">
              <span>{language === 'hi' ? 'पशु जल मांग दर' : 'Livestock Water Intake'}</span>
              <span className="material-symbols-outlined text-blue-600 text-[1.125rem]" aria-hidden="true">water_drop</span>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-on-surface">
                  {livestockIndices.thi >= 78 ? '+65%' : '+20%'}
                </span>
                <span className="text-xs font-bold text-on-surface-variant">
                  {language === 'hi' ? 'वृद्धि' : 'Surge'}
                </span>
              </div>
              <span className="text-[0.7rem] font-bold px-2 py-0.5 rounded-full inline-block mt-1 bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                {language === 'hi' ? '80-110 लीटर/गाय/दिन' : '80-110 L / Cow / Day'}
              </span>
            </div>
            <span className="text-[0.68rem] text-on-surface-variant leading-tight">
              {language === 'hi' ? 'खुरली में ताजा ठंडा पानी 3-4 बार बदलें' : 'Refill shaded troughs 3-4 times'}
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-surface-container-low border border-surface-container-high flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-xs text-on-surface-variant font-bold">
              <span>{language === 'hi' ? 'मुर्राह भैंस विशेष देखभाल' : 'Buffalo Solar Load'}</span>
              <span className="material-symbols-outlined text-slate-700 dark:text-slate-300 text-[1.125rem]" aria-hidden="true">shower</span>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-black text-on-surface">
                  {livestockIndices.thi >= 75
                    ? (language === 'hi' ? 'फव्वारा आवश्यक' : 'Misting Urgent')
                    : (language === 'hi' ? 'सामान्य' : 'Normal')}
                </span>
              </div>
              <span className="text-[0.7rem] font-bold px-2 py-0.5 rounded-full inline-block mt-1 bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                {language === 'hi' ? 'काली त्वचा 90% धूप सोखती है' : 'Dark skin absorbs 90% solar heat'}
              </span>
            </div>
            <span className="text-[0.68rem] text-on-surface-variant leading-tight">
              {language === 'hi' ? 'दिन में 2 बार नहलाएं या कीचड़/तालाब में ले जाएं' : 'Water bath or wallowing required'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <span className="text-xs font-bold text-on-surface uppercase tracking-wider">
            {language === 'hi' ? 'लू व गर्मी से बचाव के 4 तत्काल उपाय (चेकलिस्ट):' : '4 Heat & Loo Stress Mitigation Directives:'}
          </span>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {[
              {
                id: 1,
                titleHi: 'ताजा व ठंडा पानी 3-4 बार पिलाएं',
                titleEn: 'Provide Cold Water 3-4 Times Daily',
                descHi: 'गर्मी में पशुओं की पानी की आवश्यकता 60% बढ़ जाती है। खुरली में हमेशा स्वच्छ छायादार ठंडा पानी रखें।',
                descEn: 'Water intake rises by 60% during heat strain. Maintain continuous fresh potable water in deep shade.',
                icon: 'water_drop',
              },
              {
                id: 2,
                titleHi: 'शेड पर पानी का छिड़काव / गीली बोरियां',
                titleEn: 'Roof Sprinklers & Damp Gunny Bags',
                descHi: 'टीन की छत पर फव्वारे लगाएं या टाट की बोरियां गीली करके लटकाएं। शेड का तापमान 4-6°C कम होता है।',
                descEn: 'Hang wet burlap curtains and sprinkle roof sheets to decrease internal shed ambient temperature by 4-6°C.',
                icon: 'roofing',
              },
              {
                id: 3,
                titleHi: 'मीठा सोडा व इलेक्ट्रोलाइट्स की खुराक',
                titleEn: 'Baking Soda & Mineral Buffers',
                descHi: 'प्रति पशु 50-70 ग्राम मीठा सोडा (Sodium Bicarbonate) व नमक चारे में मिलाएं ताकि हांफने से एसिडोसिस न हो।',
                descEn: 'Supplement 50-70g sodium bicarbonate in daily concentrate to stabilize rumen pH during rapid panting.',
                icon: 'medication',
              },
              {
                id: 4,
                titleHi: 'सुबह 8 बजे से पहले या रात में चारा दें',
                titleEn: 'Feed Heavy Roughage During Cool Hours',
                descHi: 'दोपहर में भारी चारा खाने से पाचन गर्मी (Metabolic Heat) बढ़ती है। हरा चारा सुबह भोर में या शाम 7 बजे बाद दें।',
                descEn: 'Digestive heat peaks after digestion. Feed nutrient-dense green fodder before 08:00 or after 19:00 IST.',
                icon: 'grass',
              },
            ].map(step => {
              const isChecked = livestockDoneSteps.includes(step.id);
              return (
                <div
                  key={step.id}
                  onClick={() => toggleLivestockStep(step.id)}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                    isChecked
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-500/40 text-on-surface'
                      : 'bg-surface-container-low border-surface-container-high hover:bg-surface-container text-on-surface'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    isChecked
                      ? 'bg-emerald-500 text-white'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}>
                    <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">
                      {isChecked ? 'check' : step.icon}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className={`text-xs font-bold leading-tight ${isChecked ? 'line-through text-emerald-800 dark:text-emerald-300' : 'text-on-surface'}`}>
                      {language === 'hi' ? step.titleHi : step.titleEn}
                    </span>
                    <span className="text-[0.7rem] text-on-surface-variant leading-relaxed">
                      {language === 'hi' ? step.descHi : step.descEn}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-space-md">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-space-xs">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-primary text-[2rem]" aria-hidden="true">task_alt</span>
            <div className="flex flex-col">
              <h2 className="font-headline-lg text-xl font-extrabold text-on-surface tracking-tight">
                {language === 'hi' ? 'अब किसान भाई क्या करें?' : 'Immediate Farmer Action Directives'}
              </h2>
              <span className="font-label-md text-xs text-on-surface-variant font-medium">
                {language === 'hi'
                  ? 'जीवन व फसल सुरक्षा के लिए 4 त्वरित कदम'
                  : '4 crucial steps for life & crop protection'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="bg-primary-fixed text-on-primary-fixed font-label-sm text-xs font-bold px-3 py-1 rounded-full self-start sm:self-auto">
              {completedSteps.length} / {primaryAlert.farmerDirectives.length} {language === 'hi' ? 'कदम पूरे' : 'Steps Done'}
            </span>
          </div>
        </div>

        <div className="w-full bg-surface-container-high h-2.5 rounded-full overflow-hidden">
          <div
            className="bg-primary h-full rounded-full transition-all duration-500"
            style={{ width: `${(completedSteps.length / primaryAlert.farmerDirectives.length) * 100}%` }}
          ></div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
          {primaryAlert.farmerDirectives.map(directive => {
            const isDone = completedSteps.includes(directive.step);
            return (
              <div
                key={directive.step}
                className={`rounded-3xl p-space-md shadow-sm hover:shadow-md transition-all border flex flex-col justify-between gap-space-md ${
                  isDone
                    ? 'bg-primary-container/15 border-primary/40'
                    : 'bg-surface-container-lowest border-surface-container-high'
                }`}
              >
                <div className="flex items-start gap-space-md">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-inner ${
                    isDone ? 'bg-primary text-on-primary' : 'bg-secondary-fixed text-secondary'
                  }`}>
                    <span className="material-symbols-outlined text-[2.25rem]" aria-hidden="true">
                      {isDone ? 'check_circle' : directive.icon}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-space-xs">
                      <span className={`font-label-sm text-[0.65rem] px-2 py-0.5 rounded font-bold ${
                        isDone ? 'bg-primary/20 text-primary' : 'bg-secondary-fixed-dim text-on-secondary-fixed-variant'
                      }`}>
                        {language === 'hi' ? `कदम ${directive.step}` : `Step ${directive.step}`}
                      </span>
                      <span className="text-secondary font-label-sm text-xs font-semibold">
                        {directive.urgency.toUpperCase()}
                      </span>
                    </div>
                    <h3 className={`font-headline-md text-base font-bold leading-snug ${
                      isDone ? 'text-primary line-through opacity-80' : 'text-on-surface'
                    }`}>
                      {language === 'hi' ? directive.titleHi : directive.titleEn}
                    </h3>
                    <p className="font-body-md text-xs text-on-surface-variant leading-relaxed">
                      {language === 'hi' ? directive.descriptionHi : directive.descriptionEn}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 bg-surface-container-low p-space-sm rounded-xl">
                  <button
                    onClick={() => toggleStepCompleted(directive.step)}
                    type="button"
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label-md text-xs font-bold transition-all active:scale-95 cursor-pointer ${
                      isDone
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'bg-surface-container-highest text-on-surface hover:bg-surface-container'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">
                      {isDone ? 'check' : 'radio_button_unchecked'}
                    </span>
                    <span>{isDone ? (language === 'hi' ? 'पूरा हुआ' : 'Completed') : (language === 'hi' ? 'किया गया चिन्हित करें' : 'Mark Done')}</span>
                  </button>

                  <button
                    className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary-container text-on-primary font-label-md text-xs hover:bg-primary shadow-xs transition-colors active:scale-95 cursor-pointer"
                    onClick={() => {
                      const snippet = language === 'hi'
                        ? directive.audioSnippetHi
                        : (directive.audioSnippetEn || directive.descriptionEn || directive.titleEn);
                      playSpeech(snippet, language === 'hi' ? 'hi-IN' : 'en-IN');
                    }}
                    type="button"
                  >
                    <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">volume_up</span>
                    <span>{language === 'hi' ? 'सुनिए' : 'Listen'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <WhatsAppAlertSubscriptionCard primaryAlert={primaryAlert} />

      <section className="bg-surface-container-lowest p-space-md rounded-2xl border border-surface-container-high flex flex-wrap items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <span className="material-symbols-outlined text-primary text-[1.5rem]" aria-hidden="true">call</span>
          <div className="flex flex-col">
            <span className="font-bold text-sm text-on-surface">
              {language === 'hi' ? 'निःशुल्क किसान आपातकालीन सहायता केंद्र' : 'Kisan Emergency Toll-Free Helpline'}
            </span>
            <span className="text-xs text-on-surface-variant">
              Kisan Call Centre: 1800-180-1551 | State Disaster Management: 1079
            </span>
          </div>
        </div>
        <a
          href="tel:18001801551"
          className="px-space-md py-2 rounded-xl bg-primary text-on-primary font-bold text-xs flex items-center gap-1 shadow-xs hover:bg-primary-container transition-colors"
        >
          <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">phone_in_talk</span>
          <span>1800-180-1551</span>
        </a>
      </section>
    </div>
  );
}
