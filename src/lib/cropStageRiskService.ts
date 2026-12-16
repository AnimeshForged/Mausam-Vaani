import { WeatherDaily, WeatherData } from '@/types';

export type HazardType = 'frost' | 'hail' | 'heatwave';
export type RiskTier = 'safe' | 'watch' | 'high' | 'critical';
export type StressScenarioPreset = 'live' | 'march-heat' | 'jan-frost' | 'hail-squall';

export interface FrostThresholdRule {
  watchBelowC: number;
  criticalBelowC: number;
  damageNoteEn: string;
  damageNoteHi: string;
  actionEn: string;
  actionHi: string;
}

export interface HailThresholdRule {
  watchWindKmh: number;
  criticalWindKmh: number;
  sensitivity: 'low' | 'moderate' | 'high' | 'extreme';
  damageNoteEn: string;
  damageNoteHi: string;
  actionEn: string;
  actionHi: string;
}

export interface HeatwaveThresholdRule {
  watchAboveC: number;
  criticalAboveC: number;
  seasonalNoteEn?: string;
  seasonalNoteHi?: string;
  damageNoteEn: string;
  damageNoteHi: string;
  actionEn: string;
  actionHi: string;
}

export interface CropStageThreshold {
  id: string;
  nameEn: string;
  nameHi: string;
  typicalWindowEn: string;
  typicalWindowHi: string;
  /** 1-indexed months when this stage is most sensitive (e.g. [2, 3] for Feb-Mar) */
  criticalMonths: number[];
  frost: FrostThresholdRule;
  hail: HailThresholdRule;
  heatwave: HeatwaveThresholdRule;
}

export interface CropRiskProfile {
  id: string;
  nameEn: string;
  nameHi: string;
  seasonEn: string;
  seasonHi: string;
  defaultStageId: string;
  stages: CropStageThreshold[];
}

export interface HazardAssessment {
  hazard: HazardType;
  tier: RiskTier;
  observedValueLabel: string;
  thresholdLabelEn: string;
  thresholdLabelHi: string;
  triggeredRuleEn: string;
  triggeredRuleHi: string;
  damageMechanismEn: string;
  damageMechanismHi: string;
  actionProtocolEn: string;
  actionProtocolHi: string;
  isSeasonalPeakWindow: boolean;
}

export interface DailyCropRiskCell {
  date: string;
  dayLabelEn: string;
  dayLabelHi: string;
  tempMin: number;
  tempMax: number;
  radiativeCanopyMinC: number;
  windSpeedMax: number;
  precipProb: number;
  weatherCode: number;
  frost: HazardAssessment;
  hail: HazardAssessment;
  heatwave: HazardAssessment;
  overallTier: RiskTier;
  activeHazardCount: number;
}

export interface CrossStageComparisonRow {
  stage: CropStageThreshold;
  frostTier: RiskTier;
  hailTier: RiskTier;
  heatTier: RiskTier;
  worstTier: RiskTier;
}

export interface CropStageRiskMatrixReport {
  crop: CropRiskProfile;
  stage: CropStageThreshold;
  evaluationMonth: number;
  scenario: StressScenarioPreset;
  days: DailyCropRiskCell[];
  peakFrost: HazardAssessment;
  peakHail: HazardAssessment;
  peakHeatwave: HazardAssessment;
  overallPeakTier: RiskTier;
  crossStageComparison: CrossStageComparisonRow[];
}

