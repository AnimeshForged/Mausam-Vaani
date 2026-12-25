'use client';

import React from 'react';
import { Language, SoilConfig } from '@/types';

interface WaterAndAreaSidebarProps {
  language: Language;
  soilConfig: SoilConfig;
  setSoilConfig: React.Dispatch<React.SetStateAction<SoilConfig>>;
}

export default function WaterAndAreaSidebar({
  language,
  soilConfig,
  setSoilConfig,
}: WaterAndAreaSidebarProps) {
  const currentMonth = new Date().getMonth();
  const currentYear = new Date().getFullYear();
  const isKharif = currentMonth >= 5 && currentMonth <= 9;
  const isZaid = currentMonth >= 3 && currentMonth <= 4;

  const seasonTitle = isKharif
    ? (language === 'hi' ? `खरीफ सीज़न ${currentYear}` : `Kharif Season ${currentYear}`)
    : isZaid
    ? (language === 'hi' ? `जायद सीज़न ${currentYear}` : `Zaid (Summer) Season ${currentYear}`)
    : (language === 'hi' ? `रबी सीज़न ${currentYear}` : `Rabi (Winter) Season ${currentYear}`);

  const seasonDetail = isKharif
    ? (language === 'hi' ? 'मानसून सक्रियता एवं फसल सुरक्षा' : 'Monsoon Crop Cycle & Protection')
    : isZaid
    ? (language === 'hi' ? 'ग्रीष्मकालीन सिंचाई एवं दलहन सुरक्षा' : 'Summer Pulses & Micro-Irrigation')
    : (language === 'hi' ? 'शीतकालीन बुवाई एवं पाला/नमी सुरक्षा' : 'Winter Crop Sowing & Moisture Care');

  const handleSelectWaterSource = (source: SoilConfig['waterSource']) => {
    setSoilConfig(prev => ({ ...prev, waterSource: source }));
  };

  return (
    <div className="lg:col-span-4 flex flex-col gap-space-md">
      <div className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-surface-container-high flex flex-col gap-space-sm">
        <div className="flex items-center justify-between">
          <span className="font-label-sm text-xs font-bold text-outline uppercase tracking-wider">
            {language === 'hi' ? 'सक्रिय मौसम चक्र' : 'Active Season Cycle'}
          </span>
          <span className="flex items-center gap-1 bg-primary/10 text-primary px-space-xs py-0.5 rounded-full font-label-sm text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
            {language === 'hi' ? 'लाइव मौसम' : 'Live Cycle'}
          </span>
        </div>
        <div className="flex items-center gap-space-sm">
          <div className="w-12 h-12 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[1.75rem]" aria-hidden="true">grain</span>
          </div>
          <div className="flex flex-col">
            <h4 className="font-headline-sm text-base font-bold text-on-surface">
              {seasonTitle}
            </h4>
            <span className="font-body-sm text-xs text-on-surface-variant">
              {seasonDetail}
            </span>
          </div>
        </div>

        <div className="bg-surface-container-low rounded-xl p-space-sm flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-xs text-on-surface-variant font-medium">
              {language === 'hi' ? 'ज़मीनी आर्द्रता' : 'Soil Wetness'}
            </span>
            <span className="font-label-sm text-xs text-primary font-bold">
              {soilConfig.moisturePercentage}% {language === 'hi' ? 'सामान्य' : 'Optimal'}
            </span>
          </div>
          <div className="w-full h-2 bg-surface-container-highest rounded-full overflow-hidden">
            <div className="h-full bg-primary rounded-full" style={{ width: `${soilConfig.moisturePercentage}%` }}></div>
          </div>
          <span className="text-[0.65rem] text-outline mt-0.5">
            {language === 'hi' ? 'ISRO-MOSDAC एवं IMD उपग्रह द्वारा सत्यापित' : 'ISRO-MOSDAC & IMD Satellite Verified'}
          </span>
        </div>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-surface-container-high flex flex-col gap-space-sm">
        <div className="flex items-center justify-between">
          <h3 className="font-headline-sm text-base font-bold text-on-surface">
            {language === 'hi' ? 'पानी की व्यवस्था (Water Source)' : 'Water Source'}
          </h3>
          <span className="font-label-sm text-xs text-outline">
            {language === 'hi' ? 'एक चुनें' : 'Select one'}
          </span>
        </div>
        <p className="font-body-sm text-xs text-on-surface-variant">
          {language === 'hi'
            ? 'सिंचाई सुविधा अनुसार मौसम वाणी पानी देने का सही समय बताएगा:'
            : 'Recommendations adapt based on your water availability:'}
        </p>

        <div className="flex flex-col gap-space-xs">
          <button
            className={`w-full min-h-[3.25rem] p-space-sm rounded-xl flex items-center justify-between transition-all text-left border ${
              soilConfig.waterSource === 'tubewell'
                ? 'bg-primary-container text-on-primary border-primary font-bold shadow-xs'
                : 'bg-surface-container hover:bg-surface-container-high text-on-surface border-transparent'
            }`}
            onClick={() => handleSelectWaterSource('tubewell')}
            type="button"
          >
            <div className="flex items-center gap-space-sm">
              <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">water_pump</span>
              <div className="flex flex-col">
                <span className="font-label-md text-sm font-bold">
                  {language === 'hi' ? 'कुआं / ट्यूबवेल (Tubewell)' : 'Tubewell / Borewell'}
                </span>
                <span className="text-xs opacity-90">
                  {language === 'hi' ? 'निजी बोरवेल अथवा मोटर पंप उपलब्ध' : 'Private borewell or pump available'}
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">
              {soilConfig.waterSource === 'tubewell' ? 'radio_button_checked' : 'radio_button_unchecked'}
            </span>
          </button>

          <button
            className={`w-full min-h-[3.25rem] p-space-sm rounded-xl flex items-center justify-between transition-all text-left border ${
              soilConfig.waterSource === 'canal'
                ? 'bg-primary-container text-on-primary border-primary font-bold shadow-xs'
                : 'bg-surface-container hover:bg-surface-container-high text-on-surface border-transparent'
            }`}
            onClick={() => handleSelectWaterSource('canal')}
            type="button"
          >
            <div className="flex items-center gap-space-sm">
              <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">waves</span>
              <div className="flex flex-col">
                <span className="font-label-md text-sm font-bold">
                  {language === 'hi' ? 'नहर / सरकारी वितरिका (Canal)' : 'Canal Irrigation'}
                </span>
                <span className="text-xs opacity-90">
                  {language === 'hi' ? 'सीमित दिनों में पानी प्रवाह' : 'Scheduled canal rotation'}
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">
              {soilConfig.waterSource === 'canal' ? 'radio_button_checked' : 'radio_button_unchecked'}
            </span>
          </button>

          <button
            className={`w-full min-h-[3.25rem] p-space-sm rounded-xl flex items-center justify-between transition-all text-left border ${
              soilConfig.waterSource === 'rainfed'
                ? 'bg-primary-container text-on-primary border-primary font-bold shadow-xs'
                : 'bg-surface-container hover:bg-surface-container-high text-on-surface border-transparent'
            }`}
            onClick={() => handleSelectWaterSource('rainfed')}
            type="button"
          >
            <div className="flex items-center gap-space-sm">
              <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">cloudy_snowing</span>
              <div className="flex flex-col">
                <span className="font-label-md text-sm font-bold">
                  {language === 'hi' ? 'केवल बारिश पर निर्भर (Barani)' : 'Rainfed / Barani'}
                </span>
                <span className="text-xs opacity-90">
                  {language === 'hi' ? 'सिंचाई का कोई साधन नहीं' : 'Dependent on rainfall only'}
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">
              {soilConfig.waterSource === 'rainfed' ? 'radio_button_checked' : 'radio_button_unchecked'}
            </span>
          </button>
        </div>
      </div>

      <div className="bg-surface-container-low rounded-2xl p-space-md flex flex-col gap-space-xs border border-outline-variant/30">
        <span className="font-label-sm text-xs font-bold text-on-surface">
          {language === 'hi' ? 'खेत का कुल रकबा (Land Area)' : 'Total Land Area'}
        </span>
        <div className="flex items-center gap-space-xs">
          <input
            className="h-12 w-24 px-space-sm bg-surface-container-lowest text-on-surface font-headline-sm text-lg font-bold rounded-xl text-center outline-none shadow-inner border border-outline-variant"
            min="0.5"
            step="0.5"
            type="number"
            value={soilConfig.landArea}
            onChange={(e) => setSoilConfig(prev => ({ ...prev, landArea: parseFloat(e.target.value) || 1 }))}
          />
          <div className="flex items-center gap-space-xs flex-1">
            <button
              className={`flex-1 h-12 rounded-xl font-label-md text-xs font-bold transition-colors ${
                soilConfig.landUnit === 'acres'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-highest text-on-surface'
              }`}
              onClick={() => setSoilConfig(prev => ({ ...prev, landUnit: 'acres' }))}
              type="button"
            >
              {language === 'hi' ? 'एकड़ (Acres)' : 'Acres'}
            </button>
            <button
              className={`flex-1 h-12 rounded-xl font-label-md text-xs font-bold transition-colors ${
                soilConfig.landUnit === 'bigha'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-highest text-on-surface'
              }`}
              onClick={() => setSoilConfig(prev => ({ ...prev, landUnit: 'bigha' }))}
              type="button"
            >
              {language === 'hi' ? 'बीघा (Bigha)' : 'Bigha'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
