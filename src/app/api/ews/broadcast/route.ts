import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { EwsGatewayCapabilities, GovernmentAlert, LocationInfo } from '@/types';
import { buildCap12Xml, escapeXml } from '@/lib/capBuilder';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

const GATEWAY_TIMEOUT_MS = 10_000;

function encodeHttpHeaderValue(value: string): string {
  const clean = String(value || '').replace(/[\r\n]+/g, ' ').trim();
  if (!clean) return 'Mausam Vaani Alert';
  if (/^[\x20-\x7E]+$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

type BroadcastChannel = 'cell-broadcast' | 'sms' | 'ivr' | 'whatsapp';

function getGatewayCapabilities(): EwsGatewayCapabilities {
  const hasMetaWhatsApp = Boolean(
    process.env.WHATSAPP_CLOUD_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );
  const hasTwilioWhatsApp = Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_WHATSAPP_FROM
  );
  const hasWhatsAppWebhook = Boolean(process.env.EWS_WHATSAPP_WEBHOOK_URL);

  const whatsappProvider = hasMetaWhatsApp
    ? 'Meta WhatsApp Cloud API'
    : hasTwilioWhatsApp
    ? 'Twilio WhatsApp Business'
    : hasWhatsAppWebhook
    ? 'Configured WhatsApp Webhook'
    : null;

  const hasTwilio = Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_FROM_NUMBER
  );
  const hasMsg91 = Boolean(process.env.MSG91_AUTH_KEY);
  const hasFast2Sms = Boolean(process.env.FAST2SMS_API_KEY);
  const hasSmsWebhook = Boolean(process.env.EWS_SMS_WEBHOOK_URL);

  const hasExotel = Boolean(
    process.env.EXOTEL_SID &&
      process.env.EXOTEL_API_KEY &&
      process.env.EXOTEL_API_TOKEN &&
      process.env.EXOTEL_CALLER_ID &&
      process.env.EXOTEL_APP_URL
  );
  const hasIvrWebhook = Boolean(process.env.EWS_IVR_WEBHOOK_URL);

  const hasCapGateway = Boolean(process.env.EWS_CAP_GATEWAY_URL);
  const hasNtfy = Boolean(process.env.EWS_NTFY_TOPIC_URL);

  const smsProvider = hasMsg91
    ? 'MSG91 DLT SMS'
    : hasTwilio
    ? 'Twilio Programmable SMS'
    : hasFast2Sms
    ? 'Fast2SMS India'
    : hasSmsWebhook
    ? 'Configured SMS Webhook'
    : null;

  const ivrProvider = hasTwilio
    ? 'Twilio Programmable Voice (TwiML)'
    : hasExotel
    ? 'Exotel Voice IVR'
    : hasIvrWebhook
    ? 'Configured IVR Webhook'
    : null;

  const cellProvider = hasCapGateway
    ? 'SEOC / CAP 1.2 HTTP Gateway'
    : hasNtfy
    ? 'ntfy Push Relay'
    : null;

  return {
    whatsapp: {
      configured: Boolean(whatsappProvider),
      provider: whatsappProvider,
      envVarsRequired: [
        'WHATSAPP_CLOUD_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID (or TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_WHATSAPP_FROM or EWS_WHATSAPP_WEBHOOK_URL)',
      ],
    },
    sms: {
      configured: Boolean(smsProvider),
      provider: smsProvider,
      envVarsRequired: [
        'MSG91_AUTH_KEY (or TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER or FAST2SMS_API_KEY or EWS_SMS_WEBHOOK_URL)',
      ],
    },
    ivr: {
      configured: Boolean(ivrProvider),
      provider: ivrProvider,
      envVarsRequired: [
        'TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER (or EXOTEL_SID + EXOTEL_API_KEY + EXOTEL_API_TOKEN + EXOTEL_CALLER_ID + EXOTEL_APP_URL or EWS_IVR_WEBHOOK_URL)',
      ],
    },
    cellBroadcast: {
      configured: Boolean(cellProvider),
      provider: cellProvider,
      envVarsRequired: ['EWS_CAP_GATEWAY_URL (or EWS_NTFY_TOPIC_URL)'],
    },
  };
}

