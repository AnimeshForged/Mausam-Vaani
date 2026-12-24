'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';
import { SoilConfig } from '@/types';

interface MyPlotsBarProps {
  compact?: boolean;
}

export default function MyPlotsBar({ compact = false }: MyPlotsBarProps) {
  const {
    language,
    farmPlots,
    activePlotId,
    switchActivePlot,
    addFarmPlot,
    renameFarmPlot,
    deleteFarmPlot,
    setPrimaryPlot,
    setActiveKisanTab,
  } = useApp();

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSoilType, setNewSoilType] = useState('black');
  const [newWater, setNewWater] = useState<SoilConfig['waterSource']>('tubewell');
  const [newArea, setNewArea] = useState('2');
  const [newUnit, setNewUnit] = useState<SoilConfig['landUnit']>('acres');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const areaNum = parseFloat(newArea);
    addFarmPlot({
      name:
        newName.trim() ||
        (language === 'hi'
          ? `खेत ${farmPlots.length + 1}`
          : `Plot ${farmPlots.length + 1}`),
      soilType: newSoilType,
      waterSource: newWater,
      landArea: !Number.isNaN(areaNum) && areaNum > 0 ? areaNum : 2,
      landUnit: newUnit,
    });
    setNewName('');
    setShowAddForm(false);
  };

  if (compact) {
    return (
      <section className="bg-surface-container-lowest rounded-2xl px-space-md py-3 shadow-xs border border-surface-container-high flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-primary shrink-0">
            <span className="material-symbols-outlined text-[1.15rem]" aria-hidden="true">grid_view</span>
            <span>{language === 'hi' ? 'मेरे खेत:' : 'My Plots:'}</span>
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {farmPlots.map((plot) => {
              const isActive = plot.id === activePlotId;
              return (
                <button
                  key={plot.id}
                  type="button"
                  onClick={() => switchActivePlot(plot.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-primary text-on-primary border-primary shadow-xs'
                      : 'bg-surface-container-low text-on-surface border-surface-container-high hover:bg-surface-container'
                  }`}
                >
                  {plot.isPrimary && (
                    <span className="material-symbols-outlined text-[0.85rem]" aria-hidden="true">star</span>
                  )}
                  <span>{plot.name}</span>
                  <span className={`text-[10px] ${isActive ? 'opacity-90' : 'text-on-surface-variant'}`}>
                    ({plot.soilConfig.landArea}{' '}
                    {language === 'hi'
                      ? plot.soilConfig.landUnit === 'bigha'
                        ? 'बीघा'
                        : 'एकड़'
                      : plot.soilConfig.landUnit}
                    )
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveKisanTab('land')}
          className="px-3 py-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-[0.95rem]" aria-hidden="true">add_location_alt</span>
          <span>
            {language === 'hi'
              ? farmPlots.length > 1
                ? 'खेत प्रबंधित करें'
                : '+ दूसरा खेत जोड़ें'
              : farmPlots.length > 1
              ? 'Manage Plots'
              : '+ Add Plot'}
          </span>
        </button>
      </section>
    );
  }

  return (
    <section className="bg-surface-container-lowest rounded-2xl p-space-md sm:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[1.4rem]" aria-hidden="true">layers</span>
          </div>
          <div>
            <h2 className="font-headline-sm text-sm sm:text-base font-extrabold text-on-surface">
              {language === 'hi'
                ? `मेरे खेत (${farmPlots.length}) • 1-टैप स्विच`
                : `My Plots (${farmPlots.length}) • 1-Tap Field Switcher`}
            </h2>
            <p className="text-xs text-on-surface-variant">
              {language === 'hi'
                ? 'अपने अलग-अलग खेतों (जैसे नहर के पास गेहूँ, ऊपरी ज़मीन सोयाबीन) की मिट्टी व पानी अलग सहेजें।'
                : 'Save separate soil, water source, and area settings for each field and switch in one tap.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="h-10 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 hover:bg-primary-container transition-all active:scale-95 cursor-pointer shadow-xs"
        >
          <span className="material-symbols-outlined text-[1.1rem]" aria-hidden="true">
            {showAddForm ? 'close' : 'add'}
          </span>
          <span>
            {showAddForm
              ? language === 'hi'
                ? 'बंद करें'
                : 'Cancel'
              : language === 'hi'
              ? 'नया खेत जोड़ें'
              : 'Add New Plot'}
          </span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="bg-surface-container-low p-space-md rounded-2xl border border-primary/25 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end animate-fadeIn"
        >
          <div className="flex flex-col gap-1 lg:col-span-2">
            <label className="text-[11px] font-bold text-on-surface-variant">
              {language === 'hi' ? 'खेत का नाम' : 'Plot Name'}
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={
                language === 'hi'
                  ? 'जैसे: नहर वाला खेत / ट्यूबवेल प्लॉट'
                  : 'e.g. Canal Wheat Plot / Upland Field'
              }
              className="h-10 bg-surface-container-lowest border border-surface-container-high rounded-xl px-3 text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold text-on-surface-variant">
              {language === 'hi' ? 'मिट्टी प्रकार' : 'Soil Type'}
            </label>
            <select
              value={newSoilType}
              onChange={(e) => setNewSoilType(e.target.value)}
              className="h-10 bg-surface-container-lowest border border-surface-container-high rounded-xl px-2.5 text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {STANDARD_SOIL_TYPES.map((s) => (
                <option key={s.id} value={s.id}>
                  {language === 'hi' ? s.nameHi : s.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold text-on-surface-variant">
              {language === 'hi' ? 'सिंचाई स्रोत' : 'Water Source'}
            </label>
            <select
              value={newWater}
              onChange={(e) => setNewWater(e.target.value as SoilConfig['waterSource'])}
              className="h-10 bg-surface-container-lowest border border-surface-container-high rounded-xl px-2.5 text-xs font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="tubewell">{language === 'hi' ? 'ट्यूबवेल' : 'Tubewell'}</option>
              <option value="canal">{language === 'hi' ? 'नहर' : 'Canal'}</option>
              <option value="rainfed">{language === 'hi' ? 'वर्षा आधारित' : 'Rainfed'}</option>
            </select>
          </div>

          <div className="flex items-end gap-1.5">
            <div className="flex flex-col gap-1 flex-1 min-w-0">
              <label className="text-[11px] font-bold text-on-surface-variant">
                {language === 'hi' ? 'रकबा' : 'Area'}
              </label>
              <div className="flex gap-1">
                <input
                  type="number"
                  min="0.1"
                  step="0.5"
                  value={newArea}
                  onChange={(e) => setNewArea(e.target.value)}
                  className="w-16 h-10 bg-surface-container-lowest border border-surface-container-high rounded-xl px-2 text-xs font-bold text-on-surface"
                />
                <select
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value as SoilConfig['landUnit'])}
                  className="h-10 bg-surface-container-lowest border border-surface-container-high rounded-xl px-1.5 text-xs font-bold text-on-surface"
                >
                  <option value="acres">{language === 'hi' ? 'एकड़' : 'Ac'}</option>
                  <option value="bigha">{language === 'hi' ? 'बीघा' : 'Bg'}</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="h-10 px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer shrink-0"
            >
              {language === 'hi' ? 'जोड़ें' : 'Save'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {farmPlots.map((plot) => {
          const isActive = plot.id === activePlotId;
          const isEditing = editingId === plot.id;

          return (
            <div
              key={plot.id}
              onClick={() => {
                if (!isEditing) switchActivePlot(plot.id);
              }}
              className={`p-3.5 rounded-2xl border-2 transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                isActive
                  ? 'border-primary bg-primary/5 ring-2 ring-primary/15 shadow-sm'
                  : 'border-surface-container-high bg-surface-container-low hover:border-primary/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="w-full h-8 px-2 rounded-lg bg-surface-container-lowest border border-primary text-xs font-bold text-on-surface"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          renameFarmPlot(plot.id, editingName);
                          setEditingId(null);
                        }}
                        className="h-8 px-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
                      >
                        ✓
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-extrabold text-sm text-on-surface truncate">
                        {plot.name}
                      </span>
                      {plot.isPrimary && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold">
                          {language === 'hi' ? 'मुख्य' : 'Primary'}
                        </span>
                      )}
                      {isActive && (
                        <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-extrabold">
                          {language === 'hi' ? 'चयनित' : 'Active'}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="text-[11px] text-on-surface-variant mt-1 truncate">
                    {language === 'hi' ? plot.soilConfig.soilNameHi : plot.soilConfig.soilNameEn} •{' '}
                    {plot.soilConfig.landArea}{' '}
                    {language === 'hi'
                      ? plot.soilConfig.landUnit === 'bigha'
                        ? 'बीघा'
                        : 'एकड़'
                      : plot.soilConfig.landUnit}{' '}
                    •{' '}
                    {plot.soilConfig.waterSource === 'canal'
                      ? language === 'hi'
                        ? 'नहर'
                        : 'Canal'
                      : plot.soilConfig.waterSource === 'rainfed'
                      ? language === 'hi'
                        ? 'वर्षा'
                        : 'Rainfed'
                      : language === 'hi'
                      ? 'ट्यूबवेल'
                      : 'Tubewell'}
                  </div>
                </div>
              </div>

              <div
                className="flex items-center justify-between gap-2 pt-1 border-t border-surface-container-high/70 text-[11px]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(plot.id);
                      setEditingName(plot.name);
                    }}
                    className="font-bold text-on-surface-variant hover:text-primary cursor-pointer"
                  >
                    {language === 'hi' ? 'नाम बदलें' : 'Rename'}
                  </button>
                  {!plot.isPrimary && (
                    <button
                      type="button"
                      onClick={() => setPrimaryPlot(plot.id)}
                      className="font-bold text-on-surface-variant hover:text-amber-600 cursor-pointer"
                    >
                      {language === 'hi' ? 'मुख्य बनाएं' : 'Set Primary'}
                    </button>
                  )}
                </div>

                {farmPlots.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteFarmPlot(plot.id)}
                    className="font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    {language === 'hi' ? 'हटाएं' : 'Delete'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
