'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FarmPlot, LocationInfo, SoilConfig } from '@/types';
import { DEFAULT_LOCATION } from '@/lib/weatherService';
import { generatePlotId, saveLocalFarmPlots } from '@/lib/persistenceService';
import { buildSoilConfigFromPreset } from './soilDefaults';

interface UseFarmPlotsOptions {
  hasHydrated: React.MutableRefObject<boolean>;
  soilConfig: SoilConfig;
  setSoilConfig: React.Dispatch<React.SetStateAction<SoilConfig>>;
  location: LocationInfo;
  setLocation: React.Dispatch<React.SetStateAction<LocationInfo>>;
  userId?: string;
}

export function useFarmPlots({
  hasHydrated,
  soilConfig,
  setSoilConfig,
  location,
  setLocation,
  userId,
}: UseFarmPlotsOptions) {
  const defaultPlotIdRef = useRef<string>(generatePlotId());
  const [farmPlots, setFarmPlots] = useState<FarmPlot[]>(() => [
    {
      id: defaultPlotIdRef.current,
      name: 'Primary Farm',
      isPrimary: true,
      soilConfig: buildSoilConfigFromPreset('black', {
        waterSource: 'tubewell',
        landArea: 5,
        landUnit: 'acres',
      }),
      location: DEFAULT_LOCATION,
      updatedAt: new Date().toISOString(),
    },
  ]);
  const [activePlotId, setActivePlotId] = useState<string>(defaultPlotIdRef.current);

  // Keep active plot's soilConfig & location synchronized and persist plots locally
  useEffect(() => {
    if (!hasHydrated.current) return;
    setFarmPlots((prev) => {
      const idx = prev.findIndex((p) => p.id === activePlotId);
      if (idx === -1) return prev;
      const target = prev[idx];
      if (target.soilConfig === soilConfig && target.location === location) {
        return prev;
      }
      const next = [...prev];
      next[idx] = {
        ...target,
        soilConfig,
        location,
        updatedAt: new Date().toISOString(),
      };
      saveLocalFarmPlots(next, activePlotId, userId);
      return next;
    });
  }, [hasHydrated, soilConfig, location, activePlotId, userId]);

  const switchActivePlot = useCallback(
    (plotId: string) => {
      const target = farmPlots.find((p) => p.id === plotId);
      if (!target) return;
      setActivePlotId(target.id);
      setSoilConfig(target.soilConfig);
      setLocation(target.location);
      saveLocalFarmPlots(farmPlots, target.id, userId);
    },
    [farmPlots, setLocation, setSoilConfig, userId]
  );

  const addFarmPlot = useCallback(
    (input: {
      name: string;
      soilType?: string;
      waterSource?: SoilConfig['waterSource'];
      landArea?: number;
      landUnit?: SoilConfig['landUnit'];
      cloneCurrent?: boolean;
    }): FarmPlot => {
      const baseSoil: SoilConfig = input.cloneCurrent
        ? { ...soilConfig }
        : buildSoilConfigFromPreset(input.soilType || soilConfig.soilType, {
            waterSource: input.waterSource || 'tubewell',
            landArea: input.landArea ?? 2,
            landUnit: input.landUnit || 'acres',
          });

      if (input.waterSource) baseSoil.waterSource = input.waterSource;
      if (typeof input.landArea === 'number' && input.landArea > 0) {
        baseSoil.landArea = input.landArea;
      }
      if (input.landUnit) baseSoil.landUnit = input.landUnit;

      const newPlot: FarmPlot = {
        id: generatePlotId(),
        name: input.name.trim() || `Plot ${farmPlots.length + 1}`,
        isPrimary: farmPlots.length === 0,
        soilConfig: baseSoil,
        location: { ...location },
        updatedAt: new Date().toISOString(),
      };

      const nextPlots = [...farmPlots, newPlot];
      setFarmPlots(nextPlots);
      setActivePlotId(newPlot.id);
      setSoilConfig(newPlot.soilConfig);
      setLocation(newPlot.location);
      saveLocalFarmPlots(nextPlots, newPlot.id, userId);
      return newPlot;
    },
    [farmPlots, location, setLocation, setSoilConfig, soilConfig, userId]
  );

  const renameFarmPlot = useCallback(
    (plotId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setFarmPlots((prev) => {
        const next = prev.map((p) =>
          p.id === plotId ? { ...p, name: trimmed, updatedAt: new Date().toISOString() } : p
        );
        saveLocalFarmPlots(next, activePlotId, userId);
        return next;
      });
    },
    [activePlotId, userId]
  );

  const deleteFarmPlot = useCallback(
    (plotId: string) => {
      if (farmPlots.length <= 1) return;
      const filtered = farmPlots.filter((p) => p.id !== plotId);
      if (filtered.length === farmPlots.length) return;
      const hasPrimary = filtered.some((p) => p.isPrimary);
      const nextPlots = hasPrimary
        ? filtered
        : filtered.map((p, idx) => (idx === 0 ? { ...p, isPrimary: true } : p));
      setFarmPlots(nextPlots);

      let nextActiveId = activePlotId;
      if (activePlotId === plotId) {
        const fallback = nextPlots.find((p) => p.isPrimary) || nextPlots[0];
        nextActiveId = fallback.id;
        setActivePlotId(fallback.id);
        setSoilConfig(fallback.soilConfig);
        setLocation(fallback.location);
      }
      saveLocalFarmPlots(nextPlots, nextActiveId, userId);
    },
    [farmPlots, activePlotId, setLocation, setSoilConfig, userId]
  );

  const setPrimaryPlot = useCallback(
    (plotId: string) => {
      setFarmPlots((prev) => {
        const next = prev.map((p) => ({
          ...p,
          isPrimary: p.id === plotId,
          updatedAt: p.id === plotId ? new Date().toISOString() : p.updatedAt,
        }));
        saveLocalFarmPlots(next, activePlotId, userId);
        return next;
      });
    },
    [activePlotId, userId]
  );

  const activePlot = farmPlots.find((p) => p.id === activePlotId) || farmPlots[0];

  return {
    defaultPlotIdRef,
    farmPlots,
    setFarmPlots,
    activePlotId,
    setActivePlotId,
    activePlot,
    switchActivePlot,
    addFarmPlot,
    renameFarmPlot,
    deleteFarmPlot,
    setPrimaryPlot,
  };
}
