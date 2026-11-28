# RouteRight AI — Project Status (v2.4.0)

**Status:** Verified, demonstrable hackathon submission build running locally on `http://localhost:3001`.

## Verified Capabilities
- **Product Contract:** Users provide only origin (or GPS), destination (or shared Google Maps/OSM link), and one of six motorized vehicle categories (`Motorcycle`, `Auto-rickshaw`, `Car/SUV`, `Bus`, `Truck`, `Ambulance`). No mandatory photo uploads or manual road measurements.
- **Real-World Vehicle-Specific Routing:** Valhalla vehicle costing profiles (`motorcycle`, `auto`, `bus`, `truck`) with OSRM fallback, enriched via Valhalla `/trace_attributes` (`edge_walk`) and batched/cached Overpass OSM restriction tags.
- **Road Evidence Data Contract & Confidence Separation:** Typed `RoadEvidenceRecord` (`shared/evidenceTypes.ts`) distinguishing `observationTimestamp` from `retrievedAt`, preserving explicit `null` for unknown attributes, preventing nearby-only advisories from triggering hard exclusions, and separating `evidenceConfidence` (`VERIFIED` / `LIKELY` / `UNCERTAIN`) from Traffic-Light `accessibilityStatus` (`#22C55E` Green, `#F59E0B` Orange, `#EF4444` Red).
- **Controlled 3-Route Demonstration:** Deterministic engine produces exact Traffic-Light differentiation across Route A (Narrow Road), Route B (Main Road), and Route C (Wider Bypass) for all 6 vehicles without hardcoded UI colors.
- **Gemini Intelligence:** `gemini-4-neon` (grounded route explanations, multilingual support, optional multimodal road scan) and `gemini-decision-1` (visual pre-screening), with schema validation and deterministic fallbacks so basic navigation never depends on AI availability.
- **Smart Emergency Corridor 2.0 & Universal Notification Architecture:**
  - Opt-in Ambulance emergency activation integrated directly inside the Navigate page (selecting Ambulance alone never broadcasts alerts).
  - Deterministic moving corridor along confirmed route geometry (Banashankari → Jayanagar → Sri Jayadeva Hospital simulated demo preset) with configurable thresholds (`2.0 km` Stage 1 Advance Warning, `300 m` Stage 2 Proximity Alert, Stage 3 Cleared — explicitly labelled as demo thresholds, not validated emergency standards).
  - Global SSE alert banner (`GlobalEmergencyAlertBanner`) delivering alerts directly inside normal Navigation in each driver's own saved default language (LTR & RTL + optional Web Speech voice).
  - Modular `UniversalNotificationDispatcher` with `InAppNotificationAdapter`, `BrowserVoiceAdapter`, `SimulatedSmsAdapter`, and `SimulatedVoiceCallAdapter` (real telecom & live emergency dispatch remain disabled).

## Known Limitations
- Public OpenStreetMap data does not include live traffic congestion, real-time temporary closures, or complete width/height/weight coverage on all Indian urban roads; missing attributes are disclosed transparently.
- No automated Street View or Google Maps scraping is used.
- Real-world emergency dispatch, SMS, and automated voice calls are strictly disabled pending official telecom carrier and government dispatch authority partnerships.
- Heuristic suitability scores are transparent ranking helpers, not calibrated safety probabilities.