export const CROP_RISK_PROFILES: CropRiskProfile[] = [
  {
    id: 'wheat',
    nameEn: 'Wheat (Rabi)',
    nameHi: 'गेहूं (रबी)',
    seasonEn: 'Nov – Apr',
    seasonHi: 'नवंबर – अप्रैल',
    defaultStageId: 'flowering-grain-filling',
    stages: [
      {
        id: 'cri-vegetative',
        nameEn: 'CRI & Tillering',
        nameHi: 'ताज जड़ (CRI) एवं कल्ले फूटना',
        typicalWindowEn: 'Dec – Jan',
        typicalWindowHi: 'दिसंबर – जनवरी',
        criticalMonths: [12, 1],
        frost: {
          watchBelowC: 4.0,
          criticalBelowC: 1.0,
          damageNoteEn: 'Sub-zero canopy frost slows tillering and scorches young leaf tips.',
          damageNoteHi: 'अत्यधिक पाले से कल्ले फूटने की गति धीमी होती है व पत्तियां झुलसती हैं।',
          actionEn: 'Give light 40 mm irrigation in evening to raise canopy micro-climate by 1.5–2°C.',
          actionHi: 'शाम को हल्की सिंचाई (40 मिमी) करें ताकि फसल के पास तापमान 1.5–2°C बढ़े।',
        },
        hail: {
          watchWindKmh: 40,
          criticalWindKmh: 55,
          sensitivity: 'low',
          damageNoteEn: 'Short vegetative canopy tolerates moderate hail; severe hail bruises tillers.',
          damageNoteHi: 'प्रारंभिक अवस्था में मध्यम ओलों से कम क्षति, पर भारी ओलावृष्टि से कल्ले टूटते हैं।',
          actionEn: 'Drain standing water post-storm and apply 15 kg/acre Urea top-dressing to aid recovery.',
          actionHi: 'ओलावृष्टि के बाद जल निकासी करें और सुधार हेतु 15 किग्रा/एकड़ यूरिया डालें।',
        },
        heatwave: {
          watchAboveC: 30,
          criticalAboveC: 34,
          damageNoteEn: 'Unusual warm spells (>30°C) during CRI suppress tiller count and hasten premature jointing.',
          damageNoteHi: 'ताज जड़ अवस्था में 30°C से अधिक गर्मी कल्लों की संख्या घटाती है।',
          actionEn: 'Maintain light soil moisture and delay excess nitrogen until evening cooling returns.',
          actionHi: 'मिट्टी में हल्की नमी बनाए रखें और ठंडक लौटने पर ही नाइट्रोजन दें।',
        },
      },
      {
        id: 'flowering-grain-filling',
        nameEn: 'Flowering / Grain Filling',
        nameHi: 'फूल आना / दाना भरना (Anthesis)',
        typicalWindowEn: 'Feb – Mar',
        typicalWindowHi: 'फरवरी – मार्च',
        criticalMonths: [2, 3],
        frost: {
          watchBelowC: 4.5,
          criticalBelowC: 2.0,
          damageNoteEn: 'Anthesis frost (<2°C) causes spikelet sterility, bleached ears, and hollow florets.',
          damageNoteHi: 'फूल अवस्था में पाला (<2°C) बालियों को बांझ कर देता है और दाने नहीं बनते।',
          actionEn: 'Irrigate immediately before calm frosty nights; burn slow-smoldering field bund mulch upwind.',
          actionHi: 'शांत पाले वाली रात से पहले हल्की सिंचाई करें और मेड़ों पर धुआं करें।',
        },
        hail: {
          watchWindKmh: 34,
          criticalWindKmh: 45,
          sensitivity: 'high',
          damageNoteEn: 'Hail + >40 km/h gusts snap green culms, shred flag leaves, and cause severe lodging.',
          damageNoteHi: 'ओलावृष्टि व 40+ किमी/घंटा हवा से बालियां टूटती हैं व फसल गिर (लॉजिंग) जाती है।',
          actionEn: 'Avoid flood irrigation prior to convective squalls; drain excess runoff within 12 hours.',
          actionHi: 'आंधी-ओले की चेतावनी में सिंचाई रोकें और बारिश के 12 घंटे के भीतर पानी निकालें।',
        },
        heatwave: {
          watchAboveC: 31,
          criticalAboveC: 34,
          damageNoteEn: 'Heat > 34°C during anthesis & milk stage causes pollen sterility and shriveled grains.',
          damageNoteHi: 'फूल व दूधिया अवस्था में 34°C से अधिक गर्मी से पराग बांझ होते हैं और दाने सिकुड़ते हैं।',
          seasonalNoteEn: 'Terminal heat > 34°C in March forces premature senescence & 12–20% grain weight loss.',
          seasonalNoteHi: 'मार्च में 34°C से अधिक टर्मिनल हीट से दाने सिकुड़ते हैं व 12–20% उपज घटती है।',
          actionEn: 'Apply light sprinkler/surface irrigation (avoid lodging winds) + 0.5% KCl or 2% DAP foliar spray.',
          actionHi: 'हल्की सिंचाई करें (तेज हवा से बचकर) और 0.5% म्यूरेट ऑफ पोटाश या 2% डीएपी का छिड़काव करें।',
        },
      },
      {
        id: 'maturity-harvest',
        nameEn: 'Physiological Maturity / Harvest',
        nameHi: 'पकाव एवं कटाई अवस्था',
        typicalWindowEn: 'Late Mar – Apr',
        typicalWindowHi: 'अंतिम मार्च – अप्रैल',
        criticalMonths: [3, 4],
        frost: {
          watchBelowC: 3.0,
          criticalBelowC: 0.0,
          damageNoteEn: 'Hard grain is largely frost-tolerant unless wet grain experiences sub-zero freeze.',
          damageNoteHi: 'पके दानों पर सामान्य ठंड का असर कम होता है, केवल शून्य से नीचे नुकसान संभव है।',
          actionEn: 'Proceed with normal harvesting once morning dew dries below 14% grain moisture.',
          actionHi: 'ओस सूखने और दाने में नमी 14% से कम होने पर कटाई जारी रखें।',
        },
        hail: {
          watchWindKmh: 30,
          criticalWindKmh: 40,
          sensitivity: 'extreme',
          damageNoteEn: 'Dry, brittle spikes shatter violently under hail impact, causing 25–45% direct grain loss.',
          damageNoteHi: 'सूखी बालियों पर ओले गिरने से दाने झड़ जाते हैं (25–45% सीधी उपज हानि)।',
          actionEn: 'Accelerate combine harvesting of mature plots and cover harvested sheaves with tarpaulins.',
          actionHi: 'पकी फसल की कटाई तुरंत तेज करें और कटी पूलियों को तिरपाल से ढकें।',
        },
        heatwave: {
          watchAboveC: 38,
          criticalAboveC: 42,
          damageNoteEn: 'Extreme heat (>42°C) with dry winds accelerates shattering and raises combine fire risk.',
          damageNoteHi: '42°C से ऊपर शुष्क लू से दाने झड़ते हैं और हार्वेस्टर से आग लगने का जोखिम बढ़ता है।',
          actionEn: 'Harvest during early morning/late evening; keep fire extinguishers near threshing yards.',
          actionHi: 'सुबह या शाम के समय कटाई/मड़ाई करें और खलिहान में पानी व अग्निशमन रखें।',
        },
      },
    ],
  },
  {
    id: 'mustard',
    nameEn: 'Mustard (Sarson)',
    nameHi: 'सरसों (रबी तिलहन)',
    seasonEn: 'Oct – Mar',
    seasonHi: 'अक्टूबर – मार्च',
    defaultStageId: 'flowering-pod-set',
    stages: [
      {
        id: 'rosette-vegetative',
        nameEn: 'Vegetative / Rosette',
        nameHi: 'वानस्पतिक एवं पत्ता अवस्था',
        typicalWindowEn: 'Nov – Dec',
        typicalWindowHi: 'नवंबर – दिसंबर',
        criticalMonths: [11, 12],
        frost: {
          watchBelowC: 4.0,
          criticalBelowC: 1.5,
          damageNoteEn: 'Ground frost ≤1.5°C causes water-soaked lesions and wilting in succulent leaves.',
          damageNoteHi: '1.5°C या कम पाले से कोमल पत्तियों की कोशिकाएं फटती हैं व पौधे मुरझाते हैं।',
          actionEn: 'Apply light irrigation + 0.1% Sulfuric acid (1 ml/L) or Thiourea 500 ppm foliar spray.',
          actionHi: 'हल्की सिंचाई करें और 0.1% गंधक का तेजाब या 500 ppm थायोयूरिया का छिड़काव करें।',
        },
        hail: {
          watchWindKmh: 38,
          criticalWindKmh: 50,
          sensitivity: 'moderate',
          damageNoteEn: 'Hail perforates broad leaves and exposes tissues to Alternaria blight.',
          damageNoteHi: 'ओलावृष्टि से चौड़ी पत्तियां फटती हैं और अल्टरनेरिया झुलसा रोग का खतरा बढ़ता है।',
          actionEn: 'Spray Mancozeb (2 g/L) within 24 hours of hail injury to prevent secondary blight.',
          actionHi: 'ओले के 24 घंटे भीतर मैंकोजेब (2 ग्राम/लीटर) का छिड़काव कर फफूंद रोकें।',
        },
        heatwave: {
          watchAboveC: 31,
          criticalAboveC: 35,
          damageNoteEn: 'Early heat >35°C triggers premature bolting with poor branching.',
          damageNoteHi: 'अगेती गर्मी (>35°C) से पौधे छोटे रह जाते हैं और शाखाएं कम बनती हैं।',
          actionEn: 'Schedule first irrigation at 25–30 DAS to buffer root-zone temperature.',
          actionHi: 'बुवाई के 25–30 दिन बाद पहली सिंचाई कर जड़ों का तापमान संतुलित रखें।',
        },
      },
      {
        id: 'flowering-pod-set',
        nameEn: 'Flowering & Siliqua (Pod) Formation',
        nameHi: 'फूल एवं फली बनना',
        typicalWindowEn: 'Dec – Feb',
        typicalWindowHi: 'दिसंबर – फरवरी',
        criticalMonths: [12, 1, 2],
        frost: {
          watchBelowC: 4.5,
          criticalBelowC: 2.0,
          damageNoteEn: 'Mustard siliquae are acutely frost-sensitive; ≤2°C freezes sap inside young pods causing empty seeds.',
          damageNoteHi: 'सरसों की हरी फलियां पाले के प्रति अति-संवेदनशील हैं; ≤2°C पर फली में दाने काले पड़कर मर जाते हैं।',
          actionEn: 'Irrigate immediately ahead of clear frost nights and apply 0.2% Sulphur/DMSO protective spray.',
          actionHi: 'पाले की रात से पूर्व सिंचाई करें और घुलनशील सल्फर (0.2%) का छिड़काव करें।',
        },
        hail: {
          watchWindKmh: 32,
          criticalWindKmh: 44,
          sensitivity: 'extreme',
          damageNoteEn: 'Hail snaps brittle flowering branches and knocks off developing siliquae.',
          damageNoteHi: 'ओलों से फूलों की नाजुक टहनियां व नई फलियां झड़ जाती हैं।',
          actionEn: 'Avoid irrigation before convective storms; clear field drainage channels promptly.',
          actionHi: 'तूफान से पहले सिंचाई टालें और खेत से अतिरिक्त पानी तुरंत निकालें।',
        },
        heatwave: {
          watchAboveC: 30,
          criticalAboveC: 33,
          damageNoteEn: 'Heat >33°C during pod filling cuts oil percentage by 3–5% and accelerates aphid buildup.',
          damageNoteHi: 'फली भरते समय >33°C तापमान से तेल की मात्रा 3–5% घटती है व माहू (चेपा) बढ़ता है।',
          actionEn: 'Provide protective irrigation at pod-filling and scout undersides for mustard aphids.',
          actionHi: 'फली भरने पर हल्की सिंचाई दें और माहू/चेपा कीट की निगरानी करें।',
        },
      },
      {
        id: 'pod-ripening',
        nameEn: 'Pod Ripening & Harvest',
        nameHi: 'फली पकना एवं कटाई',
        typicalWindowEn: 'Feb – Mar',
        typicalWindowHi: 'फरवरी – मार्च',
        criticalMonths: [2, 3],
        frost: {
          watchBelowC: 2.5,
          criticalBelowC: 0.0,
          damageNoteEn: 'Yellowing pods resist mild cold; sub-zero freeze affects late-sown green pods.',
          damageNoteHi: 'पीली पड़ चुकी फलियों पर हल्की ठंड का प्रभाव कम होता है।',
          actionEn: 'No frost intervention needed once 75% siliquae turn yellow.',
          actionHi: '75% फलियां पीली होने पर पाले से बचाव की विशेष आवश्यकता नहीं।',
        },
        hail: {
          watchWindKmh: 28,
          criticalWindKmh: 38,
          sensitivity: 'extreme',
          damageNoteEn: 'Shattering hazard: dry mustard pods split open immediately on hail impact (up to 50% seed loss).',
          damageNoteHi: 'पकी फलियां ओले लगते ही फट जाती हैं जिससे 50% तक दाने खेत में बिखर सकते हैं।',
          actionEn: 'Cut crop at 75–80% yellowing before hail arrives and stack under waterproof covers.',
          actionHi: 'ओलावृष्टि पूर्वानुमान पर 75–80% पकी फसल काटकर ढेर को तिरपाल से ढक दें।',
        },
        heatwave: {
          watchAboveC: 34,
          criticalAboveC: 38,
          damageNoteEn: 'Hot dry winds (>38°C) cause premature pod dehiscence during midday harvesting.',
          damageNoteHi: '38°C से अधिक गर्म हवाओं में दोपहर को कटाई करने से फलियां चटक कर झड़ती हैं।',
          actionEn: 'Harvest strictly in early morning hours (06:00–09:30) while pods retain slight dew flexibility.',
          actionHi: 'सुबह की हल्की नमी में (6 से 9:30 बजे) ही कटाई करें ताकि फलियां न चटकें।',
        },
      },
    ],
  },
  {
    id: 'chickpea',
    nameEn: 'Chickpea / Gram (Chana)',
    nameHi: 'चना (रबी दलहन)',
    seasonEn: 'Oct – Mar',
    seasonHi: 'अक्टूबर – मार्च',
    defaultStageId: 'flowering-podding',
    stages: [
      {
        id: 'vegetative-branching',
        nameEn: 'Vegetative & Branching',
        nameHi: 'वानस्पतिक एवं शाखा विस्तार',
        typicalWindowEn: 'Nov – Dec',
        typicalWindowHi: 'नवंबर – दिसंबर',
        criticalMonths: [11, 12],
        frost: {
          watchBelowC: 4.0,
          criticalBelowC: 1.5,
          damageNoteEn: 'Frost ≤1.5°C blackens apical shoots and delays secondary branching.',
          damageNoteHi: '≤1.5°C पाले से ऊपरी कोपलें काली पड़ती हैं और शाखा विकास रुकता है।',
          actionEn: 'Use light sprinkler misting or field-edge smoke; avoid heavy flood irrigation in chickpea.',
          actionHi: 'फव्वारा विधि से हल्की सिंचाई या मेड़ पर धुआं करें; अधिक जलभराव से बचें।',
        },
        hail: {
          watchWindKmh: 38,
          criticalWindKmh: 50,
          sensitivity: 'moderate',
          damageNoteEn: 'Hail breaks succulent branches and invites Ascochyta blight / grey mold.',
          damageNoteHi: 'ओलों से कोमल शाखाएं टूटती हैं और एस्कोकाइटा झुलसा रोग फैल सकता है।',
          actionEn: 'Apply Carbendazim + Mancozeb spray after storm damage to seal stem wounds.',
          actionHi: 'क्षति के बाद कार्बेन्डाजिम + मैंकोजेब का छिड़काव कर फफूंद संक्रमण रोकें।',
        },
        heatwave: {
          watchAboveC: 32,
          criticalAboveC: 36,
          damageNoteEn: 'High daytime heat accelerates evapotranspiration and causes early wilt in rainfed soils.',
          damageNoteHi: 'अधिक गर्मी से असिंचित खेतों में चने में उकठा (विल्ट) तनाव बढ़ता है।',
          actionEn: 'Conserve residual moisture via light inter-row hoeing.',
          actionHi: 'हल्की गुड़ाई कर मिट्टी की नमी सुरक्षित रखें।',
        },
      },
      {
        id: 'flowering-podding',
        nameEn: 'Flowering & Pod Initiation',
        nameHi: 'फूल एवं घेंटी (फली) बनना',
        typicalWindowEn: 'Jan – Feb',
        typicalWindowHi: 'जनवरी – फरवरी',
        criticalMonths: [1, 2],
        frost: {
          watchBelowC: 4.5,
          criticalBelowC: 2.0,
          damageNoteEn: 'Frost ≤2°C kills open flowers and freezes sap in tender green pods (empty ghanti).',
          damageNoteHi: '≤2°C पाले से चने के फूल झड़ जाते हैं व हरी घेंटियों में दाने मर जाते हैं।',
          actionEn: 'Run micro-sprinklers at 02:00–05:30 IST or spray 0.1% Thiourea before frost spell.',
          actionHi: 'पाले की रात तड़के 2–5:30 बजे फव्वारा चलाएं या 0.1% थायोयूरिया छिड़कें।',
        },
        hail: {
          watchWindKmh: 32,
          criticalWindKmh: 45,
          sensitivity: 'high',
          damageNoteEn: 'Hail strips delicate blossoms and bruises developing pods.',
          damageNoteHi: 'ओलावृष्टि से फूल व नई घेंटियां टूटकर गिर जाती हैं।',
          actionEn: 'Clear drainage channels immediately; chickpea roots die within 24h of waterlogging.',
          actionHi: 'खेत से पानी तुरंत निकालें; चने की जड़ें 24 घंटे के जलभराव में सड़ जाती हैं।',
        },
        heatwave: {
          watchAboveC: 32,
          criticalAboveC: 35,
          damageNoteEn: 'Sudden heat >35°C in Feb–Mar causes severe flower drop & pod abortion.',
          damageNoteHi: 'फरवरी–मार्च में >35°C गर्मी से फूल सूखकर झड़ते हैं व फलियां खाली रहती हैं।',
          actionEn: 'Give one light protective irrigation (35 mm) at pod initiation and spray 2% Urea/KNO3.',
          actionHi: 'फली बनते समय एक हल्की सिंचाई (35 मिमी) दें व 2% पोटेशियम नाइट्रेट छिड़कें।',
        },
      },
      {
        id: 'pod-filling-maturity',
        nameEn: 'Seed Filling & Maturity',
        nameHi: 'दाना भराव एवं पकाव',
        typicalWindowEn: 'Feb – Mar',
        typicalWindowHi: 'फरवरी – मार्च',
        criticalMonths: [2, 3],
        frost: {
          watchBelowC: 3.0,
          criticalBelowC: 0.5,
          damageNoteEn: 'Late frost ≤0.5°C discolors seeds inside green pods.',
          damageNoteHi: 'देरी से आए पाले (≤0.5°C) से हरी फलियों के दानों का रंग खराब होता है।',
          actionEn: 'Maintain light surface moisture if cold wave alert coincides with green-pod filling.',
          actionHi: 'शीतलहर की चेतावनी पर खेत में हल्की नमी बनाए रखें।',
        },
        hail: {
          watchWindKmh: 30,
          criticalWindKmh: 42,
          sensitivity: 'high',
          damageNoteEn: 'Hail breaks mature pods and causes fungal staining in damp harvested piles.',
          damageNoteHi: 'ओलों से पकी घेंटियां टूटती हैं व भीगी उपज में दाग लगता है।',
          actionEn: 'Pull mature plants ahead of hail advisory and shift bundles to covered sheds.',
          actionHi: 'ओले के अलर्ट से पहले पका चना उखाड़कर सुरक्षित छप्पर के नीचे रखें।',
        },
        heatwave: {
          watchAboveC: 35,
          criticalAboveC: 38,
          damageNoteEn: 'Forced ripening >38°C reduces 100-seed weight and market grade.',
          damageNoteHi: '38°C से ऊपर जबरन पकाव से दानों का आकार छोटा और वजन कम रह जाता है।',
          actionEn: 'Avoid midday harvesting; harvest in morning to minimize pod shattering.',
          actionHi: 'दोपहर में कटाई से बचें; दाने झड़ने से रोकने हेतु सुबह कटाई करें।',
        },
      },
    ],
  },
  {
    id: 'potato',
    nameEn: 'Potato (Aloo)',
    nameHi: 'आलू (सब्जी / रबी)',
    seasonEn: 'Oct – Feb',
    seasonHi: 'अक्टूबर – फरवरी',
    defaultStageId: 'tuber-bulking',
    stages: [
      {
        id: 'emergence-vegetative',
        nameEn: 'Emergence & Haulm Growth',
        nameHi: 'अंकुरण एवं पौध विकास',
        typicalWindowEn: 'Nov – Dec',
        typicalWindowHi: 'नवंबर – दिसंबर',
        criticalMonths: [11, 12],
        frost: {
          watchBelowC: 4.5,
          criticalBelowC: 2.0,
          damageNoteEn: 'Potato foliage suffers acute cellular necrosis at ≤2°C, resetting canopy growth by 3 weeks.',
          damageNoteHi: '≤2°C पाले से आलू की पत्तियां काली पड़कर मर जाती हैं (झुलसा जैसा नुकसान)।',
          actionEn: 'Apply light evening irrigation + ridge earthing-up to shield emerging stems.',
          actionHi: 'शाम को हल्की सिंचाई करें और मिट्टी चढ़ाकर तने को ठंड से बचाएं।',
        },
        hail: {
          watchWindKmh: 36,
          criticalWindKmh: 48,
          sensitivity: 'high',
          damageNoteEn: 'Hail shreds broad compound leaves and triggers severe Early/Late Blight entry.',
          damageNoteHi: 'ओले पत्तियों को छलनी कर देते हैं, जिससे पछेती झुलसा रोग तेजी से फैलता है।',
          actionEn: 'Spray Cymoxanil + Mancozeb (2.5 g/L) immediately after hail ceases.',
          actionHi: 'ओलावृष्टि थमने के तुरंत बाद साइमोक्सानिल + मैंकोजेब का छिड़काव करें।',
        },
        heatwave: {
          watchAboveC: 30,
          criticalAboveC: 34,
          damageNoteEn: 'Warm soil (>28°C) at planting causes seed-piece rot and patchy emergence.',
          damageNoteHi: 'बुवाई के समय >34°C तापमान से बीज कंद सड़ सकते हैं व अंकुरण कम होता है।',
          actionEn: 'Mulch ridges with paddy straw and irrigate lightly to cool soil ridges.',
          actionHi: 'मेड़ों पर धान के पुआल की मल्चिंग करें व हल्की सिंचाई से मिट्टी ठंडी रखें।',
        },
      },
      {
        id: 'tuber-bulking',
        nameEn: 'Tuber Initiation & Bulking',
        nameHi: 'कंद बनना एवं फुलाव',
        typicalWindowEn: 'Dec – Jan',
        typicalWindowHi: 'दिसंबर – जनवरी',
        criticalMonths: [12, 1],
        frost: {
          watchBelowC: 4.0,
          criticalBelowC: 1.5,
          damageNoteEn: 'Severe frost (≤1.5°C) kills green haulms overnight, halting tuber bulking and cutting yield 30–60%.',
          damageNoteHi: '≤1.5°C पाला पूरी फसल को रातों-रात जला देता है, जिससे कंद छोटे रह जाते हैं (30–60% नुकसान)।',
          actionEn: 'Irrigate furrows to 50% ridge height before frost night; use smoke screens at 03:00–06:00 IST.',
          actionHi: 'पाले की रात से पहले नालियों में आधी मेड़ तक सिंचाई करें और तड़के 3–6 बजे धुआं करें।',
        },
        hail: {
          watchWindKmh: 34,
          criticalWindKmh: 45,
          sensitivity: 'high',
          damageNoteEn: 'Hail defoliates canopy during peak starch translocation and risks tuber rotting if furrows flood.',
          damageNoteHi: 'ओलों से पत्तियां नष्ट होने पर कंदों में स्टार्च भराव रुकता है और जलभराव से सड़न होती है।',
          actionEn: 'Drain furrows immediately and apply protective copper/mancozeb fungicide.',
          actionHi: 'नालियों से पानी तुरंत बाहर निकालें और फफूंदनाशक का छिड़काव करें।',
        },
        heatwave: {
          watchAboveC: 28,
          criticalAboveC: 31,
          damageNoteEn: 'Daytime >30°C inhibits stolon tuberization and triggers secondary growth / knobby tubers.',
          damageNoteHi: '>30°C तापमान कंद बनने की प्रक्रिया रोकता है और टेढ़े-मेढ़े कंद बनते हैं।',
          actionEn: 'Frequent light irrigation (every 5–6 days) and straw mulch to keep ridge soil <22°C.',
          actionHi: 'हर 5–6 दिन में हल्की सिंचाई व मल्चिंग करें ताकि मेड़ का तापमान <22°C रहे।',
        },
      },
      {
        id: 'dehaulming-lifting',
        nameEn: 'Haulm Maturity & Digging',
        nameHi: 'खुदाई एवं कंद पकाव',
        typicalWindowEn: 'Feb – Mar',
        typicalWindowHi: 'फरवरी – मार्च',
        criticalMonths: [2, 3],
        frost: {
          watchBelowC: 2.0,
          criticalBelowC: 0.0,
          damageNoteEn: 'Exposed dug tubers freeze below 0°C, turning sweet and black-hearted.',
          damageNoteHi: 'खोदे गए खुले आलू 0°C से नीचे जम जाते हैं व अंदर से काले (ब्लैक हार्ट) हो जाते हैं।',
          actionEn: 'Cover dug heaps overnight with dry haulms or gunny sheets.',
          actionHi: 'खोदे गए आलू के ढेर को रात में सूखे पत्ते या बोरी से ढक कर रखें।',
        },
        hail: {
          watchWindKmh: 35,
          criticalWindKmh: 48,
          sensitivity: 'moderate',
          damageNoteEn: 'Heavy rain/hail on mature ridges invites soft rot and black scurf before lifting.',
          damageNoteHi: 'खुदाई के समय ओलावृष्टि व बारिश से कंदों में गीली सड़न (सॉफ्ट रॉट) लगती है।',
          actionEn: 'Halt digging until ridges dry; cure harvested tubers in shade for 7 days.',
          actionHi: 'मिट्टी सूखने पर ही खुदाई करें और कंदों को 7 दिन छांव में सुखाएं।',
        },
        heatwave: {
          watchAboveC: 32,
          criticalAboveC: 35,
          damageNoteEn: 'Warm soil (>32°C) during lifting causes charcoal rot and rapid storage spoilage.',
          damageNoteHi: 'खुदाई के समय >32°C तापमान से भंडारण में आलू जल्दी सड़ते हैं।',
          actionEn: 'Dig tubers early morning and shift immediately to shaded curing sheds before 10:00 IST.',
          actionHi: 'सुबह जल्दी खुदाई कर 10 बजे से पहले छायादार स्थान पर पहुंचाएं।',
        },
      },
    ],
  },
  {
    id: 'rice',
    nameEn: 'Paddy / Rice',
    nameHi: 'धान / चावल',
    seasonEn: 'Jun – Nov',
    seasonHi: 'जून – नवंबर',
    defaultStageId: 'panicle-flowering',
    stages: [
      {
        id: 'transplanting-tillering',
        nameEn: 'Transplanting & Active Tillering',
        nameHi: 'रोपाई एवं कल्ले फूटना',
        typicalWindowEn: 'Jul – Aug',
        typicalWindowHi: 'जुलाई – अगस्त',
        criticalMonths: [7, 8],
        frost: {
          watchBelowC: 14.0,
          criticalBelowC: 10.0,
          damageNoteEn: 'Low temperature (<14°C) stunts root uptake and causes seedling yellowing.',
          damageNoteHi: '14°C से कम तापमान पर जड़ों का विकास रुकता है और पौधे पीले पड़ते हैं।',
          actionEn: 'Maintain 5 cm standing water to buffer nighttime cooling.',
          actionHi: 'रात की ठंड से बचाने हेतु खेत में 5 सेमी पानी बनाए रखें।',
        },
        hail: {
          watchWindKmh: 42,
          criticalWindKmh: 55,
          sensitivity: 'low',
          damageNoteEn: 'Submerged or flexible young seedlings recover well unless buried by silt.',
          damageNoteHi: 'रोपाई के बाद पौधे लचीले होते हैं; केवल भारी गाद जमने से नुकसान होता है।',
          actionEn: 'Maintain shallow water depth (3–5 cm) and gap-fill damaged hills within 7 days.',
          actionHi: 'खेत में 3–5 सेमी पानी रखें और 7 दिन में खाली जगह पर पुनः रोपाई करें।',
        },
        heatwave: {
          watchAboveC: 37,
          criticalAboveC: 40,
          damageNoteEn: 'High evaporative demand (>38°C) scalds newly transplanted seedlings in shallow water.',
          damageNoteHi: 'उथले पानी में >38°C गर्मी से नए रोपे गए पौधे झुलस सकते हैं।',
          actionEn: 'Maintain 5 cm cool water layer and flush stagnant heated water in evening.',
          actionHi: 'खेत में 5 सेमी पानी रखें व शाम को गर्म पानी बदलकर ताजा पानी भरें।',
        },
      },
      {
        id: 'panicle-flowering',
        nameEn: 'Panicle Initiation & Flowering',
        nameHi: 'बाली निकलना एवं परागण',
        typicalWindowEn: 'Sep – Oct',
        typicalWindowHi: 'सितंबर – अक्टूबर',
        criticalMonths: [9, 10],
        frost: {
          watchBelowC: 16.0,
          criticalBelowC: 13.0,
          damageNoteEn: 'Cold nights (<15°C) during microspore/anthesis cause high spikelet sterility (chaffy grains).',
          damageNoteHi: 'फूल आते समय 15°C से कम ठंड से परागण विफल होता है और बालियां खाली (पोंगा) रह जाती हैं।',
          actionEn: 'Keep 5–7 cm standing water in paddy fields during cold spells to insulate panicle microclimate.',
          actionHi: 'ठंड के दौरान खेत में 5–7 सेमी पानी भरकर रखें ताकि बाली के पास गर्माहट बनी रहे।',
        },
        hail: {
          watchWindKmh: 35,
          criticalWindKmh: 46,
          sensitivity: 'high',
          damageNoteEn: 'Squalls & hail knock off delicate anthers during morning anthesis (09:00–12:00) and cause lodging.',
          damageNoteHi: 'आंधी-ओलों से फूल झड़ते हैं, परागण रुकता है और खड़ी फसल गिर जाती है।',
          actionEn: 'Drain excess storm water promptly to prevent neck blast and bacterial leaf blight.',
          actionHi: 'तूफान के बाद अतिरिक्त पानी निकालें ताकि गर्दन तोड़ (ब्लास्ट) रोग न लगे।',
        },
        heatwave: {
          watchAboveC: 35,
          criticalAboveC: 38,
          damageNoteEn: 'Daytime >35°C during anthesis desiccates pollen tubes, increasing spikelet sterility.',
          damageNoteHi: 'बाली में फूल खिलते समय >35°C तापमान से पराग सूख जाते हैं व दाने नहीं भरते।',
          actionEn: 'Keep field saturated (3–5 cm standing water) and apply 1% KCl foliar spray if dry spell persists.',
          actionHi: 'खेत में 3–5 सेमी पानी बनाए रखें व सूखे की स्थिति में 1% पोटाश का छिड़काव करें।',
        },
      },
      {
        id: 'grain-maturity',
        nameEn: 'Dough Stage & Harvest',
        nameHi: 'दाना पकना एवं कटाई',
        typicalWindowEn: 'Oct – Nov',
        typicalWindowHi: 'अक्टूबर – नवंबर',
        criticalMonths: [10, 11],
        frost: {
          watchBelowC: 10.0,
          criticalBelowC: 5.0,
          damageNoteEn: 'Cool crisp nights improve grain quality; only severe freeze damages late dough.',
          damageNoteHi: 'हल्की ठंड से चावल की गुणवत्ता सुधरती है; अत्यधिक पाला ही नुकसानदेह है।',
          actionEn: 'Drain field 10–12 days before planned harvest for uniform ripening.',
          actionHi: 'कटाई से 10–12 दिन पहले खेत का पानी सुखा दें।',
        },
        hail: {
          watchWindKmh: 32,
          criticalWindKmh: 42,
          sensitivity: 'extreme',
          damageNoteEn: 'Heavy panicles lodge flat under hail/gusts, causing grain sprouting and shattering in wet soil.',
          damageNoteHi: 'भारी बालियां ओलों व हवा से जमीन पर गिर जाती हैं, जिससे दाने उगने या झड़ने लगते हैं।',
          actionEn: 'Tie lodged clumps upright into small sheaves and drain every puddle immediately.',
          actionHi: 'गिरी फसल के छोटे-छोटे बंध बनाकर खड़ा करें और खेत से पानी पूरी तरह निकालें।',
        },
        heatwave: {
          watchAboveC: 36,
          criticalAboveC: 39,
          damageNoteEn: 'Rapid hot drying (>38°C) causes chalky grains and higher head-rice breakage during milling.',
          damageNoteHi: '>38°C गर्मी से दाने जल्दी सूखकर चटकते हैं और मिलिंग में टूटन (कनकी) बढ़ती है।',
          actionEn: 'Harvest at 20–22% grain moisture and dry slowly in shade/thin layers.',
          actionHi: '20–22% नमी पर कटाई करें और दानों को पतली परत में छांव में सुखाएं।',
        },
      },
    ],
  },
  {
    id: 'mango',
    nameEn: 'Mango / Orchard Crops',
    nameHi: 'आम एवं बागवानी फसलें',
    seasonEn: 'Jan – Jun',
    seasonHi: 'जनवरी – जून',
    defaultStageId: 'panicle-flowering',
    stages: [
      {
        id: 'panicle-flowering',
        nameEn: 'Panicle Emergence & Flowering',
        nameHi: 'बौर निकलना एवं फूल खिलना',
        typicalWindowEn: 'Jan – Mar',
        typicalWindowHi: 'जनवरी – मार्च',
        criticalMonths: [1, 2, 3],
        frost: {
          watchBelowC: 6.0,
          criticalBelowC: 3.0,
          damageNoteEn: 'Cold waves (≤3°C) blacken tender mango panicles and halt pollinator activity.',
          damageNoteHi: '≤3°C शीतलहर से आम के नए बौर काले पड़कर सूख जाते हैं व मधुमक्खियां नहीं आतीं।',
          actionEn: 'Light orchard irrigation + smudge fires upwind + spray wettable Sulphur 0.2%.',
          actionHi: 'बाग में हल्की सिंचाई करें, हवा की दिशा में धुआं करें व सल्फर 0.2% छिड़कें।',
        },
        hail: {
          watchWindKmh: 30,
          criticalWindKmh: 40,
          sensitivity: 'extreme',
          damageNoteEn: 'Hail strips entire flowering panicles and tears bark, opening entry for die-back.',
          damageNoteHi: 'ओलावृष्टि से पूरा बौर झड़ जाता है और टहनियों की छाल छिलने से सूखा रोग लगता है।',
          actionEn: 'Spray Copper Oxychloride (3 g/L) on wounded branches immediately post-hail.',
          actionHi: 'ओले के बाद जख्मों से संक्रमण रोकने हेतु कॉपर ऑक्सीक्लोराइड (3 ग्राम/लीटर) छिड़कें।',
        },
        heatwave: {
          watchAboveC: 34,
          criticalAboveC: 37,
          damageNoteEn: 'Hot dry loo (>35°C in March) dries stigma secretions and causes heavy blossom drop.',
          damageNoteHi: 'मार्च में >35°C गर्म लू से बौर सूखते हैं व भारी फूल झड़ते हैं।',
          actionEn: 'Give light basin irrigation after fruit-set starts and spray Planofix (NAA 20 ppm) at evening.',
          actionHi: 'दाने बंधने पर थालों में हल्की सिंचाई दें व शाम को प्लानोफिक्स (NAA) का छिड़काव करें।',
        },
      },
      {
        id: 'fruit-set-marble',
        nameEn: 'Pea to Marble Fruit Growth',
        nameHi: 'मटर से कंचे आकार के फल',
        typicalWindowEn: 'Mar – May',
        typicalWindowHi: 'मार्च – मई',
        criticalMonths: [3, 4, 5],
        frost: {
          watchBelowC: 5.0,
          criticalBelowC: 2.0,
          damageNoteEn: 'Unseasonal late frost injures young fruitlets.',
          damageNoteHi: 'बेमौसम पाले से छोटे टिकोरे काले होकर झड़ जाते हैं।',
          actionEn: 'Irrigate tree basins lightly to stabilize night air temperature.',
          actionHi: 'पेड़ों के थालों में हल्की सिंचाई करें।',
        },
        hail: {
          watchWindKmh: 32,
          criticalWindKmh: 42,
          sensitivity: 'extreme',
          damageNoteEn: 'Hailstones bruise and knock down developing fruits, destroying export/mandi grade.',
          damageNoteHi: 'ओलों से छोटे फल दागी होकर गिर जाते हैं जिससे बाजार मूल्य समाप्त हो जाता है।',
          actionEn: 'Install anti-hail nets on high-density blocks; collect fallen fruitlets to check pest buildup.',
          actionHi: 'सघन बागों में एंटी-हेल नेट लगाएं और गिरे फलों को इकट्ठा कर नष्ट करें।',
        },
        heatwave: {
          watchAboveC: 39,
          criticalAboveC: 42,
          damageNoteEn: 'Heatwaves (>42°C) cause severe fruit drop and sunburn scald on exposed fruit shoulders.',
          damageNoteHi: '42°C से अधिक लू से फल भारी मात्रा में झड़ते हैं और धूप से झुलस (सनबर्न) जाते हैं।',
          actionEn: 'Mulch tree basins, irrigate every 7–10 days, and paper-bag premium fruits.',
          actionHi: 'थालों में मल्चिंग करें, हर 7–10 दिन में सिंचाई दें और फलों पर बैगिंग करें।',
        },
      },
      {
        id: 'fruit-maturation',
        nameEn: 'Fruit Maturation & Harvest',
        nameHi: 'फल पकाव एवं तुड़ाई',
        typicalWindowEn: 'May – Jul',
        typicalWindowHi: 'मई – जुलाई',
        criticalMonths: [5, 6],
        frost: {
          watchBelowC: 6.0,
          criticalBelowC: 3.0,
          damageNoteEn: 'Summer harvest window; cold shock is rare except at high-elevation orchards.',
          damageNoteHi: 'ग्रीष्मकालीन तुड़ाई में ठंड का खतरा नगण्य रहता है।',
          actionEn: 'Monitor standard harvest maturity indices (TSS & specific gravity).',
          actionHi: 'फल पकाव सूचकांक के अनुसार तुड़ाई करें।',
        },
        hail: {
          watchWindKmh: 34,
          criticalWindKmh: 45,
          sensitivity: 'extreme',
          damageNoteEn: 'Pre-monsoon squalls (>45 km/h) and hail cause massive mature fruit drop & bruising.',
          damageNoteHi: 'मानसून पूर्व आंधी-ओलों से पके आम टूटकर गिरते हैं और चोटिल होकर सड़ जाते हैं।',
          actionEn: 'Harvest mature fruits immediately ahead of Kalbaisakhi / pre-monsoon squall warnings.',
          actionHi: 'आंधी-ओले की चेतावनी से पहले ही पके फलों की तुड़ाई पूरी करें।',
        },
        heatwave: {
          watchAboveC: 41,
          criticalAboveC: 44,
          damageNoteEn: 'Severe heat (>44°C) induces spongy tissue disorder and rapid sap burn.',
          damageNoteHi: '>44°C तापमान से आम में स्पंजी टिशू विकार व फल फटने की समस्या आती है।',
          actionEn: 'Harvest only between 05:30 and 09:30 IST and pre-cool fruits in shade.',
          actionHi: 'सुबह 5:30 से 9:30 के बीच तुड़ाई कर फलों को तुरंत छांव में ठंडा करें।',
        },
      },
    ],
  },
  {
    id: 'tomato',
    nameEn: 'Tomato & Solanaceous Veg',
    nameHi: 'टमाटर एवं सब्जी फसलें',
    seasonEn: 'Year-Round',
    seasonHi: 'बारहमासी',
    defaultStageId: 'flowering-fruit-set',
    stages: [
      {
        id: 'transplanting-establishment',
        nameEn: 'Transplanting & Vegetative',
        nameHi: 'रोपाई एवं प्रारंभिक बढ़वार',
        typicalWindowEn: 'All Seasons',
        typicalWindowHi: 'सभी मौसम',
        criticalMonths: [1, 12],
        frost: {
          watchBelowC: 5.0,
          criticalBelowC: 2.0,
          damageNoteEn: 'Young transplants collapse within hours at ≤2°C frost.',
          damageNoteHi: '≤2°C पाले से नए रोपे गए पौधे कुछ ही घंटों में गलकर मर जाते हैं।',
          actionEn: 'Cover beds with low-tunnel polythene/agro-net or light evening drip irrigation.',
          actionHi: 'लो-टनल पॉलीथीन या क्रॉप कवर से ढकें और शाम को हल्का ड्रिप चलाएं।',
        },
        hail: {
          watchWindKmh: 34,
          criticalWindKmh: 45,
          sensitivity: 'high',
          damageNoteEn: 'Hail snaps tender stems and tears plastic mulch.',
          damageNoteHi: 'ओलों से कोमल तने टूट जाते हैं और मल्चिंग शीट फटती है।',
          actionEn: 'Stake plants early and spray copper fungicide after hail damage.',
          actionHi: 'सहारा (स्टेकिंग) दें और ओलों के बाद कॉपर फफूंदनाशक छिड़कें।',
        },
        heatwave: {
          watchAboveC: 35,
          criticalAboveC: 38,
          damageNoteEn: 'Heat >38°C scorches newly transplanted seedlings and increases leaf-curl virus vector.',
          damageNoteHi: '>38°C गर्मी से नए पौधे मुरझाते हैं और सफेद मक्खी (पत्ती मरोड़) बढ़ती है।',
          actionEn: 'Transplant in late afternoon under 35% shade net and run brief misting.',
          actionHi: 'शाम के समय 35% शेड नेट के नीचे रोपाई करें।',
        },
      },
      {
        id: 'flowering-fruit-set',
        nameEn: 'Flowering & Fruit Set',
        nameHi: 'फूल एवं फल लगना',
        typicalWindowEn: 'All Seasons',
        typicalWindowHi: 'सभी मौसम',
        criticalMonths: [3, 4, 5, 12, 1],
        frost: {
          watchBelowC: 5.0,
          criticalBelowC: 2.0,
          damageNoteEn: 'Frost ≤2°C kills blossoms and causes chilling injury to young green fruits.',
          damageNoteHi: '≤2°C पाले से फूल झड़ते हैं और छोटे फलों पर ठंड के दाग पड़ते हैं।',
          actionEn: 'Use low tunnels/windbreaks and irrigate lightly before midnight on frost warnings.',
          actionHi: 'पाले की रात आधी रात से पहले हल्की सिंचाई करें व विंड-ब्रेक लगाएं।',
        },
        hail: {
          watchWindKmh: 30,
          criticalWindKmh: 40,
          sensitivity: 'extreme',
          damageNoteEn: 'Hail pits green fruits, knocks off flower trusses, and invites bacterial spot.',
          damageNoteHi: 'ओले फलों में गड्ढे कर देते हैं व फूल गुच्छे तोड़ देते हैं, जिससे धब्बा रोग लगता है।',
          actionEn: 'Deploy hail nets over trellised rows; apply Streptocycline + Copper post-storm.',
          actionHi: 'ट्रेलिस कतारों पर एंटी-हेल नेट लगाएं व तूफान बाद कॉपर + स्ट्रेप्टोसाइक्लिन छिड़कें।',
        },
        heatwave: {
          watchAboveC: 32,
          criticalAboveC: 35,
          damageNoteEn: 'Day >34°C (or night >22°C) causes pollen sterility, blossom drop, and zero fruit set.',
          damageNoteHi: '>34°C दिन का तापमान पराग को बांझ बनाता है जिससे फूल झड़ जाते हैं व फल नहीं लगते।',
          actionEn: 'Erect 35% shade net, run evaporative micro-sprinklers at noon, and spray Boron (0.1%).',
          actionHi: '35% शेड नेट लगाएं, दोपहर में हल्का फव्वारा चलाएं व बोरॉन (0.1%) का छिड़काव करें।',
        },
      },
      {
        id: 'ripening-picking',
        nameEn: 'Fruit Ripening & Picking',
        nameHi: 'फल पकना एवं तुड़ाई',
        typicalWindowEn: 'All Seasons',
        typicalWindowHi: 'सभी मौसम',
        criticalMonths: [4, 5, 6],
        frost: {
          watchBelowC: 4.0,
          criticalBelowC: 1.5,
          damageNoteEn: 'Chilling (<4°C) stops lycopene ripening and causes water-soaked fruit rot.',
          damageNoteHi: '<4°C ठंड से टमाटर लाल नहीं पकते और फल पानी जैसे गलने लगते हैं।',
          actionEn: 'Pick breaker-stage fruits ahead of frost and ripen indoors at 18–21°C.',
          actionHi: 'पाले से पहले हल्के लाल टमाटर तोड़कर कमरे में 18–21°C पर पकाएं।',
        },
        hail: {
          watchWindKmh: 30,
          criticalWindKmh: 40,
          sensitivity: 'extreme',
          damageNoteEn: 'Ripe fruits crack and bruise on hail impact, causing total shelf-life collapse.',
          damageNoteHi: 'पके टमाटर ओले लगते ही फट जाते हैं व बाजार ले जाने लायक नहीं रहते।',
          actionEn: 'Harvest all breaker-to-ripe fruits immediately before hailstorm arrival.',
          actionHi: 'ओलावृष्टि से पहले सभी पके व अधपके टमाटर तुरंत तोड़ लें।',
        },
        heatwave: {
          watchAboveC: 35,
          criticalAboveC: 38,
          damageNoteEn: 'Sunscald (>35°C) turns exposed fruit shoulders yellow-white and inhibits red lycopene.',
          damageNoteHi: '>35°C धूप से टमाटर पर सफेद धब्बे (सनस्कैल्ड) पड़ते हैं व लाल रंग नहीं बनता।',
          actionEn: 'Preserve dense leaf canopy (avoid over-pruning) and pick early morning.',
          actionHi: 'पौधे की पत्तियां फल को ढककर रखें और सुबह जल्दी तुड़ाई करें।',
        },
      },
    ],
  },
  {
    id: 'soybean',
    nameEn: 'Soybean (Kharif)',
    nameHi: 'सोयाबीन (खरीफ)',
    seasonEn: 'Jun – Oct',
    seasonHi: 'जून – अक्टूबर',
    defaultStageId: 'flowering-pod-set',
    stages: [
      {
        id: 'vegetative',
        nameEn: 'Emergence & Vegetative',
        nameHi: 'अंकुरण एवं वानस्पतिक बढ़वार',
        typicalWindowEn: 'Jun – Jul',
        typicalWindowHi: 'जून – जुलाई',
        criticalMonths: [6, 7],
        frost: {
          watchBelowC: 12.0,
          criticalBelowC: 8.0,
          damageNoteEn: 'Kharif crop; chilling below 10°C stunts early nodulation.',
          damageNoteHi: 'खरीफ फसल में 10°C से नीचे ठंड जड़ों में गांठ निर्माण रोकती है।',
          actionEn: 'Ensure well-drained ridge-furrow beds.',
          actionHi: 'बीबीएफ (मेड़-नाली) पद्धति से जल निकास बनाए रखें।',
        },
        hail: {
          watchWindKmh: 40,
          criticalWindKmh: 52,
          sensitivity: 'moderate',
          damageNoteEn: 'Hail bruises hypocotyls and shreds trifoliate leaves.',
          damageNoteHi: 'ओलों से कोमल तने व पत्तियां फट सकती हैं।',
          actionEn: 'Drain excess water quickly to prevent Pythium damping-off.',
          actionHi: 'खेत से पानी तुरंत निकालें ताकि तना सड़न न हो।',
        },
        heatwave: {
          watchAboveC: 37,
          criticalAboveC: 40,
          damageNoteEn: 'Prolonged dry heat >38°C during June sowing desiccates emerging seedlings.',
          damageNoteHi: 'जून बुवाई के समय >38°C सूखी गर्मी से अंकुरित पौधे सूख सकते हैं।',
          actionEn: 'Sow only after ≥75 mm cumulative monsoon rain or provide protective sprinkler pass.',
          actionHi: 'कम से कम 75 मिमी मानसूनी वर्षा के बाद ही बुवाई करें या हल्का फव्वारा दें।',
        },
      },
      {
        id: 'flowering-pod-set',
        nameEn: 'Flowering & Pod Set (R1–R4)',
        nameHi: 'फूल एवं फली लगना (R1–R4)',
        typicalWindowEn: 'Aug – Sep',
        typicalWindowHi: 'अगस्त – सितंबर',
        criticalMonths: [8, 9],
        frost: {
          watchBelowC: 12.0,
          criticalBelowC: 8.0,
          damageNoteEn: 'Night chill <12°C slows pollination in late hill crops.',
          damageNoteHi: '<12°C रात की ठंड से परागण धीमा पड़ता है।',
          actionEn: 'Normal Kharif monitoring; frost rarely occurs in Aug–Sep.',
          actionHi: 'सामान्य खरीफ निगरानी रखें।',
        },
        hail: {
          watchWindKmh: 36,
          criticalWindKmh: 48,
          sensitivity: 'high',
          damageNoteEn: 'Convective hail strips flowers and knocks off young flat pods.',
          damageNoteHi: 'ओलावृष्टि से फूल व नई चपटी फलियां झड़ जाती हैं।',
          actionEn: 'Spray protective fungicide if stem/pod bruising occurs in humid weather.',
          actionHi: 'नमी वाले मौसम में ओलों से चोट लगने पर फफूंदनाशक छिड़कें।',
        },
        heatwave: {
          watchAboveC: 35,
          criticalAboveC: 38,
          damageNoteEn: 'Mid-season dry spell with Tmax >36°C during flowering causes heavy flower & young pod abortion.',
          damageNoteHi: 'फूल अवस्था में सूखे के साथ >36°C गर्मी से फूल व छोटी फलियां सूखकर झड़ती हैं।',
          actionEn: 'Provide one life-saving protective irrigation (40 mm) if soil moisture drops below 40% RAW.',
          actionHi: 'नमी घटने पर एक जीवन-रक्षक सिंचाई (40 मिमी) अवश्य दें।',
        },
      },
      {
        id: 'pod-maturity',
        nameEn: 'Pod Maturity & Harvest (R7–R8)',
        nameHi: 'फली पकाव एवं कटाई',
        typicalWindowEn: 'Sep – Oct',
        typicalWindowHi: 'सितंबर – अक्टूबर',
        criticalMonths: [9, 10],
        frost: {
          watchBelowC: 6.0,
          criticalBelowC: 2.0,
          damageNoteEn: 'Early winter chill rarely affects mature pods unless wet.',
          damageNoteHi: 'पकी फलियों पर हल्की ठंड का असर नहीं होता।',
          actionEn: 'Harvest at 95% brown pods.',
          actionHi: '95% फलियां भूरी होने पर कटाई करें।',
        },
        hail: {
          watchWindKmh: 30,
          criticalWindKmh: 40,
          sensitivity: 'extreme',
          damageNoteEn: 'Dry soybean pods shatter rapidly under hail/squall winds, spilling seeds onto wet mud.',
          damageNoteHi: 'पकी फलियां ओले-आंधी से फटकर दाने गीली मिट्टी में बिखर जाते हैं।',
          actionEn: 'Harvest promptly when pods turn golden-brown and stack on elevated tarpaulins.',
          actionHi: 'फलियां सुनहरी-भूरी होते ही कटाई कर ऊंचे स्थान पर तिरपाल से ढकें।',
        },
        heatwave: {
          watchAboveC: 36,
          criticalAboveC: 39,
          damageNoteEn: 'Hot dry winds (>38°C) trigger spontaneous pod shattering in standing mature varieties.',
          damageNoteHi: '>38°C शुष्क हवा से खड़ी पकी फसल की फलियां चटक कर झड़ने लगती हैं।',
          actionEn: 'Harvest early morning and avoid dry afternoon threshing speed.',
          actionHi: 'सुबह की हल्की नमी में कटाई करें ताकि फलियां न चटकें।',
        },
      },
    ],
  },
  {
    id: 'cotton',
    nameEn: 'Cotton (Kapas)',
    nameHi: 'कपास (नकदी फसल)',
    seasonEn: 'May – Dec',
    seasonHi: 'मई – दिसंबर',
    defaultStageId: 'squaring-flowering',
    stages: [
      {
        id: 'squaring-flowering',
        nameEn: 'Squaring & Flowering',
        nameHi: 'कलियां एवं फूल बनना',
        typicalWindowEn: 'Jul – Sep',
        typicalWindowHi: 'जुलाई – सितंबर',
        criticalMonths: [7, 8, 9],
        frost: {
          watchBelowC: 10.0,
          criticalBelowC: 6.0,
          damageNoteEn: 'Cool nights (<10°C) arrest square differentiation.',
          damageNoteHi: '<10°C ठंड से नई कलियां (स्क्वायर) बनना बंद हो जाती हैं।',
          actionEn: 'Keep field weed-free and well-drained.',
          actionHi: 'खेत में जल निकास व निराई-गुड़ाई सुचारू रखें।',
        },
        hail: {
          watchWindKmh: 36,
          criticalWindKmh: 48,
          sensitivity: 'high',
          damageNoteEn: 'Hail knocks off floral squares and bruises main stems, inviting bacterial blight.',
          damageNoteHi: 'ओलों से फूल-कलियां झड़ती हैं और तने पर चोट से जीवाणु झुलसा लगता है।',
          actionEn: 'Spray Streptocycline (1 g/10L) + Copper Oxychloride after hail injury.',
          actionHi: 'ओलों के बाद स्ट्रेप्टोसाइक्लिन + कॉपर ऑक्सीक्लोराइड का छिड़काव करें।',
        },
        heatwave: {
          watchAboveC: 38,
          criticalAboveC: 41,
          damageNoteEn: 'Heat >41°C causes severe square & young boll shedding and high thrips pressure.',
          damageNoteHi: '>41°C गर्मी से कलियां व छोटे टिंडे झड़ते हैं और थ्रिप्स कीट बढ़ता है।',
          actionEn: 'Irrigate light-to-moderate and spray 2% Urea + 0.5% ZnSO4 to reduce shedding.',
          actionHi: 'हल्की सिंचाई करें और 2% यूरिया + 0.5% जिंक का छिड़काव कर झड़ना रोकें।',
        },
      },
      {
        id: 'boll-bursting',
        nameEn: 'Boll Development & Bursting',
        nameHi: 'टिंडे पकना एवं कपास खिलना',
        typicalWindowEn: 'Oct – Dec',
        typicalWindowHi: 'अक्टूबर – दिसंबर',
        criticalMonths: [10, 11, 12],
        frost: {
          watchBelowC: 5.0,
          criticalBelowC: 2.0,
          damageNoteEn: 'Frost ≤2°C freezes sap in unopened late bolls, preventing bursting and yellowing lint.',
          damageNoteHi: '≤2°C पाले से बंद टिंडे नहीं खिलते व रेशा पीला पड़ जाता है।',
          actionEn: 'Complete picking of open bolls immediately ahead of cold-wave warnings.',
          actionHi: 'शीतलहर की चेतावनी से पहले खिले कपास की चुनाई तुरंत पूरी करें।',
        },
        hail: {
          watchWindKmh: 32,
          criticalWindKmh: 42,
          sensitivity: 'extreme',
          damageNoteEn: 'Hail + storm winds splatter mud onto open white lint, severely downgrading fiber grade.',
          damageNoteHi: 'ओले-बारिश से खिली रुई में मिट्टी व नमी लगने से गुणवत्ता व भाव आधे रह जाते हैं।',
          actionEn: 'Pick all open cotton bolls urgently before convective storm arrival and dry indoors.',
          actionHi: 'आंधी-ओले से पहले खिले टिंडों की चुनाई तुरंत कर घर के अंदर सुखाएं।',
        },
        heatwave: {
          watchAboveC: 38,
          criticalAboveC: 41,
          damageNoteEn: 'Excessive heat forces premature boll opening with weaker staple strength.',
          damageNoteHi: 'अत्यधिक गर्मी से टिंडे समय से पहले खुलते हैं और रेशा कमजोर रहता है।',
          actionEn: 'Maintain light soil moisture until 50% boll opening.',
          actionHi: '50% टिंडे खुलने तक मिट्टी में हल्की नमी बनाए रखें।',
        },
      },
    ],
  },
];

