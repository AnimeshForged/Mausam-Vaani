import { CropRecommendation, GovernmentAlert, LocationInfo, SoilConfig, WeatherData } from '@/types';
import { buildSevenDayFarmCalendar, FarmActionStatus } from './farmCalendarService';
import { escapeHtml } from './escapeHtml';

export type AdvisoryCardLangMode = 'bilingual' | 'hi' | 'en';

export interface AdvisoryCropOption {
  id: string;
  nameEn: string;
  nameHi: string;
}

export const ADVISORY_CROP_PRESETS: AdvisoryCropOption[] = [
  { id: 'wheat', nameEn: 'Wheat (Flowering / Grain Fill)', nameHi: 'गेहूं (फूल / दाना भराव)' },
  { id: 'soybean', nameEn: 'Soybean (Kharif)', nameHi: 'सोयाबीन (खरीफ)' },
  { id: 'rice', nameEn: 'Paddy / Rice', nameHi: 'धान / चावल' },
  { id: 'mustard', nameEn: 'Mustard (Pod Stage)', nameHi: 'सरसों (फली अवस्था)' },
  { id: 'chickpea', nameEn: 'Chickpea / Gram', nameHi: 'चना (रबी)' },
  { id: 'cotton', nameEn: 'Cotton', nameHi: 'कपास' },
  { id: 'maize', nameEn: 'Maize (Corn)', nameHi: 'मक्का' },
  { id: 'vegetables', nameEn: 'Vegetables / Orchard', nameHi: 'सब्जियां एवं बागवानी' },
];

export interface FiveDayRainOutlookItem {
  dayLabelEn: string;
  dayLabelHi: string;
  shortDate: string;
  tempMin: number;
  tempMax: number;
  rainProb: number;
  rainMm: number;
  riskLevel: 'low' | 'moderate' | 'high';
}

export interface ShareableAdvisoryData {
  issuedDateStr: string;
  districtEn: string;
  districtHi: string;
  stateEn: string;
  fpoOrVillageName: string;
  cropEn: string;
  cropHi: string;
  soilEn: string;
  soilHi: string;
  tempNowC: number;
  humidityPct: number;
  windKmh: number;
  fiveDayRain: FiveDayRainOutlookItem[];
  peak5DayRainProb: number;
  total5DayRainMm: number;
  sprayStatus: FarmActionStatus;
  sprayVerdictEn: string;
  sprayVerdictHi: string;
  sprayWindowEn: string;
  sprayWindowHi: string;
  sprayReasonEn: string;
  sprayReasonHi: string;
  irrigationAdviceEn: string;
  irrigationAdviceHi: string;
  activeAlertNoteEn: string | null;
  activeAlertNoteHi: string | null;
}

