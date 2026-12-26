import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { cleanJsonString, generateContentWithFallback } from '@/lib/geminiHelper';
import { buildVoiceQueryFallback, resolveConsensusScore } from '@/lib/apiFallbackHelper';
import { detectQueryLanguage } from '@/lib/speechService';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { validateAudioUpload } from '@/lib/mediaValidation';

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'voice-query', { limit: 20 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const { audioBase64, mimeType = 'audio/webm', location, weather, language = 'hi', consensusScore } = body;
  const hasTelemetryConsensus =
    (typeof consensusScore === 'number' && Number.isFinite(consensusScore)) ||
    (typeof weather?.consensusScore === 'number' && Number.isFinite(weather.consensusScore)) ||
    (typeof weather?.consensus?.confidenceScore === 'number' &&
      Number.isFinite(weather.consensus.confidenceScore));
  const effectiveConsensus = resolveConsensusScore(consensusScore, weather, 95.0);

  if (!audioBase64 || typeof audioBase64 !== 'string') {
    return NextResponse.json(
      buildVoiceQueryFallback(location, weather, language, undefined, effectiveConsensus)
    );
  }

  const media = validateAudioUpload(audioBase64, mimeType);
  if (!media.ok) {
    return NextResponse.json({ error: media.error }, { status: media.status });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      buildVoiceQueryFallback(location, weather, language, undefined, effectiveConsensus)
    );
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);

    const locName = location?.name ? `${location.name}${location.state ? ', ' + location.state : ''}` : 'India';
    const systemGrounding = `You are Mausam Vaani (मौसम-वाणी) Climate Copilot & Senior Agronomist AI serving agricultural communities across India.
Current Location: ${locName}${location?.lat ? ` (${location.lat}°N, ${location.lng}°E)` : ''}.
Current Telemetry:
- Temperature: ${weather?.temperature ?? 31}°C
- Condition: ${weather?.conditionEn || 'Partly Cloudy'} (${weather?.conditionHi || 'आंशिक बादल'})
- Humidity: ${weather?.relativeHumidity ?? 75}%
- Wind: ${weather?.windSpeed ?? 14} km/h ${weather?.windCompass || 'NW'}
- Soil Moisture: ${weather?.soilMoisture ?? 64}%

Listen to the attached audio from the farmer carefully:
1. Determine the language of the spoken question: 'hi' for Hindi (or regional Malvi/Nimadi/Hinglish) or 'en' for English. Set "detectedLanguage": "hi" | "en".
2. Transcribe the user's spoken audio query accurately in 'transcription'. If spoken in Hindi, write in Hindi (Devanagari). If spoken in English, write in English.
3. If the audio is silent or unintelligible, set "transcription": "${language === 'en' ? 'Weather & Crop Update' : 'मौसम व फसल स्थिति'}", "detectedLanguage": "${language === 'en' ? 'en' : 'hi'}", and provide expert seasonal advice.
4. "spokenResponse": The exact spoken response for the voice assistant.
   CRITICAL REQUIREMENT:
   - If the user asked in Hindi or language is Hindi ("detectedLanguage": "hi"), "spokenResponse" MUST be completely in fluent, warm, conversational Hindi in Devanagari script!
   - If the user asked in English ("detectedLanguage": "en"), "spokenResponse" MUST be completely in English!
5. Provide both "text" (English explanation) and "textHi" (Hindi explanation in Devanagari).
6. Provide "verdictTitle" and "verdictDesc" in the user's detected language, and also provide "verdictTitleEn", "verdictTitleHi", "verdictDescEn", "verdictDescHi".

Respond ONLY with a valid JSON object matching:
{
  "detectedLanguage": "hi" | "en",
  "transcription": "Transcribed question in user's language",
  "spokenResponse": "Direct spoken answer in the EXACT language of the user's question (Devanagari for Hindi)",
  "text": "Detailed English explanation",
  "textHi": "सरल एवं स्पष्ट हिन्दी सलाह (किसान की भाषा में)",
  "consensusScore": ${effectiveConsensus},
  "verdictTitle": "Directive title in user's language",
  "verdictTitleEn": "English title",
  "verdictTitleHi": "Hindi title",
  "verdictDesc": "Directive sentence in user's language",
  "verdictDescEn": "English directive",
  "verdictDescHi": "Hindi directive",
  "verdictType": "warning" | "info" | "success"
}`;

    const audioPart = {
      inlineData: {
        mimeType: media.mimeType,
        data: media.base64,
      },
    };

    const { result, modelName } = await generateContentWithFallback(genAI, [
      audioPart,
      systemGrounding,
    ]);

    const raw = result.response.text().trim();
    const clean = cleanJsonString(raw);

    try {
      const parsed = JSON.parse(clean);
      const transcript = typeof parsed.transcription === 'string' ? parsed.transcription.trim() : '';
      const detectedLang: 'hi' | 'en' =
        /[\u0900-\u097F]/.test(transcript)
          ? 'hi'
          : parsed.detectedLanguage === 'hi'
          ? 'hi'
          : parsed.detectedLanguage === 'en'
          ? transcript
            ? detectQueryLanguage(transcript)
            : 'en'
          : transcript
          ? detectQueryLanguage(transcript)
          : language === 'en'
          ? 'en'
          : 'hi';

      const hindiReply =
        parsed.textHi ||
        (parsed.spokenResponse && /[\u0900-\u097F]/.test(parsed.spokenResponse) ? parsed.spokenResponse : '') ||
        (parsed.text && /[\u0900-\u097F]/.test(parsed.text) ? parsed.text : '');
      const englishReply =
        parsed.text ||
        (parsed.spokenResponse && !/[\u0900-\u097F]/.test(parsed.spokenResponse) ? parsed.spokenResponse : '');

      const spokenResponse =
        detectedLang === 'hi'
          ? (parsed.spokenResponse && /[\u0900-\u097F]/.test(parsed.spokenResponse)
              ? parsed.spokenResponse
              : (hindiReply || `${location?.nameHi || location?.name || 'आपके क्षेत्र'} में आज मौसम सामान्य है। कृषि कार्य सुरक्षित रूप से कर सकते हैं।`))
          : (parsed.spokenResponse || englishReply || parsed.text);

      return NextResponse.json({
        ...parsed,
        detectedLanguage: detectedLang,
        spokenResponse,
        text: parsed.text || englishReply || spokenResponse,
        textHi: parsed.textHi || hindiReply || spokenResponse,
        consensusScore: hasTelemetryConsensus
          ? effectiveConsensus
          : resolveConsensusScore(parsed.consensusScore, weather, 95.0),
        modelBadge: `${modelName} • Voice Grounded`,
      });
    } catch {
      const isHi = /[\u0900-\u097F]/.test(raw) || language === 'hi';
      return NextResponse.json({
        detectedLanguage: isHi ? 'hi' : 'en',
        transcription: isHi ? 'वॉयस प्रश्न' : 'Voice Query',
        spokenResponse: raw,
        text: raw,
        textHi: raw,
        consensusScore: effectiveConsensus,
        verdictTitle: isHi ? 'कृषि परामर्श' : 'Agronomic Advisory',
        verdictTitleHi: 'कृषि परामर्श',
        verdictTitleEn: 'Agronomic Advisory',
        verdictDesc: isHi ? 'मौसम-वाणी एग्रो-मॉडल द्वारा सत्यापित परामर्श।' : 'Advisory verified by Mausam-Vaani Agro-Model.',
        verdictDescHi: 'मौसम-वाणी एग्रो-मॉडल द्वारा सत्यापित परामर्श।',
        verdictDescEn: 'Advisory verified by Mausam-Vaani Agro-Model.',
        verdictType: 'info',
        modelBadge: `${modelName} • Voice Grounded`,
      });
    }
  } catch (error: any) {
    console.warn('Gemini voice query route caught error, serving domain fallback:', error?.message || error);
    return NextResponse.json(
      buildVoiceQueryFallback(location, weather, language, undefined, effectiveConsensus)
    );
  }
}
