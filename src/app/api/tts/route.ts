import { NextRequest, NextResponse } from 'next/server';
import {
  getConfiguredTtsProviders,
  synthesizeSpeechWithOfficialProviders,
  TtsLanguage,
  TtsNotConfiguredError,
  TtsProviderName,
} from '@/lib/ttsProvider';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

interface CachedAudio {
  buffer: Buffer;
  contentType: string;
  provider: TtsProviderName;
}

const audioCache = new Map<string, CachedAudio>();
const MAX_CACHE_ENTRIES = 120;
const MAX_TEXT_LENGTH = 20000;

function sanitizeTtsText(rawText: string): string {
  return rawText
    .replace(/[*#_`~]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectTtsLanguage(langParam: string, cleanText: string): TtsLanguage {
  const isHindi =
    langParam === 'hi' ||
    langParam === 'hi-IN' ||
    /[\u0900-\u097F]/.test(cleanText);
  return isHindi ? 'hi' : 'en';
}

async function getSynthesizedAudio(
  cleanText: string,
  lang: TtsLanguage
): Promise<CachedAudio> {
  const providerKey = getConfiguredTtsProviders().join(',');
  const cacheKey = `${providerKey}:${lang}:${cleanText}`;

  const cached = audioCache.get(cacheKey);
  if (cached) {
    audioCache.delete(cacheKey);
    audioCache.set(cacheKey, cached);
    return cached;
  }

  const result = await synthesizeSpeechWithOfficialProviders(cleanText, lang);
  const entry: CachedAudio = {
    buffer: result.buffer,
    contentType: result.contentType,
    provider: result.provider,
  };

  if (audioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey) audioCache.delete(oldestKey);
  }
  audioCache.set(cacheKey, entry);

  return entry;
}

function respondWithAudio(req: NextRequest, audio: CachedAudio): NextResponse {
  const { buffer: audioBuffer, contentType, provider } = audio;
  const rangeHeader = req.headers.get('range');

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const spec = rangeHeader.slice('bytes='.length).split(',')[0].trim();
    const [rawStart, rawEnd] = spec.split('-');
    const total = audioBuffer.length;

    let start: number;
    let end: number;

    if (rawStart === '' && rawEnd !== '') {
      const suffixLen = parseInt(rawEnd, 10);
      if (Number.isNaN(suffixLen) || suffixLen <= 0) {
        return new NextResponse(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${total}` },
        });
      }
      start = Math.max(0, total - suffixLen);
      end = total - 1;
    } else {
      start = parseInt(rawStart, 10);
      end = rawEnd ? Math.min(parseInt(rawEnd, 10), total - 1) : total - 1;
    }

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      start >= total ||
      start > end
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${total}`,
        },
      });
    }

    const chunk = new Uint8Array(audioBuffer.subarray(start, end + 1));
    return new NextResponse(chunk, {
      status: 206,
      headers: {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': chunk.length.toString(),
        'Accept-Ranges': 'bytes',
        'X-TTS-Provider': provider,
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      },
    });
  }

  return new NextResponse(new Uint8Array(audioBuffer), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': audioBuffer.length.toString(),
      'Accept-Ranges': 'bytes',
      'X-TTS-Provider': provider,
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
    },
  });
}

async function handleTtsRequest(
  req: NextRequest,
  rawText: unknown,
  langParam: unknown,
  method: 'GET' | 'POST'
): Promise<NextResponse> {
  if (typeof rawText !== 'string') {
    return NextResponse.json(
      { error: method === 'GET' ? 'Text parameter is required' : 'Text is required in body' },
      { status: 400 }
    );
  }

  const cleanText = sanitizeTtsText(rawText);
  if (!cleanText) {
    return NextResponse.json(
      { error: method === 'GET' ? 'Text parameter is required' : 'Text is required in body' },
      { status: 400 }
    );
  }

  if (cleanText.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      { error: `Text exceeds maximum allowed length of ${MAX_TEXT_LENGTH} characters` },
      { status: 413 }
    );
  }

  const normalizedLangParam = typeof langParam === 'string' ? langParam : 'hi';
  const lang = detectTtsLanguage(normalizedLangParam, cleanText);

  try {
    const audio = await getSynthesizedAudio(cleanText, lang);
    return respondWithAudio(req, audio);
  } catch (error: unknown) {
    if (error instanceof TtsNotConfiguredError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          fallback: 'web-speech',
        },
        {
          status: 503,
          headers: {
            'X-TTS-Fallback': 'web-speech',
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const message = error instanceof Error ? error.message : 'TTS generation failed';
    console.warn(`[TTS API ${method}] Audio generation error:`, message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, 'tts', { limit: 45 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  const { searchParams } = new URL(req.url);
  const rawText = searchParams.get('text') || '';
  const langParam = searchParams.get('lang') || 'hi';
  return handleTtsRequest(req, rawText, langParam, 'GET');
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'tts', { limit: 45 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  return handleTtsRequest(req, body?.text ?? '', body?.lang ?? 'hi', 'POST');
}
