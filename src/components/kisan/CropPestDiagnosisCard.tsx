'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { CropIssueCategory, CropPestDiagnosis } from '@/types';
import { compressImageFile } from '@/lib/imageUtils';
import { buildSevenDayFarmCalendar } from '@/lib/farmCalendarService';
import { SpeechHandler } from '@/lib/speechService';

const CROP_HINTS = [
  { id: '', labelHi: 'स्वतः पहचानें (Auto)', labelEn: 'Auto-Detect Crop' },
  { id: 'Soybean', labelHi: 'सोयाबीन', labelEn: 'Soybean' },
  { id: 'Wheat', labelHi: 'गेहूं', labelEn: 'Wheat' },
  { id: 'Cotton', labelHi: 'कपास', labelEn: 'Cotton' },
  { id: 'Paddy / Rice', labelHi: 'धान', labelEn: 'Paddy / Rice' },
  { id: 'Maize', labelHi: 'मक्का', labelEn: 'Maize' },
  { id: 'Tomato / Onion', labelHi: 'टमाटर / प्याज', labelEn: 'Tomato / Onion' },
];

function getIssueMeta(issueType: CropIssueCategory): {
  labelHi: string;
  labelEn: string;
  icon: string;
} {
  switch (issueType) {
    case 'pest':
      return { labelHi: 'कीट प्रकोप', labelEn: 'Insect / Pest', icon: 'pest_control' };
    case 'nutrient':
      return { labelHi: 'पोषक तत्व कमी', labelEn: 'Nutrient Deficiency', icon: 'science' };
    case 'viral':
      return { labelHi: 'विषाणु (वायरस)', labelEn: 'Viral Stress', icon: 'coronavirus' };
    case 'healthy':
      return { labelHi: 'स्वस्थ फसल', labelEn: 'Healthy Canopy', icon: 'verified' };
    default:
      return { labelHi: 'फफूंद / रोग', labelEn: 'Fungal Disease', icon: 'eco' };
  }
}

