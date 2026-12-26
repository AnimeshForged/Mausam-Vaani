'use client';

import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AppMode,
  CapFeedMetadata,
  CropRecommendation,
  FarmPlot,
  GovernmentAlert,
  Language,
  LocationInfo,
  NetworkMode,
  SoilConfig,
  SyncStatus,
  WeatherData,
} from '@/types';
import { DEFAULT_LOCATION } from '@/lib/weatherService';
import { STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';
import { loadLocalFarmPlots, touchLocalProfileMeta } from '@/lib/persistenceService';
import { buildSoilConfigFromPreset } from './hooks/soilDefaults';
import { useFarmPlots } from './hooks/useFarmPlots';
import { useWeatherAndAlerts } from './hooks/useWeatherAndAlerts';
import { useCloudSync } from './hooks/useCloudSync';
import { useSpeechControls } from './hooks/useSpeechControls';

export type KisanTab = 'home' | 'land' | 'crop-advisory' | 'alerts' | 'voice';
export type ExplorerTab = 'current-weather' | 'trends' | 'alerts-center' | 'journey' | 'work-safety' | 'climate-ai';

interface AppContextType {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  isDemoMode: boolean;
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
  farmPlots: FarmPlot[];
  activePlotId: string;
  activePlot: FarmPlot;
  switchActivePlot: (plotId: string) => void;
  addFarmPlot: (input: {
    name: string;
    soilType?: string;
    waterSource?: SoilConfig['waterSource'];
    landArea?: number;
    landUnit?: SoilConfig['landUnit'];
    cloneCurrent?: boolean;
  }) => FarmPlot;
  renameFarmPlot: (plotId: string, name: string) => void;
  deleteFarmPlot: (plotId: string) => void;
  setPrimaryPlot: (plotId: string) => void;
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
  user: User | null;
  authLoading: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  isSupabaseEnabled: boolean;
  signInWithEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpWithEmail: (email: string, password: string, fullName?: string) => Promise<{ ok: boolean; error?: string; needsConfirmation?: boolean }>;
  signOut: () => Promise<void>;
  syncProfileToCloud: () => Promise<boolean>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<AppMode>('kisan');
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const urlMode = params.get('mode');
      if (urlMode === 'kisan' || urlMode === 'explorer') {
        setModeState(urlMode);
      }
      setIsDemoMode(params.get('demo') === '1');
    };

    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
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
  const [soilConfig, setSoilConfig] = useState<SoilConfig>(() => buildSoilConfigFromPreset('black'));

  const hasHydrated = useRef(false);
  const isApplyingRemote = useRef(false);
  const userIdRef = useRef<string | undefined>(undefined);

  const {
    isPlayingAudio,
    speechRate,
    setSpeechRate,
    setSpeechRateState,
    playSpeech,
    stopSpeech,
  } = useSpeechControls(networkMode);

  const latestProfileRef = useRef({
    language,
    location,
    networkMode,
    speechRate,
    soilConfig,
  });

  latestProfileRef.current = {
    language,
    location,
    networkMode,
    speechRate,
    soilConfig,
  };

  const {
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
  } = useFarmPlots({
    hasHydrated,
    soilConfig,
    setSoilConfig,
    location,
    setLocation,
    userId: userIdRef.current,
  });

  const cloudSync = useCloudSync({
    hasHydrated,
    isApplyingRemote,
    latestProfileRef,
    language,
    location,
    networkMode,
    speechRate,
    soilConfig,
    farmPlots,
    setFarmPlots,
    setActivePlotId,
    setLanguage,
    setLocation,
    setNetworkMode,
    setSpeechRateState,
    setSoilConfig,
  });

  userIdRef.current = cloudSync.user?.id;

  const {
    weather,
    isLoadingWeather,
    refreshWeather,
    alerts,
    nationalCapAlerts,
    capFeedMetadata,
    refreshAlerts,
    cropRecommendations,
  } = useWeatherAndAlerts(location, soilConfig);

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

      const { plots: localPlots, activePlotId: localActiveId } = loadLocalFarmPlots();
      if (localPlots.length > 0) {
        setFarmPlots(localPlots);
        const chosen =
          localPlots.find((p) => p.id === localActiveId) ||
          localPlots.find((p) => p.isPrimary) ||
          localPlots[0];
        setActivePlotId(chosen.id);
        setSoilConfig(chosen.soilConfig);
        if (chosen.location && typeof chosen.location.lat === 'number') {
          setLocation(chosen.location);
        }
      } else {
        let initSoil = latestProfileRef.current.soilConfig;
        if (savedSoil) {
          const parsedSoil = JSON.parse(savedSoil);
          if (parsedSoil && parsedSoil.soilType) {
            initSoil = { ...initSoil, ...parsedSoil };
          }
        }
        let initLoc = DEFAULT_LOCATION;
        if (savedLoc) {
          const parsedLoc = JSON.parse(savedLoc);
          if (parsedLoc && typeof parsedLoc.lat === 'number') {
            initLoc = parsedLoc;
          }
        }
        const seededPlot: FarmPlot = {
          id: defaultPlotIdRef.current,
          name: `${initLoc.district || initLoc.name} Plot 1`,
          isPrimary: true,
          soilConfig: initSoil,
          location: initLoc,
          updatedAt: new Date().toISOString(),
        };
        setFarmPlots([seededPlot]);
        setActivePlotId(seededPlot.id);
      }
    } catch (err) {
      console.warn('Failed to rehydrate settings from localStorage:', err);
    } finally {
      hasHydrated.current = true;
    }
  }, [defaultPlotIdRef, setActivePlotId, setFarmPlots, setSpeechRateState]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_language', language);
      if (!isApplyingRemote.current) touchLocalProfileMeta();
    } catch (e) {
      console.warn('Failed to persist language:', e);
    }
  }, [language]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_location', JSON.stringify(location));
      if (!isApplyingRemote.current) touchLocalProfileMeta();
    } catch (e) {
      console.warn('Failed to persist location:', e);
    }
  }, [location]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_network_mode', networkMode);
      if (!isApplyingRemote.current) touchLocalProfileMeta();
    } catch (e) {
      console.warn('Failed to persist networkMode:', e);
    }
  }, [networkMode]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_soil_config', JSON.stringify(soilConfig));
      if (!isApplyingRemote.current) touchLocalProfileMeta();
    } catch (e) {
      console.warn('Failed to persist soilConfig, retrying without photoUrl:', e);
      try {
        const { photoUrl: _omitPhoto, ...withoutPhoto } = soilConfig;
        localStorage.setItem('mausam_soil_config', JSON.stringify(withoutPhoto));
        if (!isApplyingRemote.current) touchLocalProfileMeta();
      } catch (innerErr) {
        console.warn('Failed to persist soilConfig fallback:', innerErr);
      }
    }
  }, [soilConfig]);

  useEffect(() => {
    if (!hasHydrated.current || typeof window === 'undefined') return;
    try {
      localStorage.setItem('mausam_speech_rate', speechRate.toString());
      if (!isApplyingRemote.current) touchLocalProfileMeta();
    } catch (e) {
      console.warn('Failed to persist speechRate:', e);
    }
  }, [speechRate]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'connection' in navigator) {
      const conn = (navigator as { connection?: { effectiveType?: string } }).connection;
      if (conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
        setNetworkMode('degraded');
      }
    }
  }, []);

  const handleSetLanguage = useCallback(
    (lang: Language) => {
      stopSpeech();
      setLanguage(lang);
    },
    [stopSpeech]
  );

  const toggleLanguage = useCallback(() => {
    stopSpeech();
    setLanguage((prev) => (prev === 'hi' ? 'en' : 'hi'));
  }, [stopSpeech]);

  useEffect(() => {
    stopSpeech();
  }, [language, stopSpeech]);

  useEffect(() => {
    stopSpeech();
  }, [activeKisanTab, activeExplorerTab, mode, stopSpeech]);

  const toggleNetworkMode = useCallback(() => {
    setNetworkMode((prev) => {
      if (prev === 'normal') {
        stopSpeech();
        return 'degraded';
      }
      return 'normal';
    });
  }, [stopSpeech]);

  return (
    <AppContext.Provider
      value={{
        mode,
        setMode,
        isDemoMode,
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
        farmPlots,
        activePlotId,
        activePlot,
        switchActivePlot,
        addFarmPlot,
        renameFarmPlot,
        deleteFarmPlot,
        setPrimaryPlot,
        weather,
        alerts,
        nationalCapAlerts,
        capFeedMetadata,
        refreshAlerts,
        cropRecommendations,
        refreshWeather,
        isLoadingWeather,
        isPlayingAudio,
        speechRate,
        setSpeechRate,
        playSpeech,
        stopSpeech,
        user: cloudSync.user,
        authLoading: cloudSync.authLoading,
        syncStatus: cloudSync.syncStatus,
        lastSyncedAt: cloudSync.lastSyncedAt,
        syncError: cloudSync.syncError,
        isSupabaseEnabled: cloudSync.isSupabaseEnabled,
        signInWithEmail: cloudSync.signInWithEmail,
        signUpWithEmail: cloudSync.signUpWithEmail,
        signOut: cloudSync.signOut,
        syncProfileToCloud: cloudSync.syncProfileToCloud,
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
