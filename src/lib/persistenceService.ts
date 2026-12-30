import {
  ChatMessage,
  FarmPlot,
  Language,
  LocationInfo,
  NetworkMode,
  SoilConfig,
  VoiceHistoryEntry,
  VoiceSolution,
} from '@/types';
import { getSupabaseClient } from '@/lib/supabaseClient';

const COPILOT_STORAGE_PREFIX = 'mausam_copilot_history_v1';
const VOICE_HISTORY_STORAGE_PREFIX = 'mausam_voice_history_v1';
const VOICE_STATE_STORAGE_PREFIX = 'mausam_voice_state_v1';
const FARM_PLOTS_STORAGE_PREFIX = 'mausam_farm_plots_v1';
const PROFILE_META_STORAGE_KEY = 'mausam_profile_meta_v1';

const MAX_LOCAL_COPILOT_MESSAGES = 80;
const MAX_LOCAL_VOICE_ENTRIES = 40;

export interface PersistedUserFarmProfile {
  language: Language;
  location: LocationInfo;
  networkMode: NetworkMode;
  speechRate: number;
  soilConfig: SoilConfig;
  fullName?: string;
  updatedAt?: string;
}

export interface PersistedVoiceState {
  transcript: string;
  queryLanguage: 'hi' | 'en';
  solution: VoiceSolution;
  updatedAt: string;
}

function getScopedKey(prefix: string, userId?: string | null): string {
  return `${prefix}:${userId || 'guest'}`;
}

function stripOversizedPhoto(soil: SoilConfig): SoilConfig {
  if (!soil.photoUrl || soil.photoUrl.length <= 120_000) {
    return soil;
  }
  const { photoUrl: _omit, ...rest } = soil;
  return rest;
}

function safeReadJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function touchLocalProfileMeta(fullName?: string): string {
  const now = new Date().toISOString();
  safeWriteJson(PROFILE_META_STORAGE_KEY, { updatedAt: now, fullName });
  return now;
}

export function getLocalProfileMeta(): { updatedAt?: string; fullName?: string } | null {
  return safeReadJson<{ updatedAt?: string; fullName?: string }>(PROFILE_META_STORAGE_KEY);
}

/**
 * Loads user & farm profile from Supabase (when signed in and reachable).
 * Returns null if unauthenticated, unconfigured, or unreachable so caller keeps local state.
 */
export async function fetchRemoteUserFarmProfile(
  userId: string
): Promise<{ profile: Partial<PersistedUserFarmProfile> | null; reachable: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !userId) {
    return { profile: null, reachable: false };
  }

  try {
    const [userRes, farmRes] = await Promise.all([
      client.from('user_profiles').select('*').eq('id', userId).maybeSingle(),
      client
        .from('farm_profiles')
        .select('*')
        .eq('user_id', userId)
        .eq('is_primary', true)
        .maybeSingle(),
    ]);

    if (userRes.error && farmRes.error) {
      return { profile: null, reachable: false, error: userRes.error.message };
    }

    const userRow = userRes.data;
    const farmRow = farmRes.data;

    if (!userRow && !farmRow) {
      return { profile: null, reachable: true };
    }

    const combined: Partial<PersistedUserFarmProfile> = {
      updatedAt: farmRow?.updated_at || userRow?.updated_at,
    };

    if (userRow) {
      if (userRow.preferred_language === 'hi' || userRow.preferred_language === 'en') {
        combined.language = userRow.preferred_language;
      }
      if (userRow.network_mode === 'normal' || userRow.network_mode === 'degraded') {
        combined.networkMode = userRow.network_mode;
      }
      if (typeof userRow.speech_rate === 'number') {
        combined.speechRate = userRow.speech_rate;
      }
      if (userRow.location && typeof userRow.location.lat === 'number') {
        combined.location = userRow.location as LocationInfo;
      }
      if (userRow.full_name) {
        combined.fullName = userRow.full_name;
      }
    }

    if (farmRow?.soil_config && typeof farmRow.soil_config === 'object') {
      combined.soilConfig = farmRow.soil_config as SoilConfig;
    }
    if (!combined.location && farmRow?.location && typeof farmRow.location.lat === 'number') {
      combined.location = farmRow.location as LocationInfo;
    }

    return { profile: combined, reachable: true };
  } catch (err: any) {
    return { profile: null, reachable: false, error: err?.message || 'Supabase unreachable' };
  }
}

/**
 * Upserts user preferences and primary farm profile to Supabase.
 */
