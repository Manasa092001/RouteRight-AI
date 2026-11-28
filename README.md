# RouteRight AI 2.0

**The right road for the right vehicle — a Vehicle Accessibility Intelligence Layer for Navigation Platforms.**

> **Watch the Official Demonstration Video (Google Gemini 4 Sprints — Bangalore Edition):**  
> https://youtu.be/FVLOFVeP4XM

RouteRight AI 2.0 is a standalone proof-of-concept full-stack web application that enhances existing navigation routes with vehicle-specific road accessibility intelligence. Rather than attempting to recreate Google Maps or requiring compulsory road photographs, users simply enter a starting location (or use current GPS), enter any destination, and pick one of six motorized vehicle classes (**Motorcycle / Scooter**, **Auto-rickshaw**, **Car / SUV**, **Bus**, **Truck**, **Ambulance**). RouteRight AI automatically retrieves real-world candidate routes from **OpenStreetMap (Nominatim + OSRM)**, evaluates vehicle-specific road suitability using road attributes, community Road Memory, **Gemini Decision 1 (`gemini-decision-1`)**, and **Gemini 4 Neon (`gemini-4-neon`)**, clearly separates **Verified Restrictions**, **AI Predictions**, and **Unknown Conditions**, and lets drivers begin turn-by-turn guidance or hand off to external maps. Road photograph scanning is available as an **optional community contribution** feature.

---

## Phase 1–4 Capabilities

- **Phase 4 Smart Emergency Corridor & Real-Time Multilingual Alerts:**
  - **Ambulance Operator View (`/?tab=emergency&view=operator`):** Authorized demonstration-only dispatch (real-world emergency activation disabled until official authority verification), ambulance-compatible route confirmation, simulated ambulance movement, live route switching with automatic corridor recalculation, active alerted driver count, and one-click journey end/cancellation.
  - **Participating Driver View (`/?tab=emergency&view=driver`):** Real-time **Server-Sent Events (SSE)** alerts delivered independently in each driver's own preferred language (e.g., Hindi, Tamil, Arabic RTL, Spanish) with demonstration distance, ETA, safe give-way instructions, optional chime, and Web Speech API voice announcements.
  - **Deterministic Corridor Targeting:** Alerts only participating drivers ahead on the confirmed route in the forward direction; excludes drivers on unrelated roads or behind the ambulance; auto-expires alerts when passed, rerouted, ended, or when location data becomes stale.
  - **User-Defined Default Language & RTL Support:** Searchable first-launch and Settings language selector across 18 Indian & international languages + custom language requests, persisted in `localStorage` across sessions (never hardcoded to English), with validated cached urgent safety translations and transparent fallback.
- **Road Scan:** Upload 1–5 local road photos, capture live camera images on supported devices, fetch authorized online road images, or test with built-in sample photographs.
- **Gemini Decisions API Pre-Screening (`gemini-decision-1`):** Evaluates road vs. non-road validation, visible obstacles, narrow passages, road surface condition, and visual uncertainty in a zero-output-token pass using calibrated API-returned confidence scores. Fast-rejects high-confidence non-road images, escalates road/low-confidence/conflicting cases to Gemini 4 Neon, and falls back gracefully if Decisions API is unavailable.
- **Improved Six-Vehicle Intelligence (`gemini-4-neon`):** Explicitly distinguishes **Motorcycle / Scooter** (motorized two-wheelers — never bicycles), **Auto-rickshaw**, **Car / SUV**, **Bus**, **Truck**, and **Ambulance**, separating every vehicle evaluation into **Physical Accessibility**, **Legal Accessibility** (never assuming unsigned highway bans), and **Operational Safety**.
- **Phase 3 Intelligent Vehicle-Aware Navigation:**
  - Interactive **Leaflet + OpenStreetMap** map powered by a clearly labelled **Metro District Demonstration Road Network** (`demonstration_graph`) when Google Maps Routes API credentials are unavailable — never presenting simulated distances or times as live traffic.
  - **Dynamic Graph-Based Routing Engine (`server/services/vehicleRoutingEngine.ts`):** Enumerates candidate corridors and dynamically scores them using vehicle category, verified physical/legal restrictions, operational hazards, evidence freshness, and unverified segment penalties. Excludes verified incompatible segments and reports `verificationRequired` instead of recommending unsafe routes.
  - **Road Intelligence Integration:** Geographically matches verified user-supplied coordinates and explicitly named road observations, human feedback overrides, and live field reports into route rankings, displaying evidence coverage % and unverified segments.
  - **Predictive Bottleneck Detection & Live Re-Ranking:** Highlights narrow passages, temporary obstructions, road damage, and heavy-vehicle restrictions, and allows new field reports to immediately trigger dynamic route reevaluation.
  - **Emergency & Last-Mile Accessibility:** Provides ambulance-specific bottleneck warnings, mandatory non-guarantee safety notices, and graph-supported last-mile staging points (e.g., Civic Center Square for Heritage Old Town Clinic) when the final approach is inaccessible.
  - **Explainable Route Recommendations (`server/services/geminiRouteExplainer.ts`):** Uses **Gemini 4 Neon** (with transparent deterministic fallback) to explain why the recommended route is preferred, list key warnings, and provide a verification checklist.
