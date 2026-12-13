export type TtsLanguage = 'hi' | 'en';
export type TtsProviderName = 'google' | 'bhashini';

export interface TtsSynthesisResult {
  buffer: Buffer;
  contentType: string;
  provider: TtsProviderName;
}

export class TtsNotConfiguredError extends Error {
  readonly code = 'TTS_PROVIDER_NOT_CONFIGURED';

  constructor(message?: string) {
    super(
      message ||
        'No official TTS provider is configured. Set GOOGLE_CLOUD_TTS_API_KEY (or GOOGLE_CLOUD_TTS_ACCESS_TOKEN) or BHASHINI_API_KEY.'
    );
    this.name = 'TtsNotConfiguredError';
  }
}

const GOOGLE_TTS_ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize';
const BHASHINI_DEFAULT_INFERENCE_URL =
  'https://dhruva-api.bhashini.gov.in/services/inference/pipeline';
const BHASHINI_ULCA_CONFIG_URL =
  'https://meity-auth.ulcacontact.org/ulca/apis/v0/model/getModelsPipeline';

const GOOGLE_MAX_CHUNK_BYTES = 4500; // Google Cloud TTS official limit is 5000 bytes
const BHASHINI_MAX_CHUNK_BYTES = 4500;
const TTS_REQUEST_TIMEOUT_MS = 12000;
const MAX_CONCURRENT_CHUNKS = 4;

interface BhashiniPipelineConfig {
  inferenceUrl: string;
  apiKey: string;
  serviceIdHi: string;
  serviceIdEn: string;
  expiresAt: number;
}

let cachedBhashiniConfig: BhashiniPipelineConfig | null = null;

/**
 * Splits text at sentence/word boundaries so every chunk stays within maxBytes (UTF-8),
 * preserving full text without artificial 180-char or 10-chunk truncation.
 */
export function splitTextByByteLimit(text: string, maxBytes: number): string[] {
  const normalized = text.trim();
  if (!normalized) return [];
  if (Buffer.byteLength(normalized, 'utf8') <= maxBytes) {
    return [normalized];
  }

  const sentences = normalized.match(/[^।?!.\n]+[।?!.\n]?/g) || [normalized];
  const chunks: string[] = [];
  let current = '';

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
    current = '';
  };

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (Buffer.byteLength(candidate, 'utf8') <= maxBytes) {
      current = candidate;
      continue;
    }

    pushCurrent();

    if (Buffer.byteLength(sentence, 'utf8') <= maxBytes) {
      current = sentence;
      continue;
    }

    // Sentence itself exceeds maxBytes: split by whitespace, then code points if needed.
    const words = sentence.split(/\s+/);
    for (const word of words) {
      if (!word) continue;
      const wordCandidate = current ? `${current} ${word}` : word;
      if (Buffer.byteLength(wordCandidate, 'utf8') <= maxBytes) {
        current = wordCandidate;
        continue;
      }

      pushCurrent();

      if (Buffer.byteLength(word, 'utf8') <= maxBytes) {
        current = word;
        continue;
      }

      let tokenBuf = '';
      for (const ch of word) {
        const nextToken = tokenBuf + ch;
        if (Buffer.byteLength(nextToken, 'utf8') > maxBytes) {
          if (tokenBuf) chunks.push(tokenBuf);
          tokenBuf = ch;
        } else {
          tokenBuf = nextToken;
        }
      }
      if (tokenBuf) current = tokenBuf;
    }
  }

  pushCurrent();
  return chunks;
}

function findWavDataSubchunk(buf: Buffer): { header: Buffer; data: Buffer } | null {
  if (
    buf.length < 44 ||
    buf.toString('ascii', 0, 4) !== 'RIFF' ||
    buf.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    return null;
  }

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const subchunkId = buf.toString('ascii', offset, offset + 4);
    const subchunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;

    if (subchunkId === 'data') {
      const dataEnd = Math.min(dataStart + subchunkSize, buf.length);
      return {
        header: buf.subarray(0, dataStart),
        data: buf.subarray(dataStart, dataEnd),
      };
    }

    // Subchunks are word-aligned (padded to even byte boundary)
    offset = dataStart + subchunkSize + (subchunkSize % 2);
  }

  return null;
}

/**
 * Merges multiple RIFF/WAVE buffers into a single valid WAV container so browsers play all chunks.
 */