export async function syncRemoteUserFarmProfile(
  userId: string,
  email: string | undefined,
  data: PersistedUserFarmProfile
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !userId) {
    return { ok: false, error: 'Supabase not configured' };
  }

  try {
    const cleanSoil = stripOversizedPhoto(data.soilConfig);
    const nowIso = new Date().toISOString();

    const userUpsert = client.from('user_profiles').upsert(
      {
        id: userId,
        email: email || null,
        full_name: data.fullName || null,
        preferred_language: data.language,
        network_mode: data.networkMode,
        speech_rate: data.speechRate,
        location: data.location,
        updated_at: nowIso,
      },
      { onConflict: 'id' }
    );

    const existingPrimary = await client
      .from('farm_profiles')
      .select('id')
      .eq('user_id', userId)
      .eq('is_primary', true)
      .maybeSingle();

    const farmPayload = {
      user_id: userId,
      farm_name: `${data.location.district || data.location.name} Farm`,
      soil_config: cleanSoil,
      location: data.location,
      is_primary: true,
      updated_at: nowIso,
    };

    const farmOp = existingPrimary.data?.id
      ? client.from('farm_profiles').update(farmPayload).eq('id', existingPrimary.data.id)
      : client.from('farm_profiles').insert(farmPayload);

    const [userErrRes, farmErrRes] = await Promise.all([userUpsert, farmOp]);
    const err = userErrRes.error || farmErrRes.error;
    if (err) {
      return { ok: false, error: err.message };
    }

    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Sync failed' };
  }
}

/* -------------------------------------------------------------------------- */
/* Multi-Plot Persistence ("My Plots")                                        */
/* -------------------------------------------------------------------------- */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generatePlotId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function loadLocalFarmPlots(userId?: string | null): {
  plots: FarmPlot[];
  activePlotId: string | null;
} {
  const scoped = safeReadJson<{ plots: FarmPlot[]; activePlotId?: string | null }>(
    getScopedKey(FARM_PLOTS_STORAGE_PREFIX, userId)
  );
  if (scoped && Array.isArray(scoped.plots) && scoped.plots.length > 0) {
    return { plots: scoped.plots, activePlotId: scoped.activePlotId || null };
  }
  if (userId) {
    const guest = safeReadJson<{ plots: FarmPlot[]; activePlotId?: string | null }>(
      getScopedKey(FARM_PLOTS_STORAGE_PREFIX, null)
    );
    if (guest && Array.isArray(guest.plots) && guest.plots.length > 0) {
      return { plots: guest.plots, activePlotId: guest.activePlotId || null };
    }
  }
  return { plots: [], activePlotId: null };
}

export function saveLocalFarmPlots(
  plots: FarmPlot[],
  activePlotId: string | null,
  userId?: string | null
): void {
  const key = getScopedKey(FARM_PLOTS_STORAGE_PREFIX, userId);
  const ok = safeWriteJson(key, { plots, activePlotId });
  if (!ok) {
    const stripped = plots.map((p) => ({
      ...p,
      soilConfig: stripOversizedPhoto(p.soilConfig),
    }));
    safeWriteJson(key, { plots: stripped, activePlotId });
  }
}

export async function fetchRemoteFarmPlots(userId: string): Promise<FarmPlot[] | null> {
  const client = getSupabaseClient();
  if (!client || !userId) return null;

  try {
    const { data, error } = await client
      .from('farm_profiles')
      .select('*')
      .eq('user_id', userId)
      .order('is_primary', { ascending: false })
      .order('updated_at', { ascending: false });

    if (error || !data) return null;

    return data
      .filter((row: any) => row.soil_config && typeof row.soil_config === 'object')
      .map((row: any) => ({
        id: row.id,
        name: row.farm_name || 'Plot',
        isPrimary: Boolean(row.is_primary),
        soilConfig: row.soil_config as SoilConfig,
        location: (row.location && typeof row.location.lat === 'number'
          ? row.location
          : {
              name: 'Indore, Madhya Pradesh',
              nameHi: 'इंदौर, मध्य प्रदेश',
              district: 'Indore',
              state: 'Madhya Pradesh',
              lat: 22.7196,
              lng: 75.8577,
              elevation: 553,
            }) as LocationInfo,
        updatedAt: row.updated_at || new Date().toISOString(),
      }));
  } catch {
    return null;
  }
}

