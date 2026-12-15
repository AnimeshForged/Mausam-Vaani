'use client';

import { useCallback, useState } from 'react';
import { ChatMessage, Language, LocationInfo, NetworkMode, WeatherCurrent } from '@/types';
import { SpeechHandler, detectQueryLanguage } from '@/lib/speechService';
import { askClimateCopilot, askClimateCopilotWithAudio } from '@/lib/aiCopilotService';

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function isListeningPlaceholder(text: string): boolean {
  const clean = (text || '').trim();
  if (!clean) return true;
  return (
    clean === 'सुन रहा है... कृपया बोलिए' ||
    clean === 'बोलिए, सुन रहा है...' ||
    clean === 'Listening... please speak now' ||
    clean.includes('रिकॉर्ड हो रही है') ||
    clean.includes('Recording your voice')
  );
}

/**
 * Resolves the display text and TTS speech string from a copilot response
 * based on UI language and whether the user's query used Devanagari script.
 */
export function resolveCopilotSpeech(
  message: ChatMessage,
  queryOrTranscription: string,
  uiLanguage: Language
): { isHi: boolean; displayReply: string; spokenReply: string } {
  const isDevanagari = DEVANAGARI_RE.test(queryOrTranscription || '');
  const isHi = uiLanguage === 'en' ? isDevanagari : true;

  const hindiSpoken =
    message.textHi ||
    (message.reply && DEVANAGARI_RE.test(message.reply) ? message.reply : '') ||
    (message.spokenResponse && DEVANAGARI_RE.test(message.spokenResponse)
      ? message.spokenResponse
      : '') ||
    (message.text && DEVANAGARI_RE.test(message.text) ? message.text : '');

  const englishSpoken =
    message.text ||
    (message.reply && !DEVANAGARI_RE.test(message.reply) ? message.reply : '') ||
    message.spokenResponse ||
    '';

  const displayReply = isHi
    ? hindiSpoken || message.text
    : englishSpoken || message.text;

  const spokenReply = isHi
    ? message.spokenResponse && DEVANAGARI_RE.test(message.spokenResponse)
      ? message.spokenResponse
      : hindiSpoken || displayReply
    : englishSpoken || message.spokenResponse || displayReply;

  return { isHi, displayReply, spokenReply };
}

export interface UseVoiceCopilotOptions {
  language: Language;
  location: LocationInfo;
  weatherCurrent: WeatherCurrent;
  networkMode: NetworkMode;
  listeningLang?: 'hi-IN' | 'en-IN';
  pauseTimeoutMs?: number;
  initialTimeoutMs?: number;
  maxDurationMs?: number;
  minAudioBytes?: number;
  listeningPlaceholder?: string;
  degradedAlertText?: string;
  getHistory?: () => ChatMessage[];
  onInterim?: (text: string) => void;
  onListeningStart?: (placeholder: string) => void;
  onTextTranscribed?: (text: string, detectedLang: 'hi' | 'en') => void;
  onAudioAnalyzing?: () => void;
  onResponse: (result: {
    query: string;
    message: ChatMessage;
    detectedLang: 'hi' | 'en';
    isHi: boolean;
    displayReply: string;
    spokenReply: string;
    fromAudio: boolean;
  }) => void;
  onEmptySpeech?: () => Promise<void> | void;
  onError?: (err: any, isPermissionError: boolean) => void;
}

