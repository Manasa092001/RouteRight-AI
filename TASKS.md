# RouteRight AI — Task Checklist (`TASKS.md`)

## Completed (v2.0 – v2.4.0)
- [x] Core Vehicle Accessibility Intelligence Layer (6 motorized vehicle categories, zero mandatory photo uploads)
- [x] Intelligent Place Search (Photon + Nominatim + normalization + progressive fallback) & SSRF-protected Google Maps link import
- [x] Valhalla vehicle-specific routing (`motorcycle`, `auto`, `bus`, `truck`) + OSRM fallback
- [x] Valhalla `/trace_attributes` edge-walk OSM enrichment + batched/cached Overpass restriction tags
- [x] Typed `RoadEvidenceRecord` data contract & independent `VERIFIED` / `LIKELY` / `UNCERTAIN` Evidence Confidence (`shared/evidenceTypes.ts`)
- [x] Traffic-Light Accessibility Protocol (`#22C55E`, `#F59E0B`, `#EF4444`) & Controlled 3-Route Deterministic Matrix
- [x] Gemini 4 Neon route explanations & optional Road Scan + Gemini Decision 1 pre-screening with deterministic fallback
- [x] Smart Emergency Corridor 2.0 integrated into Navigate (Ambulance opt-in activation, moving corridor slider, Bengaluru Banashankari → Jayanagar → Sri Jayadeva Hospital preset)
- [x] Global SSE driver alert banner inside normal Navigate page in each driver's own saved default language (Hindi, Kannada, Tamil, Arabic RTL, etc.)
- [x] Universal Notification Architecture (`InAppNotificationAdapter`, `BrowserVoiceAdapter`, `SimulatedSmsAdapter`, `SimulatedVoiceCallAdapter`)
- [x] Live latency instrumentation (`timingMs`) & 49 automated unit/regression tests

## Future Roadmap (Post-Hackathon / Requires Partnerships & Pilot Validation)
- [ ] Authorized Google Maps Platform / Places / Routes commercial integration where approved
- [ ] Official municipal & 108 ambulance dispatch authority authentication
- [ ] Telecom carrier SMS / automated voice-call gateway & consent framework for feature-phone drivers
- [ ] Field pilot validation of advance/proximity corridor thresholds in Bengaluru traffic corridors
