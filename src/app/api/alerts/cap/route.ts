import { NextRequest, NextResponse } from 'next/server';
import { AlertOriginType, GovernmentAlert } from '@/types';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

const SACHET_ALERTS_URL = 'https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails';
const SACHET_XML_URL = 'https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile';
const SACHET_RSS_URL = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';
const IMD_DISTRICT_WARNING_URL = 'https://api.imd.gov.in/api/v1/districtwarning';

const CACHE_TTL_MS = 3 * 60 * 1000;

interface SachetAlertItem {
  severity?: string;
  identifier?: string | number;
  effective_start_time?: string;
  effective_end_time?: string;
  disaster_type?: string;
  area_description?: string;
  severity_level?: string;
  actual_lang?: string;
  warning_message?: string;
  disseminated?: string | boolean;
  severity_color?: string;
  centroid?: string;
  alert_source?: string;
  area_covered?: string | number;
  sender_org_id?: string | number;
}

let cachedFeed: { fetchedAt: number; alerts: GovernmentAlert[]; source: string } | null = null;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function parseSachetDate(raw?: string): Date | null {
  if (!raw) return null;
  // SACHET format: "Sun Dec 06 00:00:00 IST 2026"
  const normalized = raw.replace(/\bIST\b/g, 'GMT+0530').trim();
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  const fallback = new Date(raw);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function formatTimeIst(date: Date | null, fallbackLabel: string): string {
  if (!date) return fallbackLabel;
  return (
    date.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }) + ' IST'
  );
}

function formatExpiryText(endDate: Date | null, validTo: string): string {
  if (!endDate) return `Valid until ${validTo}`;
  const diffMs = endDate.getTime() - Date.now();
  if (diffMs <= 0) return `Expiring (${validTo})`;
  const totalMins = Math.round(diffMs / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    return `Expires in ${days}d ${remHrs}h (${validTo})`;
  }
  return `Expires in ${hrs}h ${String(mins).padStart(2, '0')}m (${validTo})`;
}

const HAZARD_HI_MAP: Array<{ pattern: RegExp; hi: string; directives: 'thunder' | 'fog' | 'rain' | 'heat' | 'cold' | 'fire' | 'wind' }> = [
  { pattern: /thunderstorm|lightning|hail/i, hi: 'मेघगर्जन, आकाशीय बिजली व आंधी', directives: 'thunder' },
  { pattern: /very dense fog|dense fog|fog/i, hi: 'घना कोहरा व कम दृश्यता', directives: 'fog' },
  { pattern: /heavy rain|rain|flood|downpour/i, hi: 'भारी वर्षा व जल-जमाव', directives: 'rain' },
  { pattern: /heat\s?wave|loo|hot/i, hi: 'लू एवं तीव्र ग्रीष्म लहर', directives: 'heat' },
  { pattern: /avalanche|cold\s?wave|frost|snow/i, hi: 'शीत लहर / हिमस्खलन एवं पाला', directives: 'cold' },
  { pattern: /fire/i, hi: 'वन अग्नि व शुष्क हवा जोखिम', directives: 'fire' },
  { pattern: /cyclone|squall|gale|wind/i, hi: 'चक्रवाती व तेज़ झोंकेदार हवाएं', directives: 'wind' },
];

function classifyHazard(disasterType: string) {
  for (const entry of HAZARD_HI_MAP) {
    if (entry.pattern.test(disasterType)) {
      return entry;
    }
  }
  return { hi: disasterType || 'मौसम व आपदा चेतावनी', directives: 'rain' as const };
}

