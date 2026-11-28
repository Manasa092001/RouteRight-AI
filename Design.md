# RouteRight AI 2.0 — System Design & Architecture

**Tagline:** *The right road for the right vehicle.*  
**Positioning:** Standalone proof-of-concept **Vehicle Accessibility Intelligence Layer** designed to enhance existing navigation platforms (currently powered by authorized **OpenStreetMap Nominatim + OSRM** candidate routing when Google Maps Platform API keys are unavailable, with zero scraping and no fabricated integration claims).  
**Scope:** Real-World Vehicle-Aware Navigation (primary workflow), Smart Emergency Corridor with Real-Time SSE Multilingual Notifications, User-Defined Default Language (18+ Indian & International languages + RTL), Optional Community Road Photo Analysis (`gemini-decision-1` + `gemini-4-neon`), and Separated AI vs. Human Road Memory.

---

## 1. Product Objective & Core Safety Principles

RouteRight AI helps drivers, fleet operators, and emergency dispatch planners assess whether an unfamiliar road is practically passable for a specific vehicle class using one or more road photographs.

### Non-Negotiable Safety & Accuracy Guardrails

1. **No Technical Vehicle Dimension Inputs:** Users pick from six recognizable vehicle classes (**Bike / Scooter**, **Auto-rickshaw**, **Car**, **Bus**, **Truck**, **Ambulance**) using large icons and plain language.
2. **Non-Road Rejection:** Unrelated photographs (indoor scenes, food, portraits, documents, screenshots) are explicitly identified (`isRoadImage: false`) and rejected without generating fabricated vehicle ratings.
3. **No Fabricated Measurements or Coordinates:** The Gemini prompt and validation layer prohibit inventing lane widths, weight limits, legal signs, or GPS coordinates unless explicitly legible on a sign in the photograph.
4. **Proportional Handling of Temporary Factors:** Parked vehicles and overhead wires do not automatically cause a blanket red rejection across all vehicles; temporary width reductions are differentiated from permanent structural walls.
5. **Ambulance Safety Invariant:** Photographs alone **never** guarantee ambulance route safety. Both the Gemini system instruction and `shared/roadValidation.ts` (`enforceRoadSafetyInvariants`) enforce explicit emergency verification warnings and prevent overconfident guarantees when high-severity hazards are present.
6. **Strict Provenance Separation (AI vs. Human):** AI observations (`aiObservations`), human classification corrections (`humanFeedback`), and standalone driver reports (`fieldReports`) are persisted in separate collections and displayed in distinct UI blocks so original AI predictions remain auditable and unmutated.
7. **Simulated vs. Live Navigation Clarity:** Phase 1 does not call paid Google Maps APIs and never fabricates live routes, ETAs, or GPS coordinates. The **Navigate** tab explicitly frames its Phase 2 Google Maps readiness while surfacing real saved road intelligence.

---

## 2. High-Level Architecture

```text
Browser (React 19 + Tailwind CSS v4)
  ├── Road Scan        (Upload / Camera / Online URL / Sample Photos)
  ├── Navigate         (Vehicle Selector + Phase 2 Google Maps Readiness)
  ├── Report Road      (Human Field Observation Form)
  └── Road Intelligence(Separated Ledger: AI Scans | Human Corrections | Field Reports)
          │
          │ HTTPS JSON over /api/* (API keys never touch client)
          ▼
Express Server (server.ts — Port 3000 / Cloud Run PORT)
  ├── server/config/appConfig.ts        Centralized model & limit configuration
  ├── server/utils/logger.ts            Structured logger with secret & image redaction
  ├── server/utils/imageHash.ts         SHA-256 deterministic image-set hashing
  ├── server/utils/urlGuard.ts          SSRF-hardened authorized online image fetcher
  ├── server/services/analysisCache.ts  In-memory TTL + LRU road scan cache
  ├── server/services/geminiRoadAnalyzer.ts
  │     └── @google/genai (server-side, responseSchema, retry + backoff)
  ├── server/services/intelligenceStore.ts
  │     └── server/data/intelligence-store.json (atomic writes, 3 collections)
  └── shared/roadValidation.ts          Zod schemas + safety invariant enforcement
```

