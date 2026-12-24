'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { SpeechHandler } from '@/lib/speechService';
import {
  FarmActionStatus,
  FarmCalendarDay,
  FarmTaskKey,
  buildSevenDayFarmCalendar,
} from '@/lib/farmCalendarService';

const TASK_META: Record<
  FarmTaskKey,
  { icon: string; nameHi: string; nameEn: string }
> = {
  spray: { icon: 'sprinkler', nameHi: 'कीटनाशक छिड़काव', nameEn: 'Spray' },
  irrigation: { icon: 'water_drop', nameHi: 'सिंचाई', nameEn: 'Irrigation' },
  fertilizer: { icon: 'compost', nameHi: 'खाद / यूरिया', nameEn: 'Fertilizer' },
  harvest: { icon: 'agriculture', nameHi: 'कटाई व सुखाना', nameEn: 'Harvest' },
};

function getStatusStyles(status: FarmActionStatus | 'go' | 'caution' | 'avoid'): {
  card: string;
  badge: string;
  dot: string;
} {
  if (status === 'go' || status === 'skip') {
    return {
      card: 'border-emerald-500/35 bg-emerald-500/8 hover:border-emerald-500/60',
      badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
      dot: 'bg-emerald-500',
    };
  }
  if (status === 'avoid') {
    return {
      card: 'border-red-500/35 bg-red-500/8 hover:border-red-500/60',
      badge: 'bg-red-500/15 text-red-800 dark:text-red-300',
      dot: 'bg-red-500',
    };
  }
  return {
    card: 'border-amber-500/35 bg-amber-500/8 hover:border-amber-500/60',
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    dot: 'bg-amber-500',
  };
}

