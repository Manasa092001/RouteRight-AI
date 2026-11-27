# RouteRight AI

**The right road for the right vehicle.**

RouteRight AI is a full-stack multimodal web application that uses Google Gemini to analyse road photographs and assess practical accessibility for six vehicle classes (**Bike / Scooter**, **Auto-rickshaw**, **Car**, **Bus**, **Truck**, and **Ambulance**), while storing human field verification feedback separately from AI observations.

---

## Phase 1 Capabilities

- **Road Scan:** Upload 1–5 local road photos, capture live camera images on supported devices, fetch authorized online road images, or test with built-in sample photographs.
- **Multimodal Road Intelligence:** Detects narrow passages, surface damage, obstacles, parked vehicles, sharp turns, overhead wires, and visible restrictions, while rejecting unrelated non-road photographs.
- **Clear Three-Level Classification:**
  - **Green:** Potentially suitable
  - **Amber:** Needs verification
  - **Red:** Likely unsuitable
- **Safety Guardrails:** Never asks for technical vehicle dimensions, never fabricates measurements or GPS coordinates, and never guarantees ambulance route safety from photographs alone.
- **Human Feedback Separation:** Drivers can correct vehicle classifications or submit standalone field reports; human observations are stored and displayed separately from AI predictions.
- **Caching & Resilience:** SHA-256 image-set caching avoids duplicate Gemini API calls, with structured error and quota handling.
- **Phase 2 Navigation Readiness:** Includes a vehicle-aware **Navigate** workspace prepared for future Google Maps Platform integration without fabricating live routes.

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
│   │   ├── geminiRoadAnalyzer.ts        # Server-side @google/genai multimodal analyzer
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

## Preparing for Google Cloud Run Deployment

> Note: Do not deploy until Phase 1 review is approved.

RouteRight AI is structured for stateless/containerized deployment on Google Cloud Run:

- Reads `PORT` automatically from the environment (`server/config/appConfig.ts`).
- Exposes a lightweight readiness probe at `GET /api/health`.
- Keeps `GEMINI_API_KEY` strictly in server environment variables / Cloud Secret Manager.

### Example Cloud Run Deployment Commands (when ready)

```bash
# Build and push container image via Cloud Build
gcloud builds submit --tag gcr.io/YOUR_PROJECT_ID/routeright-ai

# Deploy to Cloud Run using Secret Manager for GEMINI_API_KEY
gcloud run deploy routeright-ai \
  --image gcr.io/YOUR_PROJECT_ID/routeright-ai \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,GEMINI_MODEL=gemini-4-hydrogen" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

---

## Documentation

See [`Design.md`](./Design.md) for the full system architecture, safety invariants, data provenance model, and Phase 2 Google Maps integration plan.