---

## 3. Feature Architecture

### 3.1 Road Scan (`src/components/roadScan/` + `server/routes/roadScanRoutes.ts`)

- **Multi-Image Intake (`ImageIntakePanel.tsx`):** Accepts 1–5 road photographs via local file upload, drag-and-drop, rear-facing camera capture (`CameraCaptureModal.tsx`), authorized online image URL (`/api/road-scan/fetch-url`), or built-in real sample test photographs (`src/data/sampleImages.ts`).
- **Two Explicit Analysis Modes:**
  - **Independent Roads (Default — `analysisMode: 'independent'`):** Analyzes every uploaded photograph with its own separate Gemini multimodal API call, its own cache entry, its own persisted `AiRoadObservationRecord`, and its own UI result card (displaying its thumbnail, filename, verified MIME/size, hazards, and six-vehicle breakdown). When multiple photographs are uploaded, renders a responsive `ScanComparisonTable.tsx` above the individual cards.
  - **Same Road, Multiple Angles (`analysisMode: 'combined'`):** Explicitly opted-in by the user to combine multiple perspectives of the exact same road segment into a single unified assessment.
- **Original Byte Preservation (`src/data/sampleImages.ts` & `server/utils/imageHash.ts`):** Client uploads up to 4 MB are read directly via `FileReader` to preserve original bytes and MIME types (`image/jpeg`, `image/png`, `image/webp`); oversized files are downscaled cleanly. On the server, `extractBase64FromDataUrl` decodes the binary `Buffer`, verifies JPEG/PNG/WebP magic-byte signatures, computes exact byte length, and calculates the raw binary SHA-256 digest before sending to Gemini.
- **Collision-Free Caching (`server/services/analysisCache.ts` & `server/utils/imageHash.ts`):** Every cache key incorporates the unique binary image SHA-256 digest, verified MIME type, resolved Gemini model ID (`gemini-3.1-flash-lite` or configured model), centralized prompt version (`ROAD_SCAN_PROMPT_VERSION`), and `analysisMode`. Different photographs can never collide in cache, while repeated identical scans still conserve API quota.
- **Structured Gemini Inference (`server/services/geminiRoadAnalyzer.ts`):** Uses `@google/genai` with `responseMimeType: "application/json"` and an explicit `responseSchema` covering scene summary, road character, surface condition, turning/visibility, hazards (`temporaryFactor`, `severity`, `evidence`), and all 6 vehicle assessments (`green`, `amber`, `red`). Non-road photographs are rejected independently (`isRoadImage: false`) with zero vehicle ratings.
- **Error & Quota Handling:** Classifies missing API key (`503`), permission errors (`403`), quota exhaustion (`429`), invalid model (`404`), and transient upstream errors (`502`) with exponential backoff retries on transient failures and actionable UI guidance.

### 3.2 Human Feedback & Field Reports (`FeedbackModal.tsx`, `ReportRoadView.tsx`)

- **Inline Corrections:** Every vehicle assessment card in a Road Scan result offers a `"Correct <Vehicle>"` control opening `FeedbackModal.tsx`. Submissions call `POST /api/feedback` and append a `HumanFeedbackRecord` linked by `observationId` without altering `AiRoadObservationRecord`.
- **Standalone Field Reports:** Drivers can directly report road hazards and vehicle suitability in **Report Road** (`POST /api/reports`), stored in `fieldReports`.

### 3.3 Road Intelligence (`RoadIntelligenceView.tsx`)

- Provides live search, record-type tabs (`All Records`, `AI Scans`, `Human Corrections`, `Field Reports`), and vehicle-type filtering.
- Stores only genuine live AI observations, human corrections, and field reports without hardcoded mock analysis entries.

