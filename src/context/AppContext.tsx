'use client';

import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import { AirQualityInfo, AppMode, CapFeedMetadata, ConsensusInfo, CropRecommendation, FarmPlot, GovernmentAlert, Language, LocationInfo, NetworkMode, SoilConfig, SyncStatus, WeatherCurrent, WeatherDaily, WeatherData, WeatherHourly } from '@/types';
import { DEFAULT_LOCATION, fetchWeatherData, getFallbackWeatherData } from '@/lib/weatherService';
import { fetchLiveCapAlerts, getAlertsForLocation } from '@/lib/alertService';
import { getCropRecommendations, BASELINE_RECOMMENDATIONS, STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';
import { SpeechHandler } from '@/lib/speechService';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabaseClient';
import {
  fetchRemoteFarmPlots,
  fetchRemoteUserFarmProfile,
  generatePlotId,
  getLocalProfileMeta,
  loadLocalFarmPlots,
  saveLocalFarmPlots,
  syncRemoteFarmPlots,
  syncRemoteUserFarmProfile,
  touchLocalProfileMeta,
} from '@/lib/persistenceService';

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

  const defaultPlotIdRef = useRef<string>(generatePlotId());
  const [farmPlots, setFarmPlots] = useState<FarmPlot[]>(() => [
    {
      id: defaultPlotIdRef.current,
      name: 'Primary Farm',
      isPrimary: true,
      soilConfig: {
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
      },
      location: DEFAULT_LOCATION,
      updatedAt: new Date().toISOString(),
    },
  ]);
  const [activePlotId, setActivePlotId] = useState<string>(defaultPlotIdRef.current);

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
  const [cropRecommendations, setCropRecommendations] = useState<CropRecommendation[]>(BASELINE_RECOMMENDATIONS.black);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(isSupabaseConfigured() ? 'local-only' : 'local-only');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const hasHydrated = useRef(false);
  const isApplyingRemote = useRef(false);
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
        // Seed initial single plot from rehydrated soilConfig/location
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
  }, []);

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
      saveLocalFarmPlots(next, activePlotId, user?.id);
      return next;
    });
  }, [soilConfig, location, activePlotId, user?.id]);

  const switchActivePlot = useCallback(
    (plotId: string) => {
      const target = farmPlots.find((p) => p.id === plotId);
      if (!target) return;
      setActivePlotId(target.id);
      setSoilConfig(target.soilConfig);
      setLocation(target.location);
      saveLocalFarmPlots(farmPlots, target.id, user?.id);
    },
    [farmPlots, user?.id]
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
      const matchedSoil =
        STANDARD_SOIL_TYPES.find((s) => s.id === (input.soilType || soilConfig.soilType)) ||
        STANDARD_SOIL_TYPES[0];
      const baseSoil: SoilConfig = input.cloneCurrent
        ? { ...soilConfig }
        : {
            soilType: matchedSoil.id,
            soilNameEn: matchedSoil.nameEn,
            soilNameHi: matchedSoil.nameHi,
            soilClass: matchedSoil.classType,
            moistureCapacity: matchedSoil.moistureCapacity,
            moisturePercentage: matchedSoil.moisturePercentage,
            organicContent: matchedSoil.organicContent,
            phValue: matchedSoil.ph,
            drainageRate: matchedSoil.drainageRate,
            nitrogenStatus: matchedSoil.nitrogenStatus,
            phosphorusStatus: matchedSoil.phosphorusStatus,
            potassiumStatus: matchedSoil.potassiumStatus,
            organicCarbonPct: matchedSoil.organicCarbonPct,
            electricalConductivity: matchedSoil.electricalConductivity,
            micronutrientSummary: matchedSoil.micronutrientSummary,
            waterSource: input.waterSource || 'tubewell',
            landArea: input.landArea ?? 2,
            landUnit: input.landUnit || 'acres',
          };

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
      saveLocalFarmPlots(nextPlots, newPlot.id, user?.id);
      return newPlot;
    },
    [farmPlots, location, soilConfig, user?.id]
  );

  const renameFarmPlot = useCallback(
    (plotId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setFarmPlots((prev) => {
        const next = prev.map((p) =>
          p.id === plotId ? { ...p, name: trimmed, updatedAt: new Date().toISOString() } : p
        );
        saveLocalFarmPlots(next, activePlotId, user?.id);
        return next;
      });
    },
    [activePlotId, user?.id]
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
      saveLocalFarmPlots(nextPlots, nextActiveId, user?.id);
    },
    [farmPlots, activePlotId, user?.id]
  );

  const setPrimaryPlot = useCallback(
    (plotId: string) => {
      setFarmPlots((prev) => {
        const next = prev.map((p) => ({
          ...p,
          isPrimary: p.id === plotId,
          updatedAt: p.id === plotId ? new Date().toISOString() : p.updatedAt,
        }));
        saveLocalFarmPlots(next, activePlotId, user?.id);
        return next;
      });
    },
    [activePlotId, user?.id]
  );

  const activePlot =
    farmPlots.find((p) => p.id === activePlotId) || farmPlots[0];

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

  const hydrateFromSupabase = useCallback(async (authUser: User) => {
    setSyncStatus('syncing');
    setSyncError(null);
    const { profile, reachable, error } = await fetchRemoteUserFarmProfile(authUser.id);

    if (!reachable) {
      setSyncStatus('local-only');
      setSyncError(error || 'Cloud sync offline; using local storage.');
      return;
    }

    const remotePlots = await fetchRemoteFarmPlots(authUser.id);
    const localMeta = getLocalProfileMeta();
    const remoteUpdatedMs = profile?.updatedAt ? Date.parse(profile.updatedAt) : 0;
    const localUpdatedMs = localMeta?.updatedAt ? Date.parse(localMeta.updatedAt) : 0;

    if (profile && (!localUpdatedMs || remoteUpdatedMs >= localUpdatedMs)) {
      isApplyingRemote.current = true;
      try {
        if (remotePlots && remotePlots.length > 0) {
          setFarmPlots(remotePlots);
          const primary = remotePlots.find((p) => p.isPrimary) || remotePlots[0];
          setActivePlotId(primary.id);
          saveLocalFarmPlots(remotePlots, primary.id, authUser.id);
        }
        if (profile.language) setLanguage(profile.language);
        if (profile.location) setLocation(profile.location);
        if (profile.networkMode) setNetworkMode(profile.networkMode);
        if (typeof profile.speechRate === 'number' && [0.8, 1.0, 1.2].includes(profile.speechRate)) {
          setSpeechRateState(profile.speechRate);
        }
        if (profile.soilConfig) {
          const matchedPreset = STANDARD_SOIL_TYPES.find(s => s.id === profile.soilConfig?.soilType) || STANDARD_SOIL_TYPES[0];
          setSoilConfig(prev => ({
            ...prev,
            nitrogenStatus: matchedPreset.nitrogenStatus,
            phosphorusStatus: matchedPreset.phosphorusStatus,
            potassiumStatus: matchedPreset.potassiumStatus,
            organicCarbonPct: matchedPreset.organicCarbonPct,
            electricalConductivity: matchedPreset.electricalConductivity,
            micronutrientSummary: matchedPreset.micronutrientSummary,
            ...profile.soilConfig,
          }));
        }
      } finally {
        setTimeout(() => {
          isApplyingRemote.current = false;
        }, 0);
      }
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
      return;
    }

    const current = latestProfileRef.current;
    const pushRes = await syncRemoteUserFarmProfile(authUser.id, authUser.email, {
      ...current,
      fullName: (authUser.user_metadata?.full_name as string | undefined) || localMeta?.fullName,
    });
    if (pushRes.ok) {
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
      setSyncError(null);
    } else {
      setSyncStatus('error');
      setSyncError(pushRes.error || 'Failed to push profile to Supabase');
    }
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setAuthLoading(false);
      setSyncStatus('local-only');
      return;
    }

    let mounted = true;
    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setSyncError(error.message);
        }
        const sessionUser = data?.session?.user ?? null;
        setUser(sessionUser);
        setAuthLoading(false);
        if (sessionUser) {
          hydrateFromSupabase(sessionUser);
        } else {
          setSyncStatus('local-only');
        }
      })
      .catch(() => {
        if (!mounted) return;
        setAuthLoading(false);
        setSyncStatus('local-only');
      });

    const { data: authSub } = client.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        hydrateFromSupabase(nextUser);
      } else {
        setSyncStatus('local-only');
        setLastSyncedAt(null);
      }
    });

    return () => {
      mounted = false;
      authSub.subscription.unsubscribe();
    };
  }, [hydrateFromSupabase]);

  const syncProfileToCloud = useCallback(async (): Promise<boolean> => {
    if (!user) return false;
    setSyncStatus('syncing');
    setSyncError(null);
    const localMeta = getLocalProfileMeta();
    const res = await syncRemoteUserFarmProfile(user.id, user.email, {
      ...latestProfileRef.current,
      fullName: (user.user_metadata?.full_name as string | undefined) || localMeta?.fullName,
    });
    if (farmPlots.length > 0) {
      await syncRemoteFarmPlots(user.id, farmPlots);
    }
    if (res.ok) {
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
      return true;
    }
    setSyncStatus('error');
    setSyncError(res.error || 'Sync failed');
    return false;
  }, [user, farmPlots]);

  useEffect(() => {
    if (!hasHydrated.current || !user || isApplyingRemote.current || networkMode === 'degraded') return;

    const timer = setTimeout(() => {
      syncProfileToCloud();
    }, 900);

    return () => clearTimeout(timer);
  }, [user, language, location, networkMode, speechRate, soilConfig, farmPlots, syncProfileToCloud]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, error: 'Supabase is not configured in environment.' };
    }
    try {
      const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) return { ok: false, error: error.message };
      if (data.user) {
        setUser(data.user);
      }
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Unable to reach Supabase Auth.' };
    }
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string, fullName?: string) => {
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, error: 'Supabase is not configured in environment.' };
    }
    try {
      if (fullName?.trim()) {
        touchLocalProfileMeta(fullName.trim());
      }
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName?.trim() || undefined,
          },
        },
      });
      if (error) return { ok: false, error: error.message };
      if (data.user && data.session) {
        setUser(data.user);
        return { ok: true, needsConfirmation: false };
      }
      return { ok: true, needsConfirmation: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Unable to register with Supabase Auth.' };
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (client) {
      try {
        await client.auth.signOut();
      } catch {
        // ignore offline signOut errors
      }
    }
    setUser(null);
    setSyncStatus('local-only');
    setLastSyncedAt(null);
    setSyncError(null);
  }, []);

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
        refreshAlerts: () => refreshAlerts(),
        cropRecommendations,
        refreshWeather,
        isLoadingWeather,
        isPlayingAudio,
        speechRate,
        setSpeechRate,
        playSpeech,
        stopSpeech,
        user,
        authLoading,
        syncStatus,
        lastSyncedAt,
        syncError,
        isSupabaseEnabled: isSupabaseConfigured(),
        signInWithEmail,
        signUpWithEmail,
        signOut,
        syncProfileToCloud,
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
