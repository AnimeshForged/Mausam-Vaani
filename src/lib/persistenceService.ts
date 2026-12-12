import {
  ChatMessage,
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

    const farmUpsert = client.from('farm_profiles').upsert(
      {
        user_id: userId,
        farm_name: `${data.location.district || data.location.name} Farm`,
        soil_config: cleanSoil,
        location: data.location,
        is_primary: true,
        updated_at: nowIso,
      },
      { onConflict: 'user_id,is_primary' }
    );

    const [userErrRes, farmErrRes] = await Promise.all([userUpsert, farmUpsert]);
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