export function concatWavBuffers(buffers: Buffer[]): Buffer {
  const nonEmpty = buffers.filter((b) => b.length > 0);
  if (nonEmpty.length === 0) return Buffer.alloc(0);
  if (nonEmpty.length === 1) return nonEmpty[0];

  const parsed = nonEmpty.map(findWavDataSubchunk);
  if (parsed.some((p) => p === null)) {
    return Buffer.concat(nonEmpty);
  }

  const firstHeader = Buffer.from(parsed[0]!.header);
  const pcmData = Buffer.concat(parsed.map((p) => p!.data));

  if (firstHeader.length >= 44) {
    const dataHeaderOffset = firstHeader.length - 8;
    firstHeader.writeUInt32LE(pcmData.length, dataHeaderOffset + 4);
    firstHeader.writeUInt32LE(firstHeader.length - 8 + pcmData.length, 4);
  }

  return Buffer.concat([firstHeader, pcmData]);
}

async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number = TTS_REQUEST_TIMEOUT_MS,
  maxRetries: number = 1
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
      });

      if (res.ok || (res.status < 500 && res.status !== 429) || attempt === maxRetries) {
        return res;
      }

      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) {
        throw err;
      }
    } finally {
      clearTimeout(timer);
    }

    await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }

  throw lastError instanceof Error ? lastError : new Error('TTS request failed');
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function runWorker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function getGoogleCredentials(): { apiKey?: string; accessToken?: string } {
  const apiKey =
    process.env.GOOGLE_CLOUD_TTS_API_KEY?.trim() ||
    process.env.GOOGLE_TTS_API_KEY?.trim() ||
    undefined;
  const accessToken = process.env.GOOGLE_CLOUD_TTS_ACCESS_TOKEN?.trim() || undefined;
  return { apiKey, accessToken };
}

export function isGoogleCloudTtsConfigured(): boolean {
  const { apiKey, accessToken } = getGoogleCredentials();
  return Boolean(apiKey || accessToken);
}

export function isBhashiniTtsConfigured(): boolean {
  if (process.env.BHASHINI_API_KEY?.trim()) {
    return true;
  }
  return Boolean(
    process.env.BHASHINI_USER_ID?.trim() && process.env.BHASHINI_ULCA_API_KEY?.trim()
  );
}

