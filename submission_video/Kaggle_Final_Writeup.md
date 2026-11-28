# RouteRight AI — Vehicle-Aware Navigation & Smart Emergency Corridor

**Built for Google Gemini 4 Sprints — Bangalore Edition**  
*Every vehicle. Every language. Every life matters.*

---

## The Problem

Not every road is suitable for every vehicle. Across Indian cities like Bengaluru, motorcycles, auto-rickshaws, cars, buses, trucks, and ambulances share a complex network of wide arterials, parked residential streets, damaged surfaces, tight corners, and narrow passages. Conventional navigation treats most motorized vehicles similarly, contributing to avoidable local bottlenecks when oversized vehicles enter narrow lanes. At the same time, emergency vehicles face severe delays and communication barriers when nearby drivers do not receive timely, language-accessible alerts.

## Core Innovations

### 1. Vehicle Awareness & Congestion-Conscious Routing
RouteRight AI supports **six motorized vehicle categories**: Motorcycle (`bike`), Auto-rickshaw (`auto`), Car/SUV (`car`), Bus (`bus`), Truck (`truck`), and Ambulance (`ambulance`).
- Discovers genuine route alternatives using multi-profile routing and OpenStreetMap road attributes.
- Computes route accessibility **deterministically before AI**, classifying routes using a clear traffic-light system:
  - **Green (Suitable):** Supported by available road evidence for the selected vehicle.
  - **Orange (Caution / Uncertain):** Narrow constraints, parked vehicles, or incomplete road evidence.
  - **Red (Incompatible):** Established physical or legal restriction matched to the route edge.
- By guiding vehicles toward roads that match their physical footprint, RouteRight AI aims to reduce avoidable bottlenecks and support better traffic distribution — without claiming to eliminate urban congestion or integrate live commercial traffic feeds.

### 2. Gemini Road Intelligence (Real Road Photograph Analysis)
Powered by **Gemini 4 Neon** (`gemini-4-neon`) and **Gemini Decision 1** (`gemini-decision-1`), RouteRight AI analyzes real street photographs to complement geographic map data:
- Evaluates visible road width cues, available driving space, parked vehicles, road surface damage, construction debris, protruding entrance ramps, turning restrictions, and visible obstacles.
- Produces per-vehicle suitability assessments across all six motorized vehicle categories.
- **Privacy & Provenance:** Demonstration photographs are processed as privacy-safe public copies with license plates, house numbers, and pedestrians masked and all EXIF/GPS metadata stripped.
- **Honest Uncertainty:** Gemini never invents exact road widths or overrides verified map restrictions. When visual evidence is insufficient, the system explicitly communicates `Uncertain` / `Likely` confidence instead of fabricating facts.

### 3. Smart Emergency Corridor (Targeted Simulation)
Unlike indiscriminate emergency broadcasts that alert every driver across a wide radius, RouteRight AI's opt-in **Smart Emergency Corridor** prototype demonstrates **route-aware, targeted notifications**:
- Only participating drivers travelling along the ambulance's affected corridor receive structured, non-panic guidance across four stages:
  1. **Advance Warning** (prepare to give way safely)
  2. **Proximity Alert** (ambulance approaching nearby)
  3. **Ambulance Passed** (resume safely)
  4. **Corridor Cleared**
- **Unaffected Traffic Continues Normally:** Drivers on unrelated roads are not unnecessarily alerted, preventing secondary confusion and keeping surrounding traffic flowing normally.
- Real-world live emergency dispatch remains disabled (`403 REAL_EMERGENCY_DISABLED`) for safety; the corridor is clearly labeled as a simulation.

### 4. Seven-Language Accessibility & Natural Navigation Voice
RouteRight AI supports **7 languages**: **English (India), Kannada, Hindi, Tamil, Telugu, Marathi, and Arabic** via a hybrid voice engine backed by **91 verified bundled native-pronunciation MP3 audio assets** (28 emergency corridor alerts + 63 navigation guidance prompts):
- Natural Indian English navigation (`en-IN-NeerjaNeural`) with a speech-only Bengaluru road-name pronunciation dictionary (Bengaluru, Bagmane Tech Park, Mahadevapura, Marathahalli, Yelahanka, Hebbal, Whitefield, Krishnarajapura, Swamy Vivekananda Road) and context-aware abbreviation expansion (`Rd` → `Road`, `NH` → `National Highway`) while preserving original UI text.
- Native neural voices for all six regional/international languages — never pronouncing regional text with an English voice.
- Emergency announcements always take strict priority over navigation prompts.

---

## Responsible AI & Honest Limitations

- **Deterministic Safety First:** Physical and legal route classifications are computed deterministically; Gemini explains evidence and analyzes optional road imagery without overriding verified restrictions.
- **No Fabricated Claims:** RouteRight AI does not claim real-time traffic integration, measured city-wide congestion elimination, live ambulance dispatch integration, or traffic signal control.
- **Zero Patient Data & Safe Guidance:** Never collects patient data, never instructs red-light crossing or unsafe maneuvers, and never sends real SMS/calls.
- **Privacy & Security:** All Gemini API calls run exclusively server-side (`backend/analyzer.py`) with per-IP rate limiting; no API keys are exposed in frontend bundles or public endpoints.

---

**RouteRight AI — Happy Journeys. Safer Lives.**  
*Built for Google Gemini 4 Sprints — Bangalore Edition.*