export default function FarmActionCalendar() {
  const {
    language,
    weather,
    soilConfig,
    location,
    playSpeech,
    stopSpeech,
    isPlayingAudio,
  } = useApp();

  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [taskFilter, setTaskFilter] = useState<'all' | FarmTaskKey>('all');
  const [isSpeakingCalendar, setIsSpeakingCalendar] = useState(false);

  const calendarDays = useMemo<FarmCalendarDay[]>(
    () => buildSevenDayFarmCalendar(weather, soilConfig),
    [weather, soilConfig]
  );

  const activeDay = calendarDays[selectedDayIdx] || calendarDays[0];
  if (!activeDay) return null;

  const toggleDayAudio = () => {
    SpeechHandler.prewarmAudio();
    if (isSpeakingCalendar && isPlayingAudio) {
      stopSpeech();
      setIsSpeakingCalendar(false);
      return;
    }

    setIsSpeakingCalendar(true);
    const s = activeDay.tasks;
    const text =
      language === 'hi'
        ? `${activeDay.dayNameHi} (${activeDay.shortDate}) के लिए ${location.district || location.name} की कृषि कार्य योजना: छिड़काव — ${s.spray.labelHi}, ${s.spray.reasonHi} सिंचाई — ${s.irrigation.labelHi}, ${s.irrigation.reasonHi} खाद — ${s.fertilizer.labelHi}। कटाई — ${s.harvest.labelHi}।`
        : `Farm action plan for ${activeDay.dayNameEn} (${activeDay.shortDate}) in ${location.district || location.name}: Spray — ${s.spray.labelEn} (${s.spray.windowEn}). ${s.spray.reasonEn} Irrigation — ${s.irrigation.labelEn}. ${s.irrigation.reasonEn} Fertilizer — ${s.fertilizer.labelEn}. Harvest — ${s.harvest.labelEn}.`;

    playSpeech(text, language === 'hi' ? 'hi-IN' : 'en-IN');
  };

  return (
    <section className="bg-surface-container-lowest rounded-3xl p-space-md sm:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm">
          <div className="w-11 h-11 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[1.6rem]" aria-hidden="true">calendar_month</span>
          </div>
          <div className="flex flex-col">
            <h2 className="font-headline-md text-base sm:text-lg font-extrabold text-on-surface">
              {language === 'hi'
                ? '7-दिवसीय कृषि कार्य कैलेंडर (सिंचाई • छिड़काव • खाद • कटाई)'
                : '7-Day Actionable Farm Calendar'}
            </h2>
            <p className="text-xs text-on-surface-variant">
              {language === 'hi'
                ? `${soilConfig.soilNameHi} और मौसम पूर्वानुमान के आधार पर इस सप्ताह के हरे/लाल कार्य ब्लॉक`
                : `Green/amber/red daily farm windows tailored to ${soilConfig.soilNameEn} & 7-day forecast`}
            </p>
          </div>
        </div>

        {/* Task Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', labelHi: 'सभी कार्य', labelEn: 'All Tasks', icon: 'apps' },
              { id: 'spray', labelHi: 'छिड़काव', labelEn: 'Spray', icon: 'sprinkler' },
              { id: 'irrigation', labelHi: 'सिंचाई', labelEn: 'Irrigate', icon: 'water_drop' },
              { id: 'fertilizer', labelHi: 'खाद', labelEn: 'Fertilizer', icon: 'compost' },
              { id: 'harvest', labelHi: 'कटाई', labelEn: 'Harvest', icon: 'agriculture' },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setTaskFilter(pill.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1 transition-all cursor-pointer ${
                taskFilter === pill.id
                  ? 'bg-primary text-on-primary border-primary shadow-xs'
                  : 'bg-surface-container-low text-on-surface-variant border-surface-container-high hover:bg-surface-container'
              }`}
            >
              <span className="material-symbols-outlined text-[0.95rem]" aria-hidden="true">{pill.icon}</span>
              <span>{language === 'hi' ? pill.labelHi : pill.labelEn}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 7-Day Green/Amber/Red Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {calendarDays.map((day) => {
          const isSelected = day.dayIndex === activeDay.dayIndex;
          const focusedTask = taskFilter === 'all' ? null : day.tasks[taskFilter];
          const cardStatus = focusedTask ? focusedTask.status : day.overallStatus;
          const styles = getStatusStyles(cardStatus);

          const badgeText = focusedTask
            ? language === 'hi'
              ? focusedTask.labelHi
              : focusedTask.labelEn
            : language === 'hi'
            ? day.tasks.irrigation.status === 'skip' && day.rainProb >= 55
              ? 'सिंचाई टालें'
              : day.tasks.spray.status === 'go'
              ? 'छिड़काव उत्तम'
              : day.overallStatus === 'avoid'
              ? 'कार्य रोकें'
              : 'सावधानी'
            : day.tasks.irrigation.status === 'skip' && day.rainProb >= 55
            ? 'Skip Irrigation'
            : day.tasks.spray.status === 'go'
            ? 'Best Spray'
            : day.overallStatus === 'avoid'
            ? 'Rain Hold'
            : 'Caution';

          const subText = focusedTask
            ? language === 'hi'
              ? focusedTask.windowHi
              : focusedTask.windowEn
            : `${day.tempMin}°–${day.tempMax}°C • ${day.rainProb}%`;

          return (
            <button
              key={day.date || day.dayIndex}
              type="button"
              onClick={() => setSelectedDayIdx(day.dayIndex)}
              className={`p-3 rounded-2xl border text-left flex flex-col justify-between gap-2 transition-all cursor-pointer ${
                styles.card
              } ${
                isSelected
                  ? 'ring-2 ring-primary shadow-md scale-[1.01]'
                  : 'opacity-90 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex flex-col">
                  <span className="text-xs font-extrabold text-on-surface leading-tight">
                    {language === 'hi' ? day.dayNameHi : day.dayNameEn}
                  </span>
                  <span className="text-[10px] text-on-surface-variant font-medium">
                    {day.shortDate}
                  </span>
                </div>
                <span className="material-symbols-outlined text-[1.25rem] text-primary" aria-hidden="true">
                  {day.icon}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold w-fit max-w-full truncate ${styles.badge}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`} />
                  <span className="truncate">{badgeText}</span>
                </span>
                <span className="text-[10px] text-on-surface-variant font-semibold truncate">
                  {subText}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Day Action Breakdown */}
      <div className="bg-surface-container-low rounded-2xl p-space-md border border-surface-container-high flex flex-col gap-space-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-xs font-extrabold text-primary">
              {language === 'hi' ? activeDay.headlineHi : activeDay.headlineEn}
            </span>
            <span className="text-xs text-on-surface-variant">
              {language === 'hi'
                ? `${activeDay.dayNameHi} (${activeDay.shortDate}) • तापमान ${activeDay.tempMin}°–${activeDay.tempMax}°C • बारिश ${activeDay.rainProb}% • अनुमानित नमी ${activeDay.projectedSoilMoisture}%`
                : `${activeDay.dayNameEn} (${activeDay.shortDate}) • ${activeDay.tempMin}°–${activeDay.tempMax}°C • Rain ${activeDay.rainProb}% • Est. Soil Moisture ${activeDay.projectedSoilMoisture}%`}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleDayAudio}
            className="px-3.5 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 hover:bg-primary-container transition-colors cursor-pointer active:scale-95"
          >
            <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">
              {isSpeakingCalendar && isPlayingAudio ? 'stop' : 'volume_up'}
            </span>
            <span>
              {isSpeakingCalendar && isPlayingAudio
                ? language === 'hi'
                  ? 'रोकें'
                  : 'Stop'
                : language === 'hi'
                ? 'योजना सुनें'
                : 'Listen Plan'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(['spray', 'irrigation', 'fertilizer', 'harvest'] as FarmTaskKey[]).map(
            (key) => {
              const decision = activeDay.tasks[key];
              const meta = TASK_META[key];
              const styles = getStatusStyles(decision.status);
              const isHighlighted = taskFilter === key;

              return (
                <div
                  key={key}
                  className={`p-3 rounded-2xl bg-surface-container-lowest border flex flex-col gap-1.5 ${
                    isHighlighted
                      ? 'border-primary ring-1 ring-primary/40'
                      : 'border-surface-container-high'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="material-symbols-outlined text-[1.15rem] text-primary" aria-hidden="true">
                        {meta.icon}
                      </span>
                      <span className="text-xs font-extrabold text-on-surface truncate">
                        {language === 'hi' ? meta.nameHi : meta.nameEn}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${styles.badge}`}
                    >
                      {language === 'hi' ? decision.labelHi : decision.labelEn}
                    </span>
                  </div>

                  <div className="text-[11px] font-bold text-primary">
                    {language === 'hi'
                      ? `समय: ${decision.windowHi}`
                      : `Window: ${decision.windowEn}`}
                  </div>

                  <p className="text-[11px] text-on-surface-variant leading-relaxed">
                    {language === 'hi' ? decision.reasonHi : decision.reasonEn}
                  </p>
                </div>
              );
            }
          )}
        </div>
      </div>
    </section>
  );
}
