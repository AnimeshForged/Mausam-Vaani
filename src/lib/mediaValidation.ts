import { normalizeAudioMimeType } from '@/lib/apiFallbackHelper';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB decoded
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB decoded

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
]);

const DATA_URL_RE = /^data:([^;,]+)(?:;[^,]*)?;base64,([\s\S]*)$/i;
const BASE64_CHARS_RE = /^[A-Za-z0-9+/=]+$/;

export type MediaValidationResult =
  | { ok: true; mimeType: string; base64: string }
  | { ok: false; status: 400 | 413 | 415; error: string };

function validatePayload(
  input: unknown,
  fallbackMime: string,
  allowedMimes: ReadonlySet<string>,
  maxBytes: number,
  label: 'image' | 'audio'
): MediaValidationResult {
  if (typeof input !== 'string') {
    return { ok: false, status: 400, error: `Invalid ${label} payload: expected a base64 string.` };
  }

  let mimeType = fallbackMime.toLowerCase();
  let rawBase64 = input;

  if (input.startsWith('data:')) {
    const match = input.match(DATA_URL_RE);
    if (!match) {
      return { ok: false, status: 400, error: `Invalid ${label} data URL format.` };
    }
    mimeType = match[1].trim().toLowerCase();
    rawBase64 = match[2];
  }

  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }

  if (!allowedMimes.has(mimeType)) {
    return {
      ok: false,
      status: 415,
      error: `Unsupported ${label} MIME type: ${mimeType}.`,
    };
  }

  const cleanBase64 = rawBase64.replace(/\s+/g, '');
  if (!cleanBase64) {
    return { ok: false, status: 400, error: `Empty ${label} payload.` };
  }

  const maxBase64Length = Math.ceil(maxBytes / 3) * 4;
  if (cleanBase64.length > maxBase64Length) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      status: 413,
      error: `${label === 'image' ? 'Image' : 'Audio'} exceeds maximum allowed size of ${maxMb} MB.`,
    };
  }

  if (!BASE64_CHARS_RE.test(cleanBase64)) {
    return { ok: false, status: 400, error: `Invalid base64 encoding for ${label} payload.` };
  }

  const padding = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((cleanBase64.length * 3) / 4) - padding;
  if (decodedBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      status: 413,
      error: `${label === 'image' ? 'Image' : 'Audio'} exceeds maximum allowed size of ${maxMb} MB.`,
    };
  }

  return { ok: true, mimeType, base64: cleanBase64 };
}

export function validateImageUpload(imageBase64: unknown): MediaValidationResult {
  return validatePayload(imageBase64, 'image/jpeg', ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, 'image');
}

export function validateAudioUpload(audioBase64: unknown, mimeType?: unknown): MediaValidationResult {
  const normalizedMime = normalizeAudioMimeType(typeof mimeType === 'string' ? mimeType : undefined);
  return validatePayload(audioBase64, normalizedMime, ALLOWED_AUDIO_MIME_TYPES, MAX_AUDIO_BYTES, 'audio');
}