const RISK_RANK: Record<RiskTier, number> = {
  safe: 0,
  watch: 1,
  high: 2,
  critical: 3,
};

export function maxRiskTier(a: RiskTier, b: RiskTier): RiskTier {
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b;
}

/**
 * Computes effective radiative canopy temperature at dawn.
 * On clear calm nights (WMO <= 1, wind <= 12 km/h), crop canopy cools ~1.8°C below 2m screen air temperature.
 */
export function estimateRadiativeCanopyMin(
  tempMin2m: number,
  weatherCode: number,
  windSpeedKmh: number
): number {
  const isClearNight = weatherCode <= 1;
  const isCalm = windSpeedKmh <= 12;
  const coolingOffset = isClearNight && isCalm ? 1.8 : isClearNight ? 0.8 : 0;
  return Number((tempMin2m - coolingOffset).toFixed(1));
}

function evaluateSingleDayHazards(
  day: WeatherDaily,
  stage: CropStageThreshold,
  evaluationMonth: number
): Omit<DailyCropRiskCell, 'date' | 'dayLabelEn' | 'dayLabelHi'> {
  const windSpeedMax = day.windSpeedMax ?? 16;
  const precipProb = day.precipitationProbability ?? 0;
  const weatherCode = day.weatherCode ?? 2;
  const radiativeCanopyMinC = estimateRadiativeCanopyMin(day.tempMin, weatherCode, windSpeedMax);
  const isSeasonalPeakWindow = stage.criticalMonths.includes(evaluationMonth);

  // 1. Frost / Cold Wave Assessment (uses worst of 2m air min and radiative canopy min)
  const effectiveFrostC = Math.min(day.tempMin, radiativeCanopyMinC);
  let frostTier: RiskTier = 'safe';
  let frostRuleEn = `Tmin ${day.tempMin}°C (Canopy ~${radiativeCanopyMinC}°C) stays safely above ${stage.frost.watchBelowC}°C watch threshold.`;
  let frostRuleHi = `न्यूनतम ताप ${day.tempMin}°C (पत्ती स्तर ~${radiativeCanopyMinC}°C) सुरक्षित सीमा (${stage.frost.watchBelowC}°C से ऊपर) में है।`;

  if (effectiveFrostC <= stage.frost.criticalBelowC) {
    frostTier = 'critical';
    frostRuleEn = `CRITICAL FROST: Canopy/2m min ${effectiveFrostC}°C ≤ ${stage.frost.criticalBelowC}°C damage threshold!`;
    frostRuleHi = `गंभीर पाला खतरा: तापमान ${effectiveFrostC}°C जो नुकसान सीमा (≤${stage.frost.criticalBelowC}°C) से नीचे है!`;
  } else if (effectiveFrostC <= stage.frost.watchBelowC) {
    frostTier = effectiveFrostC <= stage.frost.criticalBelowC + 1.2 ? 'high' : 'watch';
    frostRuleEn = `${frostTier === 'high' ? 'HIGH COLD' : 'FROST WATCH'}: Effective min ${effectiveFrostC}°C ≤ ${stage.frost.watchBelowC}°C watch threshold.`;
    frostRuleHi = `${frostTier === 'high' ? 'उच्च शीत जोखिम' : 'पाला सतर्कता'}: तापमान ${effectiveFrostC}°C, सतर्क सीमा ≤${stage.frost.watchBelowC}°C के भीतर।`;
  }

  const frost: HazardAssessment = {
    hazard: 'frost',
    tier: frostTier,
    observedValueLabel: `${effectiveFrostC}°C`,
    thresholdLabelEn: `Watch ≤${stage.frost.watchBelowC}°C • Critical ≤${stage.frost.criticalBelowC}°C`,
    thresholdLabelHi: `सतर्क ≤${stage.frost.watchBelowC}°C • गंभीर ≤${stage.frost.criticalBelowC}°C`,
    triggeredRuleEn: frostRuleEn,
    triggeredRuleHi: frostRuleHi,
    damageMechanismEn: stage.frost.damageNoteEn,
    damageMechanismHi: stage.frost.damageNoteHi,
    actionProtocolEn: stage.frost.actionEn,
    actionProtocolHi: stage.frost.actionHi,
    isSeasonalPeakWindow,
  };

  // 2. Hail & Convective Squall Assessment
  const isDirectHailCode = weatherCode === 96 || weatherCode === 99;
  const isThunderSquallCode = weatherCode === 95 || weatherCode === 82;
  const isConvectiveProxy = precipProb >= 60 && windSpeedMax >= stage.hail.watchWindKmh;

  let hailTier: RiskTier = 'safe';
  let hailRuleEn = `No hail signal (${windSpeedMax} km/h wind, ${precipProb}% precip) — below ${stage.hail.watchWindKmh} km/h squall threshold.`;
  let hailRuleHi = `ओलावृष्टि संकेत नहीं (हवा ${windSpeedMax} किमी/घं, वर्षा ${precipProb}%) — सुरक्षित।`;

  if (weatherCode === 99 || (isDirectHailCode && stage.hail.sensitivity === 'extreme') || (isDirectHailCode && windSpeedMax >= stage.hail.criticalWindKmh)) {
    hailTier = 'critical';
    hailRuleEn = `CRITICAL HAILSTORM: WMO Code ${weatherCode} + ${windSpeedMax} km/h gusts (${stage.hail.sensitivity.toUpperCase()} stage sensitivity)!`;
    hailRuleHi = `अति-गंभीर ओलावृष्टि: मौसम कोड ${weatherCode} व ${windSpeedMax} किमी/घं हवा (अत्यधिक संवेदनशील चरण)!`;
  } else if (isDirectHailCode || (isThunderSquallCode && windSpeedMax >= stage.hail.criticalWindKmh) || windSpeedMax >= stage.hail.criticalWindKmh) {
    hailTier = stage.hail.sensitivity === 'low' ? 'watch' : 'critical';
    hailRuleEn = `${hailTier === 'critical' ? 'CRITICAL SQUALL / HAIL' : 'CONVECTIVE WATCH'}: ${isDirectHailCode ? 'Hail Code 96' : `Wind ${windSpeedMax} km/h ≥ ${stage.hail.criticalWindKmh} km/h`} threshold.`;
    hailRuleHi = `${hailTier === 'critical' ? 'गंभीर आंधी/ओला खतरा' : 'तूफान सतर्कता'}: ${isDirectHailCode ? 'ओला कोड 96' : `हवा ${windSpeedMax} किमी/घं ≥ ${stage.hail.criticalWindKmh} किमी/घं`} सीमा पार।`;
  } else if (isThunderSquallCode || isConvectiveProxy || windSpeedMax >= stage.hail.watchWindKmh) {
    hailTier = stage.hail.sensitivity === 'extreme' ? 'high' : 'watch';
    hailRuleEn = `${hailTier === 'high' ? 'HIGH LODGING / HAIL RISK' : 'CONVECTIVE WATCH'}: ${isThunderSquallCode ? 'Thunderstorm risk' : `Gusts ${windSpeedMax} km/h`} (Watch ≥${stage.hail.watchWindKmh} km/h).`;
    hailRuleHi = `${hailTier === 'high' ? 'उच्च लॉजिंग/ओला जोखिम' : 'गरज-चमक सतर्कता'}: हवा ${windSpeedMax} किमी/घं (सीमा ≥${stage.hail.watchWindKmh} किमी/घं)।`;
  }

  const hail: HazardAssessment = {
    hazard: 'hail',
    tier: hailTier,
    observedValueLabel: isDirectHailCode ? `Code ${weatherCode} • ${windSpeedMax} km/h` : `${windSpeedMax} km/h`,
    thresholdLabelEn: `Watch ≥${stage.hail.watchWindKmh} km/h or Storm • Critical ≥${stage.hail.criticalWindKmh} km/h / Code 96-99`,
    thresholdLabelHi: `सतर्क ≥${stage.hail.watchWindKmh} किमी/घं • गंभीर ≥${stage.hail.criticalWindKmh} किमी/घं / ओला कोड 96-99`,
    triggeredRuleEn: hailRuleEn,
    triggeredRuleHi: hailRuleHi,
    damageMechanismEn: stage.hail.damageNoteEn,
    damageMechanismHi: stage.hail.damageNoteHi,
    actionProtocolEn: stage.hail.actionEn,
    actionProtocolHi: stage.hail.actionHi,
    isSeasonalPeakWindow,
  };

  // 3. Heatwave & Terminal Heat Assessment
  let heatTier: RiskTier = 'safe';
  let heatRuleEn = `Tmax ${day.tempMax}°C remains below ${stage.heatwave.watchAboveC}°C heat-stress watch.`;
  let heatRuleHi = `अधिकतम ताप ${day.tempMax}°C सतर्क सीमा (${stage.heatwave.watchAboveC}°C) से कम है।`;

  if (day.tempMax > stage.heatwave.criticalAboveC) {
    heatTier = 'critical';
    heatRuleEn = `CRITICAL HEAT THRESHOLD: Tmax ${day.tempMax}°C > ${stage.heatwave.criticalAboveC}°C critical damage limit!`;
    heatRuleHi = `गंभीर ताप सीमा पार: अधिकतम ताप ${day.tempMax}°C > ${stage.heatwave.criticalAboveC}°C नुकसान सीमा!`;
  } else if (day.tempMax >= stage.heatwave.watchAboveC) {
    heatTier = day.tempMax >= stage.heatwave.criticalAboveC - 1.0 ? 'high' : 'watch';
    heatRuleEn = `${heatTier === 'high' ? 'HIGH HEAT STRESS' : 'HEAT WATCH'}: Tmax ${day.tempMax}°C ≥ ${stage.heatwave.watchAboveC}°C watch threshold.`;
    heatRuleHi = `${heatTier === 'high' ? 'उच्च ताप तनाव' : 'गर्मी सतर्कता'}: अधिकतम ताप ${day.tempMax}°C ≥ ${stage.heatwave.watchAboveC}°C सीमा पर।`;
  }

  const heatwave: HazardAssessment = {
    hazard: 'heatwave',
    tier: heatTier,
    observedValueLabel: `${day.tempMax}°C`,
    thresholdLabelEn: `Watch ≥${stage.heatwave.watchAboveC}°C • Critical >${stage.heatwave.criticalAboveC}°C`,
    thresholdLabelHi: `सतर्क ≥${stage.heatwave.watchAboveC}°C • गंभीर >${stage.heatwave.criticalAboveC}°C`,
    triggeredRuleEn: heatRuleEn,
    triggeredRuleHi: heatRuleHi,
    damageMechanismEn:
      isSeasonalPeakWindow && stage.heatwave.seasonalNoteEn
        ? stage.heatwave.seasonalNoteEn
        : stage.heatwave.damageNoteEn,
    damageMechanismHi:
      isSeasonalPeakWindow && stage.heatwave.seasonalNoteHi
        ? stage.heatwave.seasonalNoteHi
        : stage.heatwave.damageNoteHi,
    actionProtocolEn: stage.heatwave.actionEn,
    actionProtocolHi: stage.heatwave.actionHi,
    isSeasonalPeakWindow,
  };

  const overallTier = maxRiskTier(frostTier, maxRiskTier(hailTier, heatTier));
  const activeHazardCount = [frostTier, hailTier, heatTier].filter(t => t !== 'safe').length;

  return {
    tempMin: day.tempMin,
    tempMax: day.tempMax,
    radiativeCanopyMinC,
    windSpeedMax,
    precipProb,
    weatherCode,
    frost,
    hail,
    heatwave,
    overallTier,
    activeHazardCount,
  };
}