### 3.4 Navigate — Phase 2 Google Maps Integration Blueprint (`NavigateView.tsx`)

- **Phase 1 (Current):** Vehicle selection (6 icons, no dimensions), origin/destination corridor readiness preview, and a real suitability watchlist drawn from saved AI scans and human field reports.
- **Phase 2 (Planned):**
  1. Integrate Google Maps JavaScript API + Routes API to fetch real candidate routes between origin and destination.
  2. Geospatially match candidate route polylines against verified RouteRight AI road observations and field reports.
  3. Rank alternate routes per vehicle class (e.g., penalizing narrow alleys for buses/trucks/ambulances while preserving them for bikes/autos).
  4. Migrate local JSON storage to a managed cloud database (Firestore or Cloud SQL) with authenticated contributor roles.

---

## 4. Security & Privacy Controls

- **Server-Side Secrets:** `GEMINI_API_KEY` is read strictly from `process.env` on the Express server and never bundled into Vite client assets.
- **Sanitized Logging:** `server/utils/logger.ts` logs function invocations, sanitized metadata (filename, MIME type, byte length, SHA-256 prefix, model ID, prompt version, timing) while automatically redacting keys, tokens, and raw base64 image payloads.
- **SSRF Protection:** `server/utils/urlGuard.ts` validates `http:` / `https:` protocols, blocks localhost/metadata hostnames, resolves DNS before fetching, blocks private/loopback/link-local IPv4 & IPv6 ranges, rejects redirects, and validates image MIME types and byte limits.
- **Strict Input Validation:** All API routes validate payloads with Zod (`shared/roadValidation.ts`).

---

## 5. Multi-Image Analysis Root Cause & Remediation Log

### Root Causes Identified
1. **Forced Multi-Image Merging:** `POST /api/road-scan/analyze` always sent all queued images in a single combined Gemini prompt (`"Analyze the provided N photograph(s) together as views of the same road segment"`), producing only one merged observation instead of independent per-photo evaluations.
2. **Stale & Pre-Loaded Results in UI State:** `src/App.tsx` auto-selected `aiObservations[0]` (initially a hardcoded seed record) on mount, and `RoadScanView.tsx` did not clear `activeObservation` when new photographs were selected, removed, or replaced — causing outdated results to remain visible beneath newly selected photos.
3. **Hardcoded Seed AI Observations:** `server/services/intelligenceStore.ts` seeded pre-written AI scan records (`sample-obs-narrow-lane`, `sample-obs-damaged-road`) on first boot, mixing static sample outputs into the live workflow.
4. **Incomplete Cache Key & Unverified Binary MIME:** `server/utils/imageHash.ts` hashed base64 strings with only `modelName` (omitting `promptVersion` and `analysisMode`) and did not verify binary JPEG/PNG/WebP magic bytes or exact decoded byte sizes. Client preparation also re-encoded every upload through canvas instead of preserving original file bytes for standard-sized images.

### Fixes Implemented
1. **Independent-by-Default Pipeline + Explicit Mode Switch:** Added `analysisMode` (`'independent'` default vs `'combined'` explicit) across `shared/roadTypes.ts`, `shared/roadValidation.ts`, `server/routes/roadScanRoutes.ts`, `server/services/geminiRoadAnalyzer.ts`, and `ImageIntakePanel.tsx`.
2. **Verified Binary Bytes & Collision-Free Cache Keys:** Added `detectMimeTypeFromBuffer()`, exact binary SHA-256 hashing (`imageSha256`), and `computeSingleImageCacheKey(binary, modelName, promptVersion)` using `ROAD_SCAN_PROMPT_VERSION` from `server/config/appConfig.ts`. Preserved original file bytes & MIME type on client upload up to 4 MB while generating compact thumbnails separately.
3. **Removed Hardcoded Seed Responses & Stale UI State:** Removed hardcoded seed AI analyses from `intelligenceStore.ts`, initialized `activeObservations` to `[]` in `App.tsx`, and cleared active results immediately on any queue change, mode change, or new scan trigger.
4. **Per-Photo Cards & Comparison Table:** Updated `ScanResultsPanel.tsx` to display each photograph's thumbnail and filename (including rejected non-road cards with zero vehicle classifications) and added `ScanComparisonTable.tsx` for multi-photo uploads.