export function buildShareableAdvisoryData(params: {
  location: LocationInfo;
  weather: WeatherData;
  soilConfig: SoilConfig;
  cropRecommendations?: CropRecommendation[];
  alerts?: GovernmentAlert[];
  selectedCropId?: string;
  customGroupName?: string;
}): ShareableAdvisoryData {
  const {
    location,
    weather,
    soilConfig,
    cropRecommendations = [],
    alerts = [],
    selectedCropId,
    customGroupName = '',
  } = params;

  const matchedPreset = ADVISORY_CROP_PRESETS.find(c => c.id === selectedCropId);
  const topRec = cropRecommendations[0];

  const cropEn = matchedPreset?.nameEn || topRec?.nameEn || 'Wheat / Seasonal Crop';
  const cropHi = matchedPreset?.nameHi || topRec?.nameHi || 'गेहूं / मौसमी फसल';

  const calendar = buildSevenDayFarmCalendar(weather, soilConfig);
  const fiveDays = calendar.slice(0, 5);
  const today = fiveDays[0];

  const fiveDayRain: FiveDayRainOutlookItem[] = fiveDays.map(d => ({
    dayLabelEn: d.dayNameEn,
    dayLabelHi: d.dayNameHi,
    shortDate: d.shortDate,
    tempMin: d.tempMin,
    tempMax: d.tempMax,
    rainProb: d.rainProb,
    rainMm: d.rainMm,
    riskLevel:
      d.rainProb >= 55 || d.rainMm >= 12
        ? 'high'
        : d.rainProb >= 30 || d.rainMm >= 3
        ? 'moderate'
        : 'low',
  }));

  const peak5DayRainProb =
    fiveDayRain.length > 0 ? Math.max(...fiveDayRain.map(d => d.rainProb)) : 0;
  const total5DayRainMm = Number(
    fiveDayRain.reduce((sum, d) => sum + d.rainMm, 0).toFixed(1)
  );

  const urgentAlert = alerts.find(a => a.severity === 'red' || a.severity === 'orange');

  const issuedDateStr = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return {
    issuedDateStr,
    districtEn: location.district || location.name,
    districtHi: location.nameHi || location.district || location.name,
    stateEn: location.state,
    fpoOrVillageName: customGroupName.trim(),
    cropEn,
    cropHi,
    soilEn: soilConfig.soilNameEn || 'Medium Loam',
    soilHi: soilConfig.soilNameHi || 'मध्यम दोमट मिट्टी',
    tempNowC: weather.current.temperature,
    humidityPct: weather.current.relativeHumidity,
    windKmh: weather.current.windSpeed,
    fiveDayRain,
    peak5DayRainProb,
    total5DayRainMm,
    sprayStatus: today?.tasks.spray.status ?? 'go',
    sprayVerdictEn: today?.tasks.spray.labelEn ?? 'Safe to Spray',
    sprayVerdictHi: today?.tasks.spray.labelHi ?? 'छिड़काव सुरक्षित',
    sprayWindowEn: today?.tasks.spray.windowEn ?? '6:00–9:00 AM',
    sprayWindowHi: today?.tasks.spray.windowHi ?? 'सुबह 6:00–9:00',
    sprayReasonEn: today?.tasks.spray.reasonEn ?? 'Calm winds and low rain risk.',
    sprayReasonHi: today?.tasks.spray.reasonHi ?? 'धीमी हवा और बारिश का कम जोखिम।',
    irrigationAdviceEn: today?.tasks.irrigation.reasonEn ?? 'Irrigate based on topsoil moisture.',
    irrigationAdviceHi: today?.tasks.irrigation.reasonHi ?? 'ऊपरी मिट्टी की नमी देखकर सिंचाई करें।',
    activeAlertNoteEn: urgentAlert ? urgentAlert.titleEn : null,
    activeAlertNoteHi: urgentAlert ? urgentAlert.titleHi : null,
  };
}

