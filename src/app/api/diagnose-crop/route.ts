import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { cleanJsonString, generateContentWithFallback } from '@/lib/geminiHelper';
import { DEFAULT_CROP_PEST_RESPONSE } from '@/lib/apiFallbackHelper';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'diagnose-crop', { limit: 15 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  try {
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const { imageBase64, cropHint, location, weather } = body;
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey || !imageBase64 || imageBase64 === 'sample_crop_image_data') {
      return NextResponse.json(DEFAULT_CROP_PEST_RESPONSE);
    }

    const genAI = new GoogleGenerativeAI(apiKey);

    const locParts = [location?.name, location?.district, location?.state].filter(
      (part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx
    );
    const locName = locParts.length > 0 ? locParts.join(', ') : 'India';
    const cropNote = cropHint ? `Farmer's stated crop: ${cropHint}.` : 'Crop not specified; infer from leaf/plant morphology if visible.';
    const weatherNote = weather
      ? `Current weather: ${weather.temperature ?? 30}°C, ${weather.relativeHumidity ?? 65}% humidity.`
      : '';

    const prompt = `You are a certified ICAR plant pathologist and entomologist in India (Region: ${locName}). ${cropNote} ${weatherNote}
Analyze this crop leaf, stem, or pest photograph carefully for preliminary field triage.
Identify:
1. Likely crop (in English and Hindi)
2. Issue category: one of "fungal", "pest", "nutrient", "viral", or "healthy"
3. Likely disease, pest, or deficiency name (English & simple farmer-friendly Hindi)
4. Severity: "low", "moderate", or "high"
5. Brief visible symptoms summary (English & Hindi)
6. Practical organic / bio-control first step (e.g. Neem oil, Trichoderma, pheromone trap) (English & Hindi)
7. Conservative chemical/KVK escalation guidance (English & Hindi, advise verifying label dosage with local KVK/agronomist)
8. Field hygiene / preventive tip (English & Hindi)

Return ONLY valid JSON matching this exact structure:
{
  "cropIdentified": "Soybean",
  "cropIdentifiedHi": "सोयाबीन",
  "issueType": "fungal",
  "diagnosisTitleEn": "Early Leaf Spot Suspected",
  "diagnosisTitleHi": "पत्ती धब्बा रोग की आशंका",
  "severity": "moderate",
  "symptomsSummaryEn": "...",
  "symptomsSummaryHi": "...",
  "organicTreatmentEn": "...",
  "organicTreatmentHi": "...",
  "chemicalTreatmentEn": "...",
  "chemicalTreatmentHi": "...",
  "preventiveTipEn": "...",
  "preventiveTipHi": "..."
}`;

    const dataUrlMatch =
      typeof imageBase64 === 'string'
        ? imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]*)$/)
        : null;
    const mimeType = dataUrlMatch?.[1] || 'image/jpeg';
    const cleanBase64 = dataUrlMatch
      ? dataUrlMatch[2]
      : String(imageBase64).replace(/^data:[^;]+;base64,/, '');

    const { result } = await generateContentWithFallback(genAI, [
      prompt,
      {
        inlineData: {
          data: cleanBase64,
          mimeType,
        },
      },
    ]);

    const raw = result.response.text().trim();
    const clean = cleanJsonString(raw);
    const parsed = JSON.parse(clean);

    const allowedCategories = new Set(['fungal', 'pest', 'nutrient', 'viral', 'healthy']);
    const allowedSeverity = new Set(['low', 'moderate', 'high']);

    return NextResponse.json({
      ...DEFAULT_CROP_PEST_RESPONSE,
      ...parsed,
      issueType: allowedCategories.has(parsed.issueType) ? parsed.issueType : 'fungal',
      severity: allowedSeverity.has(parsed.severity) ? parsed.severity : 'moderate',
      isApproximate: true,
    });
  } catch (error: any) {
    console.warn('Crop pest diagnosis API fallback triggered:', error?.message || error);
    return NextResponse.json(DEFAULT_CROP_PEST_RESPONSE);
  }
}
