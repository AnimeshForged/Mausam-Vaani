'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { useVoiceCopilot } from '@/lib/useVoiceCopilot';

const FOLLOW_UP_PROMPTS = {
  en: [
    'What about tomorrow?',
    'Is it safe to spray fungicide?',
    'How does this compare to last year?',
    'Soil moisture forecast for Friday',
  ],
  hi: [
    'कल का मौसम कैसा रहेगा?',
    'क्या अभी फफूंदनाशक का छिड़काव सुरक्षित है?',
    'पिछले वर्ष की तुलना में इस बार कैसा मौसम है?',
    'शुक्रवार के लिए मिट्टी की नमी का पूर्वानुमान',
  ],
};

export default function ExplorerClimateAI() {
  const { language: appLanguage } = useApp();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);

  const {
    language,
    location,
    weather,
    user,
    messages,
    historySyncedToCloud,
    clearHistory,
    exportTranscript,
    draftText: inputQuery,
    setDraftText: setInputQuery,
    isListening,
    isProcessing: isLoading,
    toggleListening,
    submitTextQuery,
    speakMessage,
  } = useVoiceCopilot({
    clearDraftOnSubmit: true,
    autoSpeak: 'voice-only',
    emptySpeechBehavior: 'ignore',
    fallbackOnVoiceError: false,
    permissionErrorMode: 'alert',
    minAudioBytes: 1500,
    degradedAlertText:
      appLanguage === 'hi'
        ? 'डेटा बचाने के लिए 2G मोड में वॉइस इनपुट रोका गया है। कृपया अपना प्रश्न टाइप करें।'
        : 'Voice input paused in 2G mode to save bandwidth. Please type query.',
  });

  const isHi = language === 'hi';
  const locationLabel = isHi
    ? location.nameHi || location.name
    : location.district || location.name;
  const coordLabel = `${location.lat.toFixed(2)}°N, ${location.lng.toFixed(2)}°E`;
  const primaryModel = weather?.consensus?.primarySource || 'ECMWF IFS';
  const secondaryModel = weather?.consensus?.secondarySource || 'NOAA GFS';
  const confidenceScore = weather?.consensus?.confidenceScore;

  const userDisplayName =
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email ||
    '';
  const userInitials = userDisplayName
    ? userDisplayName
        .split(/[\s@._-]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('')
    : 'U';

  const handleSend = async (queryText?: string) => {
    const q = (queryText ?? inputQuery).trim();
    if (!q) return;
    const startedAt = performance.now();
    const ok = await submitTextQuery(q, language);
    if (ok) {
      setLastLatencyMs(Math.max(1, Math.round(performance.now() - startedAt)));
    }
  };

  const followUps = isHi ? FOLLOW_UP_PROMPTS.hi : FOLLOW_UP_PROMPTS.en;
  const syncLabel = user
    ? historySyncedToCloud
      ? isHi
        ? 'क्लाउड सिंक्ड'
        : 'Cloud Synced'
      : isHi
      ? 'सहेजा गया'
      : 'Saved'
    : isHi
    ? 'लोकल सेव्ड'
    : 'Saved Locally';

  return (
    <div className="flex flex-col w-full max-w-7xl mx-auto gap-space-lg">
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md bg-surface-container-lowest p-space-lg rounded-3xl shadow-sm border border-surface-container-high">
        <div className="flex flex-col gap-space-2xs">
          <div className="flex flex-wrap items-center gap-space-xs text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              {isHi ? 'एआई को-पायलट सक्रिय' : 'Climate Co-Pilot Live'}
            </span>
            <span className="text-outline">•</span>
            <span className="font-semibold text-on-surface-variant">{primaryModel}</span>
            <span className="text-outline">•</span>
            <span className="font-semibold text-on-surface-variant">{secondaryModel}</span>
            <span className="text-outline">•</span>
            <span className="font-semibold text-on-surface-variant">{locationLabel}</span>
          </div>

          <h1 className="font-headline-md text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
            {isHi
              ? 'क्लाइमेट AI शोध और संवादात्मक सहायक'
              : 'Climate AI Research & Conversational Assistant'}
          </h1>
          <p className="font-body-sm text-xs text-on-surface-variant flex flex-wrap items-center gap-space-xs">
            <span className="material-symbols-outlined text-[1rem] text-primary" aria-hidden="true">speed</span>
            <span>
              {isHi ? 'प्रतिक्रिया समय:' : 'Response Time:'}{' '}
              <strong className="text-on-surface font-bold">
                {lastLatencyMs !== null
                  ? isHi
                    ? `${lastLatencyMs} मिसे (अंतिम उत्तर)`
                    : `${lastLatencyMs} ms (last query)`
                  : isHi
                  ? 'तैयार (लोकल कैश सक्रिय)'
                  : 'Ready (local cache enabled)'}
              </strong>
            </span>
            <span className="text-outline mx-1">|</span>
            <span className="material-symbols-outlined text-[1rem] text-primary" aria-hidden="true">pin_drop</span>
            <span>
              {isHi ? 'स्थान ग्रिड:' : 'Location Grid:'}{' '}
              <strong className="text-on-surface font-bold">
                {coordLabel} • {locationLabel}
              </strong>
            </span>
          </p>
        </div>

        <div className="flex items-center gap-space-sm self-start lg:self-auto">
          <div className="flex items-center bg-surface-container-low px-3 py-1.5 rounded-xl gap-2 border border-primary/20 text-xs">
            <div className="flex flex-col text-right">
              <span className="text-[0.65rem] uppercase tracking-wider text-outline">
                {isHi ? 'मॉडल सहमति' : 'Consensus State'}
              </span>
              <span className="font-bold text-primary">
                {typeof confidenceScore === 'number'
                  ? isHi
                    ? `${confidenceScore}% विश्वसनीय`
                    : `${confidenceScore}% Coherent`
                  : isHi
                  ? 'उपलब्ध नहीं'
                  : 'Pending'}
              </span>
            </div>
            <span className="material-symbols-outlined text-primary text-[1.25rem]" aria-hidden="true">verified</span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-8 flex flex-col gap-space-md">
          <div className="bg-surface-container-lowest rounded-3xl shadow-sm p-space-lg border border-surface-container-high flex flex-col gap-space-md min-h-[500px]">
            <div className="flex flex-wrap items-center justify-between gap-space-xs p-space-sm bg-surface-container-low rounded-2xl border border-outline-variant/30">
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-primary text-[1.25rem]" aria-hidden="true">topic</span>
                <div className="flex flex-col">
                  <span className="text-[0.65rem] uppercase text-outline font-bold tracking-wider">
                    {isHi ? 'सक्रिय सत्र विषय' : 'Active Session Topic'}
                  </span>
                  <span className="font-bold text-xs text-on-surface">
                    {isHi
                      ? `${locationLabel} कृषि-मौसम स्थितियां एवं सलाह`
                      : `${locationLabel} Agronomic Boundary Conditions & Weather Advisory`}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={exportTranscript}
                  title={isHi ? 'सत्र विवरण निर्यात करें' : 'Export session transcript'}
                  className="px-2.5 py-1 rounded-lg bg-surface-container-lowest hover:bg-surface-container-high text-on-surface text-xs font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer shadow-xs"
                >
                  <span className="material-symbols-outlined text-[0.875rem]" aria-hidden="true">download</span>
                  <span>{isHi ? 'निर्यात' : 'Export'}</span>
                </button>
                <button
                  type="button"
                  onClick={clearHistory}
                  title={isHi ? 'बातचीत रीसेट करें' : 'Reset conversation'}
                  className="px-2.5 py-1 rounded-lg bg-surface-container-lowest hover:bg-surface-container-high text-secondary text-xs font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer shadow-xs"
                >
                  <span className="material-symbols-outlined text-[0.875rem]" aria-hidden="true">restart_alt</span>
                  <span>{isHi ? 'रीसेट' : 'Reset'}</span>
                </button>
                <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center gap-1">
                  <span className="material-symbols-outlined text-[0.85rem]" aria-hidden="true">
                    {user ? (historySyncedToCloud ? 'cloud_done' : 'cloud_upload') : 'save'}
                  </span>
                  <span>{syncLabel}</span>
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-space-md flex-1 overflow-y-auto">
              {messages.map((m) => {
                const displayText = isHi && m.textHi ? m.textHi : m.text;
                const calloutTitle = m.verdictCallout
                  ? isHi
                    ? m.verdictCallout.titleHi || m.verdictCallout.title
                    : m.verdictCallout.titleEn || m.verdictCallout.title
                  : '';
                const calloutDescription = m.verdictCallout
                  ? isHi
                    ? m.verdictCallout.descriptionHi || m.verdictCallout.description
                    : m.verdictCallout.descriptionEn || m.verdictCallout.description
                  : '';

                return (
                  <div key={m.id} className="flex flex-col gap-1">
                    {m.sender === 'user' ? (
                      <div className="flex gap-space-sm items-start justify-end ml-space-lg">
                        <div className="flex flex-col gap-1 items-end max-w-xl">
                          <span className="text-[0.7rem] text-outline font-semibold">
                            {isHi ? 'उपयोगकर्ता' : 'User'} • {m.timestamp}
                          </span>
                          <div className="bg-primary text-on-primary p-space-md rounded-2xl rounded-tr-xs shadow-xs text-xs sm:text-sm leading-relaxed font-medium">
                            {m.text}
                          </div>
                        </div>
                        <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                          {userInitials}
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-space-sm items-start mr-space-md">
                        <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-xs mt-1">
                          <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">cognition</span>
                        </div>
                        <div className="flex flex-col gap-space-xs w-full min-w-0">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex flex-wrap items-center gap-space-xs">
                              <span className="font-bold text-primary">
                                {isHi
                                  ? 'मौसम वाणी वायुमंडलीय इंजन'
                                  : 'Mausam Vaani Atmospheric Engine'}
                              </span>
                              <span className="text-outline">•</span>
                              <span className="text-outline">{m.timestamp}</span>
                              {m.modelBadge && (
                                <span className="px-2 py-0.5 rounded bg-surface-container-highest text-on-surface-variant text-[0.65rem] font-bold">
                                  {m.modelBadge.replace(/\s*•\s*IMD Doppler Station\s+\S+/i, '')}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(displayText);
                                  setCopiedId(m.id);
                                  setTimeout(() => setCopiedId(null), 2000);
                                }}
                                className="text-outline hover:text-on-surface p-1 active:scale-95 transition-transform cursor-pointer"
                                title={isHi ? 'उत्तर कॉपी करें' : 'Copy response'}
                                type="button"
                              >
                                <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">
                                  {copiedId === m.id ? 'check' : 'content_copy'}
                                </span>
                              </button>
                              <button
                                onClick={() => speakMessage(m, language)}
                                className="text-outline hover:text-on-surface p-1 active:scale-95 transition-transform cursor-pointer"
                                title={isHi ? 'उत्तर सुनें' : 'Speak response'}
                                type="button"
                              >
                                <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">volume_up</span>
                              </button>
                            </div>
                          </div>

                          {m.verdictCallout && (
                            <div className="bg-secondary-container/20 rounded-2xl p-space-sm flex items-start gap-space-sm border border-secondary/20">
                              <span className="material-symbols-outlined text-secondary text-[1.25rem] shrink-0 mt-0.5" aria-hidden="true">
                                warning_amber
                              </span>
                              <div className="flex flex-col">
                                <span className="text-[0.7rem] font-bold uppercase tracking-wider text-secondary">
                                  {calloutTitle}
                                </span>
                                <p className="text-xs text-on-surface font-semibold mt-0.5">
                                  {calloutDescription}
                                </p>
                              </div>
                            </div>
                          )}

                          <div className="bg-surface-container-low p-space-md rounded-2xl text-xs sm:text-sm text-on-surface leading-relaxed border border-outline-variant/20 whitespace-pre-line">
                            {displayText}
                          </div>

                          {m.tableData && (
                            <div className="overflow-x-auto bg-surface-container-low rounded-2xl p-space-xs border border-outline-variant/30">
                              <table className="w-full text-left text-xs">
                                <thead>
                                  <tr className="text-outline text-[0.7rem] uppercase tracking-wider bg-surface-container">
                                    {Object.keys(m.tableData[0]).map((key) => (
                                      <th key={key} className="py-2 px-3 font-bold">
                                        {key}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {m.tableData.map((row, rIdx) => (
                                    <tr key={rIdx} className="border-t border-outline-variant/20">
                                      {Object.values(row).map((val, cIdx) => (
                                        <td key={cIdx} className="py-2 px-3 font-medium">
                                          <span
                                            className={
                                              val.includes('Safe')
                                                ? 'text-primary font-bold'
                                                : val.includes('Unsafe')
                                                ? 'text-secondary font-bold'
                                                : ''
                                            }
                                          >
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
                );
              })}

              {isLoading && (
                <div className="flex items-center gap-space-sm text-xs text-on-surface-variant animate-pulse p-space-sm">
                  <span className="material-symbols-outlined text-primary text-[1.25rem] animate-spin" aria-hidden="true">
                    progress_activity
                  </span>
                  <span>
                    {isHi
                      ? 'मौसम पूर्वानुमान और स्थानीय कृषि सलाह तैयार की जा रही है...'
                      : 'Synthesizing live forecast data and localized advisory...'}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-space-sm border-t border-surface-container-high flex flex-col gap-space-xs">
              <div className="flex items-center gap-space-xs bg-surface-container-low rounded-2xl p-space-xs border border-outline-variant/30 focus-within:ring-2 focus-within:ring-primary">
                <input
                  type="text"
                  placeholder={
                    isHi
                      ? 'मौसम से जुड़ा प्रश्न पूछें या माइक दबाएं...'
                      : 'Ask a meteorological query or tap mic...'
                  }
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSend();
                  }}
                  className="w-full bg-transparent px-3 py-2 text-xs sm:text-sm text-on-surface focus:outline-none"
                />
                <button
                  onClick={toggleListening}
                  className={`p-2 rounded-xl transition-all active:scale-95 cursor-pointer ${
                    isListening
                      ? 'bg-secondary text-on-secondary animate-pulse'
                      : 'text-outline hover:text-on-surface'
                  }`}
                  title={isHi ? 'बोलकर टाइप करें' : 'Speech to text'}
                  type="button"
                >
                  <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">mic</span>
                </button>
                <button
                  onClick={() => handleSend()}
                  disabled={isLoading || !inputQuery.trim()}
                  className="px-3 sm:px-4 py-2 bg-primary text-on-primary rounded-xl font-bold text-xs hover:bg-primary-container disabled:opacity-50 transition-all active:scale-95 cursor-pointer shrink-0"
                  type="button"
                >
                  {isHi ? 'भेजें' : 'Send'}
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 text-xs">
                <span className="text-[0.7rem] text-outline font-bold shrink-0">
                  {isHi ? 'सुझावित प्रश्न:' : 'Follow-ups:'}
                </span>
                {followUps.map((s, idx) => (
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
              {isHi ? 'को-पायलट आधार संरचना' : 'Copilot Grounding Architecture'}
            </span>
            <h3 className="font-headline-sm text-sm font-bold text-on-surface">
              {isHi ? 'मल्टी-मॉडल मौसम सत्यापन' : 'Multi-Model Meteorological Verification'}
            </h3>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              {isHi
                ? 'प्रत्येक उत्तर देने से पहले लाइव मौसम डेटा का स्थानीय कृषि नियमों के साथ मिलान किया जाता है।'
                : 'Every query cross-references live numerical weather data against localized agronomic heuristics before response delivery.'}
            </p>

            <div className="space-y-2 mt-2">
              <div className="p-2.5 bg-surface-container-low rounded-xl flex items-center justify-between text-xs gap-2">
                <span className="font-semibold text-on-surface">
                  {isHi ? 'सत्र संवाद मेमोरी' : 'Session Conversation Memory'}
                </span>
                <span className="text-primary font-bold text-right">
                  {isHi
                    ? `${messages.length} संदेश • ${syncLabel}`
                    : `${messages.length} msgs • ${syncLabel}`}
                </span>
              </div>
              <div className="p-2.5 bg-surface-container-low rounded-xl flex items-center justify-between text-xs gap-2">
                <span className="font-semibold text-on-surface">
                  {isHi ? 'लोकल प्रतिक्रिया कैश' : 'Local Response Cache'}
                </span>
                <span className="text-primary font-bold text-right">
                  {lastLatencyMs !== null
                    ? isHi
                      ? `${lastLatencyMs} मिसे`
                      : `${lastLatencyMs} ms`
                    : isHi
                    ? 'तैयार'
                    : 'Ready'}
                </span>
              </div>
              <div className="p-2.5 bg-surface-container-low rounded-xl flex items-center justify-between text-xs gap-2">
                <span className="font-semibold text-on-surface">
                  {isHi ? 'सक्रिय स्थान फ़ीड' : 'Active Location Feed'}
                </span>
                <span className="text-primary font-bold text-right">{coordLabel}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