function buildDirectivesForHazard(
  kind: 'thunder' | 'fog' | 'rain' | 'heat' | 'cold' | 'fire' | 'wind',
  areaDesc: string
): GovernmentAlert['farmerDirectives'] {
  switch (kind) {
    case 'thunder':
      return [
        {
          step: 1,
          titleEn: 'Seek Pucca Shelter Immediately',
          titleHi: 'तुरंत पक्के सुरक्षित मकान में शरण लें',
          descriptionEn: `Avoid open fields, isolated trees, and metal farm machinery in ${areaDesc} during active lightning.`,
          descriptionHi: `${areaDesc} में आकाशीय बिजली के दौरान खुले खेत, अकेले पेड़ व ट्रैक्टर से दूर रहें और पक्के स्थान पर जाएं।`,
          icon: 'shelves',
          urgency: 'immediate',
          audioSnippetHi: 'बिजली चमकने पर खेत व पेड़ों से दूर पक्के मकान में शरण लें।',
          audioSnippetEn: 'Move away from open fields and trees into a pucca shelter during lightning.',
        },
        {
          step: 2,
          titleEn: 'Secure Harvested Produce & Power Lines',
          titleHi: 'कटी उपज ढकें व सिंचाई मोटर बंद करें',
          descriptionEn: 'Cover threshed grain with tarpaulin and switch off submersible pump starters against lightning surges.',
          descriptionHi: 'खलिहान में रखी उपज को तिरपाल से कसकर ढकें और ट्यूबवेल स्टार्टर बंद रखें।',
          icon: 'power_off',
          urgency: 'high',
          audioSnippetHi: 'उपज को तिरपाल से ढकें और सिंचाई मोटर का स्टार्टर बंद करें।',
          audioSnippetEn: 'Cover harvested crops with tarpaulin and disconnect electric pump starters.',
        },
      ];
    case 'fog':
      return [
        {
          step: 1,
          titleEn: 'Delay Morning Mandi Transport & Tractor Transit',
          titleHi: 'सुबह घने कोहरे में मंडी व ट्रैक्टर परिवहन टालें',
          descriptionEn: `Dense fog reduces visibility across ${areaDesc}. Use reflector tape, fog lamps, and delay early dawn road movement.`,
          descriptionHi: `${areaDesc} में घने कोहरे से दृश्यता बहुत कम है। सुबह की मंडी ढुलाई टालें और ट्रॉली पर रिफ्लेक्टर लगाएं।`,
          icon: 'local_shipping',
          urgency: 'immediate',
          audioSnippetHi: 'घने कोहरे में सुबह मंडी वाहन न चलाएं और ट्रॉली पर रिफ्लेक्टर लगाएं।',
          audioSnippetEn: 'Avoid dawn highway transport during dense fog and use reflector markers.',
        },
        {
          step: 2,
          titleEn: 'Monitor Standing Crops for Fungal Blight & Frost',
          titleHi: 'फसल में फफूंदी व पाले से बचाव के लिए हल्की सिंचाई',
          descriptionEn: 'Prolonged fog moisture favors late blight in potato/mustard. Inspect foliage and apply light irrigation if night frost threatens.',
          descriptionHi: 'लगातार कोहरे से सरसों व आलू में झुलसा रोग का खतरा रहता है। फसल की निगरानी करें।',
          icon: 'visibility',
          urgency: 'precautionary',
          audioSnippetHi: 'कोहरे में आलू व सरसों की फसल में झुलसा रोग की जांच करते रहें।',
          audioSnippetEn: 'Inspect mustard and potato crops for moisture-induced blight during dense fog.',
        },
      ];
    case 'heat':
      return [
        {
          step: 1,
          titleEn: 'Cease Midday Field Labor (12:00–15:30 IST)',
          titleHi: 'दोपहर 12 से 3:30 बजे तक खेत में भारी कार्य बंद रखें',
          descriptionEn: `Provide shaded rest and ORS hydration for workers and cool water showers for cattle in ${areaDesc}.`,
          descriptionHi: `${areaDesc} में दोपहर में श्रमिकों को छांव व ओआरएस दें तथा दुधारू पशुओं को ठंडे पानी से नहलाएं।`,
          icon: 'water_drop',
          urgency: 'immediate',
          audioSnippetHi: 'दोपहर की तेज लू में खेत कार्य रोकें और पशुओं को ठंडा पानी पिलाएं।',
          audioSnippetEn: 'Halt midday field work and keep livestock hydrated in shaded sheds.',
        },
        {
          step: 2,
          titleEn: 'Schedule Light Evening Irrigation',
          titleHi: 'शाम या भोर में हल्की सिंचाई करें',
          descriptionEn: 'Irrigate during cooler evening hours to reduce evaporative loss and protect flowering crops from thermal shock.',
          descriptionHi: 'वाष्पीकरण से बचाव के लिए सिंचाई केवल शाम या सुबह जल्दी करें।',
          icon: 'agriculture',
          urgency: 'high',
          audioSnippetHi: 'फसलों को लू से बचाने के लिए शाम के समय हल्की सिंचाई करें।',
          audioSnippetEn: 'Schedule light irrigation during cooler evening hours to prevent crop heat stress.',
        },
      ];
    case 'cold':
      return [
        {
          step: 1,
          titleEn: 'Avoid High-Altitude / Slope Grazing & Transit',
          titleHi: 'ऊंचे पहाड़ी व ढलान वाले क्षेत्रों में आवाजाही रोकें',
          descriptionEn: `Follow SDMA/DGRE advisories across ${areaDesc}; keep livestock inside insulated sheds overnight.`,
          descriptionHi: `${areaDesc} में प्रशासनिक निर्देशों का पालन करें और रात में पशुओं को बंद बाड़े में रखें।`,
          icon: 'ac_unit',
          urgency: 'immediate',
          audioSnippetHi: 'ऊंचे जोखिम वाले क्षेत्रों में न जाएं और पशुओं को बंद बाड़े में रखें।',
          audioSnippetEn: 'Avoid exposed high-altitude zones and shelter livestock indoors.',
        },
        {
          step: 2,
          titleEn: 'Protect Sensitive Crops from Frost Damage',
          titleHi: 'पाले से बचाव हेतु शाम को हल्की सिंचाई या धुआं करें',
          descriptionEn: 'Light irrigation or mulching raises soil thermal inertia during sub-zero / cold wave nights.',
          descriptionHi: 'सब्जी व फलदार फसलों के पास शाम को हल्की सिंचाई कर पाले से बचाव करें।',
          icon: 'park',
          urgency: 'high',
          audioSnippetHi: 'पाले से फसल बचाने के लिए शाम को हल्की सिंचाई करें।',
          audioSnippetEn: 'Apply light evening irrigation or mulching to protect crops from frost.',
        },
      ];
    case 'fire':
      return [
        {
          step: 1,
          titleEn: 'Zero Stubble / Brush Burning Near Forest Edges',
          titleHi: 'जंगल के पास पराली या सूखी झाड़ियां बिल्कुल न जलाएं',
          descriptionEn: `High forest fire risk active across ${areaDesc}. Maintain firebreaks around orchards and fodder stacks.`,
          descriptionHi: `${areaDesc} में वनाग्नि का उच्च जोखिम है। खेत की मेड़ों व चारे के ढेर के पास आग न लगाएं।`,
          icon: 'local_fire_department',
          urgency: 'immediate',
          audioSnippetHi: 'वन क्षेत्र के पास किसी भी प्रकार की आग या पराली न जलाएं।',
          audioSnippetEn: 'Do not burn crop residue or brush near forest belts during high fire alert.',
        },
        {
          step: 2,
          titleEn: 'Keep Water Drums & Emergency Helpline 112 Ready',
          titleHi: 'आपातकालीन पानी व हेल्पलाइन 112 तैयार रखें',
          descriptionEn: 'Report any smoke plumes immediately to Forest Department / ERSS 112.',
          descriptionHi: 'धुआं या आग दिखने पर तुरंत वन विभाग या 112 पर सूचना दें।',
          icon: 'call',
          urgency: 'high',
          audioSnippetHi: 'आग की सूचना तुरंत 112 या वन विभाग को दें।',
          audioSnippetEn: 'Report forest smoke immediately to emergency helpline 112.',
        },
      ];
    case 'wind':
      return [
        {
          step: 1,
          titleEn: 'Fasten Polyhouse Sheets & Stake Tall Crops',
          titleHi: 'पॉलीहाउस शीट्स कसें व लंबी फसलों को सहारा दें',
          descriptionEn: `Secure greenhouse vents and support tall crops in ${areaDesc} against squall gusts.`,
          descriptionHi: `${areaDesc} में तेज हवाओं से बचाव हेतु पॉलीहाउस बंद रखें और फसलों को सहारा दें।`,
          icon: 'warehouse',
          urgency: 'immediate',
          audioSnippetHi: 'तेज हवा में पॉलीहाउस व कटी उपज को सुरक्षित बांधें।',
          audioSnippetEn: 'Secure polyhouse sheets and harvested produce against strong gusts.',
        },
        {
          step: 2,
          titleEn: 'Suspend Chemical Spraying',
          titleHi: 'कीटनाशक छिड़काव स्थगित रखें',
          descriptionEn: 'High wind drift causes chemical wastage and off-target crop damage.',
          descriptionHi: 'तेज हवा में छिड़काव से दवा उड़ जाती है, हवा शांत होने पर ही छिड़काव करें।',
          icon: 'cancel',
          urgency: 'high',
          audioSnippetHi: 'तेज हवा के दौरान कीटनाशक का छिड़काव न करें।',
          audioSnippetEn: 'Postpone chemical spraying during high wind conditions.',
        },
      ];
    default:
      return [
        {
          step: 1,
          titleEn: 'Clear Field Drainage & Postpone Spraying',
          titleHi: 'खेत की जल-निकासी खोलें व छिड़काव टालें',
          descriptionEn: `Prevent waterlogging and chemical washout across ${areaDesc} during active rainfall alert.`,
          descriptionHi: `${areaDesc} में वर्षा चेतावनी के दौरान दवा छिड़काव रोकें और खेत से पानी निकलने का रास्ता खोलें।`,
          icon: 'water',
          urgency: 'immediate',
          audioSnippetHi: 'वर्षा की चेतावनी में छिड़काव रोकें और जल-निकासी नालियां साफ़ रखें।',
          audioSnippetEn: 'Pause spraying and keep field drainage channels clear during rain alerts.',
        },
        {
          step: 2,
          titleEn: 'Move Harvested Produce to Dry Storage',
          titleHi: 'कटी उपज को सूखे व सुरक्षित स्थान पर रखें',
          descriptionEn: 'Protect harvested grain and fertilizer bags from moisture damage using waterproof covers.',
          descriptionHi: 'खलिहान में रखी उपज व खाद की बोरियों को पक्के गोदाम या तिरपाल से ढकें।',
          icon: 'warehouse',
          urgency: 'high',
          audioSnippetHi: 'कटी उपज व खाद को बारिश से बचाने के लिए सुरक्षित स्थान पर रखें।',
          audioSnippetEn: 'Move harvested produce and fertilizers into dry covered storage.',
        },
      ];
  }
}

