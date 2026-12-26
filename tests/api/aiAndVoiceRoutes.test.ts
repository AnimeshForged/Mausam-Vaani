import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGenerateContentWithFallback = vi.fn();
vi.mock('@/lib/geminiHelper', async () => {
  const actual = await vi.importActual<typeof import('@/lib/geminiHelper')>('@/lib/geminiHelper');
  return {
    ...actual,
    generateContentWithFallback: (...args: unknown[]) => mockGenerateContentWithFallback(...args),
  };
});

const mockGetConfiguredTtsProviders = vi.fn(() => ['google']);
const mockSynthesizeSpeechWithOfficialProviders = vi.fn();
vi.mock('@/lib/ttsProvider', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ttsProvider')>('@/lib/ttsProvider');
  return {
    ...actual,
    getConfiguredTtsProviders: () => mockGetConfiguredTtsProviders(),
    synthesizeSpeechWithOfficialProviders: (...args: unknown[]) =>
      mockSynthesizeSpeechWithOfficialProviders(...args),
  };
});

import { POST as copilotPost } from '@/app/api/copilot/route';
import { POST as diagnoseCropPost } from '@/app/api/diagnose-crop/route';
import { POST as diagnoseSoilPost } from '@/app/api/diagnose-soil/route';
import { GET as ttsGet, POST as ttsPost } from '@/app/api/tts/route';
import { POST as voiceQueryPost } from '@/app/api/voice-query/route';
import { DEFAULT_CROP_PEST_RESPONSE, DEFAULT_SOIL_RESPONSE } from '@/lib/apiFallbackHelper';
import { TtsNotConfiguredError } from '@/lib/ttsProvider';

let ipCounter = 10;
function makeJsonRequest(url: string, body: unknown, headers: Record<string, string> = {}) {
  ipCounter += 1;
  return new NextRequest(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `203.0.113.${ipCounter}`,
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function makeGetRequest(url: string, headers: Record<string, string> = {}) {
  ipCounter += 1;
  return new NextRequest(url, {
    method: 'GET',
    headers: {
      'x-forwarded-for': `203.0.113.${ipCounter}`,
      ...headers,
    },
  });
}

const VALID_IMAGE_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const VALID_AUDIO_DATA_URL = 'data:audio/webm;base64,GkXfo59ChoEB';

const originalEnv = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  mockGetConfiguredTtsProviders.mockReturnValue(['google']);
});

afterEach(() => {
  vi.restoreAllMocks();
  process.env = { ...originalEnv };
});

