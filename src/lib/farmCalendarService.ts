import { SoilConfig, WeatherData, WeatherDaily, WeatherHourly } from '@/types';

export type FarmTaskKey = 'spray' | 'irrigation' | 'fertilizer' | 'harvest';
export type FarmActionStatus = 'go' | 'caution' | 'avoid' | 'skip';

export interface FarmTaskDecision {
  task: FarmTaskKey;
  status: FarmActionStatus;
  labelEn: string;
  labelHi: string;
  windowEn: string;
  windowHi: string;
  reasonEn: string;
  reasonHi: string;
}

export interface FarmCalendarDay {
  dayIndex: number;
  date: string;
  dayNameEn: string;
  dayNameHi: string;
  shortDate: string;
  icon: string;
  tempMax: number;
  tempMin: number;
  rainProb: number;
  rainMm: number;
  projectedSoilMoisture: number;
  overallStatus: 'go' | 'caution' | 'avoid';
  headlineEn: string;
  headlineHi: string;
  tasks: Record<FarmTaskKey, FarmTaskDecision>;
}

function formatShortDate(isoDate: string, index: number): string {
  try {
    const parsed = new Date(isoDate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    }
  } catch {
    // Fallback below
  }
  const d = new Date();
  d.setDate(d.getDate() + index);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function findMorningSprayWindow(
  hourly: WeatherHourly[],
  dayIndex: number,
  currentWind: number
): { hasCleanMorning: boolean; windowLabelEn: string; windowLabelHi: string } {
  if (dayIndex === 0 && hourly.length > 0) {
    const morningSlots = hourly.slice(0, 8).filter((slot) => {
      const hr = parseInt(slot.hour.split(':')[0], 10);
      return hr >= 5 && hr <= 10 && slot.precipitationProbability < 35 && slot.windSpeed <= 16;
    });
    if (morningSlots.length > 0) {
      const start = morningSlots[0].hour;
      const end = morningSlots[morningSlots.length - 1].hour;
      return {
        hasCleanMorning: true,
        windowLabelEn: `${start}–${end}`,
        windowLabelHi: `सुबह ${start}–${end}`,
      };
    }
  }

  if (currentWind <= 16) {
    return {
      hasCleanMorning: true,
      windowLabelEn: '6:00–9:00 AM',
      windowLabelHi: 'सुबह 6:00–9:00',
    };
  }

  return {
    hasCleanMorning: false,
    windowLabelEn: '6:00–8:00 AM',
    windowLabelHi: 'सुबह 6:00–8:00',
  };
}

function evaluateSpray(
  day: WeatherDaily,
  nextDay: WeatherDaily | undefined,
  dayIndex: number,
  hourly: WeatherHourly[],
  windSpeed: number
): FarmTaskDecision {
  const rainProb = day.precipitationProbability ?? 0;
  const rainMm = day.precipitationSum ?? 0;
  const nextRainProb = nextDay?.precipitationProbability ?? 0;
  const isStorm = [95, 96, 99].includes(day.weatherCode) || rainProb >= 60 || rainMm >= 5;
  const morning = findMorningSprayWindow(hourly, dayIndex, windSpeed);

  if (isStorm || windSpeed >= 22) {
    return {
      task: 'spray',
      status: 'avoid',
      labelEn: 'Do Not Spray',
      labelHi: 'छिड़काव न करें',
      windowEn: 'Postpone',
      windowHi: 'स्थगित रखें',
      reasonEn:
        windSpeed >= 22
          ? `High wind (${windSpeed} km/h) causes chemical drift; wait for calm morning.`
          : `High rain washout risk (${rainProb}% chance, ${rainMm} mm). Wait for a dry window.`,
      reasonHi:
        windSpeed >= 22
          ? `तेज़ हवा (${windSpeed} किमी/घंटा) से दवा उड़ जाएगी; शांत सुबह का इंतज़ार करें।`
          : `तेज़ बारिश (${rainProb}%, ${rainMm} मिमी) से दवा धुल जाएगी। मौसम साफ़ होने दें।`,
    };
  }

  if (rainProb >= 35 || nextRainProb >= 60 || day.tempMax >= 38) {
    return {
      task: 'spray',
      status: 'caution',
      labelEn: 'Morning Only',
      labelHi: 'केवल सुबह करें',
      windowEn: morning.windowLabelEn,
      windowHi: morning.windowLabelHi,
      reasonEn:
        day.tempMax >= 38
          ? `Heat (${day.tempMax}°C) evaporates spray fast. Spray strictly early (${morning.windowLabelEn}).`
          : `Afternoon showers possible (${rainProb}%). Finish spray early in ${morning.windowLabelEn}.`,
      reasonHi:
        day.tempMax >= 38
          ? `अधिक गर्मी (${day.tempMax}°C) से दवा उड़ सकती है। केवल ${morning.windowLabelHi} में छिड़कें।`
          : `दोपहर बाद बूंदाबांदी (${rainProb}%) संभव है। ${morning.windowLabelHi} तक काम पूरा करें।`,
    };
  }

  return {
    task: 'spray',
    status: 'go',
    labelEn: 'Best Spray Window',
    labelHi: 'छिड़काव हेतु उत्तम',
    windowEn: morning.windowLabelEn,
    windowHi: morning.windowLabelHi,
    reasonEn: `Low rain risk (${rainProb}%) and steady temperature (${day.tempMin}–${day.tempMax}°C). Ideal absorption.`,
    reasonHi: `बारिश का खतरा कम (${rainProb}%) और मौसम अनुकूल है। दवा का पूरा असर होगा।`,
  };
}

function evaluateIrrigation(
  day: WeatherDaily,
  nextDay: WeatherDaily | undefined,
  projectedMoisture: number,
  soilConfig: SoilConfig
): FarmTaskDecision {
  const rainProb = day.precipitationProbability ?? 0;
  const rainMm = day.precipitationSum ?? 0;
  const nextRainProb = nextDay?.precipitationProbability ?? 0;
  const nextRainMm = nextDay?.precipitationSum ?? 0;

  if (rainProb >= 55 || rainMm >= 4 || nextRainProb >= 65 || nextRainMm >= 6) {
    return {
      task: 'irrigation',
      status: 'skip',
      labelEn: 'Skip Irrigation',
      labelHi: 'सिंचाई टालें',
      windowEn: 'Rain Expected',
      windowHi: 'बारिश संभावित',
      reasonEn: `Natural rainfall expected (${Math.max(rainProb, nextRainProb)}% chance). Save water & diesel.`,
      reasonHi: `प्राकृतिक बारिश का अनुमान (${Math.max(rainProb, nextRainProb)}%) है। पानी व बिजली/डीज़ल बचाएं।`,
    };
  }

  if (projectedMoisture >= 62) {
    return {
      task: 'irrigation',
      status: 'skip',
      labelEn: 'Moisture Enough',
      labelHi: 'नमी पर्याप्त',
      windowEn: 'No Need Today',
      windowHi: 'आज ज़रूरत नहीं',
      reasonEn: `Root-zone moisture (~${projectedMoisture}%) is adequate for ${soilConfig.soilNameEn}.`,
      reasonHi: `${soilConfig.soilNameHi} में नमी (~${projectedMoisture}%) पर्याप्त है, अतिरिक्त सिंचाई न करें।`,
    };
  }

  if (projectedMoisture <= 42 || day.tempMax >= 37) {
    return {
      task: 'irrigation',
      status: 'go',
      labelEn: 'Irrigate Crop',
      labelHi: 'हल्की सिंचाई करें',
      windowEn: '5:30–8:30 AM / 6:00 PM',
      windowHi: 'सुबह 5:30–8:30 / शाम',
      reasonEn: `Moisture dropping (~${projectedMoisture}%). Irrigate during cool hours to cut evaporation.`,
      reasonHi: `नमी घट रही है (~${projectedMoisture}%)। वाष्पीकरण बचाने हेतु सुबह या शाम सिंचाई करें।`,
    };
  }

  return {
    task: 'irrigation',
    status: 'caution',
    labelEn: 'Light Check',
    labelHi: 'नमी जांचें',
    windowEn: 'Evening Preferred',
    windowHi: 'शाम का समय',
    reasonEn: `Moderate moisture (~${projectedMoisture}%). Give light irrigation only if topsoil is dry.`,
    reasonHi: `मध्यम नमी (~${projectedMoisture}%)। ऊपरी मिट्टी सूखी दिखने पर ही हल्की सिंचाई करें।`,
  };
}

function evaluateFertilizer(
  day: WeatherDaily,
  nextDay: WeatherDaily | undefined,
  projectedMoisture: number
): FarmTaskDecision {
  const rainProb = day.precipitationProbability ?? 0;
  const rainMm = day.precipitationSum ?? 0;
  const nextRainMm = nextDay?.precipitationSum ?? 0;

  if (rainProb >= 65 || rainMm >= 8 || nextRainMm >= 12) {
    return {
      task: 'fertilizer',
      status: 'avoid',
      labelEn: 'Avoid Fertilizer',
      labelHi: 'खाद न डालें',
      windowEn: 'Runoff Risk',
      windowHi: 'बहने का खतरा',
      reasonEn: `Heavy rain risk (${rainProb}%) can leach urea/nutrients away from root zone.`,
      reasonHi: `तेज़ बारिश (${rainProb}%) से यूरिया व पोषक तत्व बहकर नष्ट हो सकते हैं।`,
    };
  }

  if (projectedMoisture < 38 && rainProb < 25) {
    return {
      task: 'fertilizer',
      status: 'caution',
      labelEn: 'Irrigate Before Urea',
      labelHi: 'नमी के बाद डालें',
      windowEn: 'Post-Irrigation',
      windowHi: 'सिंचाई के बाद',
      reasonEn: `Soil is dry (~${projectedMoisture}%). Apply fertilizer after light irrigation or dew.`,
      reasonHi: `मिट्टी सूखी (~${projectedMoisture}%) है। हल्की सिंचाई के बाद ही खाद/यूरिया डालें।`,
    };
  }

  return {
    task: 'fertilizer',
    status: 'go',
    labelEn: 'Good for Top-Dress',
    labelHi: 'खाद हेतु अनुकूल',
    windowEn: '7:00–10:30 AM',
    windowHi: 'सुबह 7:00–10:30',
    reasonEn: `Balanced soil moisture (~${projectedMoisture}%) with low runoff risk helps root uptake.`,
    reasonHi: `संतुलित नमी (~${projectedMoisture}%) में खाद जड़ों तक आसानी से पहुंचेगी।`,
  };
}

function evaluateHarvest(day: WeatherDaily, projectedMoisture: number): FarmTaskDecision {
  const rainProb = day.precipitationProbability ?? 0;
  const rainMm = day.precipitationSum ?? 0;

  if (rainProb >= 50 || rainMm >= 3) {
    return {
      task: 'harvest',
      status: 'avoid',
      labelEn: 'Pause Harvest',
      labelHi: 'कटाई रोकें',
      windowEn: 'Cover Grain',
      windowHi: 'अनाज ढकें',
      reasonEn: `Rain probability (${rainProb}%) threatens cut crops & threshing floor moisture.`,
      reasonHi: `बारिश की संभावना (${rainProb}%) से कटी फसल भीग सकती है; तिरपाल तैयार रखें।`,
    };
  }

  if (rainProb >= 25 || projectedMoisture >= 75) {
    return {
      task: 'harvest',
      status: 'caution',
      labelEn: 'Dry Midday Only',
      labelHi: 'दोपहर में सुखाएं',
      windowEn: '10:30 AM–4:00 PM',
      windowHi: '10:30–4:00 दोपहर',
      reasonEn: `Cloudy/humid spell (${rainProb}% chance). Harvest only if grain can be covered quickly.`,
      reasonHi: `हल्के बादल/नमी (${rainProb}%)। उतनी ही कटाई करें जिसे शाम से पहले समेटा जा सके।`,
    };
  }

  return {
    task: 'harvest',
    status: 'go',
    labelEn: 'Safe Harvest & Dry',
    labelHi: 'कटाई हेतु उत्तम',
    windowEn: '8:00 AM–5:00 PM',
    windowHi: 'सुबह 8:00–शाम 5:00',
    reasonEn: `Dry, clear weather (${rainProb}% rain). Ideal for harvesting, threshing & mandi transit.`,
    reasonHi: `साफ़ व शुष्क मौसम। फसल कटाई, थ्रेशिंग व मंडी ले जाने के लिए सबसे सुरक्षित दिन।`,
  };
}

/**
 * Converts 7-day daily/hourly forecast + soil configuration into an actionable
 * weekly farm calendar for Spray, Irrigation, Fertilizer, and Harvest.
 */
export function buildSevenDayFarmCalendar(
  weather: WeatherData,
  soilConfig: SoilConfig
): FarmCalendarDay[] {
  const dailyList = weather.daily || [];
  const hourlyList = weather.hourly || [];
  const baseWind = weather.current?.windSpeed ?? 12;

  let rollingMoisture =
    weather.current?.soilMoisture ?? soilConfig.moisturePercentage ?? 55;

  const drainagePenalty =
    soilConfig.soilType === 'sandy' ? 6 : soilConfig.soilType === 'black' ? 2.5 : 4;

  return dailyList.slice(0, 7).map((day, index) => {
    const nextDay = dailyList[index + 1];
    const rainMm = day.precipitationSum ?? 0;
    const etLoss = day.tempMax >= 36 ? 5 : day.tempMax >= 30 ? 3.5 : 2;

    if (index > 0) {
      rollingMoisture = Math.max(
        18,
        Math.min(92, Math.round(rollingMoisture + rainMm * 2.2 - etLoss - drainagePenalty * 0.5))
      );
    }

    const projectedMoisture = Math.round(rollingMoisture);
    const dayWind = index === 0 ? baseWind : Math.max(6, Math.round(baseWind * (day.precipitationProbability >= 50 ? 1.25 : 0.9)));

    const spray = evaluateSpray(day, nextDay, index, hourlyList, dayWind);
    const irrigation = evaluateIrrigation(day, nextDay, projectedMoisture, soilConfig);
    const fertilizer = evaluateFertilizer(day, nextDay, projectedMoisture);
    const harvest = evaluateHarvest(day, projectedMoisture);

    const tasks: Record<FarmTaskKey, FarmTaskDecision> = {
      spray,
      irrigation,
      fertilizer,
      harvest,
    };

    const avoidCount = Object.values(tasks).filter((t) => t.status === 'avoid').length;
    const goCount = Object.values(tasks).filter((t) => t.status === 'go').length;

    const overallStatus: 'go' | 'caution' | 'avoid' =
      avoidCount >= 2 ? 'avoid' : goCount >= 2 && avoidCount === 0 ? 'go' : 'caution';

    let headlineEn = `${day.dayNameEn}: ${spray.windowEn} ${spray.labelEn}`;
    let headlineHi = `${day.dayNameHi}: ${spray.windowHi} ${spray.labelHi}`;

    if (irrigation.status === 'skip' && (day.precipitationProbability ?? 0) >= 55) {
      headlineEn = `${day.dayNameEn}: Skip irrigation — rain expected`;
      headlineHi = `${day.dayNameHi}: सिंचाई टालें — बारिश संभावित`;
    } else if (spray.status === 'go') {
      headlineEn = `${day.dayNameEn} ${spray.windowEn}: Best Spray Window`;
      headlineHi = `${day.dayNameHi} ${spray.windowHi}: छिड़काव उत्तम`;
    } else if (irrigation.status === 'go') {
      headlineEn = `${day.dayNameEn}: Irrigate (${irrigation.windowEn})`;
      headlineHi = `${day.dayNameHi}: हल्की सिंचाई करें`;
    } else if (avoidCount >= 2) {
      headlineEn = `${day.dayNameEn}: Pause spray & harvest (Rain)`;
      headlineHi = `${day.dayNameHi}: बारिश खतरा — छिड़काव/कटाई रोकें`;
    }

    return {
      dayIndex: index,
      date: day.date,
      dayNameEn: day.dayNameEn,
      dayNameHi: day.dayNameHi,
      shortDate: formatShortDate(day.date, index),
      icon: day.icon,
      tempMax: day.tempMax,
      tempMin: day.tempMin,
      rainProb: day.precipitationProbability ?? 0,
      rainMm,
      projectedSoilMoisture: projectedMoisture,
      overallStatus,
      headlineEn,
      headlineHi,
      tasks,
    };
  });
}