- **Explainable AI & Decision Trace:** Displays supporting visual evidence, detected hazards, missing information, verification requirements, simple driver warnings, and an expandable **AI Decision Trace** listing actual models used, processing stages, calibrated Decisions API probabilities, and escalation notes.
- **Intelligent Road Memory:** Persists observation IDs, SHA-256 image hashes, timestamps, models used, road characteristics, vehicle compatibility results, verification status, optional user-supplied coordinates (never fabricated), and strictly separated human field corrections.
- **Safety Guardrails:** Never asks for technical vehicle dimensions, never fabricates measurements or GPS coordinates, does not reject vehicles solely for visible overhead wires/trees/parked vehicles, and never guarantees ambulance route safety from photographs or demonstration maps alone.
- **Reproducible Kaggle Notebook:** Includes [`notebooks/routeright_ai_phase3_demo.ipynb`](./notebooks/routeright_ai_phase3_demo.ipynb) demonstrating Gemini intelligence and dynamic vehicle-aware routing using Kaggle Secrets.

---

## Project Structure

```text
├── server.ts                            # Express entry point (API + Vite dev / production dist)
├── server/
│   ├── config/appConfig.ts              # Centralized Gemini model, cache, upload, and port settings
│   ├── routes/
│   │   ├── roadScanRoutes.ts            # /api/road-scan/analyze, /fetch-url, /config
│   │   └── intelligenceRoutes.ts        # /api/intelligence, /api/feedback, /api/reports
│   ├── services/
│   │   ├── geminiDecisionsService.ts    # Server-side @google/genai Decisions API (gemini-decision-1)
│   │   ├── geminiRoadAnalyzer.ts        # Server-side @google/genai multimodal analyzer (gemini-4-neon)
│   │   ├── analysisCache.ts             # In-memory TTL/LRU content-hash cache
│   │   └── intelligenceStore.ts         # Persistent JSON store (AI vs. human collections)
│   └── utils/
│       ├── imageHash.ts                 # SHA-256 content hashing
│       ├── logger.ts                    # Sanitized structured logger (never logs keys or raw images)
│       └── urlGuard.ts                  # SSRF-safe online road image fetcher
├── shared/
│   ├── roadTypes.ts                     # Shared TypeScript domain interfaces & vehicle catalog
│   ├── roadValidation.ts                # Zod schemas & safety invariant enforcement
│   └── roadValidation.test.ts           # Unit tests for validation & safety guardrails
├── src/
│   ├── App.tsx                          # Root application shell
│   ├── data/sampleImages.ts             # Client-side sample road photographs & image compression
│   ├── services/apiClient.ts            # Typed frontend API client
│   └── components/
│       ├── common/                      # VehicleIcon, StatusIndicator, SafeRoadImage
│       ├── layout/                      # 3-zone top bar & mobile bottom navigation
│       ├── roadScan/                    # ImageIntakePanel, CameraCaptureModal, ScanResultsPanel, FeedbackModal
│       ├── navigate/                    # Phase 2 Google Maps readiness view
│       ├── reportRoad/                  # Standalone driver field reporting form
│       └── intelligence/                # Filterable AI vs. Human Road Intelligence ledger
├── Design.md                            # System architecture & guardrail documentation
├── Dockerfile                           # Production container image for Google Cloud Run
└── .env.example                         # Environment variable template
```

---

## Local Setup

### Prerequisites