async function synthesizeGoogleChunk(
  textChunk: string,
  lang: TtsLanguage,
  credentials: { apiKey?: string; accessToken?: string }
): Promise<Buffer> {
  const languageCode = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const configuredVoice =
    lang === 'hi'
      ? process.env.GOOGLE_CLOUD_TTS_VOICE_HI?.trim()
      : process.env.GOOGLE_CLOUD_TTS_VOICE_EN?.trim();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
  };
  if (credentials.accessToken) {
    headers['Authorization'] = `Bearer ${credentials.accessToken}`;
  } else if (credentials.apiKey) {
    headers['X-Goog-Api-Key'] = credentials.apiKey;
  }

  const voice: Record<string, string> = {
    languageCode,
    ssmlGender: 'FEMALE',
  };
  if (configuredVoice) {
    voice.name = configuredVoice;
  }

  const res = await fetchWithTimeoutAndRetry(GOOGLE_TTS_ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      input: { text: textChunk },
      voice,
      audioConfig: {
        audioEncoding: 'MP3',
        speakingRate: lang === 'hi' ? 0.96 : 1.0,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Google Cloud TTS failed with HTTP ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`
    );
  }

  const data = (await res.json()) as { audioContent?: string };
  if (!data?.audioContent) {
    throw new Error('Google Cloud TTS returned empty audioContent');
  }

  return Buffer.from(data.audioContent, 'base64');
}

export async function synthesizeWithGoogleCloudTts(
  text: string,
  lang: TtsLanguage
): Promise<TtsSynthesisResult> {
  const credentials = getGoogleCredentials();
  if (!credentials.apiKey && !credentials.accessToken) {
    throw new TtsNotConfiguredError('Google Cloud TTS credentials are not configured.');
  }

  const chunks = splitTextByByteLimit(text, GOOGLE_MAX_CHUNK_BYTES);
  if (chunks.length === 0) {
    throw new Error('No valid text to synthesize');
  }

  const buffers = await mapWithConcurrency(chunks, MAX_CONCURRENT_CHUNKS, (chunk) =>
    synthesizeGoogleChunk(chunk, lang, credentials)
  );

  const combined = Buffer.concat(buffers.filter((buf) => buf.length > 0));
  if (combined.length === 0) {
    throw new Error('Google Cloud TTS produced empty audio');
  }

  return {
    buffer: combined,
    contentType: 'audio/mpeg',
    provider: 'google',
  };
}

async function resolveBhashiniConfig(): Promise<BhashiniPipelineConfig> {
  const directApiKey = process.env.BHASHINI_API_KEY?.trim();
  const defaultServiceHi =
    process.env.BHASHINI_TTS_SERVICE_ID_HI?.trim() || 'ai4bharat/indic-tts-hi-gpu--t4';
  const defaultServiceEn =
    process.env.BHASHINI_TTS_SERVICE_ID_EN?.trim() || 'ai4bharat/indic-tts-en-gpu--t4';

  if (directApiKey) {
    return {
      inferenceUrl:
        process.env.BHASHINI_INFERENCE_URL?.trim() || BHASHINI_DEFAULT_INFERENCE_URL,
      apiKey: directApiKey,
      serviceIdHi: defaultServiceHi,
      serviceIdEn: defaultServiceEn,
      expiresAt: Number.MAX_SAFE_INTEGER,
    };
  }

  if (cachedBhashiniConfig && Date.now() < cachedBhashiniConfig.expiresAt) {
    return cachedBhashiniConfig;
  }

  const userId = process.env.BHASHINI_USER_ID?.trim();
  const ulcaApiKey = process.env.BHASHINI_ULCA_API_KEY?.trim();
  if (!userId || !ulcaApiKey) {
    throw new TtsNotConfiguredError('Bhashini credentials are not configured.');
  }

  const pipelineId = process.env.BHASHINI_PIPELINE_ID?.trim() || '64392f96daac500b55c543cd';

  const res = await fetchWithTimeoutAndRetry(BHASHINI_ULCA_CONFIG_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      userID: userId,
      ulcaApiKey,
    },
    body: JSON.stringify({
      pipelineTasks: [
        { taskType: 'tts', config: { language: { sourceLanguage: 'hi' } } },
        { taskType: 'tts', config: { language: { sourceLanguage: 'en' } } },
      ],
      pipelineRequestConfig: {
        pipelineId,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Bhashini ULCA config failed with HTTP ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`
    );
  }

  const configData = (await res.json()) as {
    pipelineInferenceAPIEndPoint?: {
      callbackUrl?: string;
      inferenceApiKey?: { value?: string };
    };
    pipelineResponseConfig?: Array<{
      taskType?: string;
      config?: Array<{
        serviceId?: string;
        language?: { sourceLanguage?: string };
      }>;
    }>;
  };

  const inferenceUrl =
    configData?.pipelineInferenceAPIEndPoint?.callbackUrl ||
    process.env.BHASHINI_INFERENCE_URL?.trim() ||
    BHASHINI_DEFAULT_INFERENCE_URL;
  const apiKey = configData?.pipelineInferenceAPIEndPoint?.inferenceApiKey?.value;
  if (!apiKey) {
    throw new Error('Bhashini ULCA config response missing inferenceApiKey');
  }

  let serviceIdHi = defaultServiceHi;
  let serviceIdEn = defaultServiceEn;

  for (const taskConfig of configData?.pipelineResponseConfig || []) {
    if (taskConfig.taskType !== 'tts') continue;
    for (const entry of taskConfig.config || []) {
      const srcLang = entry.language?.sourceLanguage;
      if (srcLang === 'hi' && entry.serviceId && !process.env.BHASHINI_TTS_SERVICE_ID_HI) {
        serviceIdHi = entry.serviceId;
      }
      if (srcLang === 'en' && entry.serviceId && !process.env.BHASHINI_TTS_SERVICE_ID_EN) {
        serviceIdEn = entry.serviceId;
      }
    }
  }

  cachedBhashiniConfig = {
    inferenceUrl,
    apiKey,
    serviceIdHi,
    serviceIdEn,
    expiresAt: Date.now() + 30 * 60 * 1000,
  };

  return cachedBhashiniConfig;
}