export async function syncRemoteFarmPlots(
  userId: string,
  plots: FarmPlot[]
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !userId || plots.length === 0) {
    return { ok: false, error: 'Missing Supabase client or plots' };
  }

  try {
    const normalized = plots.map((p, idx) => ({
      ...p,
      id: UUID_RE.test(p.id) ? p.id : generatePlotId(),
      isPrimary: plots.some((x) => x.isPrimary) ? p.isPrimary : idx === 0,
    }));

    // Remember the previous primary plot so we can restore it if the upsert fails
    const { data: prevPrimary } = await client
      .from('farm_profiles')
      .select('id')
      .eq('user_id', userId)
      .eq('is_primary', true)
      .maybeSingle();

    // Clear existing primary flag first so changing primary never collides with partial unique index
    const { error: clearPrimaryErr } = await client
      .from('farm_profiles')
      .update({ is_primary: false })
      .eq('user_id', userId)
      .eq('is_primary', true);

    if (clearPrimaryErr) {
      return { ok: false, error: clearPrimaryErr.message };
    }

    const rows = normalized.map((p) => ({
      id: p.id,
      user_id: userId,
      farm_name: p.name,
      soil_config: stripOversizedPhoto(p.soilConfig),
      location: p.location,
      is_primary: p.isPrimary,
      updated_at: p.updatedAt || new Date().toISOString(),
    }));

    const { error: upsertErr } = await client
      .from('farm_profiles')
      .upsert(rows, { onConflict: 'id' });

    if (upsertErr) {
      if (prevPrimary?.id) {
        await client
          .from('farm_profiles')
          .update({ is_primary: true })
          .eq('id', prevPrimary.id)
          .eq('user_id', userId);
      }
      return { ok: false, error: upsertErr.message };
    }

    // Remove plots deleted locally
    const { data: existingRows } = await client
      .from('farm_profiles')
      .select('id')
      .eq('user_id', userId);

    if (Array.isArray(existingRows)) {
      const keepIds = new Set(normalized.map((p) => p.id));
      const toDelete = existingRows
        .map((r: any) => r.id as string)
        .filter((id) => !keepIds.has(id));
      if (toDelete.length > 0) {
        await client.from('farm_profiles').delete().in('id', toDelete);
      }
    }

    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Plot sync failed' };
  }
}

/* -------------------------------------------------------------------------- */
/* Copilot Chat History (ExplorerClimateAI)                                   */
/* -------------------------------------------------------------------------- */

export function loadLocalCopilotHistory(userId?: string | null): ChatMessage[] {
  const scoped = safeReadJson<ChatMessage[]>(getScopedKey(COPILOT_STORAGE_PREFIX, userId));
  if (Array.isArray(scoped) && scoped.length > 0) {
    return scoped;
  }
  if (userId) {
    const guest = safeReadJson<ChatMessage[]>(getScopedKey(COPILOT_STORAGE_PREFIX, null));
    if (Array.isArray(guest) && guest.length > 0) {
      return guest;
    }
  }
  return [];
}

export function saveLocalCopilotHistory(messages: ChatMessage[], userId?: string | null): void {
  const trimmed = messages.slice(-MAX_LOCAL_COPILOT_MESSAGES);
  safeWriteJson(getScopedKey(COPILOT_STORAGE_PREFIX, userId), trimmed);
}

export function clearLocalCopilotHistory(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getScopedKey(COPILOT_STORAGE_PREFIX, userId));
    if (userId) {
      localStorage.removeItem(getScopedKey(COPILOT_STORAGE_PREFIX, null));
    }
  } catch {
    // ignore storage errors
  }
}

export async function fetchRemoteCopilotHistory(userId: string): Promise<ChatMessage[] | null> {
  const client = getSupabaseClient();
  if (!client || !userId) return null;

  try {
    const { data, error } = await client
      .from('chat_messages')
      .select('*')
      .eq('user_id', userId)
      .eq('channel', 'copilot')
      .order('created_at', { ascending: true })
      .limit(MAX_LOCAL_COPILOT_MESSAGES);

    if (error || !data) return null;

    return data.map((row: any): ChatMessage => {
      const meta = row.metadata || {};
      return {
        id: row.client_id || row.id,
        sender: row.sender === 'user' ? 'user' : 'assistant',
        timestamp:
          meta.timestamp ||
          new Date(row.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        text: row.content,
        textHi: row.content_hi || undefined,
        reply: meta.reply,
        detectedLanguage: meta.detectedLanguage,
        spokenResponse: meta.spokenResponse,
        consensusScore: meta.consensusScore,
        modelBadge: meta.modelBadge,
        sources: meta.sources,
        tableData: meta.tableData,
        verdictCallout: meta.verdictCallout,
      };
    });
  } catch {
    return null;
  }
}

export async function upsertRemoteCopilotMessages(
  userId: string,
  messages: ChatMessage[],
  sessionId = 'default'
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !userId || messages.length === 0) return false;

  try {
    const rows = messages.map((m) => ({
      user_id: userId,
      client_id: m.id,
      channel: 'copilot',
      session_id: sessionId,
      sender: m.sender,
      content: m.text,
      content_hi: m.textHi || null,
      metadata: {
        timestamp: m.timestamp,
        reply: m.reply,
        detectedLanguage: m.detectedLanguage,
        spokenResponse: m.spokenResponse,
        consensusScore: m.consensusScore,
        modelBadge: m.modelBadge,
        sources: m.sources,
        tableData: m.tableData,
        verdictCallout: m.verdictCallout,
      },
    }));

    const { error } = await client
      .from('chat_messages')
      .upsert(rows, { onConflict: 'user_id,channel,client_id' });

    return !error;
  } catch {
    return false;
  }
}

