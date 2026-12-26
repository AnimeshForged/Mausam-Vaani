'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatMessage, Language, VoiceSolution } from '@/types';
import { useApp } from '@/context/AppContext';
import { SpeechHandler, detectQueryLanguage } from '@/lib/speechService';
import {
  askClimateCopilot,
  askClimateCopilotWithAudio,
  chatMessageToVoiceSolution,
  createCopilotGreeting,
} from '@/lib/aiCopilotService';
import {
  clearLocalCopilotHistory,
  clearLocalVoiceHistory,
  clearRemoteCopilotHistory,
  fetchRemoteCopilotHistory,
  loadLocalCopilotHistory,
  loadLocalVoiceHistory,
  saveLocalCopilotHistory,
  upsertRemoteCopilotMessages,
} from '@/lib/persistenceService';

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

export interface CopilotQaPair {
  id: string;
  query: string;
  timestamp: string;
  detectedLanguage: 'hi' | 'en';
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  solution: VoiceSolution;
}

export interface CopilotExchangeResult {
  query: string;
  message: ChatMessage;
  solution: VoiceSolution;
  detectedLang: 'hi' | 'en';
  isHi: boolean;
  displayReply: string;
  spokenReply: string;
  fromAudio: boolean;
}

export interface UseVoiceCopilotOptions {
  preferredLanguage?: 'hi' | 'en';
  initialDraft?: string;
  clearDraftOnSubmit?: boolean;
  autoSpeak?: 'always' | 'voice-only' | 'never';
  emptySpeechBehavior?: 'ignore' | 'default-query' | 'advisory';
  fallbackOnVoiceError?: boolean;
  permissionErrorMode?: 'alert' | 'draft';
  pauseTimeoutMs?: number;
  initialTimeoutMs?: number;
  maxDurationMs?: number;
  minAudioBytes?: number;
  listeningPlaceholder?: string;
  analyzingPlaceholder?: string;
  degradedAlertText?: string;
  onExchangeComplete?: (result: CopilotExchangeResult) => void;
}

function migrateLegacyVoiceToMessages(userId?: string | null): ChatMessage[] {
  const legacy = loadLocalVoiceHistory(userId);
  if (!legacy || legacy.length === 0) return [];
  const converted: ChatMessage[] = [];
  // Legacy entries are newest-first; reverse to chronological order
  for (const entry of [...legacy].reverse()) {
    const isEn = entry.queryLanguage === 'en';
    converted.push({
      id: `${entry.id}-u`,
      sender: 'user',
      timestamp: entry.timestamp,
      text: entry.query,
      detectedLanguage: entry.queryLanguage,
    });
    converted.push({
      id: `${entry.id}-a`,
      sender: 'assistant',
      timestamp: entry.timestamp,
      text: isEn ? entry.solution.descriptionEn : entry.solution.descriptionHi,
      textHi: entry.solution.descriptionHi,
      detectedLanguage: entry.queryLanguage,
      spokenResponse: isEn ? entry.solution.descriptionEn : entry.solution.descriptionHi,
      verdictCallout: {
        type: 'info',
        title: isEn ? entry.solution.titleEn : entry.solution.titleHi,
        titleEn: entry.solution.titleEn,
        titleHi: entry.solution.titleHi,
        description: isEn ? entry.solution.descriptionEn : entry.solution.descriptionHi,
        descriptionEn: entry.solution.descriptionEn,
        descriptionHi: entry.solution.descriptionHi,
      },
    });
  }
  return converted;
}

