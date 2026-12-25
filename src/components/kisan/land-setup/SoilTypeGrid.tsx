'use client';

import React from 'react';
import Image from 'next/image';
import { Language } from '@/types';
import { STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';
import type { SoilPreset } from './landVoiceParser';

interface SoilTypeGridProps {
  language: Language;
  selectedSoilType: string;
  onSelectSoil: (soil: SoilPreset) => void;
}

export default function SoilTypeGrid({
  language,
  selectedSoilType,
  onSelectSoil,
}: SoilTypeGridProps) {
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-space-xs">
          <span className="w-3 h-3 rounded-full bg-primary"></span>
          <h2 className="font-headline-sm text-lg font-bold text-on-surface">
            {language === 'hi' ? 'मिट्टी का प्रकार (Choose Soil Type)' : 'Soil Type'}
          </h2>
        </div>
        <span className="font-label-sm text-xs text-primary font-bold bg-primary-fixed/40 px-space-sm py-1 rounded-full">
          {language === 'hi' ? '1 प्रकार चयनित' : '1 Type Selected'}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
        {STANDARD_SOIL_TYPES.map(soil => {
          const isSelected = selectedSoilType === soil.id;
          return (
            <div
              key={soil.id}
              onClick={() => onSelectSoil(soil)}
              className={`cursor-pointer rounded-2xl p-space-md shadow-sm transition-all relative overflow-hidden bg-surface-container-lowest border-2 ${
                isSelected
                  ? 'border-primary ring-4 ring-primary/20 shadow-md'
                  : 'border-surface-container-high hover:border-primary/40'
              }`}
            >
              <div
                className={`absolute top-space-md right-space-md z-10 w-8 h-8 rounded-full flex items-center justify-center shadow-md transition-all ${
                  isSelected ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-outline opacity-40'
                }`}
              >
                <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">check</span>
              </div>

              <div className="w-full h-40 rounded-xl overflow-hidden relative mb-space-sm bg-surface-container">
                <Image
                  className="w-full h-full object-cover"
                  alt={soil.nameEn}
                  src={soil.image}
                  fill
                  sizes="(max-width: 768px) 100vw, 320px"
                />
                <div className="absolute bottom-2 left-2 bg-inverse-surface/85 backdrop-blur-sm text-inverse-on-surface px-space-xs py-0.5 rounded font-label-sm text-xs font-semibold">
                  {soil.classType}
                </div>
              </div>

              <div className="flex flex-col">
                <h3 className="font-headline-sm text-base font-bold text-on-surface">
                  {language === 'hi' ? soil.nameHi : soil.nameEn}
                </h3>
                <span className="font-label-sm text-xs text-primary font-semibold">
                  {soil.nameEn}
                </span>
                <p className="font-body-sm text-xs text-on-surface-variant mt-1 line-clamp-2">
                  {language === 'hi' ? soil.descriptionHi : soil.descriptionEn}
                </p>

                <div className="mt-space-sm flex items-center gap-space-xs bg-surface-container-low p-2 rounded-xl">
                  <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">water_drop</span>
                  <span className="font-label-sm text-xs text-on-surface font-medium">
                    {language === 'hi' ? 'नमी क्षमता: ' : 'Moisture Cap: '}
                    <strong className="text-primary font-bold">{soil.moistureCapacity}</strong>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
