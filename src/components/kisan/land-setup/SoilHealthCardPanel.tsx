'use client';

import React, { useEffect, useState } from 'react';
import { Language, SoilConfig } from '@/types';
import { STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';

interface SoilHealthCardPanelProps {
  language: Language;
  soilConfig: SoilConfig;
  setSoilConfig: React.Dispatch<React.SetStateAction<SoilConfig>>;
}

export default function SoilHealthCardPanel({
  language,
  soilConfig,
  setSoilConfig,
}: SoilHealthCardPanelProps) {
  const [showShcForm, setShowShcForm] = useState(false);
  const [phInput, setPhInput] = useState(() => String(soilConfig.phValue));
  const [ocInput, setOcInput] = useState(() => String(soilConfig.organicCarbonPct ?? 0.72));
  const [ecInput, setEcInput] = useState(() => String(soilConfig.electricalConductivity ?? 0.35));

  useEffect(() => {
    setPhInput(prev => (parseFloat(prev) === soilConfig.phValue ? prev : String(soilConfig.phValue)));
  }, [soilConfig.phValue]);

  useEffect(() => {
    const target = soilConfig.organicCarbonPct ?? 0.72;
    setOcInput(prev => (parseFloat(prev) === target ? prev : String(target)));
  }, [soilConfig.organicCarbonPct]);

  useEffect(() => {
    const target = soilConfig.electricalConductivity ?? 0.35;
    setEcInput(prev => (parseFloat(prev) === target ? prev : String(target)));
  }, [soilConfig.electricalConductivity]);

  const handleResetShcDefaults = () => {
    const matched = STANDARD_SOIL_TYPES.find(s => s.id === soilConfig.soilType) || STANDARD_SOIL_TYPES[0];
    setSoilConfig(prev => ({
      ...prev,
      phValue: matched.ph,
      nitrogenStatus: matched.nitrogenStatus,
      phosphorusStatus: matched.phosphorusStatus,
      potassiumStatus: matched.potassiumStatus,
      organicCarbonPct: matched.organicCarbonPct,
      electricalConductivity: matched.electricalConductivity,
      micronutrientSummary: matched.micronutrientSummary,
    }));
  };

  return (
    <div className="bg-surface-container-lowest rounded-2xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm">
          <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">science</span>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-headline-sm text-base font-bold text-on-surface">
                {language === 'hi' ? 'मृदा स्वास्थ्य कार्ड (SHC लैब रिपोर्ट)' : 'Soil Health Card (SHC Lab Values)'}
              </h3>
              <span className="text-[0.65rem] font-bold px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed">
                N-P-K • pH • OC
              </span>
            </div>
            <p className="text-xs text-on-surface-variant">
              {language === 'hi'
                ? 'यदि आपके पास सरकारी लैब कार्ड है तो मान भरें, वरना चुनी गई मिट्टी के औसत मान लागू रहेंगे।'
                : 'Enter your lab test card values for sharper ICAR crop & fertilizer advice, or keep soil defaults.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowShcForm(prev => !prev)}
          className="px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold flex items-center gap-1 self-start sm:self-center cursor-pointer shrink-0"
        >
          <span>{showShcForm ? (language === 'hi' ? 'छुपाएं' : 'Hide') : (language === 'hi' ? 'मान बदलें' : 'Edit SHC Values')}</span>
          <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">
            {showShcForm ? 'expand_less' : 'expand_more'}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        <div className="bg-surface-container-low rounded-xl p-2.5">
          <span className="text-[0.65rem] text-outline font-semibold uppercase block">
            {language === 'hi' ? 'नाइट्रोजन (N)' : 'Nitrogen (N)'}
          </span>
          <span className="font-bold text-on-surface">{soilConfig.nitrogenStatus || 'Medium'}</span>
        </div>
        <div className="bg-surface-container-low rounded-xl p-2.5">
          <span className="text-[0.65rem] text-outline font-semibold uppercase block">
            {language === 'hi' ? 'फॉस्फोरस (P)' : 'Phosphorus (P)'}
          </span>
          <span className="font-bold text-on-surface">{soilConfig.phosphorusStatus || 'Medium'}</span>
        </div>
        <div className="bg-surface-container-low rounded-xl p-2.5">
          <span className="text-[0.65rem] text-outline font-semibold uppercase block">
            {language === 'hi' ? 'पोटाश (K)' : 'Potassium (K)'}
          </span>
          <span className="font-bold text-on-surface">{soilConfig.potassiumStatus || 'High'}</span>
        </div>
        <div className="bg-surface-container-low rounded-xl p-2.5">
          <span className="text-[0.65rem] text-outline font-semibold uppercase block">pH</span>
          <span className="font-bold text-on-surface">{soilConfig.phValue}</span>
        </div>
        <div className="bg-surface-container-low rounded-xl p-2.5">
          <span className="text-[0.65rem] text-outline font-semibold uppercase block">
            {language === 'hi' ? 'जैविक कार्बन (OC)' : 'Organic Carbon'}
          </span>
          <span className="font-bold text-on-surface">{soilConfig.organicCarbonPct ?? 0.72}%</span>
        </div>
        <div className="bg-surface-container-low rounded-xl p-2.5">
          <span className="text-[0.65rem] text-outline font-semibold uppercase block">EC (dS/m)</span>
          <span className="font-bold text-on-surface">{soilConfig.electricalConductivity ?? 0.35}</span>
        </div>
        {soilConfig.micronutrientSummary && (
          <div className="col-span-2 sm:col-span-3 bg-surface-container-low rounded-xl p-2.5">
            <span className="text-[0.65rem] text-outline font-semibold uppercase block">
              {language === 'hi' ? 'सूक्ष्म पोषक तत्व (Micronutrients)' : 'Micronutrients (Zn, B, Fe, S)'}
            </span>
            <span className="font-bold text-on-surface">{soilConfig.micronutrientSummary}</span>
          </div>
        )}
      </div>

      {showShcForm && (
        <div className="pt-space-sm border-t border-surface-container flex flex-col gap-space-sm animate-fadeIn">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-on-surface">
                {language === 'hi' ? 'नाइट्रोजन (Nitrogen)' : 'Nitrogen (N)'}
              </span>
              <input
                type="text"
                value={soilConfig.nitrogenStatus ?? ''}
                onChange={(e) => setSoilConfig(prev => ({ ...prev, nitrogenStatus: e.target.value }))}
                placeholder="e.g. Medium (310 kg/ha N)"
                className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-on-surface">
                {language === 'hi' ? 'फॉस्फोरस (Phosphorus)' : 'Phosphorus (P)'}
              </span>
              <input
                type="text"
                value={soilConfig.phosphorusStatus ?? ''}
                onChange={(e) => setSoilConfig(prev => ({ ...prev, phosphorusStatus: e.target.value }))}
                placeholder="e.g. Medium (38 kg/ha P2O5)"
                className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-on-surface">
                {language === 'hi' ? 'पोटाश (Potassium)' : 'Potassium (K)'}
              </span>
              <input
                type="text"
                value={soilConfig.potassiumStatus ?? ''}
                onChange={(e) => setSoilConfig(prev => ({ ...prev, potassiumStatus: e.target.value }))}
                placeholder="e.g. High (340 kg/ha K2O)"
                className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-on-surface">
                {language === 'hi' ? 'मिट्टी का pH मान' : 'Soil pH (0–14)'}
              </span>
              <input
                type="number"
                min="3"
                max="11"
                step="0.1"
                value={phInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setPhInput(raw);
                  const val = parseFloat(raw);
                  if (raw.trim() !== '' && !isNaN(val)) {
                    const clamped = Math.min(14, Math.max(0, val));
                    setSoilConfig(prev => ({ ...prev, phValue: clamped }));
                  }
                }}
                onBlur={() => setPhInput(String(soilConfig.phValue))}
                className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-on-surface">
                {language === 'hi' ? 'जैविक कार्बन (OC %)' : 'Organic Carbon (%)'}
              </span>
              <input
                type="number"
                min="0"
                max="5"
                step="0.01"
                value={ocInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setOcInput(raw);
                  const val = parseFloat(raw);
                  if (raw.trim() !== '' && !isNaN(val)) {
                    const clamped = Math.min(10, Math.max(0, val));
                    setSoilConfig(prev => ({ ...prev, organicCarbonPct: clamped }));
                  }
                }}
                onBlur={() => setOcInput(String(soilConfig.organicCarbonPct ?? 0.72))}
                className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-on-surface">
                {language === 'hi' ? 'विद्युत चालकता (EC dS/m)' : 'Electrical Conductivity (dS/m)'}
              </span>
              <input
                type="number"
                min="0"
                max="10"
                step="0.01"
                value={ecInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setEcInput(raw);
                  const val = parseFloat(raw);
                  if (raw.trim() !== '' && !isNaN(val)) {
                    const clamped = Math.min(20, Math.max(0, val));
                    setSoilConfig(prev => ({ ...prev, electricalConductivity: clamped }));
                  }
                }}
                onBlur={() => setEcInput(String(soilConfig.electricalConductivity ?? 0.35))}
                className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-bold text-on-surface">
              {language === 'hi' ? 'सूक्ष्म पोषक तत्व (Zn, B, Fe, S)' : 'Micronutrients (Zn, B, Fe, S)'}
            </span>
            <input
              type="text"
              value={soilConfig.micronutrientSummary ?? ''}
              onChange={(e) => setSoilConfig(prev => ({ ...prev, micronutrientSummary: e.target.value }))}
              placeholder="e.g. Zn: 0.72 ppm (Sufficient), B: 0.58 ppm, Fe: 5.4 ppm"
              className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </label>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleResetShcDefaults}
              className="text-xs font-bold text-primary hover:underline cursor-pointer flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">restart_alt</span>
              <span>{language === 'hi' ? 'डिफ़ॉल्ट SHC मान रीसेट करें' : 'Reset to Soil Defaults'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