function mapSeverity(color?: string, severity?: string): {
  severity: GovernmentAlert['severity'];
  labelEn: string;
  labelHi: string;
} {
  const c = (color || '').toLowerCase();
  const s = (severity || '').toLowerCase();
  if (c === 'red' || s === 'warning') {
    return {
      severity: 'red',
      labelEn: 'Red Warning (NDMA / IMD Live CAP)',
      labelHi: 'लाल चेतावनी (NDMA / IMD लाइव CAP)',
    };
  }
  if (c === 'orange' || s === 'alert') {
    return {
      severity: 'orange',
      labelEn: 'Orange Alert (NDMA / SDMA Live CAP)',
      labelHi: 'नारंगी अलर्ट (NDMA / SDMA लाइव CAP)',
    };
  }
  if (c === 'yellow' || s === 'watch') {
    return {
      severity: 'yellow',
      labelEn: 'Yellow Watch (NDMA / SDMA Live CAP)',
      labelHi: 'पीला निगरानी अलर्ट (NDMA / SDMA लाइव CAP)',
    };
  }
  return {
    severity: 'green',
    labelEn: 'Advisory (NDMA Live CAP)',
    labelHi: 'परामर्श (NDMA लाइव CAP)',
  };
}

function extractAffectedAreas(areaDesc: string, warningMessage: string): string[] {
  const areas: string[] = [];
  if (areaDesc && !/^\d+\s+districts/i.test(areaDesc)) {
    for (const part of areaDesc.split(/[,;]+/)) {
      const cleaned = part.trim();
      if (cleaned) areas.push(cleaned);
    }
  }
  const overMatch = warningMessage.match(/\bover\s+([^.]+?)(?:\s+in\s+next|\s+during|\.)/i);
  if (overMatch?.[1]) {
    for (const part of overMatch[1].split(/[,;]+/)) {
      const cleaned = part.trim();
      if (cleaned && !areas.includes(cleaned)) areas.push(cleaned);
    }
  }
  if (areas.length === 0 && areaDesc) {
    areas.push(areaDesc);
  }
  return areas.slice(0, 12);
}

