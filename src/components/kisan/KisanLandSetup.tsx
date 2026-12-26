'use client';

import React, { useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { translations } from '@/lib/translations';
import { SpeechHandler } from '@/lib/speechService';
import { askClimateCopilotWithAudio } from '@/lib/aiCopilotService';
import MyPlotsBar from './MyPlotsBar';
import {
  buildSoilPresetFields,
  parseLandVoiceCommand,
  SoilPreset,
} from './land-setup/landVoiceParser';
import SoilTypeGrid from './land-setup/SoilTypeGrid';
import SoilPhotoScanner from './land-setup/SoilPhotoScanner';
import SoilHealthCardPanel from './land-setup/SoilHealthCardPanel';
import WaterAndAreaSidebar from './land-setup/WaterAndAreaSidebar';

export default function KisanLandSetup() {
  const {
    language,
    location,
    weather,
    soilConfig,
    setSoilConfig,
    setActiveKisanTab,
    playSpeech,
    stopSpeech,
    isPlayingAudio,
    networkMode,
    user,
    syncProfileToCloud,
  } = useApp();

  const t = translations[language];

  const [isSaving, setIsSaving] = useState(false);
  const [isVoiceSelecting, setIsVoiceSelecting] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    stopSpeech();
  }, [language, stopSpeech]);

  useEffect(() => {
    return () => {
      if (SpeechHandler.isCurrentlyListening()) {
        SpeechHandler.stopListening(false);
      }
      stopSpeech();
    };
  }, [stopSpeech]);

  const handleSelectSoil = (soil: SoilPreset) => {
    setSoilConfig(prev => ({
      ...prev,
      ...buildSoilPresetFields(soil),
    }));

    if (networkMode !== 'degraded') {
      const msg = language === 'hi'
        ? `${soil.nameHi} चुनी गई। ${soil.descriptionHi}`
        : `Selected ${soil.nameEn}. ${soil.descriptionEn}`;
      playSpeech(msg);
    }
  };

  const handleSaveAndNext = async () => {
    setIsSaving(true);
    const saveNotice = language === 'hi'
      ? 'खेत विवरण सहेज लिया गया। फसल सलाह लोड हो रही है...'
      : 'Farm profile saved! Loading tailored crop recommendations...';
    playSpeech(saveNotice);

    if (user) {
      await syncProfileToCloud().catch(() => false);
    }

    setTimeout(() => {
      setIsSaving(false);
      setActiveKisanTab('crop-advisory');
    }, 450);
  };

  const isInstructionsPlaying = isPlayingAudio || SpeechHandler.isCurrentlySpeaking();

  const applySpokenLandSelection = (spokenText: string) => {
    const parsed = parseLandVoiceCommand(spokenText);
    const updatedPartsHi: string[] = [];
    const updatedPartsEn: string[] = [];

    if (!parsed.soil && !parsed.waterSource && parsed.landArea === undefined && !parsed.landUnit) {
      const retryMsg = language === 'hi'
        ? `"${spokenText}" सुना गया। कृपया मिट्टी (जैसे काली, लाल, दोमट, रेतीली), पानी (ट्यूबवेल, नहर, बारिश) या रकबा (जैसे 5 एकड़) बोलें।`
        : `Heard "${spokenText}". Please mention soil type (black, medium, red, sandy), water source (tubewell, canal, rainfed), or area (e.g. 5 acres).`;
      setVoiceFeedback({ text: retryMsg, isError: true });
      if (networkMode !== 'degraded') {
        playSpeech(retryMsg);
      }
      return;
    }

    setSoilConfig(prev => ({
      ...prev,
      ...(parsed.soil ? buildSoilPresetFields(parsed.soil) : {}),
      ...(parsed.waterSource ? { waterSource: parsed.waterSource } : {}),
      ...(parsed.landArea !== undefined ? { landArea: parsed.landArea } : {}),
      ...(parsed.landUnit ? { landUnit: parsed.landUnit } : {}),
    }));

    if (parsed.soil) {
      updatedPartsHi.push(parsed.soil.nameHi);
      updatedPartsEn.push(parsed.soil.nameEn);
    }
    if (parsed.waterSource) {
      const waterHi = parsed.waterSource === 'tubewell' ? 'ट्यूबवेल' : parsed.waterSource === 'canal' ? 'नहर' : 'केवल बारिश';
      const waterEn = parsed.waterSource === 'tubewell' ? 'Tubewell' : parsed.waterSource === 'canal' ? 'Canal' : 'Rainfed';
      updatedPartsHi.push(waterHi);
      updatedPartsEn.push(waterEn);
    }
    if (parsed.landArea !== undefined || parsed.landUnit) {
      const area = parsed.landArea ?? soilConfig.landArea;
      const unit = parsed.landUnit ?? soilConfig.landUnit;
      updatedPartsHi.push(`${area} ${unit === 'bigha' ? 'बीघा' : 'एकड़'}`);
      updatedPartsEn.push(`${area} ${unit}`);
    }

    const confirmMsg = language === 'hi'
      ? `सुना गया: "${spokenText}" — ${updatedPartsHi.join(', ')} चुन लिया गया है।`
      : `Heard: "${spokenText}" — selected ${updatedPartsEn.join(', ')}.`;
    setVoiceFeedback({ text: confirmMsg });

    if (networkMode !== 'degraded') {
      playSpeech(
        language === 'hi'
          ? `${updatedPartsHi.join(', ')} चुन लिया गया है।`
          : `Selected ${updatedPartsEn.join(', ')}.`
      );
    }
  };

  const handleSpeakToSelect = async () => {
    SpeechHandler.prewarmAudio();

    if (isVoiceSelecting) {
      setIsVoiceSelecting(false);
      await SpeechHandler.stopListening(true);
      return;
    }

    if (networkMode === 'degraded') {
      setVoiceFeedback({
        text: language === 'hi'
          ? 'धीमे 2G नेटवर्क मोड में वॉयस चयन सीमित है। कृपया नीचे दिए गए विकल्पों पर टैप करें।'
          : 'Voice selection is paused in 2G mode. Please tap an option below.',
        isError: true,
      });
      return;
    }

    setIsVoiceSelecting(true);
    setVoiceFeedback({
      text: language === 'hi'
        ? 'सुन रहा हूँ... बोलिए (जैसे "काली मिट्टी, ट्यूबवेल, 5 एकड़")'
        : 'Listening... say soil type, water source, or land area (e.g. "Black soil, tubewell, 5 acres")',
    });

    await SpeechHandler.startListening({
      lang: language === 'hi' ? 'hi-IN' : 'en-IN',
      pauseTimeoutMs: 2200,
      maxDurationMs: 15000,
      onInterim: (interim) => {
        if (interim && !interim.includes('रिकॉर्ड हो रही है') && !interim.includes('Recording your voice')) {
          setVoiceFeedback({
            text: language === 'hi' ? `सुन रहा हूँ: "${interim}"` : `Listening: "${interim}"`,
          });
        }
      },
      onResult: async (transcript, audioBlob) => {
        setIsVoiceSelecting(false);
        const cleanText = transcript ? transcript.trim() : '';
        const isPlaceholder =
          !cleanText ||
          cleanText.includes('रिकॉर्ड हो रही है') ||
          cleanText.includes('Recording your voice');

        if (!isPlaceholder) {
          applySpokenLandSelection(cleanText);
        } else if (audioBlob && audioBlob.size > 100) {
          setVoiceFeedback({
            text: language === 'hi' ? 'आवाज़ पहचानी जा रही है...' : 'Transcribing your voice...',
          });
          try {
            const voiceResult = await askClimateCopilotWithAudio(
              audioBlob,
              location,
              weather.current,
              language,
              weather.consensus?.confidenceScore
            );
            const transcribed = voiceResult.transcription?.trim();
            if (transcribed) {
              applySpokenLandSelection(transcribed);
              return;
            }
          } catch (err) {
            console.warn('[KisanLandSetup] Audio fallback failed:', err);
          }
          setVoiceFeedback({
            text: language === 'hi'
              ? 'आवाज़ स्पष्ट नहीं थी। कृपया फिर से प्रयास करें या नीचे से चुनें।'
              : 'Could not catch that clearly. Please try again or tap an option below.',
            isError: true,
          });
        } else {
          setVoiceFeedback({
            text: language === 'hi'
              ? 'कोई आवाज़ नहीं सुनी गई। कृपया माइक दबाकर दोबारा बोलें।'
              : 'No speech detected. Please tap the mic and speak again.',
            isError: true,
          });
        }
      },
      onError: (err) => {
        setIsVoiceSelecting(false);
        setVoiceFeedback({
          text: err?.message || (language === 'hi'
            ? 'माइक्रोफ़ोन उपलब्ध नहीं है। कृपया अनुमति जांचें।'
            : 'Microphone unavailable. Please check browser permissions.'),
          isError: true,
        });
      },
    });
  };

  const playInstructionsAudio = () => {
    const script = language === 'hi'
      ? 'कृपया अपनी ज़मीन की मिट्टी चुनें। यदि मिट्टी का नाम नहीं पता, तो कैमरा बटन दबाकर खेत की मिट्टी का फोटो खींचें। इसके बाद अपनी पानी की व्यवस्था चुनें।'
      : 'Please choose your soil type, or take a photo of your soil using the camera. Next, select your irrigation water source.';
    if (isPlayingAudio || SpeechHandler.isCurrentlySpeaking()) {
      stopSpeech();
    } else {
      playSpeech(script);
    }
  };

  return (
    <div className="flex flex-col w-full max-w-6xl mx-auto gap-space-lg">
      <MyPlotsBar />

      <section className="bg-surface-container-lowest rounded-2xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col lg:flex-row items-start lg:items-center justify-between gap-space-md">
        <div className="flex items-start gap-space-md max-w-2xl min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-primary-container text-on-primary flex items-center justify-center shrink-0 shadow-sm">
            <span className="material-symbols-outlined text-[2rem]" aria-hidden="true">eco</span>
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-space-xs mb-1">
              <span className="bg-primary/10 text-primary px-space-sm py-0.5 rounded-full font-label-sm text-xs uppercase tracking-wider font-bold shrink-0">
                {language === 'hi' ? 'कदम 1 / 2' : 'Step 1 of 2'}
              </span>
              <span className="text-outline text-label-sm">•</span>
              <span className="font-label-sm text-xs text-on-surface-variant font-semibold truncate">
                {language === 'hi' ? 'खेत विन्यास' : 'Farm Soil Setup'}
              </span>
            </div>
            <h1 className="font-headline-md text-xl sm:text-2xl text-primary tracking-tight font-extrabold">
              {language === 'hi' ? 'अपनी ज़मीन और मिट्टी पहचानें' : 'Identify Your Land & Soil Type'}
            </h1>
            <p className="font-body-md text-sm text-on-surface-variant mt-0.5">
              {language === 'hi'
                ? 'बोलकर बताएं या नीचे दिए गए बड़े विकल्पों में से अपनी ज़मीन चुनें।'
                : 'Select from visual soil types below or capture a soil photo.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-space-sm w-full lg:w-auto shrink-0">
          <button
            className={`h-target-touch-kisan px-space-md flex items-center justify-center gap-space-xs rounded-full transition-all font-label-md text-sm font-bold shadow-xs active:scale-95 w-full sm:w-auto ${
              isInstructionsPlaying
                ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                : 'bg-surface-container hover:bg-surface-container-high text-primary'
            }`}
            onClick={playInstructionsAudio}
            type="button"
          >
            <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">
              {isInstructionsPlaying ? 'stop_circle' : 'volume_up'}
            </span>
            <span>
              {isInstructionsPlaying
                ? (language === 'hi' ? 'रोकें' : 'Stop')
                : (language === 'hi' ? 'निर्देश सुनें' : 'Listen Instructions')}
            </span>
          </button>
          <button
            className={`h-target-touch-kisan px-space-md flex items-center justify-center gap-space-xs rounded-full transition-all font-label-md text-sm font-bold shadow-xs active:scale-95 w-full sm:w-auto cursor-pointer ${
              isVoiceSelecting
                ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                : 'bg-secondary-container hover:opacity-90 text-on-secondary-container'
            }`}
            onClick={handleSpeakToSelect}
            type="button"
          >
            <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">
              {isVoiceSelecting ? 'stop_circle' : 'mic'}
            </span>
            <span>
              {isVoiceSelecting
                ? (language === 'hi' ? 'बोलना बंद करें' : 'Stop Listening')
                : (language === 'hi' ? 'बोलकर चुनें' : 'Speak to Select')}
            </span>
          </button>
        </div>
      </section>

      {voiceFeedback && (
        <div
          className={`rounded-2xl px-space-md py-space-sm border flex items-center justify-between gap-space-sm animate-fadeIn ${
            voiceFeedback.isError
              ? 'bg-error-container/40 border-error/30 text-on-error-container'
              : 'bg-primary-fixed/40 border-primary/30 text-on-surface'
          }`}
        >
          <div className="flex items-center gap-space-xs text-xs sm:text-sm font-semibold">
            <span className={`material-symbols-outlined text-[1.25rem] ${isVoiceSelecting ? 'animate-pulse text-red-600' : 'text-primary'}`} aria-hidden="true">
              {isVoiceSelecting ? 'graphic_eq' : voiceFeedback.isError ? 'info' : 'check_circle'}
            </span>
            <span>{voiceFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setVoiceFeedback(null)}
            className="p-1 rounded-full hover:bg-surface-container-high text-on-surface-variant cursor-pointer"
            aria-label={language === 'hi' ? 'संदेश बंद करें' : 'Dismiss voice message'}
          >
            <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">close</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-8 flex flex-col gap-space-lg">
          <SoilTypeGrid
            language={language}
            selectedSoilType={soilConfig.soilType}
            onSelectSoil={handleSelectSoil}
          />
          <SoilPhotoScanner
            language={language}
            location={location}
            setSoilConfig={setSoilConfig}
            playSpeech={playSpeech}
          />
          <SoilHealthCardPanel
            language={language}
            soilConfig={soilConfig}
            setSoilConfig={setSoilConfig}
          />
        </div>

        <WaterAndAreaSidebar
          language={language}
          soilConfig={soilConfig}
          setSoilConfig={setSoilConfig}
        />
      </div>

      <section className="sticky bottom-4 z-30">
        <div className="max-w-4xl mx-auto bg-surface-container-lowest/95 backdrop-blur-xl p-space-md rounded-2xl shadow-xl flex flex-col sm:flex-row items-center justify-between gap-space-md border border-primary/20">
          <div className="flex items-center gap-space-sm">
            <div className="w-12 h-12 rounded-full bg-primary-fixed flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-[1.75rem]" aria-hidden="true">check_circle</span>
            </div>
            <div className="flex flex-col">
              <span className="font-label-md text-sm font-bold text-on-surface">
                {language === 'hi' ? `${soilConfig.soilNameHi} + ${soilConfig.waterSource === 'tubewell' ? 'ट्यूबवेल' : soilConfig.waterSource === 'canal' ? 'नहर' : 'बारिश'}` : `${soilConfig.soilNameEn} + ${soilConfig.waterSource}`}
              </span>
              <span className="font-body-sm text-xs text-on-surface-variant">
                {language === 'hi'
                  ? 'सोयाबीन, मक्का, कपास हेतु वैज्ञानिक सुझाव तैयार हैं'
                  : 'AI recommendations ready for your field'}
              </span>
            </div>
          </div>

          <button
            className="h-target-touch-kisan w-full sm:w-auto px-space-xl bg-primary hover:bg-primary-container text-on-primary rounded-xl font-headline-sm text-base font-bold flex items-center justify-center gap-space-sm shadow-lg hover:shadow-xl transition-all cursor-pointer active:scale-95 disabled:opacity-75"
            onClick={handleSaveAndNext}
            disabled={isSaving}
            type="button"
          >
            {isSaving ? (
              <>
                <span className="material-symbols-outlined text-[1.5rem] animate-spin" aria-hidden="true">sync</span>
                <span>{language === 'hi' ? 'सहेजा जा रहा है...' : 'Saving...'}</span>
              </>
            ) : (
              <>
                <span>{t.saveAndNext}</span>
                <span className="material-symbols-outlined text-[1.5rem]" aria-hidden="true">arrow_forward</span>
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  );
}
