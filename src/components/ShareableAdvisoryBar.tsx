'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import {
  buildShareableAdvisoryData,
  buildWhatsAppAdvisoryText,
  printAdvisoryCardPdf,
  renderAdvisoryCardPng,
} from '@/lib/advisoryCardGenerator';
import ShareableAdvisoryModal from './ShareableAdvisoryModal';

export default function ShareableAdvisoryBar() {
  const { location, weather, soilConfig, cropRecommendations, alerts, language } = useApp();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isGeneratingPng, setIsGeneratingPng] = useState(false);

  const advisoryData = useMemo(
    () =>
      buildShareableAdvisoryData({
        location,
        weather,
        soilConfig,
        cropRecommendations,
        alerts,
      }),
    [location, weather, soilConfig, cropRecommendations, alerts]
  );

  const handleQuickPngDownload = async () => {
    setIsGeneratingPng(true);
    try {
      const { blob } = await renderAdvisoryCardPng(advisoryData, 'bilingual');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (location.district || location.name).toLowerCase().replace(/[^a-z0-9]/g, '_');
      a.href = url;
      a.download = `${slug}_advisory_card.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setIsGeneratingPng(false);
    }
  };

  const handleQuickWhatsApp = () => {
    const text = buildWhatsAppAdvisoryText(advisoryData, 'bilingual');
    if (typeof window !== 'undefined') {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
    }
  };

  const sprayBadgeClass =
    advisoryData.sprayStatus === 'go'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : advisoryData.sprayStatus === 'caution'
      ? 'bg-amber-100 text-amber-900 border-amber-300'
      : 'bg-red-100 text-red-800 border-red-300';

  return (
    <>
      <section className="rounded-3xl bg-gradient-to-r from-primary/10 via-surface-container-lowest to-emerald-50/80 p-space-md sm:p-space-lg border border-primary/25 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
        <div className="flex items-start gap-space-sm min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-xs">
            <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">forward_to_inbox</span>
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                {language === 'hi' ? 'FPO / ग्राम प्रसारण कार्ड' : '1-Tap Village WhatsApp Card'}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${sprayBadgeClass}`}>
                {language === 'hi' ? advisoryData.sprayVerdictHi : advisoryData.sprayVerdictEn}
              </span>
            </div>
            <h3 className="font-headline-sm text-base sm:text-lg font-extrabold text-on-surface">
              {language === 'hi'
                ? '1-टैप द्विभाषी कृषि सलाह कार्ड (Image / PDF)'
                : 'Shareable 1-Tap Advisory Card (WhatsApp Image & PDF)'}
            </h3>
            <p className="text-xs text-on-surface-variant">
              {language === 'hi'
                ? `${advisoryData.cropHi} • 5-दिन अधिकतम वर्षा जोखिम: ${advisoryData.peak5DayRainProb}% (${advisoryData.total5DayRainMm} mm) • छिड़काव समय: ${advisoryData.sprayWindowHi}`
                : `${advisoryData.cropEn} • 5-Day Peak Rain Risk: ${advisoryData.peak5DayRainProb}% (${advisoryData.total5DayRainMm} mm) • Spray Window: ${advisoryData.sprayWindowEn}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 hover:bg-primary-container transition-all active:scale-95 cursor-pointer shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">preview</span>
            <span>{language === 'hi' ? 'कार्ड देखें व भेजें' : 'Preview & Share Card'}</span>
          </button>

          <button
            type="button"
            onClick={handleQuickWhatsApp}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">chat</span>
            <span>WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handleQuickPngDownload}
            disabled={isGeneratingPng}
            className="px-3 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container border border-outline-variant/40 text-on-surface text-xs font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">image</span>
            <span>{isGeneratingPng ? '...' : 'PNG'}</span>
          </button>

          <button
            type="button"
            onClick={() => printAdvisoryCardPdf(advisoryData, 'bilingual')}
            className="px-3 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container border border-outline-variant/40 text-on-surface text-xs font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-secondary" aria-hidden="true">picture_as_pdf</span>
            <span>PDF</span>
          </button>
        </div>
      </section>

      <ShareableAdvisoryModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </>
  );
}
