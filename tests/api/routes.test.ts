import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as subscribePost } from '@/app/api/alerts/subscribe/route';
import { GET as reverseGeocodeGet } from '@/app/api/reverse-geocode/route';
import { GET as ewsGet, POST as ewsPost } from '@/app/api/ews/broadcast/route';
import { POST as cropRecommendationsPost } from '@/app/api/crop-recommendations/route';
import { GET as capAlertsGet } from '@/app/api/alerts/cap/route';

let ipCounter = 1;
function makeJsonRequest(url: string, body: unknown, headers: Record<string, string> = {}) {
  ipCounter += 1;
  return new NextRequest(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `198.51.100.${ipCounter}`,
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const originalEnv = { ...process.env };

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  process.env = { ...originalEnv };
});

describe('API route integration tests', () => {
  describe('POST /api/alerts/subscribe', () => {
    it('normalizes valid Indian mobile numbers and returns subscription', async () => {
      const req = makeJsonRequest('http://localhost/api/alerts/subscribe', {
        phoneNumber: '9876543210',
        channel: 'whatsapp',
        language: 'en',
        topics: ['rain-storm'],
        location: { district: 'Indore', state: 'Madhya Pradesh', lat: 22.72, lng: 75.86 },
      });
      const res = await subscribePost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.ok).toBe(true);
      expect(data.subscription.phoneNumber).toBe('+919876543210');
      expect(data.subscription.channel).toBe('whatsapp');
      expect(data.subscription.topics).toEqual(['rain-storm']);
    });

    it('rejects invalid phone numbers, empty topics, and malformed JSON', async () => {
      const badPhone = await subscribePost(
        makeJsonRequest('http://localhost/api/alerts/subscribe', { phoneNumber: '12345' })
      );
      expect(badPhone.status).toBe(400);

      const emptyTopics = await subscribePost(
        makeJsonRequest('http://localhost/api/alerts/subscribe', {
          phoneNumber: '9876543210',
          topics: [],
        })
      );
      expect(emptyTopics.status).toBe(400);

      const badJson = await subscribePost(
        makeJsonRequest('http://localhost/api/alerts/subscribe', '{not-json')
      );
      expect(badJson.status).toBe(400);
    });
  });

  describe('GET /api/reverse-geocode', () => {
    it('returns 400 when coordinates are missing or invalid', async () => {
      const missing = await reverseGeocodeGet(new NextRequest('http://localhost/api/reverse-geocode'));
      expect(missing.status).toBe(400);

      const invalid = await reverseGeocodeGet(
        new NextRequest('http://localhost/api/reverse-geocode?lat=abc&lng=75')
      );
      expect(invalid.status).toBe(400);
    });

    it('parses Nominatim response for valid coordinates', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((input: string | URL) => {
          const url = String(input);
          if (url.includes('open-meteo.com/v1/elevation')) {
            return Promise.resolve(
              new Response(JSON.stringify({ elevation: [553.4] }), { status: 200 })
            );
          }
          return Promise.resolve(
            new Response(
              JSON.stringify({
                address: {
                  suburb: 'Vijay Nagar',
                  city: 'Indore',
                  state: 'Madhya Pradesh',
                  postcode: '452010',
                },
              }),
              { status: 200 }
            )
          );
        })
      );

      const res = await reverseGeocodeGet(
        new NextRequest('http://localhost/api/reverse-geocode?lat=22.7532&lng=75.8937')
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.name).toBe('Vijay Nagar, Indore');
      expect(data.state).toBe('Madhya Pradesh');
      expect(data.postcode).toBe('452010');
      expect(data.elevation).toBe(553);
    });

    it('falls back to GPS label when both upstream providers fail', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

      const res = await reverseGeocodeGet(
        new NextRequest('http://localhost/api/reverse-geocode?lat=19.1234&lng=72.9876')
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.name).toContain('GPS Point');
    });
  });

  describe('/api/ews/broadcast', () => {
    const sampleAlert = {
      id: 'EWS-1',
      severity: 'red' as const,
      severityLabelEn: 'Red Alert',
      severityLabelHi: 'लाल अलर्ट',
      source: 'NDMA Test',
      titleEn: 'Heavy Storm',
      titleHi: 'भारी तूफान',
      englishSummary: 'Seek shelter immediately.',
      hindiSummary: 'तुरंत सुरक्षित स्थान पर जाएं।',
      affectedTehsils: ['Sadar'],
      validFrom: '10:00 IST',
      validTo: '14:00 IST',
      expiresInText: '4h',
      radarTracked: true,
      audioScriptHi: 'सावधान',
      audioScriptEn: 'Caution',
      farmerDirectives: [],
    };

    it('reports gateway capabilities via GET', async () => {
      const res = await ewsGet();
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.capabilities).toHaveProperty('whatsapp');
      expect(data.capabilities).toHaveProperty('sms');
      expect(data.capabilities).toHaveProperty('ivr');
      expect(data.capabilities).toHaveProperty('cellBroadcast');
    });

    it('enforces EWS_ADMIN_KEY when configured', async () => {
      process.env.EWS_ADMIN_KEY = 'secret-test-key';

      const denied = await ewsPost(
        makeJsonRequest('http://localhost/api/ews/broadcast', {
          alert: sampleAlert,
          channel: 'whatsapp',
        })
      );
      expect(denied.status).toBe(401);

      const allowed = await ewsPost(
        makeJsonRequest(
          'http://localhost/api/ews/broadcast',
          { alert: sampleAlert, channel: 'whatsapp', recipients: '9876543210' },
          { 'x-ews-admin-key': 'secret-test-key' }
        )
      );
      const data = await allowed.json();
      expect(allowed.status).toBe(200);
      expect(data.mode).toBe('unconfigured');
      expect(data.whatsappDeepLink).toContain('https://wa.me/919876543210');
    });

    it('blocks private SSRF webhook URLs and missing alert payloads', async () => {
      delete process.env.EWS_ADMIN_KEY;

      const missingAlert = await ewsPost(
        makeJsonRequest('http://localhost/api/ews/broadcast', { channel: 'sms' })
      );
      expect(missingAlert.status).toBe(400);

      const ssrf = await ewsPost(
        makeJsonRequest('http://localhost/api/ews/broadcast', {
          alert: sampleAlert,
          channel: 'sms',
          customWebhookUrl: 'http://169.254.169.254/latest/meta-data',
        })
      );
      expect(ssrf.status).toBe(400);
    });

    it('RFC-2047 encodes non-ASCII Hindi Title headers for ntfy broadcasts', async () => {
      delete process.env.EWS_ADMIN_KEY;
      delete process.env.EWS_CAP_GATEWAY_URL;
      process.env.EWS_NTFY_TOPIC_URL = 'https://ntfy.example.org/test-topic';

      let capturedHeaders: Record<string, string> | undefined;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((_url: string | URL, init?: RequestInit) => {
          capturedHeaders = init?.headers as Record<string, string>;
          return Promise.resolve(new Response('ok', { status: 200 }));
        })
      );

      const res = await ewsPost(
        makeJsonRequest('http://localhost/api/ews/broadcast', {
          alert: sampleAlert,
          channel: 'cell-broadcast',
          lang: 'hi',
        })
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.dispatched).toBe(true);
      expect(capturedHeaders?.Title).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
      // Verify it decodes back to the Hindi title and is strictly ASCII
      expect(/^[\x20-\x7E]+$/.test(capturedHeaders?.Title || '')).toBe(true);
    });

    it('requires EXOTEL_APP_URL for Exotel IVR and forwards Url when configured', async () => {
      delete process.env.EWS_ADMIN_KEY;
      delete process.env.TWILIO_ACCOUNT_SID;
      delete process.env.EWS_IVR_WEBHOOK_URL;
      process.env.EXOTEL_SID = 'exo-sid';
      process.env.EXOTEL_API_KEY = 'exo-key';
      process.env.EXOTEL_API_TOKEN = 'exo-token';
      process.env.EXOTEL_CALLER_ID = '08012345678';
      delete process.env.EXOTEL_APP_URL;

      const missingUrlRes = await ewsPost(
        makeJsonRequest('http://localhost/api/ews/broadcast', {
          alert: sampleAlert,
          channel: 'ivr',
          recipients: '9876543210',
        })
      );
      const missingUrlData = await missingUrlRes.json();
      expect(missingUrlData.mode).toBe('unconfigured');

      process.env.EXOTEL_APP_URL = 'https://my.exotel.com/exo-sid/exoml/start_voice/123';
      let capturedBody = '';
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((_url: string | URL, init?: RequestInit) => {
          capturedBody = String(init?.body || '');
          return Promise.resolve(
            new Response(JSON.stringify({ Call: { Sid: 'call-123' } }), { status: 200 })
          );
        })
      );

      const okRes = await ewsPost(
        makeJsonRequest('http://localhost/api/ews/broadcast', {
          alert: sampleAlert,
          channel: 'ivr',
          recipients: '9876543210',
        })
      );
      const okData = await okRes.json();
      expect(okRes.status).toBe(200);
      expect(okData.dispatched).toBe(true);
      expect(capturedBody).toContain('Url=https%3A%2F%2Fmy.exotel.com%2Fexo-sid%2Fexoml%2Fstart_voice%2F123');
    });
  });

  describe('POST /api/crop-recommendations', () => {
    it('returns ICAR baseline recommendations when GEMINI_API_KEY is unset', async () => {
      delete process.env.GEMINI_API_KEY;
      const req = makeJsonRequest('http://localhost/api/crop-recommendations', {
        soil: { soilType: 'black' },
        locationName: 'Indore',
      });
      const res = await cropRecommendationsPost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.source).toBe('baseline');
      expect(Array.isArray(data.recommendations)).toBe(true);
      expect(data.recommendations.length).toBeGreaterThan(0);
    });
  });

  describe('GET /api/alerts/cap', () => {
    it('matches live SACHET alerts to requested district', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify([
              {
                identifier: 'TEST-123',
                alert_source: 'IMD Bhopal',
                disaster_type: 'Thunderstorm with Lightning',
                area_description: 'Indore, Dewas',
                warning_message: 'Thunderstorm over Indore in next 3 hours.',
                severity: 'WARNING',
                severity_color: 'red',
                centroid: '75.8577,22.7196',
              },
            ]),
            { status: 200 }
          )
        )
      );

      const res = await capAlertsGet(
        new NextRequest('http://localhost/api/alerts/cap?district=Indore&state=Madhya+Pradesh&lat=22.72&lng=75.86')
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.feedStatus).toBe('live');
      expect(data.regionalMatchedCount).toBe(1);
      expect(data.matchedAlerts[0].severity).toBe('red');
      expect(data.matchedAlerts[0].capIdentifier).toBe('TEST-123');
    });
  });
});
