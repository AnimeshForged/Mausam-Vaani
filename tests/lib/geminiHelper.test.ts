import type { GoogleGenerativeAI } from '@google/generative-ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CANDIDATE_GEMINI_MODELS,
  cleanJsonString,
  generateContentWithFallback,
} from '@/lib/geminiHelper';

describe('geminiHelper', () => {
  const originalGeminiModel = process.env.GEMINI_MODEL;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    if (originalGeminiModel === undefined) {
      delete process.env.GEMINI_MODEL;
    } else {
      process.env.GEMINI_MODEL = originalGeminiModel;
    }
  });

  describe('cleanJsonString', () => {
    it('strips json and plain markdown code fences and trims whitespace', () => {
      expect(cleanJsonString('```json\n{"ok":true}\n```')).toBe('{"ok":true}');
      expect(cleanJsonString('```JSON   {"crop":"wheat"}  ```  ')).toBe('{"crop":"wheat"}');
      expect(cleanJsonString('```\n{"a":1}\n```')).toBe('{"a":1}');
    });

    it('returns trimmed plain text when no fences are present and empty string for empty input', () => {
      expect(cleanJsonString('  {"plain":true}  ')).toBe('{"plain":true}');
      expect(cleanJsonString('')).toBe('');
    });
  });

  describe('CANDIDATE_GEMINI_MODELS', () => {
    it('uses the default fallback order when GEMINI_MODEL is unset', async () => {
      delete process.env.GEMINI_MODEL;
      vi.resetModules();
      const mod = await import('@/lib/geminiHelper');

      expect(mod.CANDIDATE_GEMINI_MODELS).toEqual([
        'gemini-2.5-flash',
        'gemini-2.0-flash',
        'gemini-1.5-flash',
      ]);
    });

    it('prepends custom GEMINI_MODEL and deduplicates duplicates', async () => {
      process.env.GEMINI_MODEL = 'gemini-custom-pro';
      vi.resetModules();
      const customMod = await import('@/lib/geminiHelper');
      expect(customMod.CANDIDATE_GEMINI_MODELS).toEqual([
        'gemini-custom-pro',
        'gemini-2.5-flash',
        'gemini-2.0-flash',
        'gemini-1.5-flash',
      ]);

      process.env.GEMINI_MODEL = 'gemini-2.0-flash';
      vi.resetModules();
      const dedupedMod = await import('@/lib/geminiHelper');
      expect(dedupedMod.CANDIDATE_GEMINI_MODELS).toEqual([
        'gemini-2.0-flash',
        'gemini-2.5-flash',
        'gemini-1.5-flash',
      ]);
    });
  });

  describe('generateContentWithFallback', () => {
    it('falls back through candidate models in order until one succeeds', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const triedModels: string[] = [];
      const mockResult = { response: { text: () => 'ok' } };

      const fakeGenAI = {
        getGenerativeModel: ({ model }: { model: string }) => {
          triedModels.push(model);
          return {
            generateContent: async () => {
              if (model !== CANDIDATE_GEMINI_MODELS[CANDIDATE_GEMINI_MODELS.length - 1]) {
                throw new Error(`${model} unavailable`);
              }
              return mockResult;
            },
          };
        },
      } as unknown as GoogleGenerativeAI;

      const output = await generateContentWithFallback(fakeGenAI, 'hello');

      expect(triedModels).toEqual(CANDIDATE_GEMINI_MODELS);
      expect(output.modelName).toBe(CANDIDATE_GEMINI_MODELS[CANDIDATE_GEMINI_MODELS.length - 1]);
      expect(output.result).toBe(mockResult);
      expect(warnSpy).toHaveBeenCalledTimes(CANDIDATE_GEMINI_MODELS.length - 1);
    });

    it('throws the last error when all candidate models fail', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const triedModels: string[] = [];

      const fakeGenAI = {
        getGenerativeModel: ({ model }: { model: string }) => {
          triedModels.push(model);
          return {
            generateContent: async () => {
              throw new Error(`failed on ${model}`);
            },
          };
        },
      } as unknown as GoogleGenerativeAI;

      const lastModel = CANDIDATE_GEMINI_MODELS[CANDIDATE_GEMINI_MODELS.length - 1];
      await expect(generateContentWithFallback(fakeGenAI, 'hello')).rejects.toThrow(
        `failed on ${lastModel}`
      );
      expect(triedModels).toEqual(CANDIDATE_GEMINI_MODELS);
    });
  });
});