describe('remaining API routes', () => {
  describe('POST /api/copilot', () => {
    it('serves domain fallback when GEMINI_API_KEY is unset and switches to Hindi for Devanagari input', async () => {
      delete process.env.GEMINI_API_KEY;
      const res = await copilotPost(
        makeJsonRequest('http://localhost/api/copilot', {
          userQuery: 'क्या आज बारिश होगी?',
          language: 'en',
          location: { name: 'Indore' },
        })
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.detectedLanguage).toBe('hi');
      expect(typeof data.reply).toBe('string');
      expect(mockGenerateContentWithFallback).not.toHaveBeenCalled();
    });

    it('switches to English for English input even when UI language is Hindi', async () => {
      delete process.env.GEMINI_API_KEY;
      const res = await copilotPost(
        makeJsonRequest('http://localhost/api/copilot', {
          userQuery: 'Will it rain tomorrow morning?',
          language: 'hi',
          location: { name: 'Indore' },
          consensusScore: 84.2,
        })
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.detectedLanguage).toBe('en');
      expect(data.consensusScore).toBe(84.2);
    });

    it('parses structured Gemini JSON and attaches modelBadge', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      mockGenerateContentWithFallback.mockResolvedValue({
        modelName: 'gemini-2.5-flash',
        result: {
          response: {
            text: () =>
              '```json\n{"detectedLanguage":"en","reply":"Safe to spray tomorrow morning.","spokenResponse":"Safe to spray tomorrow morning.","text":"Safe to spray tomorrow morning.","textHi":"कल सुबह छिड़काव सुरक्षित है।","verdictTitle":"Spray Window Open","verdictDesc":"Low wind forecast.","verdictType":"success"}\n```',
          },
        },
      });

      const res = await copilotPost(
        makeJsonRequest('http://localhost/api/copilot', {
          userQuery: 'Can I spray tomorrow?',
          language: 'en',
          location: { name: 'Indore', lat: 22.72, lng: 75.86 },
        })
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.detectedLanguage).toBe('en');
      expect(data.reply).toBe('Safe to spray tomorrow morning.');
      expect(data.modelBadge).toContain('gemini-2.5-flash');
    });

    it('handles non-JSON output and falls back cleanly when Gemini throws', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      mockGenerateContentWithFallback.mockResolvedValueOnce({
        modelName: 'gemini-2.0-flash',
        result: { response: { text: () => 'Plain advisory text.' } },
      });

      const plainRes = await copilotPost(
        makeJsonRequest('http://localhost/api/copilot', {
          userQuery: 'Weather update',
          language: 'en',
        })
      );
      const plainData = await plainRes.json();
      expect(plainRes.status).toBe(200);
      expect(plainData.reply).toBe('Plain advisory text.');
      expect(plainData.verdictTitle).toBe('Agronomic Advisory');

      vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockGenerateContentWithFallback.mockRejectedValueOnce(new Error('Gemini offline'));

      const errRes = await copilotPost(
        makeJsonRequest('http://localhost/api/copilot', {
          userQuery: 'Will it rain?',
          language: 'en',
        })
      );
      const errData = await errRes.json();
      expect(errRes.status).toBe(200);
      expect(errData.detectedLanguage).toBe('en');
    });
  });

  describe('POST /api/diagnose-crop', () => {
    it('returns default response for missing image, sample placeholder, or missing API key', async () => {
      delete process.env.GEMINI_API_KEY;

      const missingRes = await diagnoseCropPost(
        makeJsonRequest('http://localhost/api/diagnose-crop', {})
      );
      expect(missingRes.status).toBe(200);
      expect(await missingRes.json()).toEqual(DEFAULT_CROP_PEST_RESPONSE);

      const sampleRes = await diagnoseCropPost(
        makeJsonRequest('http://localhost/api/diagnose-crop', {
          imageBase64: 'sample_crop_image_data',
        })
      );
      expect(await sampleRes.json()).toEqual(DEFAULT_CROP_PEST_RESPONSE);

      const noKeyRes = await diagnoseCropPost(
        makeJsonRequest('http://localhost/api/diagnose-crop', {
          imageBase64: VALID_IMAGE_DATA_URL,
        })
      );
      expect(await noKeyRes.json()).toEqual(DEFAULT_CROP_PEST_RESPONSE);
    });

    it('rejects unsupported image MIME types with 415', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      const res = await diagnoseCropPost(
        makeJsonRequest('http://localhost/api/diagnose-crop', {
          imageBase64: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
        })
      );
      expect(res.status).toBe(415);
    });

    it('parses Gemini output, normalizes invalid enums, and marks isApproximate', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      mockGenerateContentWithFallback.mockResolvedValue({
        modelName: 'gemini-2.5-flash',
        result: {
          response: {
            text: () =>
              '```json\n{"cropIdentified":"Wheat","issueType":"unknown","severity":"extreme","diagnosisTitleEn":"Rust Suspected"}\n```',
          },
        },
      });

      const res = await diagnoseCropPost(
        makeJsonRequest('http://localhost/api/diagnose-crop', {
          imageBase64: VALID_IMAGE_DATA_URL,
          cropHint: 'Wheat',
          location: { name: 'Ujjain', state: 'Madhya Pradesh' },
        })
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.cropIdentified).toBe('Wheat');
      expect(data.issueType).toBe('fungal');
      expect(data.severity).toBe('moderate');
      expect(data.isApproximate).toBe(true);
    });
  });

  describe('POST /api/diagnose-soil', () => {
    it('returns default response for missing image, sample placeholder, or missing API key', async () => {
      delete process.env.GEMINI_API_KEY;

      const missingRes = await diagnoseSoilPost(
        makeJsonRequest('http://localhost/api/diagnose-soil', {})
      );
      expect(await missingRes.json()).toEqual(DEFAULT_SOIL_RESPONSE);

      const sampleRes = await diagnoseSoilPost(
        makeJsonRequest('http://localhost/api/diagnose-soil', {
          imageBase64: 'sample_soil_image_data',
        })
      );
      expect(await sampleRes.json()).toEqual(DEFAULT_SOIL_RESPONSE);

      const noKeyRes = await diagnoseSoilPost(
        makeJsonRequest('http://localhost/api/diagnose-soil', {
          imageBase64: VALID_IMAGE_DATA_URL,
        })
      );
      expect(await noKeyRes.json()).toEqual(DEFAULT_SOIL_RESPONSE);
    });

    it('rejects unsupported MIME types with 415 and parses valid Gemini soil JSON', async () => {
      process.env.GEMINI_API_KEY = 'test-key';

      const badMime = await diagnoseSoilPost(
        makeJsonRequest('http://localhost/api/diagnose-soil', {
          imageBase64: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        })
      );
      expect(badMime.status).toBe(415);

      mockGenerateContentWithFallback.mockResolvedValue({
        modelName: 'gemini-2.5-flash',
        result: {
          response: {
            text: () =>
              '```json\n{"identifiedType":"Alluvial Soil","phEstimate":7.1}\n```',
          },
        },
      });

      const okRes = await diagnoseSoilPost(
        makeJsonRequest('http://localhost/api/diagnose-soil', {
          imageBase64: VALID_IMAGE_DATA_URL,
          location: { name: 'Lucknow', state: 'Uttar Pradesh' },
        })
      );
      const data = await okRes.json();
      expect(okRes.status).toBe(200);
      expect(data.identifiedType).toBe('Alluvial Soil');
      expect(data.phEstimate).toBe(7.1);
      expect(data.isApproximate).toBe(true);
    });
  });

  describe('/api/tts', () => {
    it('validates missing text, malformed JSON, and oversized payloads', async () => {
      const emptyGet = await ttsGet(makeGetRequest('http://localhost/api/tts?text=***'));
      expect(emptyGet.status).toBe(400);

      const badJsonPost = await ttsPost(makeJsonRequest('http://localhost/api/tts', '{invalid'));
      expect(badJsonPost.status).toBe(400);

      const tooLong = await ttsPost(
        makeJsonRequest('http://localhost/api/tts', { text: 'a'.repeat(20_001), lang: 'en' })
      );
      expect(tooLong.status).toBe(413);
    });

    it('returns 503 with web-speech fallback header when no TTS provider is configured', async () => {
      mockSynthesizeSpeechWithOfficialProviders.mockRejectedValueOnce(new TtsNotConfiguredError());

      const res = await ttsGet(
        makeGetRequest('http://localhost/api/tts?text=Namaste+unconfigured&lang=en')
      );
      const data = await res.json();

      expect(res.status).toBe(503);
      expect(res.headers.get('X-TTS-Fallback')).toBe('web-speech');
      expect(data.fallback).toBe('web-speech');
    });

    it('serves full audio (200), byte-range slices (206), and 416 for invalid ranges', async () => {
      mockSynthesizeSpeechWithOfficialProviders.mockResolvedValueOnce({
        buffer: Buffer.from('AUDIOBYTES'),
        contentType: 'audio/mpeg',
        provider: 'google',
      });

      const fullRes = await ttsPost(
        makeJsonRequest('http://localhost/api/tts', { text: 'Range test phrase', lang: 'en' })
      );
      expect(fullRes.status).toBe(200);
      expect(fullRes.headers.get('X-TTS-Provider')).toBe('google');
      expect(fullRes.headers.get('Content-Type')).toBe('audio/mpeg');
      expect(Buffer.from(await fullRes.arrayBuffer()).toString()).toBe('AUDIOBYTES');

      // Served from cache with Range header
      const partialRes = await ttsPost(
        makeJsonRequest(
          'http://localhost/api/tts',
          { text: 'Range test phrase', lang: 'en' },
          { range: 'bytes=0-4' }
        )
      );
      expect(partialRes.status).toBe(206);
      expect(partialRes.headers.get('Content-Range')).toBe('bytes 0-4/10');
      expect(Buffer.from(await partialRes.arrayBuffer()).toString()).toBe('AUDIO');

      const outOfRange = await ttsPost(
        makeJsonRequest(
          'http://localhost/api/tts',
          { text: 'Range test phrase', lang: 'en' },
          { range: 'bytes=99-120' }
        )
      );
      expect(outOfRange.status).toBe(416);
    });

    it('returns 502 when synthesis throws an unexpected error', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockSynthesizeSpeechWithOfficialProviders.mockRejectedValueOnce(new Error('Upstream timeout'));

      const res = await ttsGet(
        makeGetRequest('http://localhost/api/tts?text=Unexpected+failure+case&lang=en')
      );
      const data = await res.json();

      expect(res.status).toBe(502);
      expect(data.error).toBe('Upstream timeout');
    });
  });

  describe('POST /api/voice-query', () => {
    it('rejects malformed JSON and falls back when audio or GEMINI_API_KEY is missing', async () => {
      delete process.env.GEMINI_API_KEY;

      const badJson = await voiceQueryPost(
        makeJsonRequest('http://localhost/api/voice-query', '{not-json')
      );
      expect(badJson.status).toBe(400);

      const noAudio = await voiceQueryPost(
        makeJsonRequest('http://localhost/api/voice-query', { language: 'en' })
      );
      expect(noAudio.status).toBe(200);
      expect((await noAudio.json()).detectedLanguage).toBe('en');

      const noKey = await voiceQueryPost(
        makeJsonRequest('http://localhost/api/voice-query', {
          audioBase64: VALID_AUDIO_DATA_URL,
          language: 'hi',
        })
      );
      expect(noKey.status).toBe(200);
      expect((await noKey.json()).detectedLanguage).toBe('hi');
    });

    it('rejects unsupported audio MIME types with 415', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      const res = await voiceQueryPost(
        makeJsonRequest('http://localhost/api/voice-query', {
          audioBase64: 'data:video/avi;base64,GkXfo59ChoEB',
        })
      );
      expect(res.status).toBe(415);
    });

    it('parses structured Gemini voice JSON and falls back gracefully on error', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      mockGenerateContentWithFallback.mockResolvedValueOnce({
        modelName: 'gemini-2.5-flash',
        result: {
          response: {
            text: () =>
              '```json\n{"detectedLanguage":"hi","transcription":"आज बारिश होगी?","spokenResponse":"आज हल्की बारिश की संभावना है।","text":"Light rain is expected today.","textHi":"आज हल्की बारिश की संभावना है।"}\n```',
          },
        },
      });

      const okRes = await voiceQueryPost(
        makeJsonRequest('http://localhost/api/voice-query', {
          audioBase64: VALID_AUDIO_DATA_URL,
          language: 'hi',
          location: { name: 'Indore', state: 'Madhya Pradesh' },
        })
      );
      const okData = await okRes.json();
      expect(okRes.status).toBe(200);
      expect(okData.detectedLanguage).toBe('hi');
      expect(okData.spokenResponse).toBe('आज हल्की बारिश की संभावना है।');
      expect(okData.modelBadge).toContain('gemini-2.5-flash');

      vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockGenerateContentWithFallback.mockRejectedValueOnce(new Error('Voice model failed'));

      const errRes = await voiceQueryPost(
        makeJsonRequest('http://localhost/api/voice-query', {
          audioBase64: VALID_AUDIO_DATA_URL,
          language: 'en',
        })
      );
      expect(errRes.status).toBe(200);
      expect((await errRes.json()).detectedLanguage).toBe('en');
    });

    it('preserves detected English voice response even when UI language is Hindi', async () => {
      process.env.GEMINI_API_KEY = 'test-key';
      mockGenerateContentWithFallback.mockResolvedValueOnce({
        modelName: 'gemini-2.5-flash',
        result: {
          response: {
            text: () =>
              '```json\n{"detectedLanguage":"en","transcription":"Can I spray tomorrow morning?","spokenResponse":"Yes, wind speed is low tomorrow morning.","text":"Yes, wind speed is low tomorrow morning.","textHi":"हाँ, कल सुबह हवा की गति कम है।"}\n```',
          },
        },
      });

      const res = await voiceQueryPost(
        makeJsonRequest('http://localhost/api/voice-query', {
          audioBase64: VALID_AUDIO_DATA_URL,
          language: 'hi',
          location: { name: 'Indore', state: 'Madhya Pradesh' },
          consensusScore: 88.7,
        })
      );
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.detectedLanguage).toBe('en');
      expect(data.spokenResponse).toBe('Yes, wind speed is low tomorrow morning.');
      expect(data.consensusScore).toBe(88.7);
    });
  });
});