- Node.js 22+
- A Gemini API key configured as `GEMINI_API_KEY` (server-side only)

### Steps

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and configure your server-side environment variables:
   ```bash
   cp .env.example .env
   ```
   - `GEMINI_API_KEY`: Your server-side Gemini API key (never prefix with `VITE_`).
   - `GEMINI_MODEL`: Optional image-capable model override (defaults to `gemini-4-hydrogen`).
   - `PORT`: Server listening port (defaults to `3000`).
3. Run unit tests:
   ```bash
   npm test
   ```
4. Start the full-stack development server on port 3000:
   ```bash
   npm run dev
   ```
5. Build for production and type-check:
   ```bash
   npm run lint
   npm run build
   npm start
   ```

---

## Deployment Preparation (Cloud Run & Platform-Independent Node.js Hosting)

> Note: Do not deploy without explicit approval. RouteRight AI has zero lock-in to Google Cloud Run and runs on any standard Node.js 22+ or Docker host.

RouteRight AI is structured for stateless/containerized deployment:

- Reads `PORT` automatically from the environment (`server/config/appConfig.ts`).
- Exposes a lightweight readiness/liveness probe at `GET /api/health`.
- Keeps `GEMINI_API_KEY` strictly in server environment variables / secret managers (never in frontend bundles).
- Includes ready-to-use deployment configurations:
  - [`Dockerfile`](./Dockerfile) — Multi-stage Node 22 Alpine container image.
  - [`deploy/cloudrun.yaml`](./deploy/cloudrun.yaml) — Google Cloud Run Knative service template.
  - [`render.yaml`](./render.yaml) — Render.com Node.js web service blueprint (no Cloud Run dependency).
  - [`fly.toml`](./fly.toml) — Fly.io container deployment configuration.

### Example Cloud Run Deployment Commands (optional, when approved)