export function useVoiceCopilot(options: UseVoiceCopilotOptions = {}) {
  const {
    language,
    location,
    weather,
    networkMode,
    user,
    playSpeech,
    stopSpeech,
    isPlayingAudio,
    speechRate,
    setSpeechRate,
  } = useApp();

  const {
    preferredLanguage,
    initialDraft = '',
    clearDraftOnSubmit = false,
    autoSpeak = 'voice-only',
    emptySpeechBehavior = 'ignore',
    fallbackOnVoiceError = false,
    permissionErrorMode = 'alert',
    pauseTimeoutMs = 3000,
    initialTimeoutMs = 15000,
    maxDurationMs,
    minAudioBytes = 100,
    listeningPlaceholder,
    analyzingPlaceholder,
    degradedAlertText,
    onExchangeComplete,
  } = options;

  const activeLang: 'hi' | 'en' = preferredLanguage ?? language;
  const weatherCurrent = weather.current;
  const consensusScore = weather.consensus?.confidenceScore;

  const [messages, setMessages] = useState<ChatMessage[]>(() => [createCopilotGreeting(location)]);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  const hasHydratedRef = useRef(false);
  const [historySyncedToCloud, setHistorySyncedToCloud] = useState(false);

  const [draftText, setDraftText] = useState<string>(initialDraft);
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0);
  const [listeningTimerSeconds, setListeningTimerSeconds] = useState(0);
  const [latestExchange, setLatestExchange] = useState<CopilotExchangeResult | null>(null);

  // Hydrate unified conversation history from localStorage + Supabase
  useEffect(() => {
    let active = true;
    const localMsgs = loadLocalCopilotHistory(user?.id);
    const hasRealLocal = localMsgs.some((m) => !m.id.startsWith('init-'));

    let initialMsgs = localMsgs;
    if (!hasRealLocal) {
      const migrated = migrateLegacyVoiceToMessages(user?.id);
      if (migrated.length > 0) {
        initialMsgs = [createCopilotGreeting(location), ...migrated];
        saveLocalCopilotHistory(initialMsgs, user?.id);
      }
    }

    if (initialMsgs.length > 0) {
      setMessages(initialMsgs);
    }
    hasHydratedRef.current = true;

    if (!user?.id || networkMode === 'degraded') {
      setHistorySyncedToCloud(false);
      return;
    }

    fetchRemoteCopilotHistory(user.id).then((remoteMsgs) => {
      if (!active || !remoteMsgs) return;
      const nonInitLocal = initialMsgs.filter((m) => !m.id.startsWith('init-'));

      if (remoteMsgs.length > 0) {
        const mergedMap = new Map<string, ChatMessage>();
        for (const m of remoteMsgs) mergedMap.set(m.id, m);
        for (const m of nonInitLocal) {
          if (!mergedMap.has(m.id)) mergedMap.set(m.id, m);
        }
        const merged = Array.from(mergedMap.values());
        setMessages(merged);
        saveLocalCopilotHistory(merged, user.id);

        const missingInRemote = nonInitLocal.filter(
          (m) => !remoteMsgs.some((r) => r.id === m.id)
        );
        if (missingInRemote.length > 0) {
          upsertRemoteCopilotMessages(user.id, missingInRemote);
        }
      } else if (nonInitLocal.length > 0) {
        upsertRemoteCopilotMessages(user.id, nonInitLocal);
      }
      setHistorySyncedToCloud(true);
    });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, networkMode]);

  // Persist messages locally whenever conversation updates
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    saveLocalCopilotHistory(messages, user?.id);
  }, [messages, user?.id]);

  // Elapsed timer while microphone is active
  useEffect(() => {
    if (!isListening) return;
    const interval = setInterval(() => {
      setListeningTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isListening]);

  const qaPairs = useMemo<CopilotQaPair[]>(() => {
    const pairs: CopilotQaPair[] = [];
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.sender !== 'user') continue;
      const nextMsg = messages[i + 1];
      if (!nextMsg || nextMsg.sender !== 'assistant') continue;
      const detectedLang: 'hi' | 'en' =
        nextMsg.detectedLanguage ||
        msg.detectedLanguage ||
        (DEVANAGARI_RE.test(msg.text) ? 'hi' : 'en');
      pairs.push({
        id: nextMsg.id,
        query: msg.text,
        timestamp: msg.timestamp,
        detectedLanguage: detectedLang,
        userMessage: msg,
        assistantMessage: nextMsg,
        solution: chatMessageToVoiceSolution(nextMsg),
      });
    }
    return pairs.reverse();
  }, [messages]);

  const speakText = useCallback(
    (text: string, lang?: 'hi-IN' | 'en-IN', rate?: number) => {
      if (!text) return;
      SpeechHandler.prewarmAudio();
      const hasDev = DEVANAGARI_RE.test(text);
      const targetLang = lang || (hasDev ? 'hi-IN' : 'en-IN');
      playSpeech(text, targetLang, rate ?? speechRate);
    },
    [playSpeech, speechRate]
  );

  const toggleSpeakText = useCallback(
    (text: string, lang?: 'hi-IN' | 'en-IN', rate?: number) => {
      SpeechHandler.prewarmAudio();
      if (isPlayingAudio || SpeechHandler.isCurrentlySpeaking()) {
        stopSpeech();
      } else {
        speakText(text, lang, rate);
      }
    },
    [isPlayingAudio, speakText, stopSpeech]
  );

  const speakMessage = useCallback(
    (msg: ChatMessage, explicitLang?: 'hi' | 'en') => {
      const targetUiLang = explicitLang || activeLang;
      const resolved = resolveCopilotSpeech(msg, msg.text || '', targetUiLang);
      const textToSpeak = resolved.spokenReply || resolved.displayReply || msg.text;
      if (textToSpeak) {
        speakText(textToSpeak, resolved.isHi ? 'hi-IN' : 'en-IN');
      }
    },
    [activeLang, speakText]
  );

  const appendAndSyncPair = useCallback(
    (userMsg: ChatMessage, assistantMsg: ChatMessage) => {
      setMessages((prev) => {
        const next = [...prev, userMsg, assistantMsg];
        saveLocalCopilotHistory(next, user?.id);
        return next;
      });
      if (user?.id && networkMode !== 'degraded') {
        upsertRemoteCopilotMessages(user.id, [userMsg, assistantMsg]).then((ok) => {
          if (ok) setHistorySyncedToCloud(true);
        });
      }
    },
    [networkMode, user?.id]
  );

  const finalizeExchange = useCallback(
    (
      query: string,
      userMsg: ChatMessage,
      assistantMsg: ChatMessage,
      detectedLang: 'hi' | 'en',
      fromAudio: boolean
    ) => {
      appendAndSyncPair(userMsg, assistantMsg);

      const resolved = resolveCopilotSpeech(assistantMsg, query, activeLang);
      const solution = chatMessageToVoiceSolution(assistantMsg);
      const result: CopilotExchangeResult = {
        query,
        message: assistantMsg,
        solution,
        detectedLang,
        isHi: resolved.isHi,
        displayReply: resolved.displayReply,
        spokenReply: resolved.spokenReply,
        fromAudio,
      };

      setLatestExchange(result);
      onExchangeComplete?.(result);

      const shouldSpeak =
        autoSpeak === 'always' || (autoSpeak === 'voice-only' && fromAudio);
      if (shouldSpeak && resolved.spokenReply) {
        speakText(resolved.spokenReply, resolved.isHi ? 'hi-IN' : 'en-IN');
      }
    },
    [activeLang, appendAndSyncPair, autoSpeak, onExchangeComplete, speakText]
  );

  const submitTextQuery = useCallback(
    async (
      queryText?: string,
      explicitLang?: 'hi' | 'en'
    ): Promise<boolean> => {
      if (isListening) {
        await SpeechHandler.stopListening(false);
        setIsListening(false);
        setAudioVolume(0);
      }

      const clean = (queryText ?? draftText ?? '').trim();
      if (!clean || isListeningPlaceholder(clean)) {
        return false;
      }

      const detectedLang = explicitLang || detectQueryLanguage(clean);
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        sender: 'user',
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        text: clean,
        detectedLanguage: detectedLang,
      };

      if (clearDraftOnSubmit) {
        setDraftText('');
      } else {
        setDraftText(clean);
      }

      setIsProcessing(true);
      try {
        const assistantMsg = await askClimateCopilot(
          clean,
          [...messagesRef.current, userMsg],
          location,
          weatherCurrent,
          detectedLang,
          consensusScore
        );
        finalizeExchange(clean, userMsg, assistantMsg, detectedLang, false);
        return true;
      } catch (err) {
        console.warn('[useVoiceCopilot] submitTextQuery error:', err);
        return false;
      } finally {
        setIsProcessing(false);
      }
    },
    [
      clearDraftOnSubmit,
      consensusScore,
      draftText,
      finalizeExchange,
      isListening,
      location,
      weatherCurrent,
    ]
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
          (activeLang === 'hi'
            ? 'धीमे 2G नेटवर्क में वॉयस इनपुट सीमित है।'
            : 'Voice paused in 2G mode.')
      );
      return;
    }

    const listeningLangCode = activeLang === 'hi' ? 'hi-IN' : 'en-IN';
    const placeholder =
      listeningPlaceholder ||
      (activeLang === 'hi' ? 'सुन रहा है... कृपया बोलिए' : 'Listening... please speak now');

    setListeningTimerSeconds(0);
    setIsListening(true);
    setAudioVolume(0);
    setDraftText(placeholder);

    await SpeechHandler.startListening({
      onResult: async (rawTranscript, audioBlob) => {
        setIsListening(false);
        setAudioVolume(0);

        const cleanText = rawTranscript ? rawTranscript.trim() : '';
        if (cleanText && !isListeningPlaceholder(cleanText)) {
          const detected = detectQueryLanguage(cleanText);
          setDraftText(cleanText);
          await submitTextQuery(cleanText, detected);
          return;
        }

        if (audioBlob && audioBlob.size > minAudioBytes) {
          setIsProcessing(true);
          setDraftText(
            analyzingPlaceholder ||
              (activeLang === 'hi'
                ? 'आवाज़ का विश्लेषण हो रहा है...'
                : 'Analyzing spoken query...')
          );
          try {
            const voiceResult = await askClimateCopilotWithAudio(
              audioBlob,
              location,
              weatherCurrent,
              activeLang,
              consensusScore
            );
            const transcription =
              voiceResult.transcription?.trim() ||
              (activeLang === 'hi' ? 'वॉयस प्रश्न' : 'Voice Query');
            const detectedLang: 'hi' | 'en' =
              voiceResult.message.detectedLanguage === 'en' ||
              voiceResult.message.detectedLanguage === 'hi'
                ? voiceResult.message.detectedLanguage
                : DEVANAGARI_RE.test(transcription)
                ? 'hi'
                : detectQueryLanguage(transcription);

            const userMsg: ChatMessage = {
              id: `user-${Date.now()}`,
              sender: 'user',
              timestamp: new Date().toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              }),
              text: transcription,
              detectedLanguage: detectedLang,
            };

            setDraftText(clearDraftOnSubmit ? '' : transcription);
            finalizeExchange(transcription, userMsg, voiceResult.message, detectedLang, true);
          } catch (err) {
            console.warn('[useVoiceCopilot] Audio query error:', err);
            if (clearDraftOnSubmit) setDraftText('');
          } finally {
            setIsProcessing(false);
          }
          return;
        }

        if (emptySpeechBehavior === 'default-query') {
          const defaultPrompt =
            activeLang === 'en'
              ? "Today's weather and crop advisory"
              : 'आज का मौसम और फसल परामर्श';
          await submitTextQuery(defaultPrompt, activeLang);
        } else if (emptySpeechBehavior === 'advisory') {
          const advisoryHi = `आज आपके क्षेत्र में तापमान ${weatherCurrent?.temperature || 31}°C और आर्द्रता ${weatherCurrent?.relativeHumidity || 65}% है। सामान्य कृषि कार्य कर सकते हैं।`;
          const advisoryEn = `Today in your area temperature is ${weatherCurrent?.temperature || 31}°C with ${weatherCurrent?.relativeHumidity || 65}% humidity. Normal field activities can proceed.`;
          const queryText =
            activeLang === 'hi'
              ? 'मौसम सलाह (आवाज़ नहीं सुनी गई)'
              : 'Weather Advisory (No speech detected)';
          const advisoryText = activeLang === 'hi' ? advisoryHi : advisoryEn;
          const nowTime = new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          });
          const userMsg: ChatMessage = {
            id: `user-${Date.now()}`,
            sender: 'user',
            timestamp: nowTime,
            text: queryText,
            detectedLanguage: activeLang,
          };
          const assistantMsg: ChatMessage = {
            id: `advisory-${Date.now()}`,
            sender: 'assistant',
            timestamp: nowTime,
            text: advisoryText,
            textHi: advisoryHi,
            spokenResponse: advisoryText,
            detectedLanguage: activeLang,
          };
          setDraftText(queryText);
          finalizeExchange(queryText, userMsg, assistantMsg, activeLang, false);
        } else {
          setDraftText('');
        }
      },
      onError: (err) => {
        setIsListening(false);
        setAudioVolume(0);
        const errMsg = typeof err === 'string' ? err : err?.message || '';
        const isPermissionError =
          errMsg.includes('permission') ||
          errMsg.includes('not-allowed') ||
          errMsg.includes('denied');

        if (isPermissionError) {
          const permMsg =
            activeLang === 'hi'
              ? 'कृपया ब्राउज़र में माइक्रोफ़ोन की अनुमति (Permission) प्रदान करें।'
              : 'Please allow microphone access in your browser settings.';
          if (permissionErrorMode === 'alert') {
            alert(permMsg);
          } else {
            setDraftText(permMsg);
          }
          return;
        }

        if (fallbackOnVoiceError) {
          const isEn = activeLang === 'en';
          const fallbackText = isEn
            ? `Atmospheric conditions for ${location.name} show temperature at ${weatherCurrent.temperature}°C with ${weatherCurrent.relativeHumidity}% humidity. Farm operations can safely proceed during morning hours.`
            : `${location.nameHi || location.name} में तापमान ${weatherCurrent.temperature}°C एवं आर्द्रता ${weatherCurrent.relativeHumidity}% है। सुबह के समय खेत का कार्य सुरक्षित रूप से किया जा सकता है।`;
          speakText(fallbackText, isEn ? 'en-IN' : 'hi-IN');
        } else if (clearDraftOnSubmit) {
          setDraftText('');
        }
      },
      onInterim: (interim) => {
        if (interim && interim.trim()) {
          setDraftText(interim);
        }
      },
      onVolumeChange: (vol) => {
        setAudioVolume(vol);
      },
      lang: listeningLangCode,
      pauseTimeoutMs,
      initialTimeoutMs,
      maxDurationMs,
    });
  }, [
    activeLang,
    analyzingPlaceholder,
    clearDraftOnSubmit,
    consensusScore,
    degradedAlertText,
    emptySpeechBehavior,
    fallbackOnVoiceError,
    finalizeExchange,
    initialTimeoutMs,
    isListening,
    listeningPlaceholder,
    location,
    maxDurationMs,
    minAudioBytes,
    networkMode,
    pauseTimeoutMs,
    permissionErrorMode,
    speakText,
    submitTextQuery,
    weatherCurrent,
  ]);

  const clearHistory = useCallback(async () => {
    clearLocalCopilotHistory(user?.id);
    clearLocalVoiceHistory(user?.id);
    if (user?.id && networkMode !== 'degraded') {
      await clearRemoteCopilotHistory(user.id);
    }
    const fresh = [createCopilotGreeting(location)];
    setMessages(fresh);
    setLatestExchange(null);
    saveLocalCopilotHistory(fresh, user?.id);
  }, [location, networkMode, user?.id]);

  const exportTranscript = useCallback(() => {
    const text = messagesRef.current
      .map((m) => `[${m.timestamp}] ${m.sender.toUpperCase()}:\n${m.text}\n`)
      .join('\n---\n\n');
    const blob = new Blob([text], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `climate_ai_session_${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  return {
    // Shared App Context slices
    language,
    location,
    weather,
    networkMode,
    user,
    isPlayingAudio,
    speechRate,
    setSpeechRate,
    // Conversation & persistence
    messages,
    qaPairs,
    latestExchange,
    historySyncedToCloud,
    clearHistory,
    exportTranscript,
    // Input & voice state
    draftText,
    setDraftText,
    isListening,
    isProcessing,
    audioVolume,
    listeningTimerSeconds,
    // Actions
    toggleListening,
    submitTextQuery,
    speakText,
    toggleSpeakText,
    speakMessage,
    stopSpeech,
  };
}
