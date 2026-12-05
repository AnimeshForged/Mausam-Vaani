'use client';

import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { AirQualityInfo, AppMode, CapFeedMetadata, ConsensusInfo, CropRecommendation, GovernmentAlert, Language, LocationInfo, NetworkMode, SoilConfig, WeatherCurrent, WeatherDaily, WeatherData, WeatherHourly } from '@/types';
import { DEFAULT_LOCATION, fetchWeatherData, getFallbackWeatherData } from '@/lib/weatherService';
import { fetchLiveCapAlerts, getAlertsForLocation } from '@/lib/alertService';
import { getCropRecommendations, MOCK_RECOMMENDATIONS, STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';
import { SpeechHandler } from '@/lib/speechService';

export type KisanTab = 'home' | 'land' | 'crop-advisory' | 'alerts' | 'voice';
export type ExplorerTab = 'current-weather' | 'trends' | 'alerts-center' | 'journey' | 'work-safety' | 'climate-ai';

interface AppContextType {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  activeKisanTab: KisanTab;
  setActiveKisanTab: (tab: KisanTab) => void;
  activeExplorerTab: ExplorerTab;
  setActiveExplorerTab: (tab: ExplorerTab) => void;
  location: LocationInfo;
  setLocation: (loc: LocationInfo) => void;
  networkMode: NetworkMode;
  setNetworkMode: (mode: NetworkMode) => void;
  toggleNetworkMode: () => void;
  soilConfig: SoilConfig;
  setSoilConfig: React.Dispatch<React.SetStateAction<SoilConfig>>;
  weather: WeatherData;
  alerts: GovernmentAlert[];
  nationalCapAlerts: GovernmentAlert[];
  capFeedMetadata: CapFeedMetadata;
  refreshAlerts: () => Promise<void>;
  cropRecommendations: CropRecommendation[];
  refreshWeather: () => Promise<void>;
  isLoadingWeather: boolean;
  isPlayingAudio: boolean;
  speechRate: number;
  setSpeechRate: (rate: number) => void;
  playSpeech: (text: string, lang?: 'hi-IN' | 'en-IN', rate?: number) => void;
  stopSpeech: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<AppMode>('kisan');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncModeFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const urlMode = params.get('mode');
      if (urlMode === 'kisan' || urlMode === 'explorer') {
        setModeState(urlMode);
      }
    };

    syncModeFromUrl();
    window.addEventListener('popstate', syncModeFromUrl);
    return () => window.removeEventListener('popstate', syncModeFromUrl);
  }, []);

  const setMode = (newMode: AppMode) => {
    setModeState(newMode);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.get('mode') !== newMode) {
        url.searchParams.set('mode', newMode);
        window.history.replaceState(null, '', url.pathname + url.search);
      }
    }
  };

  const [language, setLanguage] = useState<Language>('hi');
  const [activeKisanTab, setActiveKisanTab] = useState<KisanTab>('home');
  const [activeExplorerTab, setActiveExplorerTab] = useState<ExplorerTab>('current-weather');
  const [location, setLocation] = useState<LocationInfo>(DEFAULT_LOCATION);
  const [networkMode, setNetworkMode] = useState<NetworkMode>('normal');
  const [isLoadingWeather, setIsLoadingWeather] = useState<boolean>(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [speechRate, setSpeechRateState] = useState<number>(1.0);

  const [soilConfig, setSoilConfig] = useState<SoilConfig>({
    soilType: 'black',
    soilNameEn: STANDARD_SOIL_TYPES[0].nameEn,
    soilNameHi: STANDARD_SOIL_TYPES[0].nameHi,
    soilClass: STANDARD_SOIL_TYPES[0].classType,
    moistureCapacity: STANDARD_SOIL_TYPES[0].moistureCapacity,
    moisturePercentage: STANDARD_SOIL_TYPES[0].moisturePercentage,
    organicContent: STANDARD_SOIL_TYPES[0].organicContent,
    phValue: STANDARD_SOIL_TYPES[0].ph,
    drainageRate: STANDARD_SOIL_TYPES[0].drainageRate,
    nitrogenStatus: STANDARD_SOIL_TYPES[0].nitrogenStatus,
    phosphorusStatus: STANDARD_SOIL_TYPES[0].phosphorusStatus,
    potassiumStatus: STANDARD_SOIL_TYPES[0].potassiumStatus,
    organicCarbonPct: STANDARD_SOIL_TYPES[0].organicCarbonPct,
    electricalConductivity: STANDARD_SOIL_TYPES[0].electricalConductivity,
    micronutrientSummary: STANDARD_SOIL_TYPES[0].micronutrientSummary,
    waterSource: 'tubewell',
    landArea: 5,
    landUnit: 'acres',
  });

  const [weather, setWeather] = useState(getFallbackWeatherData());
  const [alerts, setAlerts] = useState<GovernmentAlert[]>(() => getAlertsForLocation(DEFAULT_LOCATION, weather.current));
  const [nationalCapAlerts, setNationalCapAlerts] = useState<GovernmentAlert[]>([]);
  const [capFeedMetadata, setCapFeedMetadata] = useState<CapFeedMetadata>({
    feedStatus: 'loading',
    feedSource: 'NDMA SACHET CAP 1.2',
    fetchedAt: new Date().toISOString(),
    nationalActiveCount: 0,
    regionalMatchedCount: 0,
    localAdvisoryCount: 0,
  });
  const [cropRecommendations, setCropRecommendations] = useState<CropRecommendation[]>(MOCK_RECOMMENDATIONS.black);

  const hasHydrated = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      const savedLang = localStorage.getItem('mausam_language');
      if (savedLang === 'hi' || savedLang === 'en') {
        setLanguage(savedLang);
      }

      const savedLoc = localStorage.getItem('mausam_location');
      if (savedLoc) {
        const parsedLoc = JSON.parse(savedLoc);
        if (parsedLoc && typeof parsedLoc.lat === 'number' && typeof parsedLoc.lng === 'number' && parsedLoc.name) {
          setLocation(parsedLoc);
        }
      }

      const savedNetwork = localStorage.getItem('mausam_network_mode');
      if (savedNetwork === 'normal' || savedNetwork === 'degraded') {
        setNetworkMode(savedNetwork);
      }

      const savedSoil = localStorage.getItem('mausam_soil_config');
      if (savedSoil) {
        const parsedSoil = JSON.parse(savedSoil);
        if (parsedSoil && parsedSoil.soilType) {
          const matchedPreset = STANDARD_SOIL_TYPES.find(s => s.id === parsedSoil.soilType) || STANDARD_SOIL_TYPES[0];
          setSoilConfig({
            nitrogenStatus: matchedPreset.nitrogenStatus,
            phosphorusStatus: matchedPreset.phosphorusStatus,
            potassiumStatus: matchedPreset.potassiumStatus,
            organicCarbonPct: matchedPreset.organicCarbonPct,
            electricalConductivity: matchedPreset.electricalConductivity,
            micronutrientSummary: matchedPreset.micronutrientSummary,
            ...parsedSoil,
          });
        }
      }

      const savedRate = localStorage.getItem('mausam_speech_rate');
      if (savedRate) {
        const parsedRate = parseFloat(savedRate);
        if (!isNaN(parsedRate) && [0.8, 1.0, 1.2].includes(parsedRate)) {
          setSpeechRateState(parsedRate);
        }
      }
    } catch (err) {
      console.warn('Failed to rehydrate settings from localStorage:', err);
    } finally {
      hasHydrated.current = true;
    }
  }, []);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_language', language);
    } catch (e) {
      console.warn('Failed to persist language:', e);
    }
  }, [language]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_location', JSON.stringify(location));
    } catch (e) {
      console.warn('Failed to persist location:', e);
    }
  }, [location]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_network_mode', networkMode);
    } catch (e) {
      console.warn('Failed to persist networkMode:', e);
    }
  }, [networkMode]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_soil_config', JSON.stringify(soilConfig));
    } catch (e) {
      console.warn('Failed to persist soilConfig, retrying without photoUrl:', e);
      try {
        const { photoUrl: _omitPhoto, ...withoutPhoto } = soilConfig;
        localStorage.setItem('mausam_soil_config', JSON.stringify(withoutPhoto));
      } catch (innerErr) {
        console.warn('Failed to persist soilConfig fallback:', innerErr);
      }
    }
  }, [soilConfig]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_speech_rate', speechRate.toString());
    } catch (e) {
      console.warn('Failed to persist speechRate:', e);
    }
  }, [speechRate]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'connection' in navigator) {
      const conn = (navigator as any).connection;
      if (conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
        setNetworkMode('degraded');
      }
    }
  }, []);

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

  const refreshAlerts = useCallback(async (signal?: AbortSignal) => {
    setCapFeedMetadata(prev => ({ ...prev, feedStatus: 'loading' }));
    try {
      const res = await fetchLiveCapAlerts(location, weather?.current, { signal });
      if (!signal?.aborted) {
        setAlerts(res.alerts);
        setNationalCapAlerts(res.nationalAlerts);
        setCapFeedMetadata(res.metadata);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('Live CAP alerts fetch error:', err);
      }
    }
  }, [location, weather]);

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
        .then(recs => {
          if (!controller.signal.aborted) {
            setCropRecommendations(recs);
          }
        })
        .catch(err => {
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

  const stopSpeech = useCallback(() => {
    SpeechHandler.stopSpeaking();
    setIsPlayingAudio(false);
  }, []);

  const handleSetLanguage = useCallback((lang: Language) => {
    stopSpeech();
    setLanguage(lang);
  }, [stopSpeech]);

  const toggleLanguage = useCallback(() => {
    stopSpeech();
    setLanguage(prev => (prev === 'hi' ? 'en' : 'hi'));
  }, [stopSpeech]);

  useEffect(() => {
    stopSpeech();
  }, [language, stopSpeech]);

  useEffect(() => {
    stopSpeech();
  }, [activeKisanTab, activeExplorerTab, mode, stopSpeech]);

  const toggleNetworkMode = useCallback(() => {
    setNetworkMode(prev => {
      if (prev === 'normal') {
        stopSpeech();
        return 'degraded';
      }
      return 'normal';
    });
  }, [stopSpeech]);

  const playSpeech = useCallback((text: string, lang?: 'hi-IN' | 'en-IN', rate?: number) => {
    if (networkMode === 'degraded') return;

    stopSpeech();

    SpeechHandler.prewarmAudio();

    const hasDevanagari = /[\u0900-\u097F]/.test(text);
    const speechLang = hasDevanagari ? 'hi-IN' : (lang || 'en-IN');

    SpeechHandler.speak(
      text,
      speechLang,
      () => setIsPlayingAudio(true),
      () => setIsPlayingAudio(false),
      rate ?? speechRate
    );
  }, [networkMode, speechRate, stopSpeech]);

  const setSpeechRate = (rate: number) => {
    setSpeechRateState(rate);
  };

  return (
    <AppContext.Provider
      value={{
        mode,
        setMode,
        language,
        setLanguage: handleSetLanguage,
        toggleLanguage,
        activeKisanTab,
        setActiveKisanTab,
        activeExplorerTab,
        setActiveExplorerTab,
        location,
        setLocation,
        networkMode,
        setNetworkMode,
        toggleNetworkMode,
        soilConfig,
        setSoilConfig,
        weather,
        alerts,
        nationalCapAlerts,
        capFeedMetadata,
        refreshAlerts: () => refreshAlerts(),
        cropRecommendations,
        refreshWeather,
        isLoadingWeather,
        isPlayingAudio,
        speechRate,
        setSpeechRate,
        playSpeech,
        stopSpeech,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