export default function CropPestDiagnosisCard() {
  const {
    language,
    weather,
    soilConfig,
    location,
    playSpeech,
    stopSpeech,
    isPlayingAudio,
    networkMode,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cropHint, setCropHint] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [diagnosis, setDiagnosis] = useState<CropPestDiagnosis | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSpeakingDiag, setIsSpeakingDiag] = useState(false);

  useEffect(() => {
    if (!isPlayingAudio && isSpeakingDiag) {
      setIsSpeakingDiag(false);
    }
  }, [isPlayingAudio, isSpeakingDiag]);

  const nextSafeSprayWindow = useMemo(() => {
    const days = buildSevenDayFarmCalendar(weather, soilConfig);
    const bestGo = days.find((d) => d.tasks.spray.status === 'go');
    if (bestGo) {
      return {
        isToday: bestGo.dayIndex === 0,
        status: 'go' as const,
        hi: `${bestGo.dayNameHi} (${bestGo.shortDate}) • ${bestGo.tasks.spray.windowHi}`,
        en: `${bestGo.dayNameEn} (${bestGo.shortDate}) • ${bestGo.tasks.spray.windowEn}`,
      };
    }
    const cautionDay = days.find((d) => d.tasks.spray.status === 'caution');
    if (cautionDay) {
      return {
        isToday: cautionDay.dayIndex === 0,
        status: 'caution' as const,
        hi: `${cautionDay.dayNameHi} • ${cautionDay.tasks.spray.windowHi} (सावधानीपूर्वक)`,
        en: `${cautionDay.dayNameEn} • ${cautionDay.tasks.spray.windowEn} (Early morning only)`,
      };
    }
    return {
      isToday: false,
      status: 'avoid' as const,
      hi: 'अगले कुछ दिन बारिश का खतरा — मौसम साफ़ होने तक छिड़काव रोकें',
      en: 'Rain risk across upcoming days — hold chemical spraying until dry window opens',
    };
  }, [weather, soilConfig]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);

    if (networkMode === 'degraded') {
      setErrorMsg(
        language === 'hi'
          ? 'धीमे 2G नेटवर्क में फोटो अपलोड सीमित है। कृपया 4G मोड पर कोशिश करें।'
          : 'Photo upload is paused in 2G low-bandwidth mode.'
      );
      return;
    }

    setIsAnalyzing(true);
    try {
      const compressedDataUrl = await compressImageFile(file);
      setPreviewUrl(compressedDataUrl);

      const res = await fetch('/api/diagnose-crop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: compressedDataUrl,
          cropHint: cropHint || undefined,
          location,
          weather: weather?.current,
        }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as CropPestDiagnosis;
      setDiagnosis(data);
    } catch {
      setErrorMsg(
        language === 'hi'
          ? 'फोटो जांचने में समस्या आई। कृपया पुनः प्रयास करें।'
          : 'Could not analyze leaf photo. Please try again.'
      );
    } finally {
      setIsAnalyzing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSampleDemo = async () => {
    setErrorMsg(null);
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/diagnose-crop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: 'sample_crop_image_data',
          cropHint: cropHint || 'Soybean',
          location,
          weather: weather?.current,
        }),
      });
      const data = (await res.json()) as CropPestDiagnosis;
      setPreviewUrl('/images/crop-soybean.jpg');
      setDiagnosis(data);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const toggleDiagnosisAudio = () => {
    if (!diagnosis) return;
    SpeechHandler.prewarmAudio();
    if (isSpeakingDiag && isPlayingAudio) {
      stopSpeech();
      setIsSpeakingDiag(false);
      return;
    }

    setIsSpeakingDiag(true);
    const script =
      language === 'hi'
        ? `${diagnosis.cropIdentifiedHi} की पत्ती जांच: ${diagnosis.diagnosisTitleHi}। लक्षण: ${diagnosis.symptomsSummaryHi} जैविक उपाय: ${diagnosis.organicTreatmentHi} सुरक्षित छिड़काव समय: ${nextSafeSprayWindow.hi}।`
        : `Leaf triage for ${diagnosis.cropIdentified}: ${diagnosis.diagnosisTitleEn}. Symptoms: ${diagnosis.symptomsSummaryEn} Organic step: ${diagnosis.organicTreatmentEn} Next safe spray window: ${nextSafeSprayWindow.en}.`;

    playSpeech(script, language === 'hi' ? 'hi-IN' : 'en-IN');
  };

  const shareDiagnosisWhatsApp = () => {
    if (!diagnosis || typeof window === 'undefined') return;
    const text =
      language === 'hi'
        ? `🌿 *मौसम वाणी पत्ती/कीट जांच: ${diagnosis.diagnosisTitleHi}*\nफसल: ${diagnosis.cropIdentifiedHi}\nलक्षण: ${diagnosis.symptomsSummaryHi}\nजैविक उपाय: ${diagnosis.organicTreatmentHi}\nसुरक्षित छिड़काव समय: ${nextSafeSprayWindow.hi}`
        : `🌿 *Mausam Vaani Leaf Triage: ${diagnosis.diagnosisTitleEn}*\nCrop: ${diagnosis.cropIdentified}\nSymptoms: ${diagnosis.symptomsSummaryEn}\nOrganic Step: ${diagnosis.organicTreatmentEn}\nSafe Spray Window: ${nextSafeSprayWindow.en}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  const issueMeta = diagnosis ? getIssueMeta(diagnosis.issueType) : null;

  return (
    <section className="bg-surface-container-lowest rounded-3xl p-space-md sm:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[1.75rem]" aria-hidden="true">psychiatry</span>
          </div>
          <div className="flex flex-col">
            <span className="text-[11px] font-bold text-primary uppercase tracking-wider">
              {language === 'hi' ? 'AI पत्ती व कीट डॉक्टर' : 'AI Leaf & Pest Vision Triage'}
            </span>
            <h2 className="font-headline-md text-base sm:text-lg font-extrabold text-on-surface">
              {language === 'hi'
                ? 'रोगग्रस्त पत्ती या कीट की फोटो से तुरंत पहचान व छिड़काव समय'
                : 'Crop Disease & Pest Photo Diagnosis + Safe Spray Window'}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={cropHint}
            onChange={(e) => setCropHint(e.target.value)}
            className="h-10 bg-surface-container-low border border-surface-container-high rounded-xl px-3 text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {CROP_HINTS.map((c) => (
              <option key={c.id || 'auto'} value={c.id}>
                {language === 'hi' ? c.labelHi : c.labelEn}
              </option>
            ))}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoUpload}
            className="hidden"
          />

          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => fileInputRef.current?.click()}
            className="h-10 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 hover:bg-primary-container transition-all active:scale-95 disabled:opacity-60 cursor-pointer shadow-xs"
          >
            <span className={`material-symbols-outlined text-[1.1rem] ${isAnalyzing ? 'animate-spin' : ''}`} aria-hidden="true">
              {isAnalyzing ? 'sync' : 'photo_camera'}
            </span>
            <span>
              {isAnalyzing
                ? language === 'hi'
                  ? 'जांच हो रही है...'
                  : 'Analyzing...'
                : language === 'hi'
                ? 'पत्ती फोटो अपलोड करें'
                : 'Upload / Snap Leaf'}
            </span>
          </button>

          <button
            type="button"
            disabled={isAnalyzing}
            onClick={handleSampleDemo}
            className="h-10 px-3 rounded-xl bg-surface-container-low border border-surface-container-high text-on-surface text-xs font-bold hover:bg-surface-container transition-colors cursor-pointer"
          >
            {language === 'hi' ? 'सैंपल जांचें' : 'Try Sample'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {!diagnosis && !isAnalyzing && (
        <div className="bg-surface-container-low rounded-2xl p-space-md border border-dashed border-outline-variant/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-on-surface-variant">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-primary text-[1.5rem]" aria-hidden="true">add_a_photo</span>
            <span>
              {language === 'hi'
                ? 'धब्बे, पीलेपन, फफूंद या कीड़े की साफ़ फोटो अपलोड करें — AI प्राथमिक रोग पहचान और मौसम के अनुसार सुरक्षित छिड़काव समय बताएगा।'
                : 'Snap or upload a close-up photo of leaf spots, wilting, or pests. AI gives preliminary triage paired with your weather-safe spray window.'}
            </span>
          </div>
        </div>
      )}

      {diagnosis && issueMeta && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md bg-surface-container-low p-space-md rounded-2xl border border-surface-container-high animate-fadeIn">
          {previewUrl && (
            <div className="lg:col-span-3 flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt={diagnosis.diagnosisTitleEn}
                className="w-full h-44 object-cover rounded-2xl border border-surface-container-high shadow-xs"
              />
              <span className="text-[11px] text-on-surface-variant text-center font-medium">
                {language === 'hi'
                  ? `फसल: ${diagnosis.cropIdentifiedHi}`
                  : `Crop: ${diagnosis.cropIdentified}`}
              </span>
            </div>
          )}

          <div className={`${previewUrl ? 'lg:col-span-9' : 'lg:col-span-12'} flex flex-col gap-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-xs font-bold">
                  <span className="material-symbols-outlined text-[0.95rem]" aria-hidden="true">{issueMeta.icon}</span>
                  <span>{language === 'hi' ? issueMeta.labelHi : issueMeta.labelEn}</span>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold uppercase ${
                    diagnosis.severity === 'high'
                      ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                      : diagnosis.severity === 'low'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {diagnosis.severity} {language === 'hi' ? 'गंभीरता' : 'Severity'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleDiagnosisAudio}
                  className="px-3 py-1 rounded-full bg-primary text-on-primary text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[0.95rem]" aria-hidden="true">
                    {isSpeakingDiag && isPlayingAudio ? 'stop' : 'volume_up'}
                  </span>
                  <span>{language === 'hi' ? 'सुनिए' : 'Listen'}</span>
                </button>
                <button
                  type="button"
                  onClick={shareDiagnosisWhatsApp}
                  className="px-3 py-1 rounded-full bg-[#25D366] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[0.95rem]" aria-hidden="true">share</span>
                  <span>WhatsApp</span>
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-base font-extrabold text-on-surface">
                {language === 'hi' ? diagnosis.diagnosisTitleHi : diagnosis.diagnosisTitleEn}
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                {language === 'hi' ? diagnosis.symptomsSummaryHi : diagnosis.symptomsSummaryEn}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div className="bg-surface-container-lowest p-3 rounded-xl border border-emerald-500/25">
                <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 uppercase block mb-1">
                  {language === 'hi' ? 'जैविक / प्रथम उपचार' : 'Organic / First-Line Step'}
                </span>
                <p className="text-xs text-on-surface leading-relaxed">
                  {language === 'hi' ? diagnosis.organicTreatmentHi : diagnosis.organicTreatmentEn}
                </p>
              </div>

              <div className="bg-surface-container-lowest p-3 rounded-xl border border-surface-container-high">
                <span className="text-[11px] font-extrabold text-secondary uppercase block mb-1">
                  {language === 'hi' ? 'आगे का उपचार व KVK सलाह' : 'Escalation & KVK Verification'}
                </span>
                <p className="text-xs text-on-surface leading-relaxed">
                  {language === 'hi' ? diagnosis.chemicalTreatmentHi : diagnosis.chemicalTreatmentEn}
                </p>
              </div>
            </div>

            {/* Paired Weather-Safe Spray Window */}
            <div
              className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                nextSafeSprayWindow.status === 'go'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                  : nextSafeSprayWindow.status === 'caution'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                  : 'bg-red-500/10 border-red-500/30 text-red-900 dark:text-red-200'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                <span className="material-symbols-outlined text-[1.15rem]" aria-hidden="true">sprinkler</span>
                <span>
                  {language === 'hi' ? 'मौसम-सुरक्षित छिड़काव समय: ' : 'Weather-Safe Spray Window: '}
                  {language === 'hi' ? nextSafeSprayWindow.hi : nextSafeSprayWindow.en}
                </span>
              </div>
              <span className="text-[11px] opacity-85">
                {language === 'hi' ? diagnosis.preventiveTipHi : diagnosis.preventiveTipEn}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
