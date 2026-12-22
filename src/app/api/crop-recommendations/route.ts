import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { cleanJsonString, generateContentWithFallback } from '@/lib/geminiHelper';
import { BASELINE_RECOMMENDATIONS, resolveLocalCropImage } from '@/lib/cropAdvisorService';
import { CropRecommendation, SoilConfig } from '@/types';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

function getCurrentSeasonWindow(): string {
  const month = new Date().getMonth();
  if (month >= 5 && month <= 9) {
    return 'Kharif (Monsoon Sowing & Standing Crop Window)';
  }
  if (month >= 3 && month <= 4) {
    return 'Zaid (Summer Crop & Micro-Irrigation Window)';
  }
  return 'Rabi (Post-Monsoon / Winter Sowing Window)';
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'crop-recommendations', { limit: 30 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  let body: { soil?: Partial<SoilConfig>; locationName?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const soil = body.soil || {};
  const locationName = body.locationName || 'Indore';
  const soilKey = soil.soilType || 'black';
  const baseline = BASELINE_RECOMMENDATIONS[soilKey] || BASELINE_RECOMMENDATIONS.black;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({
      recommendations: baseline,
      source: 'baseline',
    });
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const seasonWindow = getCurrentSeasonWindow();

    const prompt = `You are an expert Indian Agronomist AI for the Mausam Vaani platform, grounding all recommendations against ICAR (Indian Council of Agricultural Research) Package of Practices and Government of India Soil Health Card (soilhealth.dac.gov.in) benchmarks.
Given:
- Location: ${locationName}
- Soil: ${soil.soilNameEn || 'Deep Black Cotton Soil'} (${soil.soilClass || 'Vertisol'})
- pH: ${soil.phValue ?? 7.4}, Moisture: ${soil.moistureCapacity || '60%'}
- Soil Health Card Parameters: Nitrogen (${soil.nitrogenStatus || 'Medium'}), Phosphorus (${soil.phosphorusStatus || 'Medium'}), Potassium (${soil.potassiumStatus || 'High'}), Organic Carbon (${soil.organicCarbonPct ?? 0.72}%), EC (${soil.electricalConductivity ?? 0.35} dS/m), Micronutrients (${soil.micronutrientSummary || 'Standard balanced profile'})
- Irrigation Source: ${soil.waterSource || 'tubewell'}
- Land Area: ${soil.landArea ?? 5} ${soil.landUnit || 'acres'}
- Current Season: ${seasonWindow}

Generate a JSON array of 3 top recommended crops grounded strictly in ICAR released varieties and SHC fertilizer guidelines with this exact structure:
[
  {
    "id": "crop-unique-slug",
    "nameEn": "Crop Name",
    "nameHi": "Crop Name in Hindi",
    "variety": "Recommended Indian Variety & ICAR Institute (e.g. JS 20-34 - ICAR-IISR)",
    "category": "primary",
    "sowingWindowEn": "Sowing date window",
    "sowingWindowHi": "बुवाई की समय सीमा",
    "waterDemandLevel": 3,
    "waterDemandLabelEn": "Low / Moderate / High",
    "waterDemandLabelHi": "कम / मध्यम / अधिक पानी",
    "estimatedYieldEn": "X-Y Quintals/Acre",
    "estimatedYieldHi": "X-Y क्विंटल/एकड़",
    "riskBadgeEn": "Low Risk / High Yield",
    "riskBadgeHi": "कम जोखिम",
    "riskLevel": "low",
    "soilMatchScore": 95,
    "rationaleEn": "2-line technical rationale referencing soil parameters",
    "rationaleHi": "2-line simple Hindi explanation for farmer",
    "audioSpeechText": "1 concise sentence in spoken Hindi for text-to-speech",
    "keyRisksEn": "key agronomic risk",
    "keyRisksHi": "मुख्य जोखिम व बचाव",
    "marketTrendEn": "market price outlook",
    "marketTrendHi": "बाजार भाव का अनुमान",
    "imageUrl": "",
    "icarNorms": {
      "npkRatio": "Recommended N:P:K:S ratio (e.g. 20:60:40:20S kg/ha)",
      "seedTreatment": "Certified seed treatment (Rhizobium/Trichoderma/PSB)",
      "shcCompliance": "Soil Health Card compliance explanation in English",
      "shcComplianceHi": "मृदा स्वास्थ्य कार्ड अनुकूलता की हिन्दी व्याख्या"
    }
  }
]
Note: For the 3 items, use categories "primary", "safe", and "alternative" respectively, and riskLevel must be "low", "medium", or "high".
Return ONLY valid raw JSON array, without markdown backticks.`;

    const { result, modelName } = await generateContentWithFallback(genAI, prompt);
    const text = cleanJsonString(result.response.text());
    const parsed = JSON.parse(text);

    if (Array.isArray(parsed) && parsed.length > 0) {
      const recommendations: CropRecommendation[] = parsed.map((item, idx) => {
        const fallbackItem = baseline[idx % baseline.length] || baseline[0];
        return {
          ...fallbackItem,
          ...item,
          id: item.id || fallbackItem.id,
          waterDemandLevel: Number(item.waterDemandLevel) || fallbackItem.waterDemandLevel,
          soilMatchScore: Number(item.soilMatchScore) || fallbackItem.soilMatchScore,
          imageUrl: resolveLocalCropImage(
            `${item.id || ''} ${item.nameEn || ''} ${item.nameHi || ''}`,
            fallbackItem.imageUrl
          ),
          icarNorms: item.icarNorms || fallbackItem.icarNorms,
        };
      });

      return NextResponse.json({
        recommendations,
        source: 'gemini',
        modelName,
      });
    }
  } catch (error: any) {
    console.warn('[CropRecommendations API] Gemini call failed, falling back to ICAR baseline:', error?.message || error);
  }

  return NextResponse.json({
    recommendations: baseline,
    source: 'baseline',
  });
}