function normalizePhoneNumbers(raw: unknown): { valid: string[]; invalid: string[] } {
  const list = Array.isArray(raw)
    ? raw.map(String)
    : typeof raw === 'string'
    ? raw.split(/[\s,;]+/)
    : [];

  const valid: string[] = [];
  const invalid: string[] = [];

  for (const entry of list) {
    const cleaned = entry.trim().replace(/[\s\-()]/g, '');
    if (!cleaned) continue;
    if (/^[6-9]\d{9}$/.test(cleaned)) {
      valid.push(`+91${cleaned}`);
    } else if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
      valid.push(cleaned);
    } else {
      invalid.push(entry.trim());
    }
  }

  return { valid: Array.from(new Set(valid)).slice(0, 10), invalid };
}

function isPrivateOrReservedIpv4(host: string): boolean {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedHost(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '::' ||
    normalized === 'metadata.google.internal' ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.localhost')
  ) {
    return true;
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:')) {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    const mappedIpv4 = normalized.slice('::ffff:'.length);
    if (isPrivateOrReservedIpv4(mappedIpv4)) return true;
  }
  return isPrivateOrReservedIpv4(normalized);
}

function validateSafeWebhookUrl(rawUrl?: string): { ok: true; url: URL } | { ok: false; error: string } {
  if (!rawUrl || !rawUrl.trim()) {
    return { ok: false, error: 'Empty URL' };
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'Webhook URL must not embed credentials' };
    }
    const host = parsed.hostname.toLowerCase();
    const isLocalDev =
      process.env.NODE_ENV !== 'production' &&
      (host === 'localhost' || host === '127.0.0.1');

    if (!isLocalDev && isBlockedHost(host)) {
      return { ok: false, error: 'Blocked private, loopback, or metadata webhook host' };
    }
    if (parsed.protocol !== 'https:' && !isLocalDev) {
      return { ok: false, error: 'Custom webhook URL must use HTTPS' };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, error: 'Invalid webhook URL syntax' };
  }
}

