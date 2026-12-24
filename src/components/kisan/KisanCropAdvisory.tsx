'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useApp } from '@/context/AppContext';
import { translations } from '@/lib/translations';
import { CropRecommendation } from '@/types';
import { SpeechHandler } from '@/lib/speechService';
import CropPestDiagnosisCard from './CropPestDiagnosisCard';
import WhatIfYieldWaterCalculator from '../WhatIfYieldWaterCalculator';

export default function KisanCropAdvisory() {
  const {
    language,
    cropRecommendations,
    soilConfig,
    weather,
    location,
    setActiveKisanTab,
    playSpeech,
    stopSpeech,
    isPlayingAudio,
  } = useApp();

  const t = translations[language];
  const carouselRef = useRef<HTMLDivElement>(null);
  const [selectedCrop, setSelectedCrop] = useState<CropRecommendation | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'seasonal' | 'lowWater' | 'cashCrop'>('all');
  const [playingCropId, setPlayingCropId] = useState<string | null>(null);

  const currentMonth = new Date().getMonth();
  const currentYear = new Date().getFullYear();
  const currentSeasonCode = (currentMonth >= 5 && currentMonth <= 9) ? 'kharif' : (currentMonth >= 3 && currentMonth <= 4) ? 'zaid' : 'rabi';
  const seasonalLabelHi = currentSeasonCode === 'kharif' ? `खरीफ ${currentYear}` : currentSeasonCode === 'zaid' ? `जायद ${currentYear}` : `रबी ${currentYear}`;
  const seasonalLabelEn = currentSeasonCode === 'kharif' ? `Kharif ${currentYear}` : currentSeasonCode === 'zaid' ? `Zaid ${currentYear}` : `Rabi ${currentYear}`;

  useEffect(() => {
    if (!isPlayingAudio) {
      setPlayingCropId(null);
    }
  }, [isPlayingAudio]);

  useEffect(() => {
    stopSpeech();
    setPlayingCropId(null);
  }, [language, stopSpeech]);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  useEffect(() => {
    if (!selectedCrop) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCrop(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedCrop]);

  const filteredCrops = cropRecommendations.filter(c => {
    if (categoryFilter === 'seasonal') {
      return c.category === 'primary' || c.sowingWindowEn.toLowerCase().includes(currentSeasonCode) || (currentSeasonCode === 'kharif' && c.sowingWindowEn.toLowerCase().includes('june'));
    }
    if (categoryFilter === 'lowWater') return c.waterDemandLevel <= 2;
    if (categoryFilter === 'cashCrop') return c.id === 'cotton' || c.id === 'mustard' || c.id === 'soybean';
    return true;
  });

  const scrollCrops = (direction: number) => {
    if (carouselRef.current) {
      carouselRef.current.scrollBy({ left: direction * 350, behavior: 'smooth' });
    }
  };

  const moisturePct = weather?.current?.soilMoisture ?? soilConfig.moisturePercentage ?? 60;

  const topCrops = cropRecommendations.slice(0, 3);
  const primaryCrop = topCrops[0];
  const safeCrop = topCrops[1] || topCrops[0];
  const altCrop = topCrops[2] || topCrops[1];

  const fullAdvisoryAudio = React.useMemo(() => {
    if (!primaryCrop) {
      return language === 'hi'
        ? `आपकी ${soilConfig.soilNameHi || 'मिट्टी'} के लिए फसल परामर्श तैयार किया जा रहा है।`
        : `Preparing crop advisory for your ${soilConfig.soilNameEn || 'soil'}.`;
    }

    if (language === 'hi') {
      const pName = primaryCrop.nameHi || primaryCrop.nameEn;
      const pVar = primaryCrop.variety ? `(${primaryCrop.variety})` : '';
      const pWindow = primaryCrop.sowingWindowHi || primaryCrop.sowingWindowEn;
      const sName = safeCrop && safeCrop.id !== primaryCrop.id ? (safeCrop.nameHi || safeCrop.nameEn) : '';
      const aName = altCrop && altCrop.id !== safeCrop.id && altCrop.id !== primaryCrop.id ? (altCrop.nameHi || altCrop.nameEn) : '';

      return `आपकी ${soilConfig.soilNameHi} और ${moisturePct} प्रतिशत मृदा नमी के आधार पर वैज्ञानिकों ने फसलें चुनी हैं। पहली वरीयता ${pName} ${pVar} है, जिसकी बुवाई का सही समय ${pWindow} है। ${sName ? `दूसरी सुरक्षित फसल ${sName} है।` : ''} ${aName ? `तीसरी फसल ${aName} है।` : ''}`;
    } else {
      const pName = primaryCrop.nameEn;
      const pVar = primaryCrop.variety ? `(${primaryCrop.variety})` : '';
      const pWindow = primaryCrop.sowingWindowEn;
      const sName = safeCrop && safeCrop.id !== primaryCrop.id ? safeCrop.nameEn : '';
      const aName = altCrop && altCrop.id !== safeCrop.id && altCrop.id !== primaryCrop.id ? altCrop.nameEn : '';

      return `Based on your ${soilConfig.soilNameEn} and ${moisturePct} percent soil moisture, agronomists recommend: Primary choice is ${pName} ${pVar}, with optimal sowing window ${pWindow}. ${sName ? `Second safe crop is ${sName}.` : ''} ${aName ? `Third option is ${aName}.` : ''}`;
    }
  }, [language, soilConfig, moisturePct, primaryCrop, safeCrop, altCrop]);

  const isFullVoicePlaying = (isPlayingAudio || SpeechHandler.isCurrentlySpeaking()) && (playingCropId === 'full' || !playingCropId);

  const toggleFullVoice = () => {
    if (isPlayingAudio || SpeechHandler.isCurrentlySpeaking()) {
      stopSpeech();
      setPlayingCropId(null);
    } else {
      setPlayingCropId('full');
      playSpeech(fullAdvisoryAudio);
    }
  };

  return (
    <div className="flex flex-col w-full max-w-6xl mx-auto gap-space-lg">
      <section className="relative overflow-hidden rounded-3xl bg-surface-container-lowest shadow-sm p-space-lg md:p-space-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-space-md border border-surface-container-high">
        <div className="flex flex-col gap-space-xs relative z-10 max-w-2xl min-w-0">
          <div className="inline-flex items-center gap-space-xs px-space-sm py-1 rounded-full bg-primary-fixed text-on-primary-fixed self-start font-bold text-xs">
            <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">verified</span>
            <span>{language === 'hi' ? 'कृषि वैज्ञानिक अनुशंसा • Kisan AI Verified' : 'Agronomist Consensus • Kisan AI Verified'}</span>
          </div>
          <h1 className="font-headline-lg text-2xl sm:text-3xl text-primary tracking-tight font-extrabold mt-1">
            {language === 'hi' ? 'आपकी ज़मीन और मौसम के अनुसार सर्वोत्तम फसलें' : 'Best Crops Matched to Your Land & Weather'}
          </h1>
          <p className="font-body-md text-sm text-on-surface-variant">
            {language === 'hi'
              ? `आपकी ${soilConfig.soilNameHi}, मौजूदा नमी (${moisturePct}%) और मौसम के आधार पर चुनी गई फसलें।`
              : `Matched to ${soilConfig.soilNameEn}, current soil wetness (${moisturePct}%), and seasonal weather window.`}
          </p>
        </div>

        <div className="relative z-10 w-full lg:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-space-sm shrink-0">
          <button
            className={`h-target-touch-kisan px-space-lg rounded-2xl font-label-lg text-sm shadow-md transition-all flex items-center justify-center gap-space-sm active:scale-95 ${
              isFullVoicePlaying
                ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                : 'bg-primary hover:bg-primary-container text-on-primary'
            }`}
            onClick={toggleFullVoice}
            type="button"
          >
            <span className="material-symbols-outlined text-[1.75rem]" aria-hidden="true">
              {isFullVoicePlaying ? 'stop_circle' : 'volume_up'}
            </span>
            <div className="flex flex-col text-left">
              <span className="font-label-md text-sm font-bold leading-tight">
                {isFullVoicePlaying ? (language === 'hi' ? 'रोकें' : 'Stop') : (language === 'hi' ? 'पूरी सलाह सुनें' : 'Listen Advice')}
              </span>
              <span className="font-label-sm text-[0.7rem] opacity-90">
                {language === 'hi' ? 'ऑडियो विवरण' : 'Audio Brief'}
              </span>
            </div>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md items-stretch">
        <div className="lg:col-span-8 bg-surface-container-lowest rounded-3xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-space-xs mb-space-sm">
            <div className="flex items-center gap-space-sm">
              <div className="w-10 h-10 rounded-xl bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed">
                <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">grass</span>
              </div>
              <div className="flex flex-col">
                <span className="font-label-sm text-xs text-outline font-semibold uppercase tracking-wider">
                  {language === 'hi' ? 'मृदा स्वास्थ्य एवं ऋतु' : 'Soil & Season Status'}
                </span>
                <span className="font-headline-sm text-base font-bold text-on-surface">
                  {language === 'hi' ? soilConfig.soilNameHi : soilConfig.soilNameEn}
                </span>
              </div>
            </div>
            <button
              className="h-10 px-space-sm rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-label-md text-xs flex items-center gap-space-xs transition-colors self-end sm:self-center"
              onClick={() => setActiveKisanTab('land')}
              type="button"
            >
              <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">photo_camera</span>
              <span>{language === 'hi' ? 'ज़मीन बदलें (Edit Land)' : 'Change Land'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
            <div className="bg-surface-container-low rounded-2xl p-space-sm flex flex-col gap-1">
              <span className="font-label-sm text-xs text-outline">
                {language === 'hi' ? 'मिट्टी का प्रकार' : 'Soil Type'}
              </span>
              <span className="font-headline-sm text-sm font-bold text-on-surface">
                {soilConfig.soilClass}
              </span>
              <span className="text-[0.7rem] text-primary font-semibold">
                {soilConfig.organicContent}
              </span>
            </div>

            <div className="bg-surface-container-low rounded-2xl p-space-sm flex flex-col gap-1">
              <span className="font-label-sm text-xs text-outline">
                {language === 'hi' ? 'सक्रिय चक्र' : 'Active Cycle'}
              </span>
              <span className="font-headline-sm text-sm font-bold text-on-surface">
                {language === 'hi' ? 'खरीफ सीज़न' : 'Kharif Season'}
              </span>
              <span className="text-[0.7rem] text-tertiary font-bold">
                {language === 'hi'
                  ? `मृदा नमी: ${moisturePct}% (${moisturePct >= 50 ? 'पर्याप्त नमी' : 'हल्की नमी'})`
                  : `Moisture: ${moisturePct}% (${moisturePct >= 50 ? 'Adequate' : 'Low'})`}
              </span>
            </div>

            <div className="bg-surface-container-low rounded-2xl p-space-sm flex flex-col gap-1">
              <span className="font-label-sm text-xs text-outline">
                {language === 'hi' ? 'बुवाई खिड़की' : 'Sowing Window'}
              </span>
              <span className="font-headline-sm text-sm font-bold text-primary truncate">
                {language === 'hi' ? (primaryCrop?.sowingWindowHi || 'अनुकूल समय') : (primaryCrop?.sowingWindowEn || 'Optimal Window')}
              </span>
              <span className="text-[0.7rem] text-secondary font-bold">
                {language === 'hi' ? 'बुवाई खिड़की अनुकूल है' : 'Favorable Window'}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 bg-surface-container-lowest rounded-3xl p-space-md shadow-sm border border-surface-container-high flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-xs text-outline uppercase tracking-wider font-semibold">
              {language === 'hi' ? 'खेत सैटेलाइट विश्लेषण' : 'Satellite Telemetry'}
            </span>
            <span className="px-space-xs py-0.5 rounded-full bg-surface-container font-label-sm text-[0.65rem] text-on-surface-variant font-bold">
              Sentinel-2 MSI
            </span>
          </div>

          <div className="relative w-full h-28 rounded-xl overflow-hidden my-2 bg-surface-container">
            <Image
              className="w-full h-full object-cover"
              alt="Field satellite imagery"
              src={soilConfig.photoUrl || '/images/field-satellite-fallback.jpg'}
              fill
              unoptimized={Boolean(soilConfig.photoUrl?.startsWith('data:'))}
              sizes="(max-width: 768px) 100vw, 384px"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-inverse-surface/80 via-transparent to-transparent"></div>
            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-inverse-on-surface text-xs font-bold">
              <span>{language === 'hi' ? `खेत: ${location.district || location.name}` : `Field: ${location.district || location.name}`}</span>
              <span>{soilConfig.landArea} {soilConfig.landUnit}</span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-surface-container">
            <div className="flex flex-col">
              <span className="text-[0.7rem] text-on-surface-variant">
                {language === 'hi' ? 'पीएच मान (pH Level)' : 'Soil pH Level'}
              </span>
              <span className="font-bold text-sm text-on-surface">
                {soilConfig.phValue} ({language === 'hi' ? 'सामान्य' : 'Optimal'})
              </span>
            </div>
            <div className="h-6 w-px bg-outline-variant/40"></div>
            <div className="flex flex-col text-right">
              <span className="text-[0.7rem] text-on-surface-variant">
                {language === 'hi' ? 'मृदा स्वास्थ्य (SHC)' : 'Soil Health (SHC)'}
              </span>
              <span className="font-bold text-xs text-primary">{soilConfig.nitrogenStatus || 'Medium N'} • {soilConfig.organicCarbonPct !== undefined ? `${soilConfig.organicCarbonPct}% OC` : '0.76% OC'}</span>
            </div>
          </div>
        </div>
      </div>

      <section className="flex flex-col gap-space-sm">
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <div className="flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-primary text-[1.5rem]" aria-hidden="true">recommend</span>
              <h2 className="font-headline-md text-xl font-extrabold text-on-surface">
                {language === 'hi' ? 'सुझाई गई प्रमुख फसलें (Recommended Crops)' : 'Recommended Crops'}
              </h2>
            </div>
            <p className="font-body-sm text-xs text-on-surface-variant">
              {language === 'hi'
                ? 'बाज़ार भाव, कम लागत और मौसम सहिष्णुता के आधार पर चुनी गई फसलें'
                : 'Ranked by market demand, drought tolerance, and soil compatibility'}
            </p>

            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {[
                { id: 'all', hi: 'सभी फसलें', en: 'All Crops' },
                { id: 'seasonal', hi: seasonalLabelHi, en: seasonalLabelEn },
                { id: 'lowWater', hi: 'कम पानी वाली', en: 'Low Water' },
                { id: 'cashCrop', hi: 'अधिक मुनाफा', en: 'High Profit' },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setCategoryFilter(f.id as any)}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    categoryFilter === f.id
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'bg-surface-container hover:bg-surface-container-high text-on-surface-variant'
                  }`}
                  type="button"
                >
                  {language === 'hi' ? f.hi : f.en}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-space-xs self-end sm:self-auto">
            <button
              onClick={() => scrollCrops(-1)}
              className="w-10 h-10 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center shadow-xs text-on-surface transition-all cursor-pointer active:scale-95"
              type="button"
              aria-label="Previous Crop"
            >
              <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">arrow_back</span>
            </button>
            <button
              onClick={() => scrollCrops(1)}
              className="w-10 h-10 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center shadow-xs text-on-surface transition-all cursor-pointer active:scale-95"
              type="button"
              aria-label="Next Crop"
            >
              <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">arrow_forward</span>
            </button>
          </div>
        </div>

        <div
          ref={carouselRef}
          className="flex gap-space-md overflow-x-auto pb-space-sm snap-x snap-mandatory scroll-smooth"
          style={{ scrollbarWidth: 'none' }}
        >
          {filteredCrops.map(crop => (
            <div
              key={crop.id}
              onClick={() => setSelectedCrop(crop)}
              className="min-w-[260px] sm:min-w-[320px] md:min-w-[360px] max-w-[380px] flex-1 snap-start bg-surface-container-lowest rounded-3xl p-space-md shadow-sm border border-surface-container-high flex flex-col justify-between hover:shadow-md transition-all group cursor-pointer active:scale-[0.99]"
            >
              <div className="flex flex-col">
                <div className="flex items-start justify-between gap-space-xs mb-space-xs">
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-bold">
                    <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">check_circle</span>
                    <span>{language === 'hi' ? crop.riskBadgeHi : crop.riskBadgeEn}</span>
                  </div>
                  <span className="text-[0.7rem] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                    {crop.soilMatchScore}% Match
                  </span>
                </div>

                <div className="relative w-full h-40 rounded-2xl overflow-hidden mb-space-sm bg-surface-container">
                  <Image
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    alt={crop.nameEn}
                    src={crop.imageUrl}
                    fill
                    sizes="(max-width: 768px) 100vw, 320px"
                  />
                  <div className="absolute bottom-2 right-2 bg-inverse-surface/80 text-inverse-on-surface px-space-xs py-0.5 rounded-lg text-[0.75rem] backdrop-blur-sm font-semibold">
                    {crop.variety}
                  </div>
                </div>

                <h3 className="font-headline-md text-lg font-extrabold text-on-surface">
                  {language === 'hi' ? crop.nameHi : crop.nameEn}
                </h3>
                <span className="font-label-sm text-xs text-on-surface-variant font-semibold">
                  {crop.variety}
                </span>

                <div className="space-y-2 bg-surface-container-low rounded-2xl p-space-sm mt-space-sm">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant flex items-center gap-1">
                      <span className="material-symbols-outlined text-[1.125rem] text-primary" aria-hidden="true">event_available</span>
                      {language === 'hi' ? 'बुवाई का समय' : 'Sowing Window'}
                    </span>
                    <span className="font-bold text-primary">
                      {language === 'hi' ? crop.sowingWindowHi : crop.sowingWindowEn}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant flex items-center gap-1">
                      <span className="material-symbols-outlined text-[1.125rem] text-primary-container" aria-hidden="true">water_drop</span>
                      {language === 'hi' ? 'पानी की आवश्यकता' : 'Water Demand'}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map(dot => (
                        <span
                          key={dot}
                          className={`material-symbols-outlined text-[1rem] ${
                            dot <= crop.waterDemandLevel ? 'text-primary' : 'text-outline-variant'
                          }`}
                        aria-hidden="true" >
                          water_drop
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant flex items-center gap-1">
                      <span className="material-symbols-outlined text-[1.125rem] text-tertiary" aria-hidden="true">trending_up</span>
                      {language === 'hi' ? 'अनुमानित पैदावार' : 'Expected Yield'}
                    </span>
                    <span className="font-bold text-on-surface">
                      {language === 'hi' ? crop.estimatedYieldHi : crop.estimatedYieldEn}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-space-md pt-1 flex items-center gap-space-xs">
                <button
                  className={`flex-1 h-target-touch-kisan rounded-xl font-label-md text-xs font-bold flex items-center justify-center gap-space-xs transition-colors active:scale-95 ${
                    playingCropId === crop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking())
                      ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                      : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
                  }`}
                  onClick={() => {
                    if (playingCropId === crop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking())) {
                      stopSpeech();
                      setPlayingCropId(null);
                    } else {
                      setPlayingCropId(crop.id);
                      playSpeech(crop.audioSpeechText);
                    }
                  }}
                  type="button"
                >
                  <span className={`material-symbols-outlined text-[1.25rem] ${playingCropId === crop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking()) ? 'text-white' : 'text-primary'}`} aria-hidden="true">
                    {playingCropId === crop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking()) ? 'stop_circle' : 'play_circle'}
                  </span>
                  <span>
                    {playingCropId === crop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking())
                      ? (language === 'hi' ? 'रोकें' : 'Stop')
                      : (language === 'hi' ? 'विवरण सुनें' : 'Listen')}
                  </span>
                </button>
                <button
                  onClick={() => setSelectedCrop(crop)}
                  className="w-12 h-target-touch-kisan rounded-xl bg-primary-container text-on-primary flex items-center justify-center hover:bg-primary transition-colors shrink-0"
                  type="button"
                  title="View Full Package"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <CropPestDiagnosisCard />

      <WhatIfYieldWaterCalculator />

      {selectedCrop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/60 backdrop-blur-sm p-4">
          <div className="bg-surface-container-lowest rounded-3xl shadow-2xl p-space-lg w-full max-w-lg border border-primary/20 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between mb-space-sm">
              <div className="flex flex-col">
                <span className="font-label-sm text-xs text-primary font-bold uppercase">
                  {language === 'hi' ? 'विस्तृत कृषि पैकेज' : 'Complete Agronomic Dossier'}
                </span>
                <h3 className="font-headline-md text-xl font-bold text-on-surface">
                  {language === 'hi' ? selectedCrop.nameHi : selectedCrop.nameEn}
                </h3>
                <span className="text-xs text-on-surface-variant font-semibold">
                  {selectedCrop.variety}
                </span>
              </div>
              <button
                onClick={() => setSelectedCrop(null)}
                className="p-1 rounded-full text-outline hover:text-on-surface"
                type="button"
              >
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </div>

            <div className="space-y-space-md">
              <div className="bg-surface-container-low p-space-md rounded-2xl">
                <span className="text-xs font-bold text-primary uppercase block mb-1">
                  {language === 'hi' ? 'वैज्ञानिक चयन का कारण' : 'Selection Rationale'}
                </span>
                <p className="text-xs text-on-surface leading-relaxed font-medium">
                  {language === 'hi' ? selectedCrop.rationaleHi : selectedCrop.rationaleEn}
                </p>
              </div>

              <div className="bg-surface-container-low p-space-md rounded-2xl">
                <span className="text-xs font-bold text-secondary uppercase block mb-1">
                  {language === 'hi' ? 'प्रमुख जोखिम एवं कीट नियंत्रण' : 'Key Risk & Pest Care'}
                </span>
                <p className="text-xs text-on-surface leading-relaxed">
                  {language === 'hi' ? selectedCrop.keyRisksHi : selectedCrop.keyRisksEn}
                </p>
              </div>

              <div className="bg-surface-container-low p-space-md rounded-2xl">
                <span className="text-xs font-bold text-tertiary uppercase block mb-1">
                  {language === 'hi' ? 'मंडी भाव व लाभ का अनुमान' : 'Market & Profit Potential'}
                </span>
                <p className="text-xs text-on-surface leading-relaxed">
                  {language === 'hi' ? selectedCrop.marketTrendHi : selectedCrop.marketTrendEn}
                </p>
              </div>

              {selectedCrop.icarNorms && (
                <div className="bg-primary/5 border border-primary/20 p-space-md rounded-2xl flex flex-col gap-2">
                  <div className="flex items-center gap-1 text-xs font-bold text-primary uppercase">
                    <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">science</span>
                    <span>{language === 'hi' ? 'ICAR पैकेज ऑफ प्रैक्टिसेज एवं उर्वरक अनुशंसा' : 'ICAR Package of Practices & Fertilizer Norms'}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="bg-surface-container-lowest p-2 rounded-xl border border-surface-container-high">
                      <span className="font-semibold text-on-surface-variant block text-[0.68rem]">{language === 'hi' ? 'अनुशंसित N-P-K-S खाद' : 'Recommended N-P-K-S'}</span>
                      <span className="font-bold text-on-surface text-[0.75rem]">{selectedCrop.icarNorms.npkRatio}</span>
                    </div>
                    <div className="bg-surface-container-lowest p-2 rounded-xl border border-surface-container-high">
                      <span className="font-semibold text-on-surface-variant block text-[0.68rem]">{language === 'hi' ? 'प्रमाणित बीज उपचार' : 'Certified Seed Treatment'}</span>
                      <span className="font-bold text-on-surface text-[0.75rem]">{selectedCrop.icarNorms.seedTreatment}</span>
                    </div>
                  </div>
                  <div className="text-[0.72rem] text-primary font-medium mt-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[0.875rem]" aria-hidden="true">verified</span>
                    <span>{language === 'hi' ? selectedCrop.icarNorms.shcComplianceHi : selectedCrop.icarNorms.shcCompliance}</span>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2 pt-2">
                <button
                  onClick={() => {
                    if (playingCropId === selectedCrop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking())) {
                      stopSpeech();
                      setPlayingCropId(null);
                    } else {
                      setPlayingCropId(selectedCrop.id);
                      playSpeech(selectedCrop.audioSpeechText);
                    }
                  }}
                  className={`w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer shadow-sm ${
                    playingCropId === selectedCrop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking())
                      ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                      : 'bg-primary text-on-primary hover:bg-primary-container'
                  }`}
                  type="button"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {playingCropId === selectedCrop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking()) ? 'stop_circle' : 'volume_up'}
                  </span>
                  <span>
                    {playingCropId === selectedCrop.id && (isPlayingAudio || SpeechHandler.isCurrentlySpeaking())
                      ? (language === 'hi' ? 'रोकें' : 'Stop Audio')
                      : (language === 'hi' ? 'आवाज़ में सुनें' : 'Listen Spoken Advice')}
                  </span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      setSelectedCrop(null);
                      setActiveKisanTab('voice');
                    }}
                    className="py-2.5 px-3 bg-secondary-fixed text-on-secondary-fixed rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-secondary-fixed-dim transition-all active:scale-95 cursor-pointer shadow-xs"
                    type="button"
                  >
                    <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">psychology_alt</span>
                    <span>{language === 'hi' ? 'AI से इस फसल की सलाह लें' : 'Ask AI Copilot'}</span>
                  </button>

                  <button
                    onClick={() => {
                      const locStr = location.district || location.nameHi || location.name || '';
                      const shareText = language === 'hi'
                        ? `🌾 *मौसम वाणी फसल सलाह: ${selectedCrop.nameHi} (${selectedCrop.variety})*${locStr ? `\nस्थान: ${locStr}` : ''}\nअनुशंसित किस्म: ${selectedCrop.variety}\nअनुमानित उपज: ${selectedCrop.estimatedYieldHi}\nकारण: ${selectedCrop.rationaleHi}\n\nमौसम वाणी - राष्ट्रीय मौसम एवं कृषि परामर्श सेवा`
                        : `🌾 *Mausam-Vaani Crop Advisory: ${selectedCrop.nameEn} (${selectedCrop.variety})*${locStr ? `\nLocation: ${locStr}` : ''}\nVariety: ${selectedCrop.variety}\nYield: ${selectedCrop.estimatedYieldEn}\nRationale: ${selectedCrop.rationaleEn}\n\nMausam-Vaani Agro-Meteorological Advisory`;
                      if (typeof window !== 'undefined') {
                        window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`, '_blank');
                      }
                    }}
                    className="py-2.5 px-3 bg-surface-container-high text-on-surface rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-surface-container-highest transition-all active:scale-95 cursor-pointer shadow-xs"
                    type="button"
                  >
                    <span className="material-symbols-outlined text-[1.125rem] text-primary" aria-hidden="true">share</span>
                    <span>{language === 'hi' ? 'WhatsApp पर शेयर' : 'Share WhatsApp'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
