export type AppMode = 'kisan' | 'explorer';
export type Language = 'en' | 'hi';
export type NetworkMode = 'normal' | 'degraded';

export interface LocationInfo {
  name: string;
  nameHi: string;
  district: string;
  state: string;
  lat: number;
  lng: number;
  elevation: number;
}

export interface WeatherCurrent {
  temperature: number;
  apparentTemperature: number;
  relativeHumidity: number;
  precipitation: number;
  weatherCode: number;
  conditionEn: string;
  conditionHi: string;
  icon: string;
  windSpeed: number;
  windDirection: number;
  windCompass: string;
  surfacePressure: number;
  uvIndex: number;
  uvLabel: string;
  soilMoisture: number;
  solarIrradiance: number;
  evapotranspiration: number;
  vaporPressureDeficit: number;
  dewPoint?: number;
  updatedAt: string;
}

export interface WeatherHourly {
  time: string;
  hour: string;
  temperature: number;
  precipitationProbability: number;
  precipitation: number;
  weatherCode: number;
  condition: string;
  icon: string;
  uvIndex: number;
  windSpeed: number;
  dewPoint?: number;
}

export interface WeatherDaily {
  date: string;
  dayNameEn: string;
  dayNameHi: string;
  tempMax: number;
  tempMin: number;
  precipitationProbability: number;
  precipitationSum?: number;
  weatherCode: number;
  conditionEn: string;
  conditionHi: string;
  icon: string;
  windSpeedMax?: number;
  dewPoint?: number;
}

export interface AirQualityInfo {
  aqi: number;
  categoryEn: string;
  categoryHi: string;
  color: string;
  pm25: number;
  pm10: number;
  carbonMonoxide: number;
  nitrogenDioxide: number;
  dust: number;
  stubbleSmokeRisk: 'Low' | 'Moderate' | 'High' | 'Severe';
  stubbleSmokeRiskHi: string;
  healthAdvisoryEn: string;
  healthAdvisoryHi: string;
}

export interface ConsensusInfo {
  confidenceScore: number;
  confidenceLevel: 'High' | 'Moderate' | 'Low';
  primarySource: string;
  secondarySource: string;
  temperatureDelta: number;
  precipitationConsensus: boolean;
  statusTextEn: string;
  statusTextHi: string;
}

export interface WeatherData {
  current: WeatherCurrent;
  hourly: WeatherHourly[];
  daily: WeatherDaily[];
  consensus: ConsensusInfo;
  airQuality?: AirQualityInfo;
}

export interface SoilConfig {
  soilType: string;
  soilNameEn: string;
  soilNameHi: string;
  soilClass: string;
  moistureCapacity: string;
  moisturePercentage: number;
  organicContent: string;
  phValue: number;
  drainageRate: string;
  waterSource: 'tubewell' | 'canal' | 'rainfed';
  landArea: number;
  landUnit: 'acres' | 'bigha';
  photoUrl?: string;
  nitrogenStatus?: string;
  phosphorusStatus?: string;
  potassiumStatus?: string;
  organicCarbonPct?: number;
  electricalConductivity?: number;
  micronutrientSummary?: string;
  aiDiagnosis?: {
    identifiedType: string;
    textureDescription: string;
    moistureEstimate: string;
    isApproximate: true;
  };
}

export interface CropRecommendation {
  id: string;
  nameEn: string;
  nameHi: string;
  variety: string;
  category: 'primary' | 'safe' | 'alternative';
  sowingWindowEn: string;
  sowingWindowHi: string;
  waterDemandLevel: number;
  waterDemandLabelEn: string;
  waterDemandLabelHi: string;
  estimatedYieldEn: string;
  estimatedYieldHi: string;
  riskBadgeEn: string;
  riskBadgeHi: string;
  riskLevel: 'low' | 'medium' | 'high';
  soilMatchScore: number;
  rationaleEn: string;
  rationaleHi: string;
  audioSpeechText: string;
  keyRisksEn: string;
  keyRisksHi: string;
  marketTrendEn: string;
  marketTrendHi: string;
  imageUrl: string;
  icarNorms?: {
    npkRatio: string;
    seedTreatment: string;
    shcCompliance: string;
    shcComplianceHi: string;
  };
}

export type AlertOriginType = 'ndma-cap' | 'imd-cap' | 'sdma-cap' | 'local-agromet-threshold';

