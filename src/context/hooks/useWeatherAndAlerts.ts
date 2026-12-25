'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CapFeedMetadata,
  CropRecommendation,
  GovernmentAlert,
  LocationInfo,
  SoilConfig,
} from '@/types';
import { DEFAULT_LOCATION, fetchWeatherData, getFallbackWeatherData } from '@/lib/weatherService';
import { fetchLiveCapAlerts, getAlertsForLocation } from '@/lib/alertService';
import { BASELINE_RECOMMENDATIONS, getCropRecommendations } from '@/lib/cropAdvisorService';

export function useWeatherAndAlerts(location: LocationInfo, soilConfig: SoilConfig) {
  const [weather, setWeather] = useState(getFallbackWeatherData());
  const [isLoadingWeather, setIsLoadingWeather] = useState<boolean>(false);
  const [alerts, setAlerts] = useState<GovernmentAlert[]>(() =>
    getAlertsForLocation(DEFAULT_LOCATION, weather.current)
  );
  const [nationalCapAlerts, setNationalCapAlerts] = useState<GovernmentAlert[]>([]);
  const [capFeedMetadata, setCapFeedMetadata] = useState<CapFeedMetadata>({
    feedStatus: 'loading',
    feedSource: 'NDMA SACHET CAP 1.2',
    fetchedAt: new Date().toISOString(),
    nationalActiveCount: 0,
    regionalMatchedCount: 0,
    localAdvisoryCount: 0,
  });
  const [cropRecommendations, setCropRecommendations] = useState<CropRecommendation[]>(
    BASELINE_RECOMMENDATIONS.black
  );

  const refreshWeather = useCallback(async () => {
    setIsLoadingWeather(true);
    try {
      const res = await fetchWeatherData(location.lat, location.lng);
      setWeather(res);
    } catch (e) {
      console.warn('Weather fetch error:', e);
    } finally {
      setIsLoadingWeather(false);
    }
  }, [location.lat, location.lng]);

  useEffect(() => {
    refreshWeather();
  }, [refreshWeather]);

  const refreshAlerts = useCallback(
    async (signal?: AbortSignal) => {
      setCapFeedMetadata((prev) => ({ ...prev, feedStatus: 'loading' }));
      try {
        const res = await fetchLiveCapAlerts(location, weather?.current, { signal });
        if (!signal?.aborted) {
          setAlerts(res.alerts);
          setNationalCapAlerts(res.nationalAlerts);
          setCapFeedMetadata(res.metadata);
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          console.warn('Live CAP alerts fetch error:', err);
        }
      }
    },
    [location, weather]
  );

  useEffect(() => {
    const controller = new AbortController();
    refreshAlerts(controller.signal);
    return () => controller.abort();
  }, [refreshAlerts]);

  const {
    soilType,
    soilNameEn,
    soilNameHi,
    soilClass,
    moistureCapacity,
    moisturePercentage,
    organicContent,
    phValue,
    drainageRate,
    waterSource,
    landArea,
    landUnit,
    nitrogenStatus,
    phosphorusStatus,
    potassiumStatus,
    organicCarbonPct,
    electricalConductivity,
    micronutrientSummary,
    aiDiagnosis,
  } = soilConfig;

  const aiIdentifiedType = aiDiagnosis?.identifiedType;

  useEffect(() => {
    const controller = new AbortController();
    const requestSoil: SoilConfig = {
      soilType,
      soilNameEn,
      soilNameHi,
      soilClass,
      moistureCapacity,
      moisturePercentage,
      organicContent,
      phValue,
      drainageRate,
      waterSource,
      landArea,
      landUnit,
      nitrogenStatus,
      phosphorusStatus,
      potassiumStatus,
      organicCarbonPct,
      electricalConductivity,
      micronutrientSummary,
      aiDiagnosis: aiIdentifiedType ? aiDiagnosis : undefined,
    };

    const timer = setTimeout(() => {
      getCropRecommendations(requestSoil, location.name, { signal: controller.signal })
        .then((recs) => {
          if (!controller.signal.aborted) {
            setCropRecommendations(recs);
          }
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') {
            console.warn('Crop recommendations fetch error:', err);
          }
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    soilType,
    soilNameEn,
    soilNameHi,
    soilClass,
    moistureCapacity,
    moisturePercentage,
    organicContent,
    phValue,
    drainageRate,
    waterSource,
    landArea,
    landUnit,
    nitrogenStatus,
    phosphorusStatus,
    potassiumStatus,
    organicCarbonPct,
    electricalConductivity,
    micronutrientSummary,
    aiIdentifiedType,
    aiDiagnosis,
    location.name,
  ]);

  return {
    weather,
    isLoadingWeather,
    refreshWeather,
    alerts,
    nationalCapAlerts,
    capFeedMetadata,
    refreshAlerts: () => refreshAlerts(),
    cropRecommendations,
  };
}