function normalizeSachetAlert(item: SachetAlertItem): GovernmentAlert {
  const identifier = String(item.identifier ?? Date.now());
  const sourceName = item.alert_source || 'NDMA SACHET';
  const disasterType = item.disaster_type || 'Weather Alert';
  const areaDesc = item.area_description || 'India';
  const warningMsg = (item.warning_message || `${disasterType} over ${areaDesc}`).trim();
  const hasDevanagari = /[\u0900-\u097F]/.test(warningMsg);
  const hazard = classifyHazard(disasterType);
  const sev = mapSeverity(item.severity_color, item.severity);

  const startDate = parseSachetDate(item.effective_start_time);
  const endDate = parseSachetDate(item.effective_end_time);
  const validFrom = formatTimeIst(startDate, item.effective_start_time || 'Active');
  const validTo = formatTimeIst(endDate, item.effective_end_time || 'Until further notice');
  const expiresInText = formatExpiryText(endDate, validTo);

  let centroid: { lat: number; lng: number } | undefined;
  if (item.centroid && item.centroid.includes(',')) {
    const [lngStr, latStr] = item.centroid.split(',');
    const lng = parseFloat(lngStr);
    const lat = parseFloat(latStr);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      centroid = { lat, lng };
    }
  }

  const areaCoveredSqKm = Number(item.area_covered);
  const originType: AlertOriginType = /imd/i.test(sourceName)
    ? 'imd-cap'
    : /sdma/i.test(sourceName)
    ? 'sdma-cap'
    : 'ndma-cap';

  const englishSummary = hasDevanagari
    ? `${disasterType} (${item.severity_level || 'Active'}) reported over ${areaDesc} by ${sourceName}. Original Hindi bulletin: ${warningMsg}`
    : warningMsg;

  const hindiSummary = hasDevanagari
    ? warningMsg
    : `${sourceName} द्वारा ${areaDesc} क्षेत्र में ${hazard.hi} (${disasterType}) की चेतावनी जारी की गई है। ${item.severity_level ? `संभावना स्तर: ${item.severity_level}।` : ''} कृपया स्थानीय प्रशासन व 112 हेल्पलाइन निर्देशों का पालन करें।`;

  const titleEn = `${disasterType} — ${areaDesc}`;
  const titleHi = `${hazard.hi} — ${areaDesc}`;

  return {
    id: `CAP-${identifier}`,
    severity: sev.severity,
    severityLabelEn: sev.labelEn,
    severityLabelHi: sev.labelHi,
    source: `${sourceName} (NDMA SACHET CAP 1.2)`,
    originType,
    isLiveCap: true,
    capIdentifier: identifier,
    capXmlUrl: `${SACHET_XML_URL}?identifier=${encodeURIComponent(identifier)}`,
    disasterType,
    rawSeverityLevel: item.severity_level,
    issuedAt: startDate ? startDate.toISOString() : undefined,
    expiresAtIso: endDate ? endDate.toISOString() : undefined,
    areaCoveredSqKm: Number.isFinite(areaCoveredSqKm) ? Math.round(areaCoveredSqKm) : undefined,
    centroid,
    titleEn,
    titleHi,
    englishSummary,
    hindiSummary,
    affectedTehsils: extractAffectedAreas(areaDesc, warningMsg),
    validFrom,
    validTo,
    expiresInText,
    radarTracked: /thunder|rain|cyclone|lightning|hail|squall/i.test(disasterType),
    audioScriptHi: `${sourceName} की ओर से ${areaDesc} के लिए ${hazard.hi} की चेतावनी है। ${hindiSummary}`,
    audioScriptEn: `Live CAP alert from ${sourceName} for ${areaDesc}: ${englishSummary}`,
    farmerDirectives: buildDirectivesForHazard(hazard.directives, areaDesc),
  };
}

