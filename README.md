# Mausam Vaani

**Hyperlocal Weather Intelligence & Agricultural Advisory Platform**

A bilingual (Hindi & English), voice-first weather and farming web app built to turn raw forecast telemetry into practical field decisions. Powered by Next.js 14 (App Router), TypeScript, Google Gemini, Supabase (optional), and multi-model weather data (ECMWF IFS & NOAA GFS via Open-Meteo).

[![Next.js](https://img.shields.io/badge/Next.js-14.2-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4_MD3-38bdf8?logo=tailwind-css)](https://tailwindcss.com/)
[![Gemini Multimodal AI](https://img.shields.io/badge/Google_Gemini-2.5_%2F_2.0_%2F_1.5_Flash-8E75B2?logo=google)](https://ai.google.dev/)
[![Open-Meteo](https://img.shields.io/badge/Weather_Data-ECMWF_IFS_%2B_GFS-orange)](https://open-meteo.com/)
[![Tests](https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest)](./tests)
[![Architecture](https://img.shields.io/badge/Architecture-Dual--Persona_System-green)](#system-architecture)

---

## Why I Built This

Most weather apps are built for city users on fast Wi-Fi who just want to know whether to carry an umbrella. Farmers deal with very different constraints:
1. **Patchy networks**: Edge 2G/3G connections drop packets and stall on heavy external assets.
2. **Hands-free field use**: Tiny tables and menus don't work well outdoors in bright sunlight.
3. **Actionability**: Raw metrics like vapor pressure deficit or pressure trends don't answer "should I spray today?" or "should I irrigate this plot?"

**Mausam Vaani** splits the experience into two modes inside one app:
- **Farmer Portal (`?mode=kisan`)**: High-contrast, voice-first UI for day-to-day field actions, saved farm plots, crop pest & soil photo checks, WhatsApp/SMS alert signups, and local emergency warnings.
- **Agronomy Workspace (`?mode=explorer`)**: Denser telemetry view for researchers and officers — multi-model forecast agreement, Doppler radar, soil water balance, district benchmarking, livestock heat stress, and transit corridor weather.

---

## System Architecture

```mermaid
flowchart TD
    subgraph ClientLayer["Client Layer (Browser & Edge Devices)"]
        UI_Farmer["Farmer Portal\n(Voice-First / High-Contrast / 2G Mode)"]
        UI_Researcher["Agronomy Workspace\n(Multi-Model Telemetry / Doppler Radar / GIS)"]
        WebSpeech["Web Speech API / MediaRecorder"]
        WebAudio["Web Audio API\n(Siren Synthesis / Neural Playback)"]
    end

    subgraph ServerLayer["Next.js 14 App Router (Server Runtime)"]
        Route_Voice["/api/voice-query\n(Audio Transcription & Routing)"]
        Route_Soil["/api/diagnose-soil\n(Multimodal Soil CV Ingestion)"]
        Route_Copilot["/api/copilot\n(Agronomy Knowledge Ingestion)"]
        Route_TTS["/api/tts\n(Parallel Text-to-Speech Streaming)"]
        Route_Geo["/api/reverse-geocode\n(GPS to Administrative District)"]
    end

    subgraph IntelligenceEngine["Intelligence & Reasoning Engine"]
        Orchestrator["AI Resilience Orchestrator"]
        Gemini25["Gemini 2.5 Flash\n(Primary Inference)"]
        Gemini20["Gemini 2.0 Flash\n(Secondary Fallback)"]
        Gemini15["Gemini 1.5 Flash\n(Tertiary Fallback)"]
        OfflineEngine["Deterministic Agronomy Engine\n(Offline Rule-Based Evaluation)"]
    end

    subgraph DataTelemetry["External Telemetry & Data Sources"]
        OpenMeteo["Open-Meteo Ensemble API\n(ECMWF IFS 0.25 deg + NOAA GFS)"]
        RainViewer["RainViewer Global Radar\n(Doppler Reflectivity Mosaics)"]
        IMD_Telemetry["IMD Radar Network\n(Station Coordinates & Coverage Radius)"]
        CacheLayer["Multi-Tier Cache Layer\n(In-Memory & Local Normalized Stores)"]
    end

    UI_Farmer --> WebSpeech
    UI_Farmer --> Route_Soil
    WebSpeech --> Route_Voice
    UI_Researcher --> Route_Copilot
    UI_Researcher --> RainViewer

    Route_Voice --> Orchestrator
    Route_Soil --> Orchestrator
    Route_Copilot --> Orchestrator

    Orchestrator --> Gemini25
    Gemini25 -.->|On Quota / Network Error| Gemini20
    Gemini20 -.->|On Quota / Network Error| Gemini15
    Gemini15 -.->|On Offline / Keyless Failure| OfflineEngine

    UI_Farmer --> OpenMeteo
    UI_Researcher --> OpenMeteo
    OpenMeteo <--> CacheLayer
    Route_TTS --> WebAudio
```

---

## Decoupled Dual-Persona Interfaces

### 1. Farmer Portal — Built for Rural Accessibility

Designed with Material Design 3 guidelines, high contrast ratios, and touch-target accessibility for outdoor environments.

| Feature Module | Technical Implementation | Operational Impact |
|---|---|---|
| **Voice Assistant** | Web Speech API integration with native MediaRecorder audio buffer streaming to Gemini Multimodal AI. Responds via low-latency neural speech streaming. | Hands-free operation directly in field conditions without requiring text entry. |
| **Soil Health Diagnosis** | Client camera capture with client-side image compression; analyzed against standard Soil Health Card physical taxonomy parameters (texture, crusting, organic matter proxies). | Provides immediate visual estimation of soil moisture and structural health before field operations. |
| **Hyperlocal Crop Advisory** | Real-time cross-referencing of root-zone soil moisture (0–1 cm and 1–3 cm), vapor pressure deficit (VPD), and rainfall probability across seasonal cropping cycles. | Direct operational advice: irrigation stop/start, pesticide spray suitability, and harvest timing. |
| **Emergency Alerts** | Standard Common Alerting Protocol (CAP-CP) compliance with color-coded severity grading (Advisory, Watch, Warning). | Step-by-step risk mitigation protocols with synthesized audio warnings. |
| **Low-Bandwidth Mode** | Offline payload minimization stripping non-essential visual assets and prioritizing cached telemetry data. | Ensures uninterrupted advisory functionality across unstable 2G/3G mobile networks. |

---

### 2. Agronomy & Telemetry Workspace — Built for Researchers & District Officers

An analytics workstation delivering high-density meteorological insights, risk modeling, and operational dispatch utilities.

| Feature Module | Technical Implementation | Operational Impact |
|---|---|---|
| **Multi-Model Consensus Telemetry** | Concurrent queries to ECMWF IFS (0.25°) and NOAA GFS models, calculating temperature divergence and precipitation variance. | Provides empirical model agreement scores to measure forecast reliability before issuing alerts. |
| **Interactive Doppler Radar Map** | Leaflet-powered GIS engine integrating live RainViewer radar reflectivity mosaics, wind particle vectors, and coverage rings of 9 primary radar stations. | Visualizes convective storm fronts, precipitation intensity (dBZ), and storm propagation tracks. |
| **Early Warning Broadcast Simulator** | Emulates emergency dissemination pipelines (Cell Broadcast, SMS, and Interactive Voice Response) with standard 853/960 Hz dual-tone alert sirens via Web Audio API. | Validates district-level disaster protocol readiness before severe weather occurrences. |
| **District Agromet Advisory Bulletin** | Automatically compiles comprehensive agro-meteorological advisories formatted to official agricultural meteorology standards with instant print/PDF export. | Streamlines generation and distribution of weekly district advisories to extension workers. |
| **Livestock THI & Labor Safety** | Calculates cattle Temperature-Humidity Index using the National Research Council (NRC) formula, alongside Wet-Bulb Globe Temperature (WBGT) work safety windows. | Prevents dairy heat stress mortality and enforces safe working conditions for outdoor field labor. |
| **Monsoon Deficit Tracker** | Cumulative rainfall tracking against district Long Period Average (LPA) benchmarks, categorizing rainfall into Deficient, Normal, or Excess bands. | Enables early drought detection, groundwater drawdown risk analysis, and contingency planning. |
| **Agricultural Transit Planner** | Route weather calculator evaluating real-time road conditions, precipitation risk, and crosswind hazard across critical transport corridors. | Prevents perishable harvest transit spoilage and mitigates heavy freight transit risks. |
| **Climate AI Research Copilot** | Multi-turn conversational intelligence grounded with live weather telemetry, soil parameters, and established agronomic science frameworks. | Assists agricultural officers in diagnosing microclimate crop anomalies and reviewing regional advisories. |

---

## Core Engineering Highlights

### 1. Cascading Multimodal AI Orchestrator
To ensure zero operational downtime during API quota restrictions, network degradation, or upstream model updates, AI calls route through a cascading fallback state machine:
$$\text{Gemini 2.5 Flash} \longrightarrow \text{Gemini 2.0 Flash} \longrightarrow \text{Gemini 1.5 Flash} \longrightarrow \text{Rule-Based Agronomic Heuristics}$$
If all cloud endpoints are unavailable or if the application is run without API keys, an internal deterministic rule engine evaluates live sensor and weather inputs to deliver validated recommendations.

### 2. Multi-Model Forecast Consensus Algorithm
Rather than relying on a single deterministic weather forecast, the platform evaluates ensemble variance:
- **Temperature Divergence**: $\Delta T = |T_{\text{ECMWF}} - T_{\text{GFS}}|$
- **Precipitation Divergence**: $\Delta P = |P_{\text{ECMWF}} - P_{\text{GFS}}|$
- **Confidence Metric**: Confidence score scales dynamically; when models diverge by $\ge 3^\circ\text{C}$ or $\ge 5\text{ mm}$ precipitation, the platform automatically flags lower forecast certainty.

### 3. Server-Side Parallelized Audio Synthesis & Streaming
Client-side synthetic voices often suffer from unnatural cadence or lack cross-platform consistency. The `/api/tts` service:
- Segments advisory text into semantic sentence units at punctuation boundaries.
- Executes parallel synthesis requests across segmented text blocks.
- Buffers and streams standardized neural audio to the client, backed by an in-memory SHA-256 content-addressable cache to eliminate redundant audio generation.

### 4. Hydration-Safe Dynamic Map Rendering
Integrating Leaflet with Next.js App Router server components typically causes window-undefined hydration mismatches. The system implements dynamic client-side module loading with retina asset path resolution, isolating canvas rendering from the server-side DOM lifecycle.

### 5. Dual-Layer Storage & Normalized Query Cache
An intelligent local caching layer stores location telemetry and model queries with TTL-based expiration. Frequently queried districts resolve in under 5 milliseconds from client cache, drastically reducing external API bandwidth and ensuring offline continuity.

---

## Technology Stack

| Layer | Technologies | Architectural Function |
|---|---|---|
| **Frontend Framework** | Next.js 14.2 (App Router), React 18, TypeScript 5.9 | Server-Side Rendering (SSR), React Server Components, Type Safety |
| **Styling & UI Tokens** | Tailwind CSS 3.4, Material Design 3 Design Tokens | Fluid responsive layouts, high-contrast dark/light surface tokens |
| **Multimodal Intelligence** | Google Generative AI SDK (`@google/generative-ai`) | Multimodal soil image classification, agricultural advisory reasoning |
| **Mapping & GIS** | Leaflet 1.9, OpenStreetMap Tiles, RainViewer API | Real-time radar mosaics, vector geometry, interactive station radius |
| **Audio & Speech Engine** | Web Speech API, Web Audio API, Next.js Server Route (`/api/tts`) | Voice input capture, dual-frequency emergency siren synthesis |
| **Weather Telemetry** | Open-Meteo API (ECMWF IFS 0.25°, NOAA GFS, Air Quality API) | Atmospheric telemetry, soil moisture profiles (0–7 cm), AQI metrics |
| **State Management** | React Context API, LocalStorage persistence | Normalized global state across persona views and offline cache |

---

## Repository Structure

```text
Mausam-Vaani/
├── public/
│   ├── fonts/
│   │   └── material-symbols-outlined.woff2  # Self-hosted icon font (works offline / on 2G)
│   └── images/                              # Crop, soil, satellite fallback & branding assets
├── src/
│   ├── app/                                 # Next.js App Router
│   │   ├── api/
│   │   │   ├── alerts/
│   │   │   │   ├── cap/                     # Live NDMA SACHET CAP 1.2 + optional IMD feed
│   │   │   │   └── subscribe/               # Phone validation & alert subscription endpoint
│   │   │   ├── copilot/                     # Climate research copilot endpoint
│   │   │   ├── crop-recommendations/        # ICAR-grounded crop advisory endpoint
│   │   │   ├── diagnose-crop/               # Crop pest/disease image diagnosis
│   │   │   ├── diagnose-soil/               # Soil photo classification
│   │   │   ├── ews/
│   │   │   │   └── broadcast/               # EWS dispatch (WhatsApp/SMS/IVR/CAP webhook)
│   │   │   ├── reverse-geocode/             # GPS to district/locality lookup
│   │   │   ├── tts/                         # Server-side TTS synthesis & caching
│   │   │   └── voice-query/                 # Audio query transcription & routing
│   │   ├── error.tsx                        # Bilingual app error boundary
│   │   ├── globals.css                      # Tailwind base, @font-face, and UI styles
│   │   ├── layout.tsx                       # Root layout, fonts, and OpenGraph metadata
│   │   ├── not-found.tsx                    # Bilingual 404 page
│   │   ├── page.tsx                         # Main entry switching Farmer / Explorer modes
│   │   ├── robots.ts                        # Robots rules for crawlers
│   │   └── sitemap.ts                       # SEO sitemap generation
│   ├── components/
│   │   ├── explorer/                        # Agronomy & telemetry workspace
│   │   │   ├── AgrometBulletinModal.tsx
│   │   │   ├── CropStageRiskMatrix.tsx
│   │   │   ├── DistrictBenchmarkPanel.tsx
│   │   │   ├── EarlyWarningSimulatorModal.tsx # Loaded only when ?demo=1 is active
│   │   │   ├── ExplorerAlertsCenter.tsx
│   │   │   ├── ExplorerClimateAI.tsx
│   │   │   ├── ExplorerClimateAnalytics.tsx
│   │   │   ├── ExplorerJourneyPlanner.tsx
│   │   │   ├── ExplorerWeatherDashboard.tsx
│   │   │   ├── ExplorerWorkSafety.tsx
│   │   │   ├── InteractiveRadarMap.tsx
│   │   │   ├── LaborWorkWindows.tsx
│   │   │   ├── LivestockThiCard.tsx
│   │   │   ├── MonsoonDeficitTracker.tsx
│   │   │   ├── RouteCorridorPresets.tsx
│   │   │   ├── RouteMapOverview.tsx
│   │   │   ├── SoilWaterBalanceTracker.tsx
│   │   │   ├── ThiScenarioSimulator.tsx
│   │   │   └── WaypointWeatherTable.tsx
│   │   ├── kisan/                           # Farmer portal
│   │   │   ├── CropPestDiagnosisCard.tsx
│   │   │   ├── FarmActionCalendar.tsx
│   │   │   ├── KisanAlerts.tsx
│   │   │   ├── KisanCropAdvisory.tsx
│   │   │   ├── KisanHome.tsx
│   │   │   ├── KisanLandSetup.tsx
│   │   │   ├── KisanVoiceAssistant.tsx
│   │   │   ├── MyPlotsBar.tsx
│   │   │   ├── WhatsAppAlertSubscriptionCard.tsx
│   │   │   └── land-setup/                  # Split land-setup subcomponents & voice parser
│   │   │       ├── SoilHealthCardPanel.tsx
│   │   │       ├── SoilPhotoScanner.tsx
│   │   │       ├── SoilTypeGrid.tsx
│   │   │       ├── WaterAndAreaSidebar.tsx
│   │   │       └── landVoiceParser.ts
│   │   ├── AuthModal.tsx                    # Optional Supabase sign-in modal
│   │   ├── Header.tsx                       # Persona switcher & location search
│   │   ├── MobileNavDrawer.tsx              # Mobile drawer navigation
│   │   ├── NetworkBanner.tsx                # Offline / degraded network banner
│   │   ├── ShareableAdvisoryBar.tsx         # Quick advisory sharing controls
│   │   ├── ShareableAdvisoryModal.tsx       # PNG / text advisory card generator modal
│   │   ├── Sidebar.tsx                      # Desktop navigation sidebar
│   │   └── WhatIfYieldWaterCalculator.tsx   # Irrigation & crop switch calculator
│   ├── context/
│   │   ├── AppContext.tsx                   # Global state (weather, mode, plots, alerts, demo flag)
│   │   └── hooks/                           # Split state hooks (cloud sync, plots, speech, weather)
│   │       ├── soilDefaults.ts
│   │       ├── useCloudSync.ts
│   │       ├── useFarmPlots.ts
│   │       ├── useSpeechControls.ts
│   │       └── useWeatherAndAlerts.ts
│   ├── lib/
│   │   ├── advisoryCardGenerator.ts         # Shareable WhatsApp/PNG advisory cards
│   │   ├── agrometBulletinGenerator.ts      # Printable district agromet bulletin
│   │   ├── aiCopilotService.ts              # Copilot query orchestration
│   │   ├── alertService.ts                  # Heat stress (THI/WBGT) & alert rules
│   │   ├── alertSubscriptionService.ts      # Phone normalization & subscription sync
│   │   ├── apiFallbackHelper.ts             # Resilient fetch & fallback helpers
│   │   ├── cacheService.ts                  # TTL caching layer
│   │   ├── capBuilder.ts                    # Bilingual CAP 1.2 XML generator
│   │   ├── climateAnalyticsArchive.ts       # Historical archive helpers & baselines
│   │   ├── climateAnalyticsData.ts          # Climate analytics reference datasets
│   │   ├── climateAnalyticsService.ts       # Historical archive, GDD, consensus & benchmarks
│   │   ├── cropAdvisorService.ts            # ICAR baseline crop recommendations
│   │   ├── cropStageRiskData.ts             # Crop stage sensitivity definitions
│   │   ├── cropStageRiskService.ts          # Crop stage weather risk matrix
│   │   ├── districtBenchmarkService.ts      # District-to-district climate benchmarks
│   │   ├── evapotranspirationService.ts     # FAO-56 Penman-Monteith & Hargreaves ET0
│   │   ├── farmCalendarService.ts           # 7-day spray / irrigation / fertilizer / harvest guide
│   │   ├── fetchWithTimeout.ts              # Shared fetch timeout wrapper for API routes
│   │   ├── geminiHelper.ts                  # Gemini model fallback chain
│   │   ├── imageUtils.ts                    # Client-side image compression
│   │   ├── indiaLocations.ts                # Indian district & station index
│   │   ├── journeyWeatherService.ts         # Route corridor weather calculation
│   │   ├── mediaValidation.ts               # Base64 image/audio validation helpers
│   │   ├── monsoonDeficitService.ts         # Monsoon LPA deficit tracking math
│   │   ├── persistenceService.ts            # Local + Supabase persistence for plots/settings
│   │   ├── rateLimit.ts                     # In-memory API rate limiter
│   │   ├── speechService.ts                 # Speech recognition & TTS playback helpers
│   │   ├── supabaseClient.ts                # Optional Supabase browser client
│   │   ├── translations.ts                  # EN / HI UI strings
│   │   ├── ttsProvider.ts                   # TTS provider selection (Google / Bhashini)
│   │   ├── useVoiceCopilot.ts               # Voice copilot React hook
│   │   ├── weatherService.ts                # Open-Meteo ensemble fetch & normalization
│   │   └── whatIfCalculatorService.ts       # What-if irrigation & crop economics math
│   └── types/
│       └── index.ts                         # Shared TypeScript interfaces
├── supabase/
│   └── schema.sql                           # Optional Postgres schema & RLS policies
├── tests/
│   ├── api/
│   │   ├── aiAndVoiceRoutes.test.ts         # Integration tests for AI & voice routes
│   │   └── routes.test.ts                   # Integration tests for API routes
│   └── lib/                                 # Unit tests for pure calculation services
├── next.config.mjs
├── package.json
├── tailwind.config.js
├── tsconfig.json
└── vitest.config.mts
```

---

## Getting Started

### Prerequisites
- **Node.js** 18.17+ (CI uses Node 24)
- **npm** 9+

### Run locally
1. Clone and install:
   ```bash
   git clone https://github.com/AnimeshForged/Mausam-Vaani.git
   cd Mausam-Vaani
   npm install
   ```

2. Optional `.env.local` setup:
   The app runs fine out of the box with Open-Meteo data and built-in rule-based fallbacks. If you want live AI, cloud sync, or real alert dispatch, add only the keys you plan to use to `.env.local`:
   - **AI**: `GEMINI_API_KEY` (and optional `GEMINI_MODEL`)
   - **Supabase sync & auth**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (apply [`supabase/schema.sql`](./supabase/schema.sql) in your Supabase SQL editor)
   - **Alerts & TTS**: `IMD_API_KEY`, `TTS_PROVIDER` (with Google Cloud TTS or Bhashini keys), and any EWS provider keys you want (`MSG91_*`, `TWILIO_*`, `FAST2SMS_API_KEY`, `WHATSAPP_CLOUD_*`, `EXOTEL_*`, or webhook URLs + optional `EWS_ADMIN_KEY`)
   - **Site URL (for OpenGraph tags)**: `NEXT_PUBLIC_SITE_URL`

3. Start the dev server:
   ```bash
   npm run dev
   ```

4. Useful URLs:
   - Default entry: [http://localhost:3000](http://localhost:3000)
   - Farmer Portal: [http://localhost:3000/?mode=kisan](http://localhost:3000/?mode=kisan)
   - Agronomy Workspace: [http://localhost:3000/?mode=explorer](http://localhost:3000/?mode=explorer)
   - **Demo Simulator Mode**: [http://localhost:3000/?mode=explorer&demo=1](http://localhost:3000/?mode=explorer&demo=1) — unlocks the Early Warning Broadcast Simulator modal inside the Alerts Center (kept hidden and lazily loaded unless `?demo=1` is set).

### Scripts
```bash
npm test            # Run Vitest unit and API route tests
npm run test:watch  # Run tests in watch mode
npm run lint        # ESLint check
npm run build       # Production build
npm start           # Serve production build
```

---

## Technical Constraints & Considerations

- **Optical Soil Analysis Scope**: The smartphone computer vision diagnosis provides indicative classification of surface moisture, texture, and structural compaction. It is engineered as a preliminary field triage tool and does not replace chemical laboratory spectroscopy (e.g., precise nitrogen, phosphorus, potassium, and pH quantification).
- **Acoustic Noise in Field Environments**: Field recordings during windy atmospheric conditions or near diesel machinery can introduce background noise; client-side audio normalization and Web Audio gain stages mitigate distortion before transcription.
- **Radar Coverage Horizons**: Doppler reflectivity mosaics depend on coverage radii from active IMD radar stations (typically 150 km to 250 km radius); deep inland or high-altitude terrain outside station lines-of-sight relies on satellite precipitation estimates.

---

## Engineering Roadmap

- [ ] **Vernacular Speech Models**: Integration with specialized low-resource language acoustic models for extended dialectal phoneme recognition.
- [ ] **Progressive Web App (PWA) Offline Sync**: Background service worker synchronization enabling full offline advisory caching and transactional queue replay upon reconnection.
- [ ] **IoT & LoRaWAN Probe Telemetry**: Ingestion gateways for field-deployed low-power capacitance soil moisture sensors and private automated weather stations (AWS).
- [ ] **Multispectral Satellite Imagery Integration**: Incorporating Sentinel-2 Normalized Difference Vegetation Index (NDVI) layers to monitor crop canopy vigor and localized drought anomalies.

---

## License

This project is licensed under the terms of the [ISC License](./LICENSE).
