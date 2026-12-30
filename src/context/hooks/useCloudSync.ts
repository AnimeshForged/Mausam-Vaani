'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  FarmPlot,
  Language,
  LocationInfo,
  NetworkMode,
  SoilConfig,
  SyncStatus,
} from '@/types';
import { STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabaseClient';
import {
  fetchRemoteFarmPlots,
  fetchRemoteUserFarmProfile,
  getLocalProfileMeta,
  saveLocalFarmPlots,
  syncRemoteFarmPlots,
  syncRemoteUserFarmProfile,
  touchLocalProfileMeta,
} from '@/lib/persistenceService';

interface LatestProfileSnapshot {
  language: Language;
  location: LocationInfo;
  networkMode: NetworkMode;
  speechRate: number;
  soilConfig: SoilConfig;
}

interface UseCloudSyncOptions {
  hasHydrated: React.MutableRefObject<boolean>;
  isApplyingRemote: React.MutableRefObject<boolean>;
  latestProfileRef: React.MutableRefObject<LatestProfileSnapshot>;
  language: Language;
  location: LocationInfo;
  networkMode: NetworkMode;
  speechRate: number;
  soilConfig: SoilConfig;
  farmPlots: FarmPlot[];
  setFarmPlots: React.Dispatch<React.SetStateAction<FarmPlot[]>>;
  setActivePlotId: React.Dispatch<React.SetStateAction<string>>;
  setLanguage: React.Dispatch<React.SetStateAction<Language>>;
  setLocation: React.Dispatch<React.SetStateAction<LocationInfo>>;
  setNetworkMode: React.Dispatch<React.SetStateAction<NetworkMode>>;
  setSpeechRateState: React.Dispatch<React.SetStateAction<number>>;
  setSoilConfig: React.Dispatch<React.SetStateAction<SoilConfig>>;
}

export function useCloudSync({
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
}: UseCloudSyncOptions) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local-only');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const latestPlotsRef = useRef<FarmPlot[]>(farmPlots);
  const lastHydratedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    latestPlotsRef.current = farmPlots;
  }, [farmPlots]);

  const hydrateFromSupabase = useCallback(
    async (authUser: User) => {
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
            const matchedPreset =
              STANDARD_SOIL_TYPES.find((s) => s.id === profile.soilConfig?.soilType) ||
              STANDARD_SOIL_TYPES[0];
            setSoilConfig((prev) => ({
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
      const localPlots = latestPlotsRef.current;
      const plotsRes: { ok: boolean; error?: string } =
        localPlots.length > 0
          ? await syncRemoteFarmPlots(authUser.id, localPlots)
          : { ok: true };
      if (pushRes.ok && plotsRes.ok) {
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
        setSyncError(null);
      } else {
        setSyncStatus('error');
        setSyncError(pushRes.error || plotsRes.error || 'Failed to push profile to Supabase');
      }
    },
    [
      isApplyingRemote,
      latestProfileRef,
      setActivePlotId,
      setFarmPlots,
      setLanguage,
      setLocation,
      setNetworkMode,
      setSoilConfig,
      setSpeechRateState,
    ]
  );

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
          lastHydratedUserIdRef.current = sessionUser.id;
          hydrateFromSupabase(sessionUser);
        } else {
          lastHydratedUserIdRef.current = null;
          setSyncStatus('local-only');
        }
      })
      .catch(() => {
        if (!mounted) return;
        setAuthLoading(false);
        setSyncStatus('local-only');
      });

    const { data: authSub } = client.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'INITIAL_SESSION') return;
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        if (lastHydratedUserIdRef.current !== nextUser.id || event === 'SIGNED_IN') {
          lastHydratedUserIdRef.current = nextUser.id;
          hydrateFromSupabase(nextUser);
        }
      } else {
        lastHydratedUserIdRef.current = null;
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
    const plotsRes: { ok: boolean; error?: string } =
      farmPlots.length > 0
        ? await syncRemoteFarmPlots(user.id, farmPlots)
        : { ok: true };
    if (res.ok && plotsRes.ok) {
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
      return true;
    }
    setSyncStatus('error');
    setSyncError(res.error || plotsRes.error || 'Sync failed');
    return false;
  }, [user, farmPlots, latestProfileRef]);

  useEffect(() => {
    if (!hasHydrated.current || !user || isApplyingRemote.current || networkMode === 'degraded') return;

    const timer = setTimeout(() => {
      syncProfileToCloud();
    }, 900);

    return () => clearTimeout(timer);
  }, [
    hasHydrated,
    isApplyingRemote,
    user,
    language,
    location,
    networkMode,
    speechRate,
    soilConfig,
    farmPlots,
    syncProfileToCloud,
  ]);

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
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reach Supabase Auth.',
      };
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
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to register with Supabase Auth.',
      };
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

  return {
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
  };
}
