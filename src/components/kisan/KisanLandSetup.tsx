'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useApp } from '@/context/AppContext';
import { translations } from '@/lib/translations';
import { diagnoseSoilFromPhoto, STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';
import { SpeechHandler } from '@/lib/speechService';
import { askClimateCopilotWithAudio } from '@/lib/aiCopilotService';

const HINDI_NUMBER_WORDS: Array<[RegExp, number]> = [
  [/\b(?:आधा|aadha|adha|half)\b/i, 0.5],
  [/\b(?:डेढ़|डेढ़|dedh)\b/i, 1.5],
  [/\b(?:ढाई|dhai)\b/i, 2.5],
  [/\b(?:सवा|sawa)\b/i, 1.25],
  [/\b(?:एक|ek|one)\b/i, 1],
  [/\b(?:दो|do|two)\b/i, 2],
  [/\b(?:तीन|teen|three)\b/i, 3],
  [/\b(?:चार|chaar|char|four)\b/i, 4],
  [/\b(?:पांच|पाँच|paanch|panch|five)\b/i, 5],
  [/\b(?:छह|छः|chhah|chhe|six)\b/i, 6],
  [/\b(?:सात|saat|sat|seven)\b/i, 7],
  [/\b(?:आठ|aath|ath|eight)\b/i, 8],
  [/\b(?:नौ|nau|nine)\b/i, 9],
  [/\b(?:दस|das|ten)\b/i, 10],
  [/\b(?:पंद्रह|पन्द्रह|pandrah|fifteen)\b/i, 15],
  [/\b(?:बीस|bees|twenty)\b/i, 20],
];

interface ParsedLandVoiceCommand {
  soil?: typeof STANDARD_SOIL_TYPES[0];
  waterSource?: 'tubewell' | 'canal' | 'rainfed';
  landArea?: number;
  landUnit?: 'acres' | 'bigha';
}

function parseLandVoiceCommand(transcript: string): ParsedLandVoiceCommand {
  const normalized = transcript.toLowerCase().trim();
  const result: ParsedLandVoiceCommand = {};

  if (/काली|कपासिया|रेगुर|black|cotton|vertisol|regur|\bkali\b|\bkapas\b/.test(normalized)) {
    result.soil = STANDARD_SOIL_TYPES.find(s => s.id === 'black');
  } else if (/लाल|मुरुम|कंकरीली|\bred\b|laterite|murrum|\blal\b|kankrili/.test(normalized)) {
    result.soil = STANDARD_SOIL_TYPES.find(s => s.id === 'red');
  } else if (/रेतीली|कछारी|बलुई|जलोढ़|जलोढ़|sandy|alluvial|\bsilt\b|retili|kachhari|balui/.test(normalized)) {
    result.soil = STANDARD_SOIL_TYPES.find(s => s.id === 'sandy');
  } else if (/मध्यम|भूरी|दोमट|medium|loamy|\bloam\b|domat|bhuri/.test(normalized)) {
    result.soil = STANDARD_SOIL_TYPES.find(s => s.id === 'medium');
  }

  if (/ट्यूबवेल|बोरवेल|कुआं|कुआँ|पंप|मोटर|tubewell|tube well|borewell|bore well|\bwell\b|\bpump\b|\bmotor\b|kuan/.test(normalized)) {
    result.waterSource = 'tubewell';
  } else if (/नहर|वितरिका|canal|nahar/.test(normalized)) {
    result.waterSource = 'canal';
  } else if (/बारिश|वर्षा|बरानी|असिंचित|rainfed|rain fed|\brain\b|barani|barish/.test(normalized)) {
    result.waterSource = 'rainfed';
  }

  const hasBigha = /बीघा|bigha/.test(normalized);
  const hasAcre = /एकड़|एकड़|acre|acres|ekad/.test(normalized);
  if (hasBigha) result.landUnit = 'bigha';
  else if (hasAcre) result.landUnit = 'acres';

  const digitMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:एकड़|एकड़|बीघा|acre|acres|bigha|ekad)?/i);
  if (digitMatch) {
    const val = parseFloat(digitMatch[1]);
    if (!isNaN(val) && val > 0 && val <= 1000) {
      result.landArea = val;
    }
  } else {
    for (const [pattern, num] of HINDI_NUMBER_WORDS) {
      if (pattern.test(normalized)) {
        result.landArea = num;
        break;
      }
    }
  }

  return result;
}