---

## 6. Phase 2 Architecture — Advanced Gemini Intelligence

### 6.1 Dual-Stage Pipeline (`gemini-decision-1` → `gemini-4-neon`)
1. **Stage 1 — Gemini Decisions API (`server/services/geminiDecisionsService.ts`):** Uses `@google/genai` `ai.decisions.create` (`v1beta`, `gemini-decision-1`, 0 output tokens) to evaluate `is_road_image`, `has_visible_obstacles`, `is_narrow_passage`, `road_condition`, and `visual_uncertainty` using calibrated API-returned confidence scores.
   - High-confidence non-road photos (`is_road_image = false`, confidence ≥ 85%) are rejected cleanly without invoking Gemini 4 Neon.
   - Road photos, low-confidence signals (`< 70%`), and high visual uncertainty escalate to **Gemini 4 Neon** (`gemini-4-neon`).
   - If Decisions API is unavailable or disabled, the pipeline preserves Gemini 4 Neon and logs the fallback transparently.
2. **Stage 2 — Gemini 4 Neon Multimodal Reasoning (`server/services/geminiRoadAnalyzer.ts`):** Evaluates all six explicitly defined motorized vehicles (**Motorcycle / Scooter ≠ bicycle**, **Auto-rickshaw**, **Car / SUV**, **Bus**, **Truck**, **Ambulance**) across three separated dimensions: **Physical Accessibility**, **Legal Accessibility** (never assuming unsigned highway bans), and **Operational Safety**.
3. **Stage 3 — Policy Guardrails & Reconciliation (`shared/roadValidation.ts`):** Enforces motorcycle/bicycle disambiguation, prevents blanket rejections solely for visible overhead wires/trees/parked vehicles, enforces the ambulance safety invariant, cross-checks Decisions vs. Neon signals for conflicts, and attaches a factual **AI Decision Trace** (`decisionTrace`).
4. **Cache Invalidation:** `ROAD_SCAN_PROMPT_VERSION` bumped to `road-scan-v3.0-phase2` so outdated Phase 1 cache entries are invalidated automatically.
5. **Intelligent Road Memory:** Stores unique observation ID, SHA-256 image hash, timestamp, models used, road characteristics, vehicle compatibility results, verification status, and optional user-supplied coordinates (never fabricated), keeping AI predictions and human feedback strictly separate.

---

## 7. Phase 3 Architecture — Intelligent Vehicle-Aware Navigation

### 7.1 Maps & Routing Provider Strategy
- Checks whether `GOOGLE_MAPS_API_KEY` is configured on the server; never activates paid Google Maps Platform services without approval.
- Because Google Maps JavaScript API / Routes API credentials are unavailable, Phase 3 immediately provides an interactive **Leaflet + OpenStreetMap** map (`src/components/navigate/NavigationMap.tsx`) backed by a clearly labelled **Metro District Demonstration Road Network** (`server/services/demoRoadNetwork.ts`).
- All routes, distances, and travel time estimates are transparently labelled as demonstration graph data and are never presented as live traffic telemetry.