export function useVoiceCopilot(options: UseVoiceCopilotOptions) {
  const {
    language,
    location,
    weatherCurrent,
    networkMode,
    listeningLang,
    pauseTimeoutMs = 3000,
    initialTimeoutMs = 15000,
    maxDurationMs,
    minAudioBytes = 100,
    listeningPlaceholder,
    degradedAlertText,
    getHistory,
    onInterim,
    onListeningStart,
    onTextTranscribed,
    onAudioAnalyzing,
    onResponse,
    onEmptySpeech,
    onError,
  } = options;

  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0);

  const submitTextQuery = useCallback(
    async (
      queryText: string,
      history: ChatMessage[] = [],
      explicitLang?: 'hi' | 'en'
    ): Promise<boolean> => {
      if (isListening) {
        await SpeechHandler.stopListening(false);
        setIsListening(false);
        setAudioVolume(0);
      }

      const clean = (queryText || '').trim();
      if (!clean || isListeningPlaceholder(clean)) {
        return false;
      }

      const detectedLang = explicitLang || detectQueryLanguage(clean);
      setIsProcessing(true);

      try {
        const message = await askClimateCopilot(
          clean,
          history,
          location,
          weatherCurrent,
          detectedLang
        );
        const resolved = resolveCopilotSpeech(message, clean, language);
        onResponse({
          query: clean,
          message,
          detectedLang,
          isHi: resolved.isHi,
          displayReply: resolved.displayReply,
          spokenReply: resolved.spokenReply,
          fromAudio: false,
        });
        return true;
      } catch (err) {
        onError?.(err, false);
        return false;
      } finally {
        setIsProcessing(false);
      }
    },
    [isListening, language, location, weatherCurrent, onResponse, onError]
  );

  const toggleListening = useCallback(async () => {
      SpeechHandler.prewarmAudio();

      if (isListening) {
        setIsListening(false);
        setAudioVolume(0);
        await SpeechHandler.stopListening(true);
        return;
      }

      if (networkMode === 'degraded') {
        alert(
          degradedAlertText ||
            (language === 'hi'
              ? 'धीमे 2G नेटवर्क में वॉयस इनपुट सीमित है।'
              : 'Voice paused in 2G mode.')
        );
        return;
      }

      const activeListeningLang = listeningLang || (language === 'hi' ? 'hi-IN' : 'en-IN');
      const placeholder =
        listeningPlaceholder ||
        (language === 'hi' ? 'सुन रहा है... कृपया बोलिए' : 'Listening... please speak now');

      setIsListening(true);
      setAudioVolume(0);
      onListeningStart?.(placeholder);

      await SpeechHandler.startListening({
        onResult: async (rawTranscript, audioBlob) => {
          setIsListening(false);
          setAudioVolume(0);

          const cleanText = rawTranscript ? rawTranscript.trim() : '';
          if (cleanText && !isListeningPlaceholder(cleanText)) {
            const detected = detectQueryLanguage(cleanText);
            onTextTranscribed?.(cleanText, detected);
            await submitTextQuery(cleanText, getHistory ? getHistory() : [], detected);
            return;
          }

          if (audioBlob && audioBlob.size > minAudioBytes) {
            setIsProcessing(true);
            onAudioAnalyzing?.();
            try {
              const voiceResult = await askClimateCopilotWithAudio(
                audioBlob,
                location,
                weatherCurrent,
                language
              );
              const transcription =
                voiceResult.transcription?.trim() ||
                (language === 'hi' ? 'वॉयस प्रश्न' : 'Voice Query');
              const hasDevanagari = DEVANAGARI_RE.test(transcription);
              const detectedLang: 'hi' | 'en' =
                language === 'en' ? (hasDevanagari ? 'hi' : 'en') : 'hi';
              const resolved = resolveCopilotSpeech(
                voiceResult.message,
                transcription,
                language
              );

              onResponse({
                query: transcription,
                message: voiceResult.message,
                detectedLang,
                isHi: resolved.isHi,
                displayReply: resolved.displayReply,
                spokenReply: resolved.spokenReply,
                fromAudio: true,
              });
            } catch (err) {
              onError?.(err, false);
            } finally {
              setIsProcessing(false);
            }
            return;
          }

          await onEmptySpeech?.();
        },
        onError: (err) => {
          setIsListening(false);
          setAudioVolume(0);
          const errMsg = typeof err === 'string' ? err : err?.message || '';
          const isPermissionError =
            errMsg.includes('permission') ||
            errMsg.includes('not-allowed') ||
            errMsg.includes('denied');
          onError?.(err, isPermissionError);
        },
        onInterim: (interim) => {
          if (interim && interim.trim()) {
            onInterim?.(interim);
          }
        },
        onVolumeChange: (vol) => {
          setAudioVolume(vol);
        },
        lang: activeListeningLang,
        pauseTimeoutMs,
        initialTimeoutMs,
        maxDurationMs,
      });
    },
    [
      isListening,
      networkMode,
      degradedAlertText,
      language,
      listeningLang,
      listeningPlaceholder,
      onListeningStart,
      onTextTranscribed,
      submitTextQuery,
      minAudioBytes,
      onAudioAnalyzing,
      location,
      weatherCurrent,
      onResponse,
      onEmptySpeech,
      onError,
      onInterim,
      pauseTimeoutMs,
      initialTimeoutMs,
      maxDurationMs,
      getHistory,
    ]
  );

  return {
    isListening,
    isProcessing,
    audioVolume,
    toggleListening,
    submitTextQuery,
  };
}
