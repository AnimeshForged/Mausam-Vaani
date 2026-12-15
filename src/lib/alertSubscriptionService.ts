import {
  AlertSubscription,
  AlertSubscriptionChannel,
  AlertTopic,
  GovernmentAlert,
  Language,
  LocationInfo,
} from '@/types';
import { getSupabaseClient } from '@/lib/supabaseClient';

const STORAGE_KEY_PREFIX = 'mausam_alert_subscription_v1';

export const DEFAULT_ALERT_TOPICS: AlertTopic[] = [
  'rain-storm',
  'spray-window',
  'cap-emergency',
];

function getStorageKey(userId?: string | null): string {
  return `${STORAGE_KEY_PREFIX}:${userId || 'guest'}`;
}

/**
 * Normalizes a 10-digit Indian mobile number or E.164 phone number to E.164.
 * Returns null if invalid.
 */
export function normalizeIndianPhone(raw: string): string | null {
  const cleaned = String(raw || '').trim().replace(/[\s\-()]/g, '');
  if (!cleaned) return null;
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function loadLocalAlertSubscription(userId?: string | null): AlertSubscription | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      localStorage.getItem(getStorageKey(userId)) ||
      (userId ? localStorage.getItem(getStorageKey(null)) : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AlertSubscription;
    if (!parsed || !parsed.phoneNumber) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalAlertSubscription(
  sub: AlertSubscription,
  userId?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(sub));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLocalAlertSubscription(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getStorageKey(userId));
  } catch {
    // Ignore
  }
}

export async function fetchRemoteAlertSubscription(
  userId: string
): Promise<AlertSubscription | null> {
  const client = getSupabaseClient();
  if (!client || !userId) return null;

  try {
    const { data, error } = await client
      .from('alert_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;

    return {
      id: data.id,
      phoneNumber: data.phone_number,
      channel: (data.channel as AlertSubscriptionChannel) || 'whatsapp',
      language: data.preferred_language === 'en' ? 'en' : 'hi',
      topics: Array.isArray(data.topics) ? (data.topics as AlertTopic[]) : DEFAULT_ALERT_TOPICS,
      dailyDigestTime:
        (data.daily_digest_time as AlertSubscription['dailyDigestTime']) || 'morning',
      active: Boolean(data.active),
      district: data.district || '',
      state: data.state || '',
      lat: Number(data.lat) || 0,
      lng: Number(data.lng) || 0,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  } catch {
    return null;
  }
}

export async function syncRemoteAlertSubscription(
  userId: string,
  sub: AlertSubscription
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client || !userId) {
    return { ok: false, error: 'Not signed in or Supabase unconfigured' };
  }

  try {
    const { error } = await client.from('alert_subscriptions').upsert(
      {
        user_id: userId,
        phone_number: sub.phoneNumber,
        channel: sub.channel,
        preferred_language: sub.language,
        topics: sub.topics,
        daily_digest_time: sub.dailyDigestTime,
        active: sub.active,
        district: sub.district,
        state: sub.state,
        lat: Number(sub.lat.toFixed(4)),
        lng: Number(sub.lng.toFixed(4)),
      },
      { onConflict: 'user_id,phone_number' }
    );

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Supabase sync error' };
  }
}

export async function deleteRemoteAlertSubscription(
  userId: string,
  phoneNumber: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !userId) return false;
  try {
    const { error } = await client
      .from('alert_subscriptions')
      .delete()
      .eq('user_id', userId)
      .eq('phone_number', phoneNumber);
    return !error;
  } catch {
    return false;
  }
}

export function buildWhatsAppAlertMessage(
  alert: GovernmentAlert,
  lang: Language,
  location: Partial<LocationInfo>
): string {
  const place = location.district || location.name || 'आपके क्षेत्र';
  const step1 = alert.farmerDirectives?.[0];

  if (lang === 'hi') {
    const action = step1 ? `\n*किसान कदम:* ${step1.titleHi} — ${step1.descriptionHi}` : '';
    return `🚨 *मौसम वाणी अलर्ट (${place})*\n*${alert.titleHi}*\nवैधता: ${alert.validTo}\n\n${alert.hindiSummary}${action}\n\n_निःशुल्क किसान मौसम सेवा_`;
  }

  const action = step1 ? `\n*Farmer Action:* ${step1.titleEn} — ${step1.descriptionEn}` : '';
  return `🚨 *Mausam Vaani Alert (${location.district || location.name || 'Your Region'})*\n*${alert.titleEn}*\nValid: ${alert.validTo}\n\n${alert.englishSummary}${action}\n\n_Mausam Vaani Farmer Advisory_`;
}

export function buildWhatsAppShareUrl(message: string, phoneNumber?: string | null): string {
  const encoded = encodeURIComponent(message);
  if (phoneNumber) {
    const digits = phoneNumber.replace(/\D/g, '');
    if (digits) {
      return `https://wa.me/${digits}?text=${encoded}`;
    }
  }
  return `https://api.whatsapp.com/send?text=${encoded}`;
}
