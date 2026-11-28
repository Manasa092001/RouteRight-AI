# RouteRight AI — Engineering & Agent Guidelines (`AGENTS.md`)

## Architecture & Invariants
1. **Stack:** React 19 + TypeScript + Vite 8 frontend (`src/`), Express + TypeScript backend (`server/`), shared Zod-validated contracts (`shared/`).
2. **Six Motorized Vehicle Categories Only:** `bike` (Motorcycle), `auto` (Auto-rickshaw), `car` (Car/SUV), `bus` (Bus), `truck` (Truck), `ambulance` (Ambulance). Do not confuse motorcycles with bicycles.
3. **Deterministic Engine Before AI:** Physical, legal, and operational route accessibility classification (`green` / `orange` / `red`) and `evidenceConfidence` (`VERIFIED` / `LIKELY` / `UNCERTAIN`) are computed deterministically. Gemini (`gemini-4-neon`, `gemini-decision-1`) explains evidence and analyzes optional photos, and must never invent road widths, fake coordinates, or override verified restrictions.
4. **Honest Evidence Provenance:** Unknown road attributes must remain `null` / explicitly absent. Distinguish `retrievedAt` from `observationTimestamp`. Only reliably matched route edges (`exact_osm_way_id`, `matched_route_edge`, `corroborated_coordinates`) may trigger hard exclusions.
5. **Emergency Safety & Privacy:** Selecting Ambulance alone must never broadcast alerts. Real-world live emergency mode stays blocked (`403 REAL_EMERGENCY_DISABLED`). Never collect patient data, never instruct red-light crossing, never control traffic signals, and never send real SMS/calls.
6. **Zero Paid Cloud Activations or Scraping:** Never scrape Google Maps/Street View. Keep secrets in `.env` or Kaggle Secrets; never commit API keys.

## Verification Commands (Windows PowerShell)
- Typecheck: `npm.cmd run lint`
- Unit & Regression Tests: `npm.cmd test`
- Production Build: `npm.cmd run build`
- Local Production Server: `$env:NODE_ENV='production'; $env:PORT='3001'; npx.cmd tsx server.ts`