function buildScenarioAdjustedDaily(
  baseDaily: WeatherDaily[],
  scenario: StressScenarioPreset
): WeatherDaily[] {
  if (scenario === 'live') return baseDaily;

  return baseDaily.map((d, idx) => {
    if (scenario === 'march-heat') {
      // Simulates a realistic 3-day terminal heatwave peak (>34-37°C) peaking on days 2-4
      const heatCurve = [32, 35, 37, 36, 34, 33, 31];
      const minCurve = [17, 19, 21, 20, 18, 17, 16];
      return {
        ...d,
        tempMax: heatCurve[idx] ?? 35,
        tempMin: minCurve[idx] ?? 18,
        weatherCode: idx >= 1 && idx <= 4 ? 0 : 1,
        precipitationProbability: 5,
        windSpeedMax: idx >= 1 && idx <= 3 ? 24 : 15,
      };
    }

    if (scenario === 'jan-frost') {
      // Simulates a radiative Western Disturbance clear-sky cold wave (Tmin dropping to 1–3°C)
      const minCurve = [4, 2, 1, 2, 3, 5, 6];
      const maxCurve = [18, 16, 15, 17, 19, 21, 22];
      return {
        ...d,
        tempMin: minCurve[idx] ?? 2,
        tempMax: maxCurve[idx] ?? 17,
        weatherCode: 0,
        precipitationProbability: 5,
        windSpeedMax: idx >= 1 && idx <= 3 ? 6 : 11,
      };
    }

    // 'hail-squall'
    const codes = [2, 95, 96, 99, 63, 2, 1];
    const winds = [18, 38, 48, 56, 30, 16, 14];
    const probs = [20, 75, 90, 95, 65, 20, 10];
    return {
      ...d,
      weatherCode: codes[idx] ?? 2,
      windSpeedMax: winds[idx] ?? 20,
      precipitationProbability: probs[idx] ?? 20,
    };
  });
}

