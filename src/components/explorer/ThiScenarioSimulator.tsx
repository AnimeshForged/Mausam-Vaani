'use client';

import React, { useState, useMemo } from 'react';
import { Language } from '@/types';
import { calculateHeatStressAndLivestockIndices } from '@/lib/alertService';

interface ThiScenarioSimulatorProps {
  language: Language;
  defaultTemp?: number;
  defaultHumidity?: number;
}

export default function ThiScenarioSimulator({
  language,
  defaultTemp = 34,
  defaultHumidity = 65,
}: ThiScenarioSimulatorProps) {
  const [simTemp, setSimTemp] = useState<number>(defaultTemp);
  const [simHumidity, setSimHumidity] = useState<number>(defaultHumidity);

  const simulatedIndices = useMemo(() => {
    return calculateHeatStressAndLivestockIndices(simTemp, simHumidity);
  }, [simTemp, simHumidity]);

  return (
    <div className="bg-surface-container-lowest rounded-2xl p-space-md border border-surface-container-high flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[1.25rem]" aria-hidden="true">tune</span>
          <span className="font-bold text-xs sm:text-sm text-on-surface">
            {language === 'hi' ? 'इंटरएक्टिव THI परिदृश्य सिम्युलेटर' : 'Interactive THI Scenario Simulator'}
          </span>
        </div>
        <span className="text-[0.68rem] text-on-surface-variant font-medium">
          {language === 'hi' ? 'तापमान व आर्द्रता बदलकर देखें' : 'Test custom weather values'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-xs font-semibold text-on-surface">
            <span>{language === 'hi' ? 'तापमान' : 'Temperature'}</span>
            <span className="font-bold text-primary">{simTemp}°C</span>
          </div>
          <input
            type="range"
            min="22"
            max="48"
            value={simTemp}
            onChange={e => setSimTemp(Number(e.target.value))}
            className="w-full accent-primary cursor-pointer"
          />
          <div className="flex justify-between text-[0.65rem] text-on-surface-variant">
            <span>22°C</span>
            <span>48°C</span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-xs font-semibold text-on-surface">
            <span>{language === 'hi' ? 'आर्द्रता' : 'Relative Humidity'}</span>
            <span className="font-bold text-primary">{simHumidity}%</span>
          </div>
          <input
            type="range"
            min="15"
            max="95"
            value={simHumidity}
            onChange={e => setSimHumidity(Number(e.target.value))}
            className="w-full accent-primary cursor-pointer"
          />
          <div className="flex justify-between text-[0.65rem] text-on-surface-variant">
            <span>15%</span>
            <span>95%</span>
          </div>
        </div>
      </div>

      <div className="bg-surface-container-low p-3 rounded-xl flex items-center justify-between mt-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-on-surface">
            {language === 'hi' ? 'अनुमानित THI:' : 'Simulated THI:'}
          </span>
          <span className="text-xl font-black text-on-surface">{simulatedIndices.thi}</span>
          <span className="text-xs font-medium text-on-surface-variant">
            (WBGT: {simulatedIndices.wbgt}°C)
          </span>
        </div>
        <span
          className={`text-xs font-bold px-3 py-1 rounded-full ${
            simulatedIndices.thi >= 89
              ? 'bg-red-600 text-white'
              : simulatedIndices.thi >= 78
              ? 'bg-amber-600 text-white'
              : simulatedIndices.thi >= 72
              ? 'bg-yellow-500 text-slate-900'
              : 'bg-emerald-600 text-white'
          }`}
        >
          {language === 'hi' ? simulatedIndices.livestockStatusHi : simulatedIndices.livestockStatus}
        </span>
      </div>
    </div>
  );
}