### 7.2 Deterministic Vehicle-Aware Routing Engine (`server/services/vehicleRoutingEngine.ts`)
- **Simple-Path Enumeration & Multi-Factor Ranking:** Computes candidate corridors between origin (selected landmark, manual text query, or device geolocation mapped to nearest demonstration node) and destination, scoring every segment dynamically across:
  1. Selected motorized vehicle category (`bike`, `auto`, `car`, `bus`, `truck`, `ambulance`)
  2. Verified physical & legal restrictions
  3. Operational hazards (narrow passages, temporary obstructions, road damage, sharp turns)
  4. Road evidence freshness (`fresh` ≤ 24h, `recent` ≤ 7d, `aging` ≤ 30d, `stale` > 30d, `unverified`)
  5. Missing/unverified segment penalties & transparent evidence coverage percentage
  6. Demonstration travel distance and estimated duration
- **Strict Exclusion & Verification-Required Guardrail:** Verified incompatible (`red`) segments exclude the route into `excludedRoutes` with explicit reasons. When no sufficiently supported route exists (or evidence coverage is critically low), the engine reports `verificationRequired: true` instead of recommending an unsafe route.

### 7.3 Road Intelligence Integration, Predictive Bottlenecks & Last-Mile Accessibility
- **Evidence Matching:** Overlays live `intelligenceStore` records (`aiObservations`, `humanFeedback`, `fieldReports`) via Haversine proximity to verified `user_supplied` coordinates (≤ 450 m) or explicit road-label matching. Human feedback overrides AI predictions while preserving separate provenance; unrelated photos are never assigned to road segments.
- **Predictive Bottlenecks & Live Re-Ranking:** Highlights upcoming narrow passages, temporary obstructions, surface damage, and heavy-vehicle restrictions. Submitting a new field report persists to `/api/reports` and immediately recalculates route rankings.
- **Emergency & Last-Mile Access:** Provides ambulance-specific bottleneck warnings, mandatory non-guarantee safety notices, and graph-supported last-mile staging points (e.g., Civic Center Square, 0.35 km from Heritage Old Town Clinic) when final segments are inaccessible.
- **Gemini 4 Neon Route Explainer (`server/services/geminiRouteExplainer.ts`):** Generates grounded plain-language explanations of route rankings, warnings, and verification checklists using `gemini-4-neon`, with transparent deterministic fallback (`source: 'deterministic_fallback'`) if credentials or quota are unavailable.

### 7.4 Deployment Independence & Reproducibility
- Packaged with a multi-stage [`Dockerfile`](./Dockerfile), Cloud Run template ([`deploy/cloudrun.yaml`](./deploy/cloudrun.yaml)), and Cloud Run-independent configs ([`render.yaml`](./render.yaml), [`fly.toml`](./fly.toml)).
- Includes a reproducible Kaggle notebook ([`notebooks/routeright_ai_phase3_demo.ipynb`](./notebooks/routeright_ai_phase3_demo.ipynb)) using Kaggle Secrets (`GEMINI_API_KEY`).

---

## 8. Phase 4 Architecture — Smart Emergency Corridor & Personalized Multilingual Intelligence

### 8.1 Tightened Road-Evidence Matching (120 m Corroborated Threshold)
- Reviewed and tightened the Phase 3 450 m vertex-proximity threshold in `server/services/vehicleRoutingEngine.ts` to a **120 m perpendicular point-to-polyline distance**.
- Proximity alone is **never** treated as verified road-segment identity: uncorroborated coordinates within 120 m are marked `proximity_advisory` (adding an `amber` caution) and never hard-exclude a road segment; only label-corroborated or explicit road-label matches (`verified_corroborated`) carry full segment identity.

