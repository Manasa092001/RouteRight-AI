# Changelog — RouteRight AI

## v2.4.0 (2026-11-28)
- Added typed, Zod-validated **Road Evidence Data Contract** (`shared/evidenceTypes.ts`) separating `observationTimestamp` from `retrievedAt`, keeping unknown fields explicitly `null`, and enforcing exact-match-only hard exclusions.
- Added deterministic **Evidence Confidence** (`VERIFIED` / `LIKELY` / `UNCERTAIN`) independent of Traffic-Light Accessibility Status, surfaced in API responses and Navigate route headers.
- Added **Universal Notification Architecture** (`server/services/notificationDispatcher.ts`) with `InAppNotificationAdapter`, `BrowserVoiceAdapter`, `SimulatedSmsAdapter`, and `SimulatedVoiceCallAdapter` plus `GET /api/emergency/channels`.
- Added real request **latency instrumentation** (`timingMs`: routing, evidence enrichment, Gemini explanation, total) in `POST /api/navigation/routes`.
- Added targeted regression test suites (`evidenceContract.test.ts`, `notificationDispatcher.test.ts`) bringing total automated tests to **49 passing**.
- Added complete submission documentation (`PROJECT_STATUS.md`, `AGENTS.md`, `TASKS.md`, `CHANGELOG.md`) and updated `README.md`, `Design.md`, and `notebooks/routeright_ai_phase3_demo.ipynb`.

## v2.3.0 (2026-11-28)
- Implemented **Smart Emergency Corridor 2.0**: opt-in Ambulance activation inside the Navigate page, moving forward corridor (`POST /api/emergency/journey/:journeyId/progress`), configurable Stage 1 (`2.0 km`) / Stage 2 (`300 m`) / Stage 3 (`Cleared`) notifications, Bengaluru *Banashankari → Jayanagar → Sri Jayadeva Hospital* preset, and global SSE `GlobalEmergencyAlertBanner` delivering multilingual alerts directly inside normal Navigation.

## v2.2.0 (2026-11-28)
- Added Valhalla `/trace_attributes` (`edge_walk`) OSM road attribute enrichment, Overpass rate-limit resilience, and vehicle-specific real-world Green/Orange/Red classification.

## v2.1.0 – v2.1.2 (2026-11-27)
- Implemented Traffic Light Accessibility Protocol (`#22C55E` / `#F59E0B` / `#EF4444`), 3-route deterministic demonstration matrix, map route labels, and uncorroborated proximity advisory guardrails.