export interface GovernmentAlert {
  id: string;
  severity: 'red' | 'orange' | 'yellow' | 'green';
  severityLabelEn: string;
  severityLabelHi: string;
  source: string;
  originType?: AlertOriginType;
  isLiveCap?: boolean;
  capIdentifier?: string;
  capXmlUrl?: string;
  disasterType?: string;
  rawSeverityLevel?: string;
  issuedAt?: string;
  expiresAtIso?: string;
  distanceKm?: number;
  areaCoveredSqKm?: number;
  centroid?: { lat: number; lng: number };
  titleEn: string;
  titleHi: string;
  englishSummary: string;
  hindiSummary: string;
  affectedTehsils: string[];
  validFrom: string;
  validTo: string;
  expiresInText: string;
  radarTracked: boolean;
  audioScriptHi: string;
  audioScriptEn: string;
  farmerDirectives: Array<{
    step: number;
    titleEn: string;
    titleHi: string;
    descriptionEn: string;
    descriptionHi: string;
    icon: string;
    urgency: 'immediate' | 'high' | 'precautionary';
    audioSnippetHi: string;
    audioSnippetEn?: string;
  }>;
}

export interface CapFeedMetadata {
  feedStatus: 'live' | 'fallback' | 'loading';
  feedSource: string;
  fetchedAt: string;
  nationalActiveCount: number;
  regionalMatchedCount: number;
  localAdvisoryCount: number;
  errorMessage?: string;
}

export interface EwsGatewayCapabilities {
  whatsapp: {
    configured: boolean;
    provider: string | null;
    envVarsRequired: string[];
  };
  sms: {
    configured: boolean;
    provider: string | null;
    envVarsRequired: string[];
  };
  ivr: {
    configured: boolean;
    provider: string | null;
    envVarsRequired: string[];
  };
  cellBroadcast: {
    configured: boolean;
    provider: string | null;
    envVarsRequired: string[];
  };
}

export type AlertSubscriptionChannel = 'whatsapp' | 'sms' | 'ivr';
export type AlertTopic = 'rain-storm' | 'spray-window' | 'heat-frost' | 'cap-emergency';

export interface AlertSubscription {
  id: string;
  phoneNumber: string;
  channel: AlertSubscriptionChannel;
  language: Language;
  topics: AlertTopic[];
  dailyDigestTime: 'morning' | 'evening' | 'instant-only';
  active: boolean;
  district: string;
  state: string;
  lat: number;
  lng: number;
  createdAt: string;
  updatedAt: string;
}

export type CropIssueCategory = 'fungal' | 'pest' | 'nutrient' | 'viral' | 'healthy';

export interface FarmPlot {
  id: string;
  name: string;
  isPrimary: boolean;
  soilConfig: SoilConfig;
  location: LocationInfo;
  updatedAt: string;
}

export interface CropPestDiagnosis {
  cropIdentified: string;
  cropIdentifiedHi: string;
  issueType: CropIssueCategory;
  diagnosisTitleEn: string;
  diagnosisTitleHi: string;
  severity: 'low' | 'moderate' | 'high';
  symptomsSummaryEn: string;
  symptomsSummaryHi: string;
  organicTreatmentEn: string;
  organicTreatmentHi: string;
  chemicalTreatmentEn: string;
  chemicalTreatmentHi: string;
  preventiveTipEn: string;
  preventiveTipHi: string;
  isApproximate: true;
}

export interface WorkSafetyHour {
  hour: string;
  safetyStatus: 'safe' | 'caution' | 'hazardous';
  safetyLabelEn: string;
  safetyLabelHi: string;
  temperature: number;
  wbgt: number;
  heatIndex: number;
  uvIndex: number;
  rainChance: number;
  advisoryNoteEn: string;
  advisoryNoteHi: string;
}

export interface RouteWaypoint {
  name: string;
  distanceKm: number;
  eta: string;
  temperature: number;
  condition: string;
  icon: string;
  windGustKm: number;
  visibilityKm: number;
  surfaceStatus: 'Dry' | 'Damp' | 'Waterlogged';
  riskLevel: 'low' | 'moderate' | 'severe';
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  timestamp: string;
  text: string;
  textHi?: string;
  reply?: string;
  detectedLanguage?: 'hi' | 'en';
  spokenResponse?: string;
  consensusScore?: number;
  modelBadge?: string;
  sources?: string[];
  tableData?: Array<Record<string, string>>;
  verdictCallout?: {
    type: 'warning' | 'info' | 'success';
    title: string;
    titleEn?: string;
    titleHi?: string;
    description: string;
    descriptionEn?: string;
    descriptionHi?: string;
  };
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'local-only' | 'error';

export interface VoiceSolution {
  titleHi: string;
  titleEn: string;
  descriptionHi: string;
  descriptionEn: string;
  bestWindowHi: string;
  bestWindowEn: string;
  bestWindowDetailHi: string;
  bestWindowDetailEn: string;
}

export interface VoiceHistoryEntry {
  id: string;
  query: string;
  queryLanguage: 'hi' | 'en';
  timestamp: string;
  createdAt: string;
  locationName: string;
  solution: VoiceSolution;
}