```bash
gcloud builds submit --tag gcr.io/YOUR_PROJECT_ID/routeright-ai
gcloud run deploy routeright-ai \
  --image gcr.io/YOUR_PROJECT_ID/routeright-ai \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,GEMINI_MODEL=gemini-4-neon,GEMINI_DECISION_MODEL=gemini-decision-1" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

### Example Local Docker Verification

```bash
docker build -t routeright-ai .
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key -e GEMINI_MODEL=gemini-4-neon routeright-ai
```

---

## Data Sources & Known Limitations

### Actual Data Sources Used
- **Vehicle-Specific Routing:** [Valhalla OpenStreetMap Router](https://valhalla1.openstreetmap.de) (`motorcycle`, `auto`, `bus`, `truck` costing profiles) with automatic fallback to [OSRM](https://router.project-osrm.org) when Valhalla is unavailable.
- **Real-World Place Search:** [Photon (Komoot OSM)](https://photon.komoot.io) + [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org) with address normalization and progressive query fallback (or official Google Places API when `GOOGLE_MAPS_API_KEY` is configured).
- **Road Attributes:** [OpenStreetMap Overpass API](https://overpass-api.de) (`width`, `lanes`, `highway`, `surface`, `smoothness`, `oneway`, `motor_vehicle`, `motorcycle`, `hgv`, `bus`, `maxheight`, `maxwidth`, `maxweight`), protected by sequential rate-limited scheduling, request deduplication, shared spatial-tile caching, and exact road-segment verification.
- **Map Rendering:** Leaflet + OpenStreetMap tiles (`© OpenStreetMap contributors`).
- **Multimodal & Route AI:** Google Gemini API (`gemini-decision-1` + `gemini-4-neon`) via `@google/genai` (server-side only).

### Transparent Limitations
- **No Live Traffic Telemetry:** Travel times from Valhalla/OSRM are estimated free-flow durations, not live traffic-aware ETAs.
- **Unverified / Missing OSM Attributes:** Many roads in OpenStreetMap lack explicit `width`, `maxheight`, or `maxweight` tags; RouteRight AI explicitly reports missing attributes as *Unknown / Unverified Conditions* rather than inferring exact meter dimensions from road classification alone.
- **No Automated Street-View Scraping:** RouteRight AI never scrapes Google Maps or third-party street imagery. Visual road evidence comes solely from optional user-contributed photos or authorized URLs.
- **Heuristic Accessibility Scores:** Displayed scores (`0–100`) are heuristic accessibility assessments, not validated safety probabilities.
- **Real-World Emergency Mode Disabled:** Smart Emergency Corridor operates strictly in Simulated Demonstration Mode until official dispatch authority verification is integrated.

---

## Documentation

## Hackathon Release Highlights (Google Gemini 4 Sprints — Bangalore Edition)

- **Real Road Photograph Analysis (`Gemini 4 Neon` + `Gemini Decision 1`):** Evaluates real Bengaluru street photographs (privacy-safe copies with license plates, house numbers, and pedestrians masked and EXIF/GPS metadata stripped) for apparent width, driving space, parked vehicles, road surface damage, construction debris, entrance ramps, turning restrictions, and visible obstacles across all six motorized vehicle categories. Communicates honest uncertainty (`Likely` / `Uncertain`) when visual evidence is insufficient rather than inventing exact measurements.
- **Vehicle-Aware Congestion Management:** Evaluates candidate routes deterministically across **Motorcycle, Auto-rickshaw, Car/SUV, Bus, Truck, and Ambulance** using Green (Suitable), Orange (Caution/Uncertain), and Red (Incompatible) classifications. By guiding vehicles toward suitable roads, RouteRight AI aims to reduce avoidable local bottlenecks and improve traffic distribution — without claiming to eliminate urban congestion or integrate live commercial traffic telemetry.
- **Targeted Smart Emergency Corridor (Simulation):** Demonstrates route-aware ambulance notifications across four clear stages (**Advance Warning**, **Proximity Alert**, **Ambulance Passed**, and **Corridor Cleared**) that target only relevant participating drivers travelling along the ambulance's affected route. **Unaffected traffic on unrelated roads is not unnecessarily alerted and continues moving normally.** Real-world emergency dispatch remains disabled (`403 REAL_EMERGENCY_DISABLED`).
- **Seven-Language Accessibility & Natural Navigation Voice (91 Verified Audio Assets):** Hybrid voice engine supporting **English (India), Kannada, Hindi, Tamil, Telugu, Marathi, and Arabic** with **91 verified bundled native-pronunciation MP3 audio assets** (`28` emergency corridor alerts + `63` navigation guidance prompts). Includes natural Indian English pronunciation, a speech-only Bengaluru road-name pronunciation dictionary (preserving original UI text), context-aware abbreviation expansion, strict emergency audio priority, and native regional neural voices without using an English voice for regional text.
- **Responsible AI Limitations:** Deterministic physical/legal checks always precede AI; Gemini never fabricates road widths or overrides verified restrictions; zero patient data is collected; no red-light crossing or unsafe maneuvers are ever instructed; all Gemini API calls run exclusively server-side with per-IP rate limiting.

## Smart Emergency Corridor 2.0 (v2.3.0)

- **Integrated Ambulance Activation in Navigate:** Selecting **Ambulance** on the Navigate page unlocks an opt-in **Smart Emergency Corridor 2.0 (Simulated Demo)** control panel. Selecting Ambulance alone never broadcasts alerts; an authorized demonstration operator must explicitly activate the journey.
- **Predictive Moving Corridor (Banashankari → Jayanagar → Sri Jayadeva Hospital):** Deterministic route-distance calculations move a forward notification corridor along the confirmed route (never a circular radius), excluding unrelated parallel roads, opposite-direction traffic, drivers behind the ambulance, and stale GPS (>120 s).
- **Multi-Stage Configurable Thresholds:** Example demonstration thresholds of **2.0 km (Stage 1 — Advance Warning)**, **300 m (Stage 2 — Proximity Alert)**, and **Stage 3 — Cleared** (auto-clear on pass or journey end), explicitly labelled as configurable demonstration thresholds and not validated emergency standards.
- **Alerts During Normal Navigation:** A global SSE listener (`GlobalEmergencyAlertBanner`) delivers localized Stage 1/2/3 alerts directly inside the normal **Navigate** page in each driver's own saved default language (independent of the operator's language) while preserving their active navigation route.
- **Safety & Privacy Guardrails:** Real-world live emergency broadcasting remains disabled (`403`), no patient data is collected, traffic signals are never controlled, clearance is never guaranteed, and drivers are instructed to give way only when safe and lawful without crossing red signals.

See [`Design.md`](./Design.md) for the full system architecture, safety invariants, data provenance model, and Phase 2 Google Maps integration plan.