export function buildWhatsAppAdvisoryText(
  data: ShareableAdvisoryData,
  langMode: AdvisoryCardLangMode = 'bilingual'
): string {
  const rainSummary5d = data.fiveDayRain
    .map(d => `${d.dayLabelEn} (${d.shortDate}): ${d.rainProb}%${d.rainMm > 0 ? ` / ${d.rainMm}mm` : ''} | ${d.tempMin}-${d.tempMax}°C`)
    .join('\n');

  const headerLine = data.fpoOrVillageName
    ? `🌾 *Mausam-Vaani Advisory • ${data.fpoOrVillageName} (${data.districtEn})*`
    : `🌾 *Mausam-Vaani Agromet Advisory • ${data.districtEn}, ${data.stateEn}*`;

  if (langMode === 'hi') {
    return `${headerLine}
📅 दिनांक: ${data.issuedDateStr} | तापमान: ${data.tempNowC}°C | हवा: ${data.windKmh} km/h

🌱 *वर्तमान फसल:* ${data.cropHi}
🧪 *छिड़काव सलाह:* ${data.sprayVerdictHi} (${data.sprayWindowHi})
👉 ${data.sprayReasonHi}

🌧️ *5-दिन बारिश जोखिम (अधिकतम ${data.peak5DayRainProb}% • कुल ${data.total5DayRainMm} mm):*
${data.fiveDayRain.map(d => `• ${d.dayLabelHi} (${d.shortDate}): ${d.rainProb}% बारिश | ${d.tempMin}–${d.tempMax}°C`).join('\n')}

💧 *सिंचाई सलाह:* ${data.irrigationAdviceHi}${data.activeAlertNoteHi ? `\n⚠️ *चेतावनी:* ${data.activeAlertNoteHi}` : ''}

_मौसम वाणी (Mausam-Vaani) FPO किसान प्रसारण_`;
  }

  if (langMode === 'en') {
    return `${headerLine}
📅 Date: ${data.issuedDateStr} | Temp: ${data.tempNowC}°C | Wind: ${data.windKmh} km/h

🌱 *Current Crop:* ${data.cropEn}
🧪 *Spray Advice:* ${data.sprayVerdictEn} (${data.sprayWindowEn})
👉 ${data.sprayReasonEn}

🌧️ *5-Day Rain Risk (Peak ${data.peak5DayRainProb}% • Total ${data.total5DayRainMm} mm):*
${rainSummary5d}

💧 *Irrigation:* ${data.irrigationAdviceEn}${data.activeAlertNoteEn ? `\n⚠️ *Alert:* ${data.activeAlertNoteEn}` : ''}

_Issued via Mausam-Vaani Agromet Platform_`;
  }

  return `${headerLine}
📅 ${data.issuedDateStr} | ${data.tempNowC}°C | ${data.humidityPct}% RH | ${data.windKmh} km/h

🌱 *फसल / Crop:* ${data.cropHi} (${data.cropEn})
🧪 *छिड़काव / Spray:* ${data.sprayVerdictHi} | ${data.sprayVerdictEn} (${data.sprayWindowEn})
👉 ${data.sprayReasonHi}
👉 ${data.sprayReasonEn}

🌧️ *5-दिन बारिश जोखिम / 5-Day Rain Risk (Peak ${data.peak5DayRainProb}%):*
${rainSummary5d}

💧 *सिंचाई / Irrigation:* ${data.irrigationAdviceHi}${data.activeAlertNoteHi ? `\n⚠️ *Alert:* ${data.activeAlertNoteHi}` : ''}

_Mausam-Vaani • मौसम वाणी Village Advisory_`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number = 3
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export async function renderAdvisoryCardPng(
  data: ShareableAdvisoryData,
  langMode: AdvisoryCardLangMode = 'bilingual'
): Promise<{ blob: Blob; dataUrl: string }> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // Background
  ctx.fillStyle = '#f2fcf6';
  ctx.fillRect(0, 0, width, height);

  // Top emerald header banner
  const grad = ctx.createLinearGradient(0, 0, width, 250);
  grad.addColorStop(0, '#0f5238');
  grad.addColorStop(1, '#2d6a4f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 245);

  const fontStack = '"Noto Sans Devanagari", "Manrope", "Segoe UI", system-ui, sans-serif';

  // Header Badge & Title
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  drawRoundedRect(ctx, 52, 38, 360, 42, 21);
  ctx.fill();
  ctx.fillStyle = '#b1f0ce';
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText('MAUSAM-VAANI • मौसम वाणी', 74, 66);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 42px ${fontStack}`;
  const locHeading = data.fpoOrVillageName
    ? `${data.fpoOrVillageName} • ${data.districtEn}`
    : `${data.districtEn}, ${data.stateEn}`;
  ctx.fillText(locHeading.slice(0, 38), 52, 134);

  ctx.fillStyle = '#d1fae5';
  ctx.font = `600 24px ${fontStack}`;
  ctx.fillText(
    `${data.issuedDateStr}  •  ${data.tempNowC}°C  •  RH ${data.humidityPct}%  •  Wind ${data.windKmh} km/h`,
    52,
    178
  );

  ctx.fillStyle = '#a7f3d0';
  ctx.font = `600 20px ${fontStack}`;
  ctx.fillText(
    langMode === 'hi'
      ? 'दैनिक ग्राम कृषि मौसम एवं छिड़काव बुलेटिन'
      : langMode === 'en'
      ? 'Daily Village Agromet & Spray Advisory Card'
      : 'दैनिक कृषि मौसम सलाह • Daily Village Agromet Card',
    52,
    216
  );

  // Card 1: Current Crop & Soil Badge
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, 48, 272, width - 96, 138, 26);
  ctx.fill();
  ctx.strokeStyle = '#cfe5d9';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0f5238';
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText(
    langMode === 'hi'
      ? 'वर्तमान फसल एवं मिट्टी'
      : langMode === 'en'
      ? 'CURRENT CROP & SOIL PROFILE'
      : 'वर्तमान फसल • CURRENT CROP',
    76,
    314
  );

  ctx.fillStyle = '#141d1a';
  ctx.font = `800 32px ${fontStack}`;
  const cropLine =
    langMode === 'hi'
      ? data.cropHi
      : langMode === 'en'
      ? data.cropEn
      : `${data.cropHi}  |  ${data.cropEn}`;
  ctx.fillText(cropLine.slice(0, 48), 76, 358);

  ctx.fillStyle = '#404943';
  ctx.font = `600 21px ${fontStack}`;
  ctx.fillText(
    langMode === 'hi' ? `मिट्टी: ${data.soilHi}` : `${data.soilEn} (${data.soilHi})`,
    76,
    392
  );

  // Card 2: Spray Verdict Banner (Color coded)
  const isSpraySafe = data.sprayStatus === 'go';
  const isSprayCaution = data.sprayStatus === 'caution';
  const sprayBg = isSpraySafe ? '#ecfdf5' : isSprayCaution ? '#fffbeb' : '#fef2f2';
  const sprayBorder = isSpraySafe ? '#10b981' : isSprayCaution ? '#f59e0b' : '#ef4444';
  const sprayTitleColor = isSpraySafe ? '#065f46' : isSprayCaution ? '#92400e' : '#991b1b';

  ctx.fillStyle = sprayBg;
  drawRoundedRect(ctx, 48, 432, width - 96, 232, 26);
  ctx.fill();
  ctx.strokeStyle = sprayBorder;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = sprayTitleColor;
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText(
    langMode === 'hi'
      ? 'आज की कीटनाशक छिड़काव सलाह'
      : langMode === 'en'
      ? "TODAY'S PESTICIDE SPRAY ADVICE"
      : 'छिड़काव सलाह • SPRAY VERDICT',
    76,
    474
  );

  ctx.font = `800 33px ${fontStack}`;
  const verdictLine =
    langMode === 'hi'
      ? `${data.sprayVerdictHi} (${data.sprayWindowHi})`
      : langMode === 'en'
      ? `${data.sprayVerdictEn} (${data.sprayWindowEn})`
      : `${data.sprayVerdictHi}  •  ${data.sprayVerdictEn}`;
  ctx.fillText(verdictLine.slice(0, 46), 76, 520);

  ctx.fillStyle = '#1f2937';
  ctx.font = `600 22px ${fontStack}`;
  const reasonPrimary =
    langMode === 'en' ? data.sprayReasonEn : data.sprayReasonHi;
  const reasonSecondary =
    langMode === 'bilingual' ? data.sprayReasonEn : '';

  const pLines = wrapTextLines(ctx, reasonPrimary, width - 160, 2);
  pLines.forEach((line, i) => ctx.fillText(line, 76, 560 + i * 30));

  if (reasonSecondary) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 20px ${fontStack}`;
    const sLines = wrapTextLines(ctx, reasonSecondary, width - 160, 2);
    sLines.forEach((line, i) => ctx.fillText(line, 76, 622 + i * 26));
  }

  // Card 3: 5-Day Rain Risk Strip
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, 48, 686, width - 96, 326, 26);
  ctx.fill();
  ctx.strokeStyle = '#cfe5d9';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0f5238';
  ctx.font = `800 22px ${fontStack}`;
  ctx.fillText(
    langMode === 'hi'
      ? `5-दिवसीय वर्षा जोखिम (अधिकतम ${data.peak5DayRainProb}% • कुल ${data.total5DayRainMm} mm)`
      : langMode === 'en'
      ? `5-DAY RAIN RISK OUTLOOK (Peak ${data.peak5DayRainProb}% • Total ${data.total5DayRainMm} mm)`
      : `5-दिन बारिश जोखिम • 5-DAY RAIN RISK (Peak ${data.peak5DayRainProb}%)`,
    76,
    730
  );

  const colCount = Math.max(1, data.fiveDayRain.length);
  const innerW = width - 152;
  const colGap = 14;
  const cardW = (innerW - colGap * (colCount - 1)) / colCount;

  data.fiveDayRain.forEach((d, idx) => {
    const cx = 76 + idx * (cardW + colGap);
    const cy = 754;
    const ch = 230;

    const rColor =
      d.riskLevel === 'high'
        ? '#fee2e2'
        : d.riskLevel === 'moderate'
        ? '#fef3c7'
        : '#ecfdf5';
    const rText =
      d.riskLevel === 'high'
        ? '#991b1b'
        : d.riskLevel === 'moderate'
        ? '#92400e'
        : '#065f46';

    ctx.fillStyle = '#f8fafc';
    drawRoundedRect(ctx, cx, cy, cardW, ch, 18);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 22px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText(langMode === 'hi' ? d.dayLabelHi : d.dayLabelEn, cx + cardW / 2, cy + 38);

    ctx.fillStyle = '#64748b';
    ctx.font = `600 17px ${fontStack}`;
    ctx.fillText(d.shortDate, cx + cardW / 2, cy + 64);

    // Rain Risk Pill
    ctx.fillStyle = rColor;
    drawRoundedRect(ctx, cx + 14, cy + 84, cardW - 28, 52, 14);
    ctx.fill();

    ctx.fillStyle = rText;
    ctx.font = `800 24px ${fontStack}`;
    ctx.fillText(`${d.rainProb}%`, cx + cardW / 2, cy + 114);
    ctx.font = `600 15px ${fontStack}`;
    ctx.fillText(d.rainMm > 0 ? `${d.rainMm} mm` : 'Dry', cx + cardW / 2, cy + 131);

    ctx.fillStyle = '#1e293b';
    ctx.font = `700 20px ${fontStack}`;
    ctx.fillText(`${d.tempMax}° / ${d.tempMin}°`, cx + cardW / 2, cy + 178);

    ctx.fillStyle = rText;
    ctx.font = `700 16px ${fontStack}`;
    const riskTxt =
      d.riskLevel === 'high'
        ? langMode === 'hi'
          ? 'उच्च जोखिम'
          : 'HIGH RISK'
        : d.riskLevel === 'moderate'
        ? langMode === 'hi'
          ? 'सावधानी'
          : 'MODERATE'
        : langMode === 'hi'
        ? 'सुरक्षित'
        : 'LOW RISK';
    ctx.fillText(riskTxt, cx + cardW / 2, cy + 210);
  });
  ctx.textAlign = 'left';

  // Card 4: Irrigation & Alert Summary
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, 48, 1034, width - 96, 210, 26);
  ctx.fill();
  ctx.strokeStyle = '#cfe5d9';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0f5238';
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText(
    langMode === 'hi'
      ? 'सिंचाई एवं मौसम चेतावनी सारांश'
      : langMode === 'en'
      ? 'IRRIGATION & ALERT SUMMARY'
      : 'सिंचाई व चेतावनी • IRRIGATION & ALERT',
    76,
    1074
  );

  ctx.fillStyle = '#1e293b';
  ctx.font = `600 21px ${fontStack}`;
  const irrText = langMode === 'en' ? data.irrigationAdviceEn : data.irrigationAdviceHi;
  const irrLines = wrapTextLines(ctx, irrText, width - 160, 2);
  irrLines.forEach((line, i) => ctx.fillText(line, 76, 1114 + i * 28));

  if (data.activeAlertNoteEn || data.activeAlertNoteHi) {
    ctx.fillStyle = '#991b1b';
    ctx.font = `700 20px ${fontStack}`;
    const alertLine =
      langMode === 'en'
        ? `⚠ ${data.activeAlertNoteEn}`
        : `⚠ ${data.activeAlertNoteHi || data.activeAlertNoteEn}`;
    const aLines = wrapTextLines(ctx, alertLine, width - 160, 2);
    aLines.forEach((line, i) => ctx.fillText(line, 76, 1184 + i * 26));
  } else if (langMode === 'bilingual') {
    ctx.fillStyle = '#475569';
    ctx.font = `500 19px ${fontStack}`;
    const irrEnLines = wrapTextLines(ctx, data.irrigationAdviceEn, width - 160, 2);
    irrEnLines.forEach((line, i) => ctx.fillText(line, 76, 1184 + i * 26));
  }

  // Footer
  ctx.fillStyle = '#404943';
  ctx.font = `600 18px ${fontStack}`;
  ctx.fillText(
    'Shared via Mausam Vaani • Open-Meteo + GKMS / NDMA Telemetry',
    52,
    1296
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f5238';
  ctx.font = `700 18px ${fontStack}`;
  ctx.fillText('Forward to Village WhatsApp Group', width - 52, 1296);
  ctx.textAlign = 'left';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => {
      if (b) resolve(b);
      else reject(new Error('Failed to encode advisory PNG'));
    }, 'image/png');
  });

  const dataUrl = canvas.toDataURL('image/png');
  return { blob, dataUrl };
}