function parseRssFallbackHtml(htmlOrXml: string): GovernmentAlert[] {
  const results: GovernmentAlert[] = [];
  const regex = /FetchXMLFile\?identifier=([^"'&\s>]+)[^>]*>([^<]+)<\/a>/gi;
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = regex.exec(htmlOrXml)) !== null && count < 20) {
    count += 1;
    const identifier = match[1].trim();
    const message = match[2].trim();
    results.push(
      normalizeSachetAlert({
        identifier,
        warning_message: message,
        disaster_type: 'NDMA SACHET CAP Bulletin',
        area_description: 'Regional CAP Sector',
        alert_source: 'NDMA SACHET RSS',
        severity: 'ALERT',
        severity_color: 'orange',
      })
    );
  }
  return results;
}

async function fetchImdOptionalWarnings(): Promise<GovernmentAlert[]> {
  const apiKey = process.env.IMD_API_KEY;
  if (!apiKey) return [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(IMD_DISTRICT_WARNING_URL, {
      headers: {
        'x-api-key': apiKey,
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
    return rows.slice(0, 30).map((row: any, idx: number) => {
      const dist = row.District || row.district || row.obj_name || 'District';
      const state = row.State || row.state || '';
      const warningText = row.Day1_Warning || row.warning || row.Warning || 'IMD District Weather Warning';
      const colorCode = String(row.Day1_Color || row.color || '').toLowerCase();
      return normalizeSachetAlert({
        identifier: `IMD-${row.Obj_id || row.id || idx}-${Date.now()}`,
        alert_source: 'IMD District Warning API',
        area_description: state ? `${dist}, ${state}` : dist,
        disaster_type: warningText,
        warning_message: `${warningText} (${dist}${state ? `, ${state}` : ''})`,
        severity_color: colorCode.includes('red')
          ? 'red'
          : colorCode.includes('orange')
          ? 'orange'
          : colorCode.includes('yellow')
          ? 'yellow'
          : 'green',
        severity: colorCode.includes('red') ? 'WARNING' : colorCode.includes('orange') ? 'ALERT' : 'WATCH',
      });
    });
  } catch {
    return [];
  }
}

async function getLiveCapAlerts(): Promise<{ alerts: GovernmentAlert[]; source: string; live: boolean; error?: string }> {
  if (cachedFeed && Date.now() - cachedFeed.fetchedAt < CACHE_TTL_MS) {
    return { alerts: cachedFeed.alerts, source: cachedFeed.source, live: true };
  }

  let sachetAlerts: GovernmentAlert[] = [];
  let source = 'NDMA SACHET CAP 1.2 (IMD / SDMA / CWC / DGRE / FSI)';
  let lastError: string | undefined;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(SACHET_ALERTS_URL, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (res.ok) {
      const raw = await res.json();
      if (Array.isArray(raw)) {
        sachetAlerts = raw.map(normalizeSachetAlert);
      }
    } else {
      lastError = `SACHET FetchAllAlertDetails returned HTTP ${res.status}`;
    }
  } catch (err: any) {
    lastError = err?.message || 'SACHET FetchAllAlertDetails request failed';
  }

  if (sachetAlerts.length === 0) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(SACHET_RSS_URL, {
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timer);
      if (res.ok) {
        const body = await res.text();
        sachetAlerts = parseRssFallbackHtml(body);
        if (sachetAlerts.length > 0) {
          source = 'NDMA SACHET CAP RSS Feed';
          lastError = undefined;
        }
      }
    } catch (err: any) {
      lastError = lastError || err?.message || 'SACHET RSS fallback failed';
    }
  }

  const imdAlerts = await fetchImdOptionalWarnings();
  if (imdAlerts.length > 0) {
    source = `${source} + IMD District API`;
  }

  const combined = [...sachetAlerts, ...imdAlerts];

  if (combined.length > 0) {
    cachedFeed = { fetchedAt: Date.now(), alerts: combined, source };
    return { alerts: combined, source, live: true };
  }

  if (cachedFeed) {
    return { alerts: cachedFeed.alerts, source: `${cachedFeed.source} (Cached)`, live: true };
  }

  return { alerts: [], source, live: false, error: lastError };
}

function matchAlertsToLocation(
  allAlerts: GovernmentAlert[],
  district: string,
  state: string,
  lat: number | null,
  lng: number | null
): GovernmentAlert[] {
  const dLower = district.trim().toLowerCase();
  const sLower = state.trim().toLowerCase();

  const matched: Array<{ alert: GovernmentAlert; score: number }> = [];

  for (const alert of allAlerts) {
    const haystack = [
      alert.titleEn,
      alert.englishSummary,
      alert.hindiSummary,
      alert.source,
      ...alert.affectedTehsils,
    ]
      .join(' ')
      .toLowerCase();

    const districtMatch = dLower.length >= 3 && haystack.includes(dLower);
    const stateMatch = sLower.length >= 3 && haystack.includes(sLower);

    let distanceKm: number | undefined;
    let geoMatch = false;
    if (lat !== null && lng !== null && alert.centroid) {
      distanceKm = Math.round(haversineKm(lat, lng, alert.centroid.lat, alert.centroid.lng));
      const radiusKm = alert.areaCoveredSqKm
        ? Math.min(280, Math.max(120, Math.round(Math.sqrt(alert.areaCoveredSqKm / Math.PI) + 70)))
        : 160;
      geoMatch = distanceKm <= radiusKm;
    }

    if (districtMatch || stateMatch || geoMatch) {
      const sevWeight =
        alert.severity === 'red' ? 300 : alert.severity === 'orange' ? 200 : alert.severity === 'yellow' ? 100 : 50;
      const matchWeight = (districtMatch ? 120 : 0) + (stateMatch ? 60 : 0) + (geoMatch ? 40 : 0);
      matched.push({
        alert: {
          ...alert,
          distanceKm,
        },
        score: sevWeight + matchWeight - (distanceKm ? Math.min(distanceKm, 250) / 10 : 0),
      });
    }
  }

  matched.sort((a, b) => b.score - a.score);
  return matched.map((m) => m.alert);
}

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, 'alerts-cap', { limit: 30 });
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  const { searchParams } = new URL(req.url);
  const identifier = searchParams.get('identifier');

  if (identifier) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const xmlRes = await fetch(`${SACHET_XML_URL}?identifier=${encodeURIComponent(identifier)}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timer);

      if (xmlRes.ok) {
        const xmlText = await xmlRes.text();
        return new NextResponse(xmlText, {
          status: 200,
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=180',
          },
        });
      }
      return NextResponse.json(
        { error: `CAP XML fetch returned HTTP ${xmlRes.status}` },
        { status: xmlRes.status }
      );
    } catch (err: any) {
      return NextResponse.json(
        { error: err?.message || 'Failed to fetch CAP XML from NDMA SACHET' },
        { status: 502 }
      );
    }
  }

  const district = searchParams.get('district') || '';
  const state = searchParams.get('state') || '';
  const latRaw = searchParams.get('lat');
  const lngRaw = searchParams.get('lng');
  const lat = latRaw !== null ? Number(latRaw) : null;
  const lng = lngRaw !== null ? Number(lngRaw) : null;
  const validLat = lat !== null && Number.isFinite(lat) ? lat : null;
  const validLng = lng !== null && Number.isFinite(lng) ? lng : null;

  const { alerts: allAlerts, source, live, error } = await getLiveCapAlerts();

  const matchedAlerts =
    district || state || (validLat !== null && validLng !== null)
      ? matchAlertsToLocation(allAlerts, district, state, validLat, validLng)
      : allAlerts;

  const sortedNational = [...allAlerts].sort((a, b) => {
    const rank = { red: 4, orange: 3, yellow: 2, green: 1 };
    return rank[b.severity] - rank[a.severity];
  });

  return NextResponse.json({
    feedStatus: live ? 'live' : 'fallback',
    feedSource: source,
    fetchedAt: new Date().toISOString(),
    nationalActiveCount: allAlerts.length,
    regionalMatchedCount: matchedAlerts.length,
    matchedAlerts,
    nationalAlerts: sortedNational,
    errorMessage: error,
  });
}
