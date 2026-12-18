import { NextRequest, NextResponse } from 'next/server';
import {
  AlertSubscription,
  AlertSubscriptionChannel,
  AlertTopic,
  Language,
  LocationInfo,
} from '@/types';
import {
  DEFAULT_ALERT_TOPICS,
  normalizeIndianPhone,
} from '@/lib/alertSubscriptionService';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

const VALID_CHANNELS: AlertSubscriptionChannel[] = ['whatsapp', 'sms', 'ivr'];
const VALID_TOPICS: AlertTopic[] = [
  'rain-storm',
  'spray-window',
  'heat-frost',
  'cap-emergency',
];
const VALID_DIGESTS = ['morning', 'evening', 'instant-only'] as const;

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'alerts-subscribe', { limit: 20 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec, { ok: false });

  let body: {
    phoneNumber?: string;
    channel?: AlertSubscriptionChannel;
    language?: Language;
    topics?: AlertTopic[];
    dailyDigestTime?: 'morning' | 'evening' | 'instant-only';
    active?: boolean;
    location?: Partial<LocationInfo>;
  } = {};

  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON request body' },
      { status: 400 }
    );
  }

  const normalizedPhone = normalizeIndianPhone(body.phoneNumber || '');
  if (!normalizedPhone) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Enter a valid 10-digit Indian mobile number (e.g. 9876543210) or E.164 number (+91...).',
      },
      { status: 400 }
    );
  }

  const channel: AlertSubscriptionChannel = VALID_CHANNELS.includes(
    body.channel as AlertSubscriptionChannel
  )
    ? (body.channel as AlertSubscriptionChannel)
    : 'whatsapp';

  const language: Language = body.language === 'en' ? 'en' : 'hi';

  const topics = Array.isArray(body.topics)
    ? body.topics.filter((t): t is AlertTopic => VALID_TOPICS.includes(t))
    : DEFAULT_ALERT_TOPICS;

  if (topics.length === 0) {
    return NextResponse.json(
      { ok: false, error: 'Select at least one alert topic.' },
      { status: 400 }
    );
  }

  const dailyDigestTime = VALID_DIGESTS.includes(
    body.dailyDigestTime as (typeof VALID_DIGESTS)[number]
  )
    ? (body.dailyDigestTime as (typeof VALID_DIGESTS)[number])
    : 'morning';

  const now = new Date().toISOString();
  const subscription: AlertSubscription = {
    id: `sub-${normalizedPhone.replace(/\D/g, '')}`,
    phoneNumber: normalizedPhone,
    channel,
    language,
    topics,
    dailyDigestTime,
    active: body.active !== false,
    district: body.location?.district || body.location?.name || '',
    state: body.location?.state || '',
    lat: Number(body.location?.lat) || 0,
    lng: Number(body.location?.lng) || 0,
    createdAt: now,
    updatedAt: now,
  };

  return NextResponse.json({
    ok: true,
    subscription,
    message:
      language === 'hi'
        ? `${channel.toUpperCase()} अलर्ट सदस्यता सक्रिय हो गई है (${normalizedPhone})।`
        : `${channel.toUpperCase()} alert subscription saved for ${normalizedPhone}.`,
  });
}