export async function clearRemoteCopilotHistory(userId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !userId) return false;

  try {
    const { error } = await client
      .from('chat_messages')
      .delete()
      .eq('user_id', userId)
      .eq('channel', 'copilot');
    return !error;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Voice Assistant History & Active Solution (KisanVoiceAssistant)            */
/* -------------------------------------------------------------------------- */

export function loadLocalVoiceState(userId?: string | null): PersistedVoiceState | null {
  const scoped = safeReadJson<PersistedVoiceState>(getScopedKey(VOICE_STATE_STORAGE_PREFIX, userId));
  if (scoped?.transcript && scoped?.solution) return scoped;
  if (userId) {
    const guest = safeReadJson<PersistedVoiceState>(getScopedKey(VOICE_STATE_STORAGE_PREFIX, null));
    if (guest?.transcript && guest?.solution) return guest;
  }
  return null;
}

export function saveLocalVoiceState(state: PersistedVoiceState, userId?: string | null): void {
  safeWriteJson(getScopedKey(VOICE_STATE_STORAGE_PREFIX, userId), state);
}

export function loadLocalVoiceHistory(userId?: string | null): VoiceHistoryEntry[] {
  const scoped = safeReadJson<VoiceHistoryEntry[]>(getScopedKey(VOICE_HISTORY_STORAGE_PREFIX, userId));
  if (Array.isArray(scoped) && scoped.length > 0) return scoped;
  if (userId) {
    const guest = safeReadJson<VoiceHistoryEntry[]>(getScopedKey(VOICE_HISTORY_STORAGE_PREFIX, null));
    if (Array.isArray(guest) && guest.length > 0) return guest;
  }
  return [];
}

export function saveLocalVoiceHistory(entries: VoiceHistoryEntry[], userId?: string | null): void {
  const trimmed = entries.slice(0, MAX_LOCAL_VOICE_ENTRIES);
  safeWriteJson(getScopedKey(VOICE_HISTORY_STORAGE_PREFIX, userId), trimmed);
}

export function clearLocalVoiceHistory(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getScopedKey(VOICE_HISTORY_STORAGE_PREFIX, userId));
    localStorage.removeItem(getScopedKey(VOICE_STATE_STORAGE_PREFIX, userId));
    if (userId) {
      localStorage.removeItem(getScopedKey(VOICE_HISTORY_STORAGE_PREFIX, null));
      localStorage.removeItem(getScopedKey(VOICE_STATE_STORAGE_PREFIX, null));
    }
  } catch {
    // ignore storage errors
  }
}

export async function fetchRemoteVoiceHistory(userId: string): Promise<VoiceHistoryEntry[] | null> {
  const client = getSupabaseClient();
  if (!client || !userId) return null;

  try {
    const { data, error } = await client
      .from('chat_messages')
      .select('*')
      .eq('user_id', userId)
      .eq('channel', 'voice')
      .order('created_at', { ascending: false })
      .limit(MAX_LOCAL_VOICE_ENTRIES);

    if (error || !data) return null;

    return data
      .filter((row: any) => row.metadata?.solution)
      .map((row: any): VoiceHistoryEntry => {
        const meta = row.metadata || {};
        return {
          id: row.client_id || row.id,
          query: row.content,
          queryLanguage: meta.queryLanguage === 'en' ? 'en' : 'hi',
          timestamp:
            meta.timestamp ||
            new Date(row.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          createdAt: row.created_at,
          locationName: meta.locationName || 'India',
          solution: meta.solution as VoiceSolution,
        };
      });
  } catch {
    return null;
  }
}

export async function upsertRemoteVoiceEntry(
  userId: string,
  entry: VoiceHistoryEntry
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !userId) return false;

  try {
    const { error } = await client.from('chat_messages').upsert(
      {
        user_id: userId,
        client_id: entry.id,
        channel: 'voice',
        session_id: 'voice-log',
        sender: 'user',
        content: entry.query,
        content_hi: entry.solution.descriptionHi,
        metadata: {
          queryLanguage: entry.queryLanguage,
          timestamp: entry.timestamp,
          locationName: entry.locationName,
          solution: entry.solution,
        },
        created_at: entry.createdAt,
      },
      { onConflict: 'user_id,channel,client_id' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function clearRemoteVoiceHistory(userId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !userId) return false;

  try {
    const { error } = await client
      .from('chat_messages')
      .delete()
      .eq('user_id', userId)
      .eq('channel', 'voice');
    return !error;
  } catch {
    return false;
  }
}
