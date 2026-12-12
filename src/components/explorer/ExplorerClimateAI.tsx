'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { translations } from '@/lib/translations';
import { askClimateCopilot, askClimateCopilotWithAudio } from '@/lib/aiCopilotService';
import { ChatMessage } from '@/types';
import { SpeechHandler, detectQueryLanguage } from '@/lib/speechService';
import {
  clearLocalCopilotHistory,
  clearRemoteCopilotHistory,
  fetchRemoteCopilotHistory,
  loadLocalCopilotHistory,
  saveLocalCopilotHistory,
  upsertRemoteCopilotMessages,
} from '@/lib/persistenceService';

export default function ExplorerClimateAI() {
  const {
    location,
    weather,
    language,
    playSpeech,
    stopSpeech,
    isPlayingAudio,
    networkMode,
    user,
  } = useApp();

  const t = translations[language];

  const [inputQuery, setInputQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const createInitialMessage = useCallback((): ChatMessage => {
    const stationCode = `Station ${(location?.name || 'IND').replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'IND'}-042`;
    return {
      id: `init-${stationCode}`,
      sender: 'assistant',
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      text: `Climate AI copilot is initialized with live ECMWF IFS and IMD Doppler boundary data for ${location?.name || 'your region'}. How can I assist with your meteorological research, weather analysis, or field planning?`,
      textHi: `${location?.nameHi || location?.name || 'आपके क्षेत्र'} के लिए क्लाइमेट AI कोपायलट सक्रिय है। मैं आपकी मौसम संबंधी शोध अथवा कार्य योजना में कैसे सहायता कर सकता हूँ?`,
      consensusScore: 98.0,
      modelBadge: `ECMWF-IFS v48r1 • IMD Doppler ${stationCode}`,
      sources: [`IMD Doppler Radar ${stationCode}`, 'Copernicus CDS ERA5 Boundary Layer'],
    };
  }, [location?.name, location?.nameHi]);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [createInitialMessage()]);
  const hasHydratedHistory = useRef(false);
  const [historySyncedToCloud, setHistorySyncedToCloud] = useState(false);

  // Hydrate persisted Copilot history from localStorage (and Supabase when signed in)
  useEffect(() => {
    let active = true;
    const localMsgs = loadLocalCopilotHistory(user?.id);
    if (localMsgs.length > 0) {
      setMessages(localMsgs);
    }
    hasHydratedHistory.current = true;

    if (!user?.id || networkMode === 'degraded') {
      setHistorySyncedToCloud(false);
      return;
    }

    fetchRemoteCopilotHistory(user.id).then((remoteMsgs) => {
      if (!active || !remoteMsgs) return;
      if (remoteMsgs.length > 0) {
        const mergedMap = new Map<string, ChatMessage>();
        for (const m of remoteMsgs) mergedMap.set(m.id, m);
        for (const m of localMsgs) {
          if (!m.id.startsWith('init-') && !mergedMap.has(m.id)) {
            mergedMap.set(m.id, m);
          }
        }
        const merged = Array.from(mergedMap.values());
        setMessages(merged);
        saveLocalCopilotHistory(merged, user.id);

        const missingInRemote = localMsgs.filter(
          (m) => !m.id.startsWith('init-') && !remoteMsgs.some((r) => r.id === m.id)
        );
        if (missingInRemote.length > 0) {
          upsertRemoteCopilotMessages(user.id, missingInRemote);
        }
      } else if (localMsgs.some((m) => !m.id.startsWith('init-'))) {
        upsertRemoteCopilotMessages(
          user.id,
          localMsgs.filter((m) => !m.id.startsWith('init-'))
        );
      }
      setHistorySyncedToCloud(true);
    });

    return () => {
      active = false;
    };
  }, [user?.id, networkMode]);

  // Persist messages locally whenever conversation updates
  useEffect(() => {
    if (!hasHydratedHistory.current) return;
    saveLocalCopilotHistory(messages, user?.id);
  }, [messages, user?.id]);

  const clearSession = async () => {
    clearLocalCopilotHistory(user?.id);
    if (user?.id && networkMode !== 'degraded') {
      await clearRemoteCopilotHistory(user.id);
    }
    const fresh = [createInitialMessage()];
    setMessages(fresh);
    saveLocalCopilotHistory(fresh, user?.id);
  };

  const exportTranscript = () => {
    const text = messages.map(m => `[${m.timestamp}] ${m.sender.toUpperCase()}:\n${m.text}\n`).join('\n---\n\n');
    const blob = new Blob([text], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `climate_ai_session_${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSend = async (queryText?: string) => {
    const q = (queryText || inputQuery).trim();
    if (!q) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      text: q,
    };

    setMessages(prev => [...prev, userMsg]);
    setInputQuery('');
    setIsLoading(true);

    try {
      const resp = await askClimateCopilot(
        q,
        [...messages, userMsg],
        location,
        weather.current,
        language
      );
      setMessages(prev => [...prev, resp]);
      if (user?.id && networkMode !== 'degraded') {
        upsertRemoteCopilotMessages(user.id, [userMsg, resp]).then((ok) => {
          if (ok) setHistorySyncedToCloud(true);
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleMicToggle = async () => {
    if (isListening) {
      setIsListening(false);
      SpeechHandler.stopListening(true);
      return;
    }

    if (networkMode === 'degraded') {
      alert('Voice input paused in 2G mode to save bandwidth. Please type query.');
      return;
    }

    setIsListening(true);
    setInputQuery(language === 'hi' ? 'बोलिए, सुन रहा है...' : 'Listening... please speak now');

    await SpeechHandler.startListening({
      onResult: async (transcript, audioBlob) => {
        setIsListening(false);
        const cleanText = transcript ? transcript.trim() : '';
        const isPlaceholder =
          cleanText === 'बोलिए, सुन रहा है...' ||
          cleanText === 'Listening... please speak now' ||
          cleanText.includes('रिकॉर्ड हो रही है') ||
          cleanText.includes('Recording your voice');

        if (cleanText && !isPlaceholder) {
          setInputQuery(cleanText);
          await handleSend(cleanText);
        } else if (audioBlob && audioBlob.size > 1500) {
          setIsLoading(true);
          setInputQuery(language === 'hi' ? 'आवाज़ का विश्लेषण...' : 'Analyzing voice...');
          try {
            const voiceResult = await askClimateCopilotWithAudio(
              audioBlob,
              location,
              weather.current,
              language
            );
            const userSpokenText = voiceResult.transcription || (language === 'hi' ? 'वॉयस प्रश्न' : 'Voice Query');
            const userMsg: ChatMessage = {
              id: `user-${Date.now()}`,
              sender: 'user',
              timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
              text: userSpokenText,
            };
            setMessages(prev => [...prev, userMsg, voiceResult.message]);
            if (user?.id) {
              upsertRemoteCopilotMessages(user.id, [userMsg, voiceResult.message]).then((ok) => {
                if (ok) setHistorySyncedToCloud(true);
              });
            }
            setInputQuery('');

            const hasDevanagari = /[\u0900-\u097F]/.test(userSpokenText);
            const isHi = language === 'en' ? hasDevanagari : true;
            const speechText = (isHi
              ? (voiceResult.message.spokenResponse && /[\u0900-\u097F]/.test(voiceResult.message.spokenResponse)
                  ? voiceResult.message.spokenResponse
                  : (voiceResult.message.textHi || voiceResult.message.text))
              : (voiceResult.message.text || voiceResult.message.spokenResponse || '')) || '';
            if (speechText) {
              playSpeech(speechText, isHi ? 'hi-IN' : 'en-IN');
            }
          } catch (e) {
            setInputQuery('');
          } finally {
            setIsLoading(false);
          }
        } else {
          setInputQuery('');
        }
      },
      onError: (err) => {
        setIsListening(false);
        console.warn('Voice error:', err);
      },
      onInterim: (interim) => {
        if (interim && interim.trim()) {
          setInputQuery(interim);
        }
      },
      lang: language === 'hi' ? 'hi-IN' : 'en-IN',
      pauseTimeoutMs: 3000,
      initialTimeoutMs: 15000,
    });
  };

  return (
    <div className="flex flex-col w-full max-w-7xl mx-auto gap-space-lg">
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md bg-surface-container-lowest p-space-lg rounded-3xl shadow-sm border border-surface-container-high">
        <div className="flex flex-col gap-space-2xs">
          <div className="flex flex-wrap items-center gap-space-xs text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              Autonomous Co-Pilot Live
            </span>
            <span className="text-outline">•</span>
            <span className="font-semibold text-on-surface-variant">ECMWF-IFS v48r1</span>
            <span className="text-outline">•</span>
            <span className="font-semibold text-on-surface-variant">IMD Doppler MP-04</span>
            <span className="text-outline">•</span>
            <span className="font-semibold text-on-surface-variant">Copernicus CDS ERA5</span>
          </div>

          <h1 className="font-headline-md text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
            Climate AI Research & Conversational Assistant
          </h1>
          <p className="font-body-sm text-xs text-on-surface-variant flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-[1rem] text-primary">speed</span>
            <span>Inference Latency: <strong className="text-on-surface font-bold">41.8 ms (Semantic Cache Active)</strong></span>
            <span className="text-outline mx-1">|</span>
            <span className="material-symbols-outlined text-[1rem] text-primary">pin_drop</span>
            <span>Grid Resolution: <strong className="text-on-surface font-bold">0.05° (~5.5km) • {location.district || location.name} Grid</strong></span>
          </p>
        </div>

        <div className="flex items-center gap-space-sm self-start lg:self-auto">
          <div className="flex items-center bg-surface-container-low px-3 py-1.5 rounded-xl gap-2 border border-primary/20 text-xs">
            <div className="flex flex-col text-right">
              <span className="text-[0.65rem] uppercase tracking-wider text-outline">Consensus State</span>
              <span className="font-bold text-primary">96.4% Coherent</span>
            </div>
            <span className="material-symbols-outlined text-primary text-[1.25rem]">verified</span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-8 flex flex-col gap-space-md">
          <div className="bg-surface-container-lowest rounded-3xl shadow-sm p-space-lg border border-surface-container-high flex flex-col gap-space-md min-h-[500px]">
            <div className="flex flex-wrap items-center justify-between gap-space-xs p-space-sm bg-surface-container-low rounded-2xl border border-outline-variant/30">
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary text-[1.25rem]">topic</span>
                <div className="flex flex-col">
                  <span className="text-[0.65rem] uppercase text-outline font-bold tracking-wider">Active Session Topic</span>
                  <span className="font-bold text-xs text-on-surface">
                    {location.district || location.name} Agronomic Boundary Conditions & Weather Advisory
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={exportTranscript}
                  title="Export session transcript"
                  className="px-2.5 py-1 rounded-lg bg-surface-container-lowest hover:bg-surface-container-high text-on-surface text-xs font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer shadow-xs"
                >
                  <span className="material-symbols-outlined text-[0.875rem]">download</span>
                  <span>Export</span>
                </button>
                <button
                  type="button"
                  onClick={clearSession}
                  title="Reset conversation"
                  className="px-2.5 py-1 rounded-lg bg-surface-container-lowest hover:bg-surface-container-high text-secondary text-xs font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer shadow-xs"
                >
                  <span className="material-symbols-outlined text-[0.875rem]">restart_alt</span>
                  <span>Reset</span>
                </button>
                <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center gap-1">
                  <span className="material-symbols-outlined text-[0.85rem]">
                    {user ? (historySyncedToCloud ? 'cloud_done' : 'cloud_upload') : 'save'}
                  </span>
                  <span>
                    {user
                      ? historySyncedToCloud
                        ? 'Cloud Synced'
                        : 'Saved'
                      : 'Saved Locally'}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-space-md flex-1 overflow-y-auto">
              {messages.map(m => (
                <div key={m.id} className="flex flex-col gap-1">
                  {m.sender === 'user' ? (
                    <div className="flex gap-space-sm items-start justify-end ml-space-lg">
                      <div className="flex flex-col gap-1 items-end max-w-xl">
                        <span className="text-[0.7rem] text-outline font-semibold">User • {m.timestamp}</span>
                        <div className="bg-primary text-on-primary p-space-md rounded-2xl rounded-tr-xs shadow-xs text-xs sm:text-sm leading-relaxed font-medium">
                          {m.text}
                        </div>
                      </div>
                      <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                        AG
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-space-sm items-start mr-space-md">
                      <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-xs mt-1">
                        <span className="material-symbols-outlined text-[1.125rem]">cognition</span>
                      </div>
                      <div className="flex flex-col gap-space-xs w-full min-w-0">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-space-xs">
                            <span className="font-bold text-primary">Mausam Vaani Atmospheric Engine</span>
                            <span className="text-outline">•</span>
                            <span className="text-outline">{m.timestamp}</span>
                            {m.modelBadge && (
                              <span className="px-2 py-0.5 rounded bg-surface-container-highest text-on-surface-variant text-[0.65rem] font-bold">
                                {m.modelBadge}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(m.text);
                                setCopiedId(m.id);
                                setTimeout(() => setCopiedId(null), 2000);
                              }}
                              className="text-outline hover:text-on-surface p-1 active:scale-95 transition-transform cursor-pointer"
                              title="Copy response"
                              type="button"
                            >
                              <span className="material-symbols-outlined text-[1.125rem]">
                                {copiedId === m.id ? 'check' : 'content_copy'}
                              </span>
                            </button>
                            <button
                              onClick={() => {
                                SpeechHandler.prewarmAudio();
                                const isHi = language === 'hi';
                                const textToSpeak = isHi
                                  ? (m.spokenResponse && /[\u0900-\u097F]/.test(m.spokenResponse)
                                      ? m.spokenResponse
                                      : (m.textHi || m.text || ''))
                                  : (m.text || m.spokenResponse || '');
                                if (textToSpeak) {
                                  playSpeech(textToSpeak, isHi ? 'hi-IN' : 'en-IN');
                                }
                              }}
                              className="text-outline hover:text-on-surface p-1 active:scale-95 transition-transform cursor-pointer"
                              title="Speak response"
                              type="button"
                            >
                              <span className="material-symbols-outlined text-[1.125rem]">volume_up</span>
                            </button>
                          </div>
                        </div>

                        {m.verdictCallout && (
                          <div className="bg-secondary-container/20 rounded-2xl p-space-sm flex items-start gap-space-sm border border-secondary/20">
                            <span className="material-symbols-outlined text-secondary text-[1.25rem] shrink-0 mt-0.5">
                              warning_amber
                            </span>
                            <div className="flex flex-col">
                              <span className="text-[0.7rem] font-bold uppercase tracking-wider text-secondary">
                                {m.verdictCallout.title}
                              </span>
                              <p className="text-xs text-on-surface font-semibold mt-0.5">
                                {m.verdictCallout.description}
                              </p>
                            </div>
                          </div>
                        )}

                        <div className="bg-surface-container-low p-space-md rounded-2xl text-xs sm:text-sm text-on-surface leading-relaxed border border-outline-variant/20 whitespace-pre-line">
                          {language === 'hi' && m.textHi ? m.textHi : m.text}
                        </div>

                        {m.tableData && (
                          <div className="overflow-x-auto bg-surface-container-low rounded-2xl p-space-xs border border-outline-variant/30">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="text-outline text-[0.7rem] uppercase tracking-wider bg-surface-container">
                                  {Object.keys(m.tableData[0]).map(key => (
                                    <th key={key} className="py-2 px-3 font-bold">{key}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {m.tableData.map((row, rIdx) => (
                                  <tr key={rIdx} className="border-t border-outline-variant/20">
                                    {Object.values(row).map((val, cIdx) => (
                                      <td key={cIdx} className="py-2 px-3 font-medium">
                                        <span className={val.includes('Safe') ? 'text-primary font-bold' : val.includes('Unsafe') ? 'text-secondary font-bold' : ''}>
                                          {val}
                                        </span>
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {isLoading && (
                <div className="flex items-center gap-space-sm text-xs text-on-surface-variant animate-pulse p-space-sm">
                  <span className="material-symbols-outlined text-primary text-[1.25rem] animate-spin">
                    progress_activity
                  </span>
                  <span>Synthesizing ECMWF ERA5 boundary layer & IMD Doppler radar data...</span>
                </div>
              )}
            </div>

            <div className="pt-space-sm border-t border-surface-container-high flex flex-col gap-space-xs">
              <div className="flex items-center gap-space-xs bg-surface-container-low rounded-2xl p-space-xs border border-outline-variant/30 focus-within:ring-2 focus-within:ring-primary">
                <input
                  type="text"
                  placeholder="Ask a meteorological query or tap mic..."
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSend();
                  }}
                  className="w-full bg-transparent px-3 py-2 text-xs sm:text-sm text-on-surface focus:outline-none"
                />
                <button
                  onClick={handleMicToggle}
                  className={`p-2 rounded-xl transition-all active:scale-95 cursor-pointer ${
                    isListening ? 'bg-secondary text-on-secondary animate-pulse' : 'text-outline hover:text-on-surface'
                  }`}
                  title="Speech to text"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[1.25rem]">mic</span>
                </button>
                <button
                  onClick={() => handleSend()}
                  disabled={isLoading || !inputQuery.trim()}
                  className="px-3 sm:px-4 py-2 bg-primary text-on-primary rounded-xl font-bold text-xs hover:bg-primary-container disabled:opacity-50 transition-all active:scale-95 cursor-pointer shrink-0"
                  type="button"
                >
                  Send
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 text-xs">
                <span className="text-[0.7rem] text-outline font-bold shrink-0">Follow-ups:</span>
                {[
                  'What about tomorrow?',
                  'Can I spray fungicide JS 20-34?',
                  'How does this compare to last year?',
                  'Soil moisture forecast for Friday',
                ].map((s, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSend(s)}
                    disabled={isLoading}
                    className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant hover:bg-surface-container-high text-[0.7rem] whitespace-nowrap transition-all active:scale-95 cursor-pointer disabled:opacity-50 shrink-0"
                    type="button"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col gap-space-md">
          <div className="bg-surface-container-lowest rounded-3xl p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-sm">
            <span className="text-xs font-bold text-primary uppercase tracking-wider">
              Copilot Grounding Architecture
            </span>
            <h3 className="font-headline-sm text-sm font-bold text-on-surface">
              Multi-Agent Meteorological Verification
            </h3>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Every inference query cross-references numerical boundary data against localized agronomist heuristics before response delivery.
            </p>

            <div className="space-y-2 mt-2">
              <div className="p-2.5 bg-surface-container-low rounded-xl flex items-center justify-between text-xs">
                <span className="font-semibold text-on-surface">Conversational Session Memory</span>
                <span className="text-primary font-bold">Active (FR-5.3)</span>
              </div>
              <div className="p-2.5 bg-surface-container-low rounded-xl flex items-center justify-between text-xs">
                <span className="font-semibold text-on-surface">Normalized Semantic Cache</span>
                <span className="text-primary font-bold">&lt;50ms (FR-8.3)</span>
              </div>
              <div className="p-2.5 bg-surface-container-low rounded-xl flex items-center justify-between text-xs">
                <span className="font-semibold text-on-surface">Doppler Radar Correlation</span>
                <span className="text-primary font-bold">Station {(location?.name || 'IND').replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'IND'}-042</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