function buildSoilPresetFields(soil: typeof STANDARD_SOIL_TYPES[0]) {
  return {
    soilType: soil.id,
    soilNameEn: soil.nameEn,
    soilNameHi: soil.nameHi,
    soilClass: soil.classType,
    moistureCapacity: soil.moistureCapacity,
    moisturePercentage: soil.moisturePercentage,
    organicContent: soil.organicContent,
    phValue: soil.ph,
    drainageRate: soil.drainageRate,
    nitrogenStatus: soil.nitrogenStatus,
    phosphorusStatus: soil.phosphorusStatus,
    potassiumStatus: soil.potassiumStatus,
    organicCarbonPct: soil.organicCarbonPct,
    electricalConductivity: soil.electricalConductivity,
    micronutrientSummary: soil.micronutrientSummary,
  };
}

async function compressSoilImage(file: File, maxDimension = 1024, quality = 0.78): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode image'));
      image.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const targetWidth = Math.max(1, Math.round((img.naturalWidth || maxDimension) * scale));
    const targetHeight = Math.max(1, Math.round((img.naturalHeight || maxDimension) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length > 450_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.6);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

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
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isVoiceSelecting, setIsVoiceSelecting] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [showShcForm, setShowShcForm] = useState(false);
  const [phInput, setPhInput] = useState(() => String(soilConfig.phValue));
  const [ocInput, setOcInput] = useState(() => String(soilConfig.organicCarbonPct ?? 0.72));
  const [ecInput, setEcInput] = useState(() => String(soilConfig.electricalConductivity ?? 0.35));

  useEffect(() => {
    setPhInput(prev => (parseFloat(prev) === soilConfig.phValue ? prev : String(soilConfig.phValue)));
  }, [soilConfig.phValue]);

  useEffect(() => {
    const target = soilConfig.organicCarbonPct ?? 0.72;
    setOcInput(prev => (parseFloat(prev) === target ? prev : String(target)));
  }, [soilConfig.organicCarbonPct]);

  useEffect(() => {
    const target = soilConfig.electricalConductivity ?? 0.35;
    setEcInput(prev => (parseFloat(prev) === target ? prev : String(target)));
  }, [soilConfig.electricalConductivity]);

  const currentMonth = new Date().getMonth();
  const currentYear = new Date().getFullYear();
  const isKharif = currentMonth >= 5 && currentMonth <= 9;
  const isZaid = currentMonth >= 3 && currentMonth <= 4;

  const seasonTitle = isKharif
    ? (language === 'hi' ? `खरीफ सीज़न ${currentYear}` : `Kharif Season ${currentYear}`)
    : isZaid
    ? (language === 'hi' ? `जायद सीज़न ${currentYear}` : `Zaid (Summer) Season ${currentYear}`)
    : (language === 'hi' ? `रबी सीज़न ${currentYear}` : `Rabi (Winter) Season ${currentYear}`);

  const seasonDetail = isKharif
    ? (language === 'hi' ? 'मानसून सक्रियता एवं फसल सुरक्षा' : 'Monsoon Crop Cycle & Protection')
    : isZaid
    ? (language === 'hi' ? 'ग्रीष्मकालीन सिंचाई एवं दलहन सुरक्षा' : 'Summer Pulses & Micro-Irrigation')
    : (language === 'hi' ? 'शीतकालीन बुवाई एवं पाला/नमी सुरक्षा' : 'Winter Crop Sowing & Moisture Care');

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

  const handleSelectSoil = (soil: typeof STANDARD_SOIL_TYPES[0]) => {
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

  const handleResetShcDefaults = () => {
    const matched = STANDARD_SOIL_TYPES.find(s => s.id === soilConfig.soilType) || STANDARD_SOIL_TYPES[0];
    setSoilConfig(prev => ({
      ...prev,
      phValue: matched.ph,
      nitrogenStatus: matched.nitrogenStatus,
      phosphorusStatus: matched.phosphorusStatus,
      potassiumStatus: matched.potassiumStatus,
      organicCarbonPct: matched.organicCarbonPct,
      electricalConductivity: matched.electricalConductivity,
      micronutrientSummary: matched.micronutrientSummary,
    }));
  };

  const handleSelectWaterSource = (source: 'tubewell' | 'canal' | 'rainfed') => {
    setSoilConfig(prev => ({ ...prev, waterSource: source }));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsScanning(true);
    setScanMessage(
      language === 'hi'
        ? 'मिट्टी की फोटो का AI विश्लेषण किया जा रहा है...'
        : 'Analyzing soil photo with AI...'
    );

    try {
      let base64: string;
      try {
        base64 = await compressSoilImage(file);
      } catch {
        if (file.size > 1_500_000) {
          setScanMessage(
            language === 'hi'
              ? 'फोटो का आकार बहुत बड़ा है या प्रारूप समर्थित नहीं है। कृपया छोटी JPEG/PNG फोटो चुनें।'
              : 'Photo is too large or format is unsupported. Please choose a smaller JPEG/PNG image.'
          );
          return;
        }
        base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('Failed to read image file'));
          reader.readAsDataURL(file);
        });
      }

      const diag = await diagnoseSoilFromPhoto(base64, location);

      setSoilConfig(prev => ({
        ...prev,
        photoUrl: base64,
        aiDiagnosis: {
          identifiedType: diag.identifiedType,
          textureDescription: diag.textureDescription,
          moistureEstimate: diag.moistureEstimate,
          isApproximate: true,
        },
      }));

      const resText = language === 'hi'
        ? `फोटो विश्लेषण पूरा हुआ: ${diag.identifiedTypeHi} पहचानी गई। नमी लगभग ${diag.moistureEstimate} है। (यह केवल अनुमानित जांच है)`
        : `Photo diagnosis complete: ${diag.identifiedType}. Moisture: ${diag.moistureEstimate} (Approximate assessment).`;

      setScanMessage(resText);
      playSpeech(resText);
    } catch (err) {
      console.warn('Soil photo upload failed:', err);
      setScanMessage(
        language === 'hi'
          ? 'मिट्टी की फोटो पढ़ने में समस्या हुई। कृपया दोबारा प्रयास करें।'
          : 'Could not process the soil photo. Please try another image.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleTestSamplePhoto = async () => {
    setIsScanning(true);
    setScanMessage(
      language === 'hi'
        ? 'नमूना काली कपासिया मिट्टी का AI विश्लेषण किया जा रहा है...'
        : 'Running AI diagnosis on sample Vertisol soil...'
    );

    try {
      const sampleDiag = await diagnoseSoilFromPhoto('sample_soil_image_data', location);
      setSoilConfig(prev => ({
        ...prev,
        photoUrl: STANDARD_SOIL_TYPES[0].image,
        aiDiagnosis: {
          identifiedType: sampleDiag.identifiedType,
          textureDescription: sampleDiag.textureDescription,
          moistureEstimate: sampleDiag.moistureEstimate,
          isApproximate: true,
        },
      }));

      const resText = language === 'hi'
        ? `AI परख पूर्ण: ${sampleDiag.identifiedTypeHi} पहचानी गई। नमी लगभग ${sampleDiag.moistureEstimate}।`
        : `AI diagnosis: ${sampleDiag.identifiedType}. Moisture: ${sampleDiag.moistureEstimate}.`;
      setScanMessage(resText);
      playSpeech(resText);
    } finally {
      setIsScanning(false);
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
              language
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
      <section className="bg-surface-container-lowest rounded-2xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col lg:flex-row items-start lg:items-center justify-between gap-space-md">
        <div className="flex items-start gap-space-md max-w-2xl min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-primary-container text-on-primary flex items-center justify-center shrink-0 shadow-sm">
            <span className="material-symbols-outlined text-[2rem]">eco</span>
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
            <span className="material-symbols-outlined text-[1.5rem]">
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
            <span className="material-symbols-outlined text-[1.5rem]">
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
            <span className={`material-symbols-outlined text-[1.25rem] ${isVoiceSelecting ? 'animate-pulse text-red-600' : 'text-primary'}`}>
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
            <span className="material-symbols-outlined text-[1rem]">close</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-8 flex flex-col gap-space-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-space-xs">
              <span className="w-3 h-3 rounded-full bg-primary"></span>
              <h2 className="font-headline-sm text-lg font-bold text-on-surface">
                {language === 'hi' ? 'मिट्टी का प्रकार (Choose Soil Type)' : 'Soil Type'}
              </h2>
            </div>
            <span className="font-label-sm text-xs text-primary font-bold bg-primary-fixed/40 px-space-sm py-1 rounded-full">
              {language === 'hi' ? '1 प्रकार चयनित' : '1 Type Selected'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
            {STANDARD_SOIL_TYPES.map(soil => {
              const isSelected = soilConfig.soilType === soil.id;
              return (
                <div
                  key={soil.id}
                  onClick={() => handleSelectSoil(soil)}
                  className={`cursor-pointer rounded-2xl p-space-md shadow-sm transition-all relative overflow-hidden bg-surface-container-lowest border-2 ${
                    isSelected
                      ? 'border-primary ring-4 ring-primary/20 shadow-md'
                      : 'border-surface-container-high hover:border-primary/40'
                  }`}
                >
                  <div
                    className={`absolute top-space-md right-space-md z-10 w-8 h-8 rounded-full flex items-center justify-center shadow-md transition-all ${
                      isSelected ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-outline opacity-40'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[1.25rem]">check</span>
                  </div>

                  <div className="w-full h-40 rounded-xl overflow-hidden relative mb-space-sm bg-surface-container">
                    <Image
                      className="w-full h-full object-cover"
                      alt={soil.nameEn}
                      src={soil.image}
                      fill
                      sizes="(max-width: 768px) 100vw, 320px"
                    />
                    <div className="absolute bottom-2 left-2 bg-inverse-surface/85 backdrop-blur-sm text-inverse-on-surface px-space-xs py-0.5 rounded font-label-sm text-xs font-semibold">
                      {soil.classType}
                    </div>
                  </div>

                  <div className="flex flex-col">
                    <h3 className="font-headline-sm text-base font-bold text-on-surface">
                      {language === 'hi' ? soil.nameHi : soil.nameEn}
                    </h3>
                    <span className="font-label-sm text-xs text-primary font-semibold">
                      {soil.nameEn}
                    </span>
                    <p className="font-body-sm text-xs text-on-surface-variant mt-1 line-clamp-2">
                      {language === 'hi' ? soil.descriptionHi : soil.descriptionEn}
                    </p>

                    <div className="mt-space-sm flex items-center gap-space-xs bg-surface-container-low p-2 rounded-xl">
                      <span className="material-symbols-outlined text-primary text-[1.125rem]">water_drop</span>
                      <span className="font-label-sm text-xs text-on-surface font-medium">
                        {language === 'hi' ? 'नमी क्षमता: ' : 'Moisture Cap: '}
                        <strong className="text-primary font-bold">{soil.moistureCapacity}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-surface-container-low rounded-2xl p-space-lg shadow-sm border border-outline-variant/30">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-space-md">
              <div className="flex items-center gap-space-md">
                <div className="w-14 h-14 rounded-2xl bg-surface-container-lowest text-primary flex items-center justify-center shadow-sm shrink-0">
                  <span className="material-symbols-outlined text-[2rem]">photo_camera</span>
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-space-xs">
                    <span className="font-headline-sm text-base font-bold text-on-surface">
                      {language === 'hi' ? 'मिट्टी का फोटो खींचें (AI Camera Scanner)' : 'Take a Photo of Your Soil'}
                    </span>
                    <span className="bg-primary text-on-primary font-label-sm text-[0.65rem] px-2 py-0.5 rounded-full font-bold">
                      AI परख
                    </span>
                  </div>
                  <p className="font-body-md text-xs text-on-surface-variant mt-0.5">
                    {language === 'hi'
                      ? 'यदि मिट्टी का प्रकार नहीं पता, तो खेत की ज़मीन का फोटो लें। मौसम वाणी AI अपने आप नमी और प्रकार पहचान लेगा।'
                      : 'Capture a photo of your field soil. AI diagnoses soil texture and moisture level.'}
                  </p>
                </div>
              </div>

              <input
                type="file"
                accept="image/*"
                capture="environment"
                ref={fileInputRef}
                onChange={handlePhotoUpload}
                className="hidden"
              />

              <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  className="h-target-touch-kisan px-space-md bg-primary hover:bg-primary-container text-on-primary rounded-xl font-label-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-space-xs w-full sm:w-auto shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isScanning}
                  type="button"
                >
                  <span className="material-symbols-outlined text-[1.25rem]">camera</span>
                  <span>{isScanning ? (language === 'hi' ? 'जांच जारी है...' : 'Scanning...') : (language === 'hi' ? 'कैमरा खोलें' : 'Open Camera')}</span>
                </button>

                <button
                  className="h-target-touch-kisan px-space-md bg-surface-container hover:bg-surface-container-high text-primary rounded-xl font-label-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-space-xs w-full sm:w-auto shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50 border border-primary/20"
                  onClick={handleTestSamplePhoto}
                  disabled={isScanning}
                  type="button"
                >
                  <span className="material-symbols-outlined text-[1.25rem]">science</span>
                  <span>{language === 'hi' ? 'नमूना मिट्टी परखें' : 'Test Sample'}</span>
                </button>
              </div>
            </div>

            {scanMessage && (
              <div className="mt-space-md bg-surface-container-lowest p-space-md rounded-xl border border-primary/20 flex flex-col gap-1 animate-fadeIn">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-space-xs">
                    <span className="material-symbols-outlined text-primary text-[1.25rem]">document_scanner</span>
                    <span className="font-label-sm text-xs font-bold text-primary uppercase">
                      {language === 'hi' ? 'AI मृदा जांच परिणाम' : 'AI Soil Diagnosis Result'}
                    </span>
                  </div>
                  <span className="text-[0.65rem] text-outline font-semibold bg-surface-container px-2 py-0.5 rounded">
                    {language === 'hi' ? 'अनुमानित परख (Approximate)' : 'Non-Laboratory Estimate'}
                  </span>
                </div>
                <p className="font-body-sm text-xs text-on-surface font-semibold mt-1">
                  {scanMessage}
                </p>
              </div>
            )}
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-space-md md:p-space-lg shadow-sm border border-surface-container-high flex flex-col gap-space-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
              <div className="flex items-center gap-space-sm">
                <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[1.5rem]">science</span>
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-headline-sm text-base font-bold text-on-surface">
                      {language === 'hi' ? 'मृदा स्वास्थ्य कार्ड (SHC लैब रिपोर्ट)' : 'Soil Health Card (SHC Lab Values)'}
                    </h3>
                    <span className="text-[0.65rem] font-bold px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed">
                      N-P-K • pH • OC
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant">
                    {language === 'hi'
                      ? 'यदि आपके पास सरकारी लैब कार्ड है तो मान भरें, वरना चुनी गई मिट्टी के औसत मान लागू रहेंगे।'
                      : 'Enter your lab test card values for sharper ICAR crop & fertilizer advice, or keep soil defaults.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowShcForm(prev => !prev)}
                className="px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold flex items-center gap-1 self-start sm:self-center cursor-pointer shrink-0"
              >
                <span>{showShcForm ? (language === 'hi' ? 'छुपाएं' : 'Hide') : (language === 'hi' ? 'मान बदलें' : 'Edit SHC Values')}</span>
                <span className="material-symbols-outlined text-[1rem]">
                  {showShcForm ? 'expand_less' : 'expand_more'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="bg-surface-container-low rounded-xl p-2.5">
                <span className="text-[0.65rem] text-outline font-semibold uppercase block">
                  {language === 'hi' ? 'नाइट्रोजन (N)' : 'Nitrogen (N)'}
                </span>
                <span className="font-bold text-on-surface">{soilConfig.nitrogenStatus || 'Medium'}</span>
              </div>
              <div className="bg-surface-container-low rounded-xl p-2.5">
                <span className="text-[0.65rem] text-outline font-semibold uppercase block">
                  {language === 'hi' ? 'फॉस्फोरस (P)' : 'Phosphorus (P)'}
                </span>
                <span className="font-bold text-on-surface">{soilConfig.phosphorusStatus || 'Medium'}</span>
              </div>
              <div className="bg-surface-container-low rounded-xl p-2.5">
                <span className="text-[0.65rem] text-outline font-semibold uppercase block">
                  {language === 'hi' ? 'पोटाश (K)' : 'Potassium (K)'}
                </span>
                <span className="font-bold text-on-surface">{soilConfig.potassiumStatus || 'High'}</span>
              </div>
              <div className="bg-surface-container-low rounded-xl p-2.5">
                <span className="text-[0.65rem] text-outline font-semibold uppercase block">pH</span>
                <span className="font-bold text-on-surface">{soilConfig.phValue}</span>
              </div>
              <div className="bg-surface-container-low rounded-xl p-2.5">
                <span className="text-[0.65rem] text-outline font-semibold uppercase block">
                  {language === 'hi' ? 'जैविक कार्बन (OC)' : 'Organic Carbon'}
                </span>
                <span className="font-bold text-on-surface">{soilConfig.organicCarbonPct ?? 0.72}%</span>
              </div>
              <div className="bg-surface-container-low rounded-xl p-2.5">
                <span className="text-[0.65rem] text-outline font-semibold uppercase block">EC (dS/m)</span>
                <span className="font-bold text-on-surface">{soilConfig.electricalConductivity ?? 0.35}</span>
              </div>
              {soilConfig.micronutrientSummary && (
                <div className="col-span-2 sm:col-span-3 bg-surface-container-low rounded-xl p-2.5">
                  <span className="text-[0.65rem] text-outline font-semibold uppercase block">
                    {language === 'hi' ? 'सूक्ष्म पोषक तत्व (Micronutrients)' : 'Micronutrients (Zn, B, Fe, S)'}
                  </span>
                  <span className="font-bold text-on-surface">{soilConfig.micronutrientSummary}</span>
                </div>
              )}
            </div>

            {showShcForm && (
              <div className="pt-space-sm border-t border-surface-container flex flex-col gap-space-sm animate-fadeIn">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-bold text-on-surface">
                      {language === 'hi' ? 'नाइट्रोजन (Nitrogen)' : 'Nitrogen (N)'}
                    </span>
                    <input
                      type="text"
                      value={soilConfig.nitrogenStatus ?? ''}
                      onChange={(e) => setSoilConfig(prev => ({ ...prev, nitrogenStatus: e.target.value }))}
                      placeholder="e.g. Medium (310 kg/ha N)"
                      className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-bold text-on-surface">
                      {language === 'hi' ? 'फॉस्फोरस (Phosphorus)' : 'Phosphorus (P)'}
                    </span>
                    <input
                      type="text"
                      value={soilConfig.phosphorusStatus ?? ''}
                      onChange={(e) => setSoilConfig(prev => ({ ...prev, phosphorusStatus: e.target.value }))}
                      placeholder="e.g. Medium (38 kg/ha P2O5)"
                      className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-bold text-on-surface">
                      {language === 'hi' ? 'पोटाश (Potassium)' : 'Potassium (K)'}
                    </span>
                    <input
                      type="text"
                      value={soilConfig.potassiumStatus ?? ''}
                      onChange={(e) => setSoilConfig(prev => ({ ...prev, potassiumStatus: e.target.value }))}
                      placeholder="e.g. High (340 kg/ha K2O)"
                      className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-bold text-on-surface">
                      {language === 'hi' ? 'मिट्टी का pH मान' : 'Soil pH (0–14)'}
                    </span>
                    <input
                      type="number"
                      min="3"
                      max="11"
                      step="0.1"
                      value={phInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setPhInput(raw);
                        const val = parseFloat(raw);
                        if (raw.trim() !== '' && !isNaN(val)) {
                          const clamped = Math.min(14, Math.max(0, val));
                          setSoilConfig(prev => ({ ...prev, phValue: clamped }));
                        }
                      }}
                      onBlur={() => setPhInput(String(soilConfig.phValue))}
                      className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-bold text-on-surface">
                      {language === 'hi' ? 'जैविक कार्बन (OC %)' : 'Organic Carbon (%)'}
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="5"
                      step="0.01"
                      value={ocInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setOcInput(raw);
                        const val = parseFloat(raw);
                        if (raw.trim() !== '' && !isNaN(val)) {
                          const clamped = Math.min(10, Math.max(0, val));
                          setSoilConfig(prev => ({ ...prev, organicCarbonPct: clamped }));
                        }
                      }}
                      onBlur={() => setOcInput(String(soilConfig.organicCarbonPct ?? 0.72))}
                      className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="font-bold text-on-surface">
                      {language === 'hi' ? 'विद्युत चालकता (EC dS/m)' : 'Electrical Conductivity (dS/m)'}
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.01"
                      value={ecInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setEcInput(raw);
                        const val = parseFloat(raw);
                        if (raw.trim() !== '' && !isNaN(val)) {
                          const clamped = Math.min(20, Math.max(0, val));
                          setSoilConfig(prev => ({ ...prev, electricalConductivity: clamped }));
                        }
                      }}
                      onBlur={() => setEcInput(String(soilConfig.electricalConductivity ?? 0.35))}
                      className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-bold text-on-surface">
                    {language === 'hi' ? 'सूक्ष्म पोषक तत्व (Zn, B, Fe, S)' : 'Micronutrients (Zn, B, Fe, S)'}
                  </span>
                  <input
                    type="text"
                    value={soilConfig.micronutrientSummary ?? ''}
                    onChange={(e) => setSoilConfig(prev => ({ ...prev, micronutrientSummary: e.target.value }))}
                    placeholder="e.g. Zn: 0.72 ppm (Sufficient), B: 0.58 ppm, Fe: 5.4 ppm"
                    className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </label>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleResetShcDefaults}
                    className="text-xs font-bold text-primary hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[1rem]">restart_alt</span>
                    <span>{language === 'hi' ? 'डिफ़ॉल्ट SHC मान रीसेट करें' : 'Reset to Soil Defaults'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col gap-space-md">
          <div className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-surface-container-high flex flex-col gap-space-sm">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-xs font-bold text-outline uppercase tracking-wider">
                {language === 'hi' ? 'सक्रिय मौसम चक्र' : 'Active Season Cycle'}
              </span>
              <span className="flex items-center gap-1 bg-primary/10 text-primary px-space-xs py-0.5 rounded-full font-label-sm text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
                {language === 'hi' ? 'लाइव मौसम' : 'Live Cycle'}
              </span>
            </div>
            <div className="flex items-center gap-space-sm">
              <div className="w-12 h-12 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[1.75rem]">grain</span>
              </div>
              <div className="flex flex-col">
                <h4 className="font-headline-sm text-base font-bold text-on-surface">
                  {seasonTitle}
                </h4>
                <span className="font-body-sm text-xs text-on-surface-variant">
                  {seasonDetail}
                </span>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-space-sm flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-label-sm text-xs text-on-surface-variant font-medium">
                  {language === 'hi' ? 'ज़मीनी आर्द्रता' : 'Soil Wetness'}
                </span>
                <span className="font-label-sm text-xs text-primary font-bold">
                  {soilConfig.moisturePercentage}% {language === 'hi' ? 'सामान्य' : 'Optimal'}
                </span>
              </div>
              <div className="w-full h-2 bg-surface-container-highest rounded-full overflow-hidden">
                <div className="h-full bg-primary rounded-full" style={{ width: `${soilConfig.moisturePercentage}%` }}></div>
              </div>
              <span className="text-[0.65rem] text-outline mt-0.5">
                {language === 'hi' ? 'ISRO-MOSDAC एवं IMD उपग्रह द्वारा सत्यापित' : 'ISRO-MOSDAC & IMD Satellite Verified'}
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-surface-container-high flex flex-col gap-space-sm">
            <div className="flex items-center justify-between">
              <h3 className="font-headline-sm text-base font-bold text-on-surface">
                {language === 'hi' ? 'पानी की व्यवस्था (Water Source)' : 'Water Source'}
              </h3>
              <span className="font-label-sm text-xs text-outline">
                {language === 'hi' ? 'एक चुनें' : 'Select one'}
              </span>
            </div>
            <p className="font-body-sm text-xs text-on-surface-variant">
              {language === 'hi'
                ? 'सिंचाई सुविधा अनुसार मौसम वाणी पानी देने का सही समय बताएगा:'
                : 'Recommendations adapt based on your water availability:'}
            </p>

            <div className="flex flex-col gap-space-xs">
              <button
                className={`w-full min-h-[3.25rem] p-space-sm rounded-xl flex items-center justify-between transition-all text-left border ${
                  soilConfig.waterSource === 'tubewell'
                    ? 'bg-primary-container text-on-primary border-primary font-bold shadow-xs'
                    : 'bg-surface-container hover:bg-surface-container-high text-on-surface border-transparent'
                }`}
                onClick={() => handleSelectWaterSource('tubewell')}
                type="button"
              >
                <div className="flex items-center gap-space-sm">
                  <span className="material-symbols-outlined text-[1.5rem]">water_pump</span>
                  <div className="flex flex-col">
                    <span className="font-label-md text-sm font-bold">
                      {language === 'hi' ? 'कुआं / ट्यूबवेल (Tubewell)' : 'Tubewell / Borewell'}
                    </span>
                    <span className="text-xs opacity-90">
                      {language === 'hi' ? 'निजी बोरवेल अथवा मोटर पंप उपलब्ध' : 'Private borewell or pump available'}
                    </span>
                  </div>
                </div>
                <span className="material-symbols-outlined text-[1.25rem]">
                  {soilConfig.waterSource === 'tubewell' ? 'radio_button_checked' : 'radio_button_unchecked'}
                </span>
              </button>

              <button
                className={`w-full min-h-[3.25rem] p-space-sm rounded-xl flex items-center justify-between transition-all text-left border ${
                  soilConfig.waterSource === 'canal'
                    ? 'bg-primary-container text-on-primary border-primary font-bold shadow-xs'
                    : 'bg-surface-container hover:bg-surface-container-high text-on-surface border-transparent'
                }`}
                onClick={() => handleSelectWaterSource('canal')}
                type="button"
              >
                <div className="flex items-center gap-space-sm">
                  <span className="material-symbols-outlined text-[1.5rem]">waves</span>
                  <div className="flex flex-col">
                    <span className="font-label-md text-sm font-bold">
                      {language === 'hi' ? 'नहर / सरकारी वितरिका (Canal)' : 'Canal Irrigation'}
                    </span>
                    <span className="text-xs opacity-90">
                      {language === 'hi' ? 'सीमित दिनों में पानी प्रवाह' : 'Scheduled canal rotation'}
                    </span>
                  </div>
                </div>
                <span className="material-symbols-outlined text-[1.25rem]">
                  {soilConfig.waterSource === 'canal' ? 'radio_button_checked' : 'radio_button_unchecked'}
                </span>
              </button>

              <button
                className={`w-full min-h-[3.25rem] p-space-sm rounded-xl flex items-center justify-between transition-all text-left border ${
                  soilConfig.waterSource === 'rainfed'
                    ? 'bg-primary-container text-on-primary border-primary font-bold shadow-xs'
                    : 'bg-surface-container hover:bg-surface-container-high text-on-surface border-transparent'
                }`}
                onClick={() => handleSelectWaterSource('rainfed')}
                type="button"
              >
                <div className="flex items-center gap-space-sm">
                  <span className="material-symbols-outlined text-[1.5rem]">cloudy_snowing</span>
                  <div className="flex flex-col">
                    <span className="font-label-md text-sm font-bold">
                      {language === 'hi' ? 'केवल बारिश पर निर्भर (Barani)' : 'Rainfed / Barani'}
                    </span>
                    <span className="text-xs opacity-90">
                      {language === 'hi' ? 'सिंचाई का कोई साधन नहीं' : 'Dependent on rainfall only'}
                    </span>
                  </div>
                </div>
                <span className="material-symbols-outlined text-[1.25rem]">
                  {soilConfig.waterSource === 'rainfed' ? 'radio_button_checked' : 'radio_button_unchecked'}
                </span>
              </button>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-2xl p-space-md flex flex-col gap-space-xs border border-outline-variant/30">
            <span className="font-label-sm text-xs font-bold text-on-surface">
              {language === 'hi' ? 'खेत का कुल रकबा (Land Area)' : 'Total Land Area'}
            </span>
            <div className="flex items-center gap-space-xs">
              <input
                className="h-12 w-24 px-space-sm bg-surface-container-lowest text-on-surface font-headline-sm text-lg font-bold rounded-xl text-center outline-none shadow-inner border border-outline-variant"
                min="0.5"
                step="0.5"
                type="number"
                value={soilConfig.landArea}
                onChange={(e) => setSoilConfig(prev => ({ ...prev, landArea: parseFloat(e.target.value) || 1 }))}
              />
              <div className="flex items-center gap-space-xs flex-1">
                <button
                  className={`flex-1 h-12 rounded-xl font-label-md text-xs font-bold transition-colors ${
                    soilConfig.landUnit === 'acres'
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-highest text-on-surface'
                  }`}
                  onClick={() => setSoilConfig(prev => ({ ...prev, landUnit: 'acres' }))}
                  type="button"
                >
                  {language === 'hi' ? 'एकड़ (Acres)' : 'Acres'}
                </button>
                <button
                  className={`flex-1 h-12 rounded-xl font-label-md text-xs font-bold transition-colors ${
                    soilConfig.landUnit === 'bigha'
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-highest text-on-surface'
                  }`}
                  onClick={() => setSoilConfig(prev => ({ ...prev, landUnit: 'bigha' }))}
                  type="button"
                >
                  {language === 'hi' ? 'बीघा (Bigha)' : 'Bigha'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <section className="sticky bottom-4 z-30">
        <div className="max-w-4xl mx-auto bg-surface-container-lowest/95 backdrop-blur-xl p-space-md rounded-2xl shadow-xl flex flex-col sm:flex-row items-center justify-between gap-space-md border border-primary/20">
          <div className="flex items-center gap-space-sm">
            <div className="w-12 h-12 rounded-full bg-primary-fixed flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-[1.75rem]">check_circle</span>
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
                <span className="material-symbols-outlined text-[1.5rem] animate-spin">sync</span>
                <span>{language === 'hi' ? 'सहेजा जा रहा है...' : 'Saving...'}</span>
              </>
            ) : (
              <>
                <span>{t.saveAndNext}</span>
                <span className="material-symbols-outlined text-[1.5rem]">arrow_forward</span>
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  );
}
