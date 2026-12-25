import { STANDARD_SOIL_TYPES } from '@/lib/cropAdvisorService';

export type SoilPreset = (typeof STANDARD_SOIL_TYPES)[0];

export const HINDI_NUMBER_WORDS: Array<[RegExp, number]> = [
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

export interface ParsedLandVoiceCommand {
  soil?: SoilPreset;
  waterSource?: 'tubewell' | 'canal' | 'rainfed';
  landArea?: number;
  landUnit?: 'acres' | 'bigha';
}

export function parseLandVoiceCommand(transcript: string): ParsedLandVoiceCommand {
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

export function buildSoilPresetFields(soil: SoilPreset) {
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