### 8.2 Deterministic Smart Emergency Corridor (`server/services/emergencyCorridorService.ts`)
- **Authorization & Safety Boundary:** Demonstration operators authorize via `POST /api/emergency/operator/authorize` (`mode: 'demonstration'`). Real-world emergency activation (`mode: 'live_emergency'`) is explicitly rejected (`403 REAL_EMERGENCY_DISABLED`) until official dispatch authority verification is integrated. No patient information is collected, traffic signals are never controlled, and road clearance is never guaranteed.
- **Deterministic Route-Aware Targeting (Zero LLM Location Guessing):** Tracks cumulative ambulance distance along the confirmed vehicle-compatible route and evaluates every participating driver deterministically against the route's segment offsets, direction (`forward`), lookahead window (3.2 km), and location freshness TTL (120 s).
- **Real-Time SSE & Anti-Distraction Controls (`server/routes/emergencyRoutes.ts`):** Streams real-time updates over `GET /api/emergency/events` to multi-tab Operator and Driver views with per-driver alert deduplication, rate limiting (4 s / 0.25 km bucket), automatic expiration (passed ambulance or stale location), route-switch corridor recalculation, and immediate cancellation on journey end.

### 8.3 Personalized Multilingual Intelligence (`shared/i18nCatalog.ts` + `server/services/i18nService.ts`)
- **No Hardcoded English Default:** First-launch searchable Language Selection screen (`LanguageSelectionModal.tsx`) lets users pick from 18 Indian and international languages (Unicode regional scripts + RTL support for Arabic & Urdu) or request additional languages, persisting their preference in `localStorage` and exposing Settings in the top bar.
- **Independent Driver Alert Localization:** Urgent emergency corridor notifications render instantaneously from validated cached safety translation packs in each driver's own preferred language (independent of the ambulance operator's language). Non-urgent dynamic explanations use Gemini 4 Neon (`language` parameter + `/api/emergency/i18n/translate`), while unsupported languages/voices show a transparent fallback notice without overwriting the user's saved preference.

---

## 9. Final Reliability Optimization — Data Sources, Overpass Caching & Accuracy Disclosures

- **Valhalla Vehicle-Specific Routing (`server/services/valhallaRoutingProvider.ts`):** Uses genuine `motorcycle`, `auto`, `bus`, and `truck` costing profiles with vehicle-isolated + evidence-versioned cache keys (`buildVehicleRouteCacheKey`), falling back cleanly to OSRM only if Valhalla is unavailable.
- **Provider-Compliant Overpass Pipeline (`server/services/overpassAttributeService.ts`):** Batches uncached sample points across candidate routes into a single sequential rate-limited Overpass request (`1.2 s` pacing, in-flight deduplication, `429`/`504` retry backoff), reuses a shared ~110 m spatial-tile cache across vehicle switches, and verifies exact street-name/ref or `<= 25 m` drivable-way identity before applying restrictive tags.
- **Heuristic Accessibility & Honest Limitations:** All route scores are explicitly labelled as **Heuristic Accessibility** assessments (never validated safety probabilities); missing OSM attributes, lack of live traffic, lack of automated street-view imagery, and single-route provider responses are disclosed directly to the user.

### Smart Emergency Corridor 2.0 (v2.3.0)
- **Deterministic Moving Corridor:** Uses cumulative route distance along the confirmed ambulance route (`POST /api/emergency/journey/:journeyId/progress` and `/advance`) to compute a forward-only alert corridor (`advanceWarningKm`, default `2.0 km` in the Bengaluru preset) and proximity zone (`proximityWarningKm`, default `300 m`). Stage upgrades bypass rate-limiting immediately while identical-bucket repeats remain throttled to prevent alert fatigue.
- **Global Driver Alert Delivery (`GlobalEmergencyAlertBanner`):** Drivers using the standard Navigate experience receive real-time SSE alerts localized to their own `localStorage` default language (`resolveLanguagePack`) without opening the Emergency Corridor tab and without interrupting their active route.
- **Bengaluru Simulated Corridor Preset (`bengaluru_banashankari`):** Clearly labelled simulated demonstration corridor inspired by **Banashankari TTMC → Jayanagar 4th Block → Sri Jayadeva Hospital** (`5.4 km`) with 4 simulated drivers (Hindi ahead, Kannada further ahead entering dynamically as the ambulance moves, Tamil on an unrelated JP Nagar parallel road, and Arabic RTL behind the ambulance).
