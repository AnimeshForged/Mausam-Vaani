'use client';

import { useCallback, useState } from 'react';
import { NetworkMode } from '@/types';
import { SpeechHandler } from '@/lib/speechService';

export function useSpeechControls(networkMode: NetworkMode) {
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [speechRate, setSpeechRateState] = useState<number>(1.0);

  const stopSpeech = useCallback(() => {
    SpeechHandler.stopSpeaking();
    setIsPlayingAudio(false);
  }, []);

  const playSpeech = useCallback(
    (text: string, lang?: 'hi-IN' | 'en-IN', rate?: number) => {
      if (networkMode === 'degraded') return;

      stopSpeech();
      SpeechHandler.prewarmAudio();

      const hasDevanagari = /[\u0900-\u097F]/.test(text);
      const speechLang = hasDevanagari ? 'hi-IN' : (lang || 'en-IN');

      SpeechHandler.speak(
        text,
        speechLang,
        () => setIsPlayingAudio(true),
        () => setIsPlayingAudio(false),
        rate ?? speechRate
      );
    },
    [networkMode, speechRate, stopSpeech]
  );

  const setSpeechRate = (rate: number) => {
    setSpeechRateState(rate);
  };

  return {
    isPlayingAudio,
    speechRate,
    setSpeechRate,
    setSpeechRateState,
    playSpeech,
    stopSpeech,
  };
}