async function synthesizeBhashiniChunk(
  textChunk: string,
  lang: TtsLanguage,
  config: BhashiniPipelineConfig
): Promise<{ buffer: Buffer; format: string }> {
  const serviceId = lang === 'hi' ? config.serviceIdHi : config.serviceIdEn;

  const res = await fetchWithTimeoutAndRetry(config.inferenceUrl, {
    method: 'POST',
    headers: {
      Authorization: config.apiKey,
      'Content-Type': 'application/json',
      Accept: '*/*',
    },
    body: JSON.stringify({
      pipelineTasks: [
        {
          taskType: 'tts',
          config: {
            language: {
              sourceLanguage: lang,
            },
            serviceId,
            gender: 'female',
            samplingRate: 22050,
          },
        },
      ],
      inputData: {
        input: [{ source: textChunk }],
      },
    }),
  });

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      cachedBhashiniConfig = null;
    }
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Bhashini TTS failed with HTTP ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`
    );
  }

  const data = (await res.json()) as {
    pipelineResponse?: Array<{
      config?: { audioFormat?: string };
      audio?: Array<{ audioContent?: string; audioUri?: string | null }>;
    }>;
  };

  const ttsResponse = data?.pipelineResponse?.[0];
  const audioEntry = ttsResponse?.audio?.[0];
  const format = (ttsResponse?.config?.audioFormat || 'wav').toLowerCase();

  if (audioEntry?.audioContent) {
    return {
      buffer: Buffer.from(audioEntry.audioContent, 'base64'),
      format,
    };
  }

  if (audioEntry?.audioUri) {
    const audioRes = await fetchWithTimeoutAndRetry(audioEntry.audioUri, { method: 'GET' });
    if (!audioRes.ok) {
      throw new Error(`Bhashini audioUri fetch failed with HTTP ${audioRes.status}`);
    }
    const arrayBuf = await audioRes.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      format,
    };
  }

  throw new Error('Bhashini TTS returned empty audio payload');
}

export async function synthesizeWithBhashiniTts(
  text: string,
  lang: TtsLanguage
): Promise<TtsSynthesisResult> {
  if (!isBhashiniTtsConfigured()) {
    throw new TtsNotConfiguredError('Bhashini TTS credentials are not configured.');
  }

  const config = await resolveBhashiniConfig();
  const chunks = splitTextByByteLimit(text, BHASHINI_MAX_CHUNK_BYTES);
  if (chunks.length === 0) {
    throw new Error('No valid text to synthesize');
  }

  const results = await mapWithConcurrency(chunks, MAX_CONCURRENT_CHUNKS, (chunk) =>
    synthesizeBhashiniChunk(chunk, lang, config)
  );

  const nonEmpty = results.filter((r) => r.buffer.length > 0);
  if (nonEmpty.length === 0) {
    throw new Error('Bhashini TTS produced empty audio');
  }

  const format = nonEmpty[0].format;
  const buffers = nonEmpty.map((r) => r.buffer);
  const combined =
    format === 'mp3' ? Buffer.concat(buffers) : concatWavBuffers(buffers);

  return {
    buffer: combined,
    contentType: format === 'mp3' ? 'audio/mpeg' : 'audio/wav',
    provider: 'bhashini',
  };
}

export function getConfiguredTtsProviders(): TtsProviderName[] {
  const preference = (process.env.TTS_PROVIDER || 'auto').trim().toLowerCase();

  if (preference === 'google') {
    return isGoogleCloudTtsConfigured() ? ['google'] : [];
  }
  if (preference === 'bhashini') {
    return isBhashiniTtsConfigured() ? ['bhashini'] : [];
  }

  const providers: TtsProviderName[] = [];
  if (isGoogleCloudTtsConfigured()) providers.push('google');
  if (isBhashiniTtsConfigured()) providers.push('bhashini');
  return providers;
}

export async function synthesizeSpeechWithOfficialProviders(
  text: string,
  lang: TtsLanguage
): Promise<TtsSynthesisResult> {
  const providers = getConfiguredTtsProviders();
  if (providers.length === 0) {
    throw new TtsNotConfiguredError();
  }

  const errors: string[] = [];
  for (const provider of providers) {
    try {
      if (provider === 'google') {
        return await synthesizeWithGoogleCloudTts(text, lang);
      }
      return await synthesizeWithBhashiniTts(text, lang);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[TTS Provider:${provider}] Synthesis failed:`, msg);
      errors.push(`${provider}: ${msg}`);
    }
  }

  throw new Error(`All configured official TTS providers failed (${errors.join('; ')})`);
}