function buildFallbackDays(): WeatherDaily[] {
  const now = new Date();
  const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayNamesHi = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(now.getTime() + i * 86400 * 1000);
    return {
      date: dt.toISOString().split('T')[0],
      dayNameEn: i === 0 ? 'Today' : dayNamesEn[dt.getDay()],
      dayNameHi: i === 0 ? 'आज' : dayNamesHi[dt.getDay()],
      tempMax: 31,
      tempMin: 16,
      precipitationProbability: 15,
      weatherCode: 1,
      conditionEn: 'Mainly Clear',
      conditionHi: 'मुख्यतः साफ़',
      icon: 'wb_sunny',
      windSpeedMax: 14,
    };
  });
}

function pickPeakHazard(assessments: HazardAssessment[]): HazardAssessment {
  return assessments.reduce((best, curr) => {
    if (RISK_RANK[curr.tier] > RISK_RANK[best.tier]) return curr;
    return best;
  }, assessments[0]);
}

export function evaluateCropStageRiskMatrix(params: {
  weather: WeatherData;
  cropId: string;
  stageId?: string;
  scenario?: StressScenarioPreset;
  overrideMonth?: number | null;
}): CropStageRiskMatrixReport {
  const crop = CROP_RISK_PROFILES.find(c => c.id === params.cropId) || CROP_RISK_PROFILES[0];
  const stage =
    crop.stages.find(s => s.id === params.stageId) ||
    crop.stages.find(s => s.id === crop.defaultStageId) ||
    crop.stages[0];

  const scenario: StressScenarioPreset = params.scenario || 'live';
  const rawDaily =
    params.weather?.daily && params.weather.daily.length > 0
      ? params.weather.daily.slice(0, 7)
      : buildFallbackDays();

  const defaultMonthFromScenario =
    scenario === 'march-heat'
      ? 3
      : scenario === 'jan-frost'
      ? 1
      : rawDaily[0]?.date
      ? new Date(rawDaily[0].date).getMonth() + 1
      : new Date().getMonth() + 1;

  const evaluationMonth =
    params.overrideMonth && params.overrideMonth >= 1 && params.overrideMonth <= 12
      ? params.overrideMonth
      : defaultMonthFromScenario;

  const adjustedDaily = buildScenarioAdjustedDaily(rawDaily, scenario);

  const days: DailyCropRiskCell[] = adjustedDaily.map(d => {
    const evalDay = evaluateSingleDayHazards(d, stage, evaluationMonth);
    return {
      date: d.date,
      dayLabelEn: d.dayNameEn,
      dayLabelHi: d.dayNameHi,
      ...evalDay,
    };
  });

  const peakFrost = pickPeakHazard(days.map(d => d.frost));
  const peakHail = pickPeakHazard(days.map(d => d.hail));
  const peakHeatwave = pickPeakHazard(days.map(d => d.heatwave));
  const overallPeakTier = maxRiskTier(
    peakFrost.tier,
    maxRiskTier(peakHail.tier, peakHeatwave.tier)
  );

  const crossStageComparison: CrossStageComparisonRow[] = crop.stages.map(st => {
    const stageEvals = adjustedDaily.map(d => evaluateSingleDayHazards(d, st, evaluationMonth));
    const frostTier = stageEvals.reduce<RiskTier>((acc, e) => maxRiskTier(acc, e.frost.tier), 'safe');
    const hailTier = stageEvals.reduce<RiskTier>((acc, e) => maxRiskTier(acc, e.hail.tier), 'safe');
    const heatTier = stageEvals.reduce<RiskTier>((acc, e) => maxRiskTier(acc, e.heatwave.tier), 'safe');
    return {
      stage: st,
      frostTier,
      hailTier,
      heatTier,
      worstTier: maxRiskTier(frostTier, maxRiskTier(hailTier, heatTier)),
    };
  });

  return {
    crop,
    stage,
    evaluationMonth,
    scenario,
    days,
    peakFrost,
    peakHail,
    peakHeatwave,
    overallPeakTier,
    crossStageComparison,
  };
}