function verifyEwsAdminAuth(req: NextRequest): boolean {
  const configuredKey = process.env.EWS_ADMIN_KEY;
  if (!configuredKey) return true;

  const headerKey = req.headers.get('x-ews-admin-key')?.trim();
  const authHeader = req.headers.get('authorization')?.trim();
  const bearerKey = authHeader?.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : undefined;
  const candidate = headerKey || bearerKey;
  if (!candidate) return false;

  const a = Buffer.from(candidate);
  const b = Buffer.from(configuredKey);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function buildSmsText(alert: GovernmentAlert, lang: 'hi' | 'en'): string {
  if (lang === 'hi') {
    return `[चेतावनी: ${alert.source}] ${alert.titleHi}। ${alert.hindiSummary} -मौसम-वाणी`;
  }
  return `[ALERT: ${alert.source}] ${alert.titleEn}. ${alert.englishSummary} -MausamVaani`;
}

function buildWhatsAppText(
  alert: GovernmentAlert,
  lang: 'hi' | 'en',
  location?: Partial<LocationInfo>,
  tehsils: string[] = []
): string {
  const area =
    tehsils.length > 0
      ? tehsils.join(', ')
      : location?.district || location?.name || 'India';
  const topDirective = alert.farmerDirectives?.[0];

  if (lang === 'hi') {
    const actionLine = topDirective
      ? `\n*तुरंत कदम:* ${topDirective.titleHi} — ${topDirective.descriptionHi}`
      : '';
    return `🚨 *मौसम वाणी अलर्ट (${alert.severityLabelHi})*\n*विषय:* ${alert.titleHi}\n*क्षेत्र:* ${area}\n*वैधता:* ${alert.validTo}\n\n${alert.hindiSummary}${actionLine}\n\n_स्रोत: ${alert.source} | निःशुल्क किसान मौसम सेवा_`;
  }

  const actionLine = topDirective
    ? `\n*Immediate Action:* ${topDirective.titleEn} — ${topDirective.descriptionEn}`
    : '';
  return `🚨 *Mausam Vaani Alert (${alert.severityLabelEn})*\n*Event:* ${alert.titleEn}\n*Region:* ${area}\n*Valid:* ${alert.validTo}\n\n${alert.englishSummary}${actionLine}\n\n_Source: ${alert.source} | Mausam Vaani_`;
}

function buildWhatsAppDeepLink(message: string, firstRecipient?: string): string {
  const encoded = encodeURIComponent(message);
  if (firstRecipient) {
    const digits = firstRecipient.replace(/\D/g, '');
    if (digits) {
      return `https://wa.me/${digits}?text=${encoded}`;
    }
  }
  return `https://api.whatsapp.com/send?text=${encoded}`;
}

function buildIvrText(alert: GovernmentAlert, lang: 'hi' | 'en'): string {
  return lang === 'hi' ? alert.audioScriptHi : alert.audioScriptEn;
}

export async function GET() {
  return NextResponse.json({
    capabilities: getGatewayCapabilities(),
    timestamp: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'ews-broadcast', { limit: 10 });
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec, { dispatched: false, mode: 'error' });
  }
  if (!verifyEwsAdminAuth(req)) {
    return NextResponse.json(
      { dispatched: false, mode: 'error', error: 'Unauthorized EWS dispatch request' },
      { status: 401 }
    );
  }
  const startedAt = Date.now();
  let body: {
    alert?: GovernmentAlert;
    channel?: BroadcastChannel;
    lang?: 'hi' | 'en';
    recipients?: string[] | string;
    tehsils?: string[];
    location?: Partial<LocationInfo>;
    customWebhookUrl?: string;
  } = {};

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ dispatched: false, mode: 'error', error: 'Invalid JSON request body' }, { status: 400 });
  }

  const alert = body.alert;
  const channel: BroadcastChannel = body.channel || 'cell-broadcast';
  const lang: 'hi' | 'en' = body.lang === 'en' ? 'en' : 'hi';
  const tehsils = Array.isArray(body.tehsils) && body.tehsils.length > 0 ? body.tehsils : alert?.affectedTehsils || [];

  if (!alert || !alert.titleEn) {
    return NextResponse.json({ dispatched: false, mode: 'error', error: 'Alert payload is required' }, { status: 400 });
  }

  const capXml = buildCap12Xml(alert, body.location, tehsils);
  const smsText = buildSmsText(alert, lang);
  const whatsappText = buildWhatsAppText(alert, lang, body.location, tehsils);
  const ivrText = buildIvrText(alert, lang);
  const capabilities = getGatewayCapabilities();

  let customUrl: string | undefined;
  if (body.customWebhookUrl && body.customWebhookUrl.trim()) {
    const checked = validateSafeWebhookUrl(body.customWebhookUrl);
    if (!checked.ok) {
      return NextResponse.json({ dispatched: false, mode: 'error', error: checked.error }, { status: 400 });
    }
    customUrl = checked.url.toString();
  }

  // 0. WHATSAPP BUSINESS / CLOUD API CHANNEL
  if (channel === 'whatsapp') {
    const { valid: recipients, invalid } = normalizePhoneNumbers(body.recipients);
    if (invalid.length > 0) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          error: `Invalid phone number(s): ${invalid.join(', ')}. Use 10-digit Indian mobile numbers or E.164 format (+91...).`,
        },
        { status: 400 }
      );
    }

    const whatsappDeepLink = buildWhatsAppDeepLink(whatsappText, recipients[0]);
    const canDispatch = Boolean(capabilities.whatsapp.configured || customUrl);

    if (!canDispatch) {
      return NextResponse.json({
        dispatched: false,
        mode: 'unconfigured',
        channel,
        provider: null,
        missingEnvVars: capabilities.whatsapp.envVarsRequired,
        payloadPreview: whatsappText,
        whatsappDeepLink,
        capXml,
        recipients,
        latencyMs: Date.now() - startedAt,
        message:
          'No live WhatsApp Business gateway is configured on the server. Use the generated 1-tap WhatsApp link or configure Meta Cloud API / Twilio WhatsApp.',
      });
    }

    if (recipients.length === 0) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          error: 'At least one valid recipient mobile number is required to send a WhatsApp alert.',
        },
        { status: 400 }
      );
    }

    try {
      // Meta WhatsApp Cloud API
      if (
        process.env.WHATSAPP_CLOUD_ACCESS_TOKEN &&
        process.env.WHATSAPP_PHONE_NUMBER_ID &&
        !customUrl
      ) {
        const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
        const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN;
        const results = await Promise.all(
          recipients.map(async (to) => {
            const res = await fetchWithTimeout(
              `https://graph.facebook.com/v20.0/${phoneId}/messages`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  messaging_product: 'whatsapp',
                  to: to.replace(/^\+/, ''),
                  type: 'text',
                  text: { preview_url: false, body: whatsappText },
                }),
              },
              GATEWAY_TIMEOUT_MS
            );
            const json = await res.json().catch(() => ({}));
            return {
              ok: res.ok,
              status: res.status,
              id: json?.messages?.[0]?.id,
              error: json?.error?.message,
            };
          })
        );
        const failed = results.find((r) => !r.ok);
        if (failed) {
          return NextResponse.json(
            {
              dispatched: false,
              mode: 'error',
              channel,
              provider: 'Meta WhatsApp Cloud API',
              httpStatus: failed.status,
              whatsappDeepLink,
              error: failed.error || `Meta WhatsApp API returned HTTP ${failed.status}`,
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          dispatched: true,
          mode: 'live',
          channel,
          provider: 'Meta WhatsApp Cloud API',
          httpStatus: 200,
          externalId: results.map((r) => r.id).filter(Boolean).join(', ') || 'wa-cloud-accepted',
          recipientsCount: recipients.length,
          payloadPreview: whatsappText,
          whatsappDeepLink,
          capXml,
          latencyMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
        });
      }

      // Twilio WhatsApp Business
      if (
        process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_WHATSAPP_FROM &&
        !customUrl
      ) {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
        const fromRaw = process.env.TWILIO_WHATSAPP_FROM.startsWith('whatsapp:')
          ? process.env.TWILIO_WHATSAPP_FROM
          : `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`;
        const results = await Promise.all(
          recipients.map(async (to) => {
            const form = new URLSearchParams({
              To: `whatsapp:${to}`,
              From: fromRaw,
              Body: whatsappText,
            });
            const res = await fetchWithTimeout(
              `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Basic ${auth}`,
                  'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: form.toString(),
              },
              GATEWAY_TIMEOUT_MS
            );
            const json = await res.json().catch(() => ({}));
            return { ok: res.ok, status: res.status, sid: json?.sid, error: json?.message };
          })
        );
        const failed = results.find((r) => !r.ok);
        if (failed) {
          return NextResponse.json(
            {
              dispatched: false,
              mode: 'error',
              channel,
              provider: 'Twilio WhatsApp Business',
              httpStatus: failed.status,
              whatsappDeepLink,
              error: failed.error || `Twilio WhatsApp returned HTTP ${failed.status}`,
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          dispatched: true,
          mode: 'live',
          channel,
          provider: 'Twilio WhatsApp Business',
          httpStatus: 201,
          externalId: results.map((r) => r.sid).filter(Boolean).join(', '),
          recipientsCount: recipients.length,
          payloadPreview: whatsappText,
          whatsappDeepLink,
          capXml,
          latencyMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
        });
      }

      // Custom or Env WhatsApp Webhook
      const targetUrl = customUrl || process.env.EWS_WHATSAPP_WEBHOOK_URL!;
      const webhookHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.EWS_WEBHOOK_TOKEN && !customUrl) {
        webhookHeaders.Authorization = `Bearer ${process.env.EWS_WEBHOOK_TOKEN}`;
      }
      const res = await fetchWithTimeout(
        targetUrl,
        {
          method: 'POST',
          headers: webhookHeaders,
          redirect: customUrl ? 'error' : 'follow',
          body: JSON.stringify({
            channel: 'whatsapp',
            alertId: alert.id,
            severity: alert.severity,
            language: lang,
            recipients,
            tehsils,
            message: whatsappText,
            sentAt: new Date().toISOString(),
          }),
        },
        GATEWAY_TIMEOUT_MS
      );
      if (!res.ok) {
        return NextResponse.json(
          {
            dispatched: false,
            mode: 'error',
            channel,
            provider: customUrl ? 'Custom WhatsApp Webhook' : 'Configured WhatsApp Webhook',
            httpStatus: res.status,
            whatsappDeepLink,
            error: `WhatsApp webhook returned HTTP ${res.status}`,
          },
          { status: 502 }
        );
      }
      return NextResponse.json({
        dispatched: true,
        mode: 'live',
        channel,
        provider: customUrl ? 'Custom WhatsApp Webhook' : 'Configured WhatsApp Webhook',
        httpStatus: res.status,
        externalId: `wa-webhook-${Date.now()}`,
        recipientsCount: recipients.length,
        payloadPreview: whatsappText,
        whatsappDeepLink,
        capXml,
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          whatsappDeepLink,
          error: err?.message || 'WhatsApp gateway request failed',
        },
        { status: 502 }
      );
    }
  }

  // 1. SMS CHANNEL
  if (channel === 'sms') {
    const { valid: recipients, invalid } = normalizePhoneNumbers(body.recipients);
    if (invalid.length > 0) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          error: `Invalid phone number(s): ${invalid.join(', ')}. Use 10-digit Indian mobile numbers or E.164 format (+91...).`,
        },
        { status: 400 }
      );
    }

    const canDispatch = Boolean(capabilities.sms.configured || customUrl);
    if (!canDispatch) {
      return NextResponse.json({
        dispatched: false,
        mode: 'unconfigured',
        channel,
        provider: null,
        missingEnvVars: capabilities.sms.envVarsRequired,
        payloadPreview: smsText,
        capXml,
        recipients,
        latencyMs: Date.now() - startedAt,
        message:
          'No live SMS gateway credentials are configured on the server. Payload generated for dry-run inspection only.',
      });
    }

    if (recipients.length === 0) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          error: 'At least one valid recipient mobile number is required to send an SMS.',
        },
        { status: 400 }
      );
    }

    try {
      // MSG91 Flow / SMS
      if (process.env.MSG91_AUTH_KEY && !customUrl) {
        const res = await fetchWithTimeout(
          'https://control.msg91.com/api/v5/flow/',
          {
            method: 'POST',
            headers: {
              authkey: process.env.MSG91_AUTH_KEY,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              template_id: process.env.MSG91_TEMPLATE_ID || undefined,
              sender: process.env.MSG91_SENDER_ID || 'MAUSAM',
              short_url: '0',
              mobiles: recipients.map((n) => n.replace(/^\+/, '')).join(','),
              message: smsText,
            }),
          },
          GATEWAY_TIMEOUT_MS
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return NextResponse.json(
            {
              dispatched: false,
              mode: 'error',
              channel,
              provider: 'MSG91 DLT SMS',
              httpStatus: res.status,
              error: data?.message || `MSG91 returned HTTP ${res.status}`,
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          dispatched: true,
          mode: 'live',
          channel,
          provider: 'MSG91 DLT SMS',
          httpStatus: res.status,
          externalId: data?.request_id || data?.type || 'msg91-accepted',
          recipientsCount: recipients.length,
          payloadPreview: smsText,
          capXml,
          latencyMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
        });
      }

      // Twilio Programmable SMS
      if (
        process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_FROM_NUMBER &&
        !customUrl
      ) {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
        const results = await Promise.all(
          recipients.map(async (to) => {
            const form = new URLSearchParams({
              To: to,
              From: process.env.TWILIO_FROM_NUMBER!,
              Body: smsText,
            });
            const res = await fetchWithTimeout(
              `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Basic ${auth}`,
                  'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: form.toString(),
              },
              GATEWAY_TIMEOUT_MS
            );
            const json = await res.json().catch(() => ({}));
            return { ok: res.ok, status: res.status, sid: json?.sid, error: json?.message };
          })
        );
        const failed = results.find((r) => !r.ok);
        if (failed) {
          return NextResponse.json(
            {
              dispatched: false,
              mode: 'error',
              channel,
              provider: 'Twilio Programmable SMS',
              httpStatus: failed.status,
              error: failed.error || `Twilio returned HTTP ${failed.status}`,
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          dispatched: true,
          mode: 'live',
          channel,
          provider: 'Twilio Programmable SMS',
          httpStatus: 201,
          externalId: results.map((r) => r.sid).filter(Boolean).join(', '),
          recipientsCount: recipients.length,
          payloadPreview: smsText,
          capXml,
          latencyMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
        });
      }

      // Fast2SMS India
      if (process.env.FAST2SMS_API_KEY && !customUrl) {
        const res = await fetchWithTimeout(
          'https://www.fast2sms.com/dev/bulkV2',
          {
            method: 'POST',
            headers: {
              authorization: process.env.FAST2SMS_API_KEY,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              route: 'q',
              message: smsText,
              language: lang === 'hi' ? 'unicode' : 'english',
              numbers: recipients.map((n) => n.replace(/^\+91/, '')).join(','),
            }),
          },
          GATEWAY_TIMEOUT_MS
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.return === false) {
          return NextResponse.json(
            {
              dispatched: false,
              mode: 'error',
              channel,
              provider: 'Fast2SMS India',
              httpStatus: res.status,
              error: data?.message || `Fast2SMS returned HTTP ${res.status}`,
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          dispatched: true,
          mode: 'live',
          channel,
          provider: 'Fast2SMS India',
          httpStatus: res.status,
          externalId: data?.request_id || 'fast2sms-accepted',
          recipientsCount: recipients.length,
          payloadPreview: smsText,
          capXml,
          latencyMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
        });
      }

      // SMS Webhook (env or custom)
      const targetUrl = customUrl || process.env.EWS_SMS_WEBHOOK_URL!;
      const webhookHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.EWS_WEBHOOK_TOKEN && !customUrl) {
        webhookHeaders.Authorization = `Bearer ${process.env.EWS_WEBHOOK_TOKEN}`;
      }
      const res = await fetchWithTimeout(
        targetUrl,
        {
          method: 'POST',
          headers: webhookHeaders,
          redirect: customUrl ? 'error' : 'follow',
          body: JSON.stringify({
            channel: 'sms',
            alertId: alert.id,
            severity: alert.severity,
            language: lang,
            recipients,
            tehsils,
            message: smsText,
            sentAt: new Date().toISOString(),
          }),
        },
        GATEWAY_TIMEOUT_MS
      );
      if (!res.ok) {
        return NextResponse.json(
          {
            dispatched: false,
            mode: 'error',
            channel,
            provider: customUrl ? 'Custom SMS Webhook' : 'Configured SMS Webhook',
            httpStatus: res.status,
            error: `SMS webhook returned HTTP ${res.status}`,
          },
          { status: 502 }
        );
      }
      return NextResponse.json({
        dispatched: true,
        mode: 'live',
        channel,
        provider: customUrl ? 'Custom SMS Webhook' : 'Configured SMS Webhook',
        httpStatus: res.status,
        externalId: `webhook-${Date.now()}`,
        recipientsCount: recipients.length,
        payloadPreview: smsText,
        capXml,
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          error: err?.message || 'SMS gateway request failed',
        },
        { status: 502 }
      );
    }
  }

  // 2. IVR / VOICE BLAST CHANNEL
  if (channel === 'ivr') {
    const { valid: recipients, invalid } = normalizePhoneNumbers(body.recipients);
    if (invalid.length > 0) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          error: `Invalid phone number(s): ${invalid.join(', ')}. Use 10-digit Indian mobile numbers or E.164 format (+91...).`,
        },
        { status: 400 }
      );
    }

    const voiceLang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    const twiml = `<Response><Say language="${voiceLang}">${escapeXml(ivrText)}</Say></Response>`;
    const canDispatch = Boolean(capabilities.ivr.configured || customUrl);

    if (!canDispatch) {
      return NextResponse.json({
        dispatched: false,
        mode: 'unconfigured',
        channel,
        provider: null,
        missingEnvVars: capabilities.ivr.envVarsRequired,
        payloadPreview: twiml,
        capXml,
        recipients,
        latencyMs: Date.now() - startedAt,
        message:
          'No live IVR / Voice gateway credentials are configured on the server. TwiML voice script generated for dry-run inspection only.',
      });
    }

    if (recipients.length === 0) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          error: 'At least one valid recipient phone number is required to place an IVR voice call.',
        },
        { status: 400 }
      );
    }

    try {
      if (
        process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_FROM_NUMBER &&
        !customUrl
      ) {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
        const results = await Promise.all(
          recipients.map(async (to) => {
            const form = new URLSearchParams({
              To: to,
              From: process.env.TWILIO_FROM_NUMBER!,
              Twiml: twiml,
            });
            const res = await fetchWithTimeout(
              `https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Basic ${auth}`,
                  'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: form.toString(),
              },
              GATEWAY_TIMEOUT_MS
            );
            const json = await res.json().catch(() => ({}));
            return { ok: res.ok, status: res.status, sid: json?.sid, error: json?.message };
          })
        );
        const failed = results.find((r) => !r.ok);
        if (failed) {
          return NextResponse.json(
            {
              dispatched: false,
              mode: 'error',
              channel,
              provider: 'Twilio Programmable Voice',
              httpStatus: failed.status,
              error: failed.error || `Twilio Voice returned HTTP ${failed.status}`,
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          dispatched: true,
          mode: 'live',
          channel,
          provider: 'Twilio Programmable Voice',
          httpStatus: 201,
          externalId: results.map((r) => r.sid).filter(Boolean).join(', '),
          recipientsCount: recipients.length,
          payloadPreview: twiml,
          capXml,
          latencyMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
        });
      }

      if (
        process.env.EXOTEL_SID &&
        process.env.EXOTEL_API_KEY &&
        process.env.EXOTEL_API_TOKEN &&
        process.env.EXOTEL_CALLER_ID &&
        process.env.EXOTEL_APP_URL &&
        !customUrl
      ) {
        const sid = process.env.EXOTEL_SID;
        const auth = Buffer.from(`${process.env.EXOTEL_API_KEY}:${process.env.EXOTEL_API_TOKEN}`).toString('base64');
        const results = await Promise.all(
          recipients.map(async (to) => {
            const form = new URLSearchParams({
              From: to,
              CallerId: process.env.EXOTEL_CALLER_ID!,
              Url: process.env.EXOTEL_APP_URL!,
              CallType: 'trans',
            });
            const res = await fetchWithTimeout(
              `https://api.exotel.com/v1/Accounts/${sid}/Calls/connect.json`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Basic ${auth}`,
                  'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: form.toString(),
              },
              GATEWAY_TIMEOUT_MS
            );
            const json = await res.json().catch(() => ({}));
            return { ok: res.ok, status: res.status, sid: json?.Call?.Sid, error: json?.RestException?.Message };
          })
        );
        const failed = results.find((r) => !r.ok);
        if (failed) {
          return NextResponse.json(
            {
              dispatched: false,
              mode: 'error',
              channel,
              provider: 'Exotel Voice IVR',
              httpStatus: failed.status,
              error: failed.error || `Exotel returned HTTP ${failed.status}`,
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          dispatched: true,
          mode: 'live',
          channel,
          provider: 'Exotel Voice IVR',
          httpStatus: 200,
          externalId: results.map((r) => r.sid).filter(Boolean).join(', '),
          recipientsCount: recipients.length,
          payloadPreview: twiml,
          capXml,
          latencyMs: Date.now() - startedAt,
          timestamp: new Date().toISOString(),
        });
      }

      const targetUrl = customUrl || process.env.EWS_IVR_WEBHOOK_URL!;
      const res = await fetchWithTimeout(
        targetUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          redirect: customUrl ? 'error' : 'follow',
          body: JSON.stringify({
            channel: 'ivr',
            alertId: alert.id,
            severity: alert.severity,
            language: voiceLang,
            recipients,
            tehsils,
            speechText: ivrText,
            twiml,
            sentAt: new Date().toISOString(),
          }),
        },
        GATEWAY_TIMEOUT_MS
      );
      if (!res.ok) {
        return NextResponse.json(
          {
            dispatched: false,
            mode: 'error',
            channel,
            provider: customUrl ? 'Custom IVR Webhook' : 'Configured IVR Webhook',
            httpStatus: res.status,
            error: `IVR webhook returned HTTP ${res.status}`,
          },
          { status: 502 }
        );
      }
      return NextResponse.json({
        dispatched: true,
        mode: 'live',
        channel,
        provider: customUrl ? 'Custom IVR Webhook' : 'Configured IVR Webhook',
        httpStatus: res.status,
        externalId: `ivr-webhook-${Date.now()}`,
        recipientsCount: recipients.length,
        payloadPreview: twiml,
        capXml,
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          error: err?.message || 'IVR gateway request failed',
        },
        { status: 502 }
      );
    }
  }

  // 3. CELL BROADCAST / CAP 1.2 GATEWAY CHANNEL
  const canDispatchCap = Boolean(capabilities.cellBroadcast.configured || customUrl);
  if (!canDispatchCap) {
    return NextResponse.json({
      dispatched: false,
      mode: 'unconfigured',
      channel: 'cell-broadcast',
      provider: null,
      missingEnvVars: capabilities.cellBroadcast.envVarsRequired,
      payloadPreview: capXml,
      capXml,
      latencyMs: Date.now() - startedAt,
      message:
        'Direct telecom BTS Cell Broadcast (3GPP TS 23.041) requires an authorized SEOC / CAP 1.2 HTTP gateway (EWS_CAP_GATEWAY_URL) or push relay (EWS_NTFY_TOPIC_URL). Valid CAP 1.2 XML generated for dry-run inspection/export.',
    });
  }

  try {
    if (process.env.EWS_NTFY_TOPIC_URL && !customUrl && !process.env.EWS_CAP_GATEWAY_URL) {
      const res = await fetchWithTimeout(
        process.env.EWS_NTFY_TOPIC_URL,
        {
          method: 'POST',
          headers: {
            Title: encodeHttpHeaderValue(lang === 'hi' ? alert.titleHi : alert.titleEn),
            Priority: alert.severity === 'red' ? 'urgent' : alert.severity === 'orange' ? 'high' : 'default',
            Tags: 'warning,rotating_light',
          },
          body: `${lang === 'hi' ? alert.hindiSummary : alert.englishSummary}\nTehsils: ${tehsils.join(', ')}`,
        },
        GATEWAY_TIMEOUT_MS
      );
      if (!res.ok) {
        return NextResponse.json(
          {
            dispatched: false,
            mode: 'error',
            channel,
            provider: 'ntfy Push Relay',
            httpStatus: res.status,
            error: `ntfy relay returned HTTP ${res.status}`,
          },
          { status: 502 }
        );
      }
      return NextResponse.json({
        dispatched: true,
        mode: 'live',
        channel,
        provider: 'ntfy Push Relay',
        httpStatus: res.status,
        externalId: `ntfy-${Date.now()}`,
        payloadPreview: capXml,
        capXml,
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      });
    }

    const targetUrl = customUrl || process.env.EWS_CAP_GATEWAY_URL!;
    const headers: Record<string, string> = {
      'Content-Type': 'application/cap+xml; charset=utf-8',
    };
    if (process.env.EWS_CAP_AUTH_TOKEN && !customUrl) {
      headers.Authorization = `Bearer ${process.env.EWS_CAP_AUTH_TOKEN}`;
    }

    const res = await fetchWithTimeout(
      targetUrl,
      {
        method: 'POST',
        headers,
        redirect: customUrl ? 'error' : 'follow',
        body: capXml,
      },
      GATEWAY_TIMEOUT_MS
    );
    if (!res.ok) {
      return NextResponse.json(
        {
          dispatched: false,
          mode: 'error',
          channel,
          provider: customUrl ? 'Custom CAP 1.2 Webhook' : 'SEOC / CAP 1.2 HTTP Gateway',
          httpStatus: res.status,
          error: `CAP gateway returned HTTP ${res.status}`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      dispatched: true,
      mode: 'live',
      channel,
      provider: customUrl ? 'Custom CAP 1.2 Webhook' : 'SEOC / CAP 1.2 HTTP Gateway',
      httpStatus: res.status,
      externalId: alert.capIdentifier || alert.id,
      payloadPreview: capXml,
      capXml,
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        dispatched: false,
        mode: 'error',
        channel,
        error: err?.message || 'CAP 1.2 gateway dispatch failed',
      },
      { status: 502 }
    );
  }
}