export function generateAdvisoryCardPrintHtml(
  data: ShareableAdvisoryData,
  langMode: AdvisoryCardLangMode = 'bilingual'
): string {
  const showHi = langMode === 'bilingual' || langMode === 'hi';
  const showEn = langMode === 'bilingual' || langMode === 'en';
  const badgeColor =
    data.sprayStatus === 'go' ? '#065f46' : data.sprayStatus === 'caution' ? '#92400e' : '#991b1b';
  const badgeBg =
    data.sprayStatus === 'go' ? '#ecfdf5' : data.sprayStatus === 'caution' ? '#fffbeb' : '#fef2f2';

  const rows = data.fiveDayRain
    .map(
      d => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;">
          ${showHi ? escapeHtml(d.dayLabelHi) : ''}${showHi && showEn ? ' / ' : ''}${showEn ? escapeHtml(d.dayLabelEn) : ''} (${escapeHtml(d.shortDate)})
        </td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;">${escapeHtml(d.tempMin)}°C – ${escapeHtml(d.tempMax)}°C</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;color:${
          d.riskLevel === 'high' ? '#991b1b' : d.riskLevel === 'moderate' ? '#92400e' : '#065f46'
        };">
          ${escapeHtml(d.rainProb)}% ${d.rainMm > 0 ? `(${escapeHtml(d.rainMm)} mm)` : ''}
        </td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Mausam-Vaani Advisory Card - ${escapeHtml(data.districtEn)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    @media print { body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Noto Sans Devanagari', 'Segoe UI', sans-serif; color: #0f172a; margin: 0; padding: 12px; }
    .card { border: 2px solid #0f5238; border-radius: 18px; overflow: hidden; }
    .hdr { background: #0f5238; color: #fff; padding: 18px 22px; }
    .body { padding: 18px 22px; background: #f8fcf9; }
    .box { background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5pt; }
    th { text-align: left; padding: 8px 10px; background: #e6f0eb; color: #0f5238; font-size: 9.5pt; text-transform: uppercase; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div style="font-size:10pt;font-weight:700;color:#b1f0ce;letter-spacing:0.6px;">MAUSAM-VAANI • मौसम वाणी VILLAGE ADVISORY</div>
      <div style="font-size:18pt;font-weight:800;margin-top:4px;">${data.fpoOrVillageName ? `${escapeHtml(data.fpoOrVillageName)} — ` : ''}${escapeHtml(data.districtEn)}, ${escapeHtml(data.stateEn)}</div>
      <div style="font-size:10pt;margin-top:4px;color:#d1fae5;">${escapeHtml(data.issuedDateStr)} • Temp: ${escapeHtml(data.tempNowC)}°C • RH: ${escapeHtml(data.humidityPct)}% • Wind: ${escapeHtml(data.windKmh)} km/h</div>
    </div>
    <div class="body">
      <div class="box">
        <div style="font-size:9pt;font-weight:700;color:#0f5238;text-transform:uppercase;">${showHi ? 'वर्तमान फसल एवं मिट्टी' : 'Current Crop & Soil'}</div>
        <div style="font-size:13pt;font-weight:800;margin-top:4px;">${showHi ? escapeHtml(data.cropHi) : ''}${showHi && showEn ? ' • ' : ''}${showEn ? escapeHtml(data.cropEn) : ''}</div>
        <div style="font-size:10pt;color:#475569;margin-top:2px;">${showHi ? escapeHtml(data.soilHi) : ''}${showHi && showEn ? ' | ' : ''}${showEn ? escapeHtml(data.soilEn) : ''}</div>
      </div>

      <div class="box" style="background:${badgeBg};border-color:${badgeColor};">
        <div style="font-size:9pt;font-weight:700;color:${badgeColor};text-transform:uppercase;">${showHi ? 'छिड़काव सलाह / Spray Advice' : 'Spray Advice'}</div>
        <div style="font-size:13pt;font-weight:800;color:${badgeColor};margin-top:4px;">
          ${showHi ? `${escapeHtml(data.sprayVerdictHi)} (${escapeHtml(data.sprayWindowHi)})` : ''}${showHi && showEn ? ' • ' : ''}${showEn ? `${escapeHtml(data.sprayVerdictEn)} (${escapeHtml(data.sprayWindowEn)})` : ''}
        </div>
        ${showHi ? `<div style="font-size:10.5pt;margin-top:6px;">${escapeHtml(data.sprayReasonHi)}</div>` : ''}
        ${showEn ? `<div style="font-size:10pt;color:#334155;margin-top:4px;">${escapeHtml(data.sprayReasonEn)}</div>` : ''}
      </div>

      <div class="box">
        <div style="font-size:9.5pt;font-weight:800;color:#0f5238;margin-bottom:8px;">
          ${showHi ? `5-दिन बारिश जोखिम (अधिकतम ${escapeHtml(data.peak5DayRainProb)}% • कुल ${escapeHtml(data.total5DayRainMm)} mm)` : `5-Day Rain Risk Outlook (Peak ${escapeHtml(data.peak5DayRainProb)}% • Total ${escapeHtml(data.total5DayRainMm)} mm)`}
        </div>
        <table>
          <thead><tr><th>Day</th><th style="text-align:center;">Min / Max</th><th style="text-align:center;">Rain Risk</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>

      <div class="box" style="margin-bottom:0;">
        <div style="font-size:9pt;font-weight:700;color:#0f5238;text-transform:uppercase;">${showHi ? 'सिंचाई व चेतावनी' : 'Irrigation & Alerts'}</div>
        ${showHi ? `<div style="font-size:10pt;margin-top:4px;">${escapeHtml(data.irrigationAdviceHi)}</div>` : ''}
        ${showEn ? `<div style="font-size:9.5pt;color:#475569;margin-top:3px;">${escapeHtml(data.irrigationAdviceEn)}</div>` : ''}
        ${data.activeAlertNoteEn ? `<div style="font-size:10pt;font-weight:700;color:#991b1b;margin-top:6px;">⚠ ${escapeHtml(showHi && data.activeAlertNoteHi ? data.activeAlertNoteHi : data.activeAlertNoteEn)}</div>` : ''}
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function printAdvisoryCardPdf(
  data: ShareableAdvisoryData,
  langMode: AdvisoryCardLangMode = 'bilingual'
): void {
  if (typeof window === 'undefined') return;
  const html = generateAdvisoryCardPrintHtml(data, langMode);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.print();
    } catch {
      const win = window.open('', '_blank');
      if (win) {
        win.opener = null;
        win.document.write(html);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 300);
      }
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 2000);
    }
  }, 350);
}
