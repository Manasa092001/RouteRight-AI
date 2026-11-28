"""Deterministic Smart Emergency Corridor engine & SSE broadcaster for RouteRight AI.

Safety & Privacy Guardrails:
- Selecting Ambulance alone NEVER starts a corridor or broadcasts alerts.
- Real-world live emergency mode is strictly blocked (HTTP 403 REAL_EMERGENCY_DISABLED).
- All corridors run in clearly labelled Demonstration Mode.
- Never collects patient data, never instructs red-light crossing, never controls
  traffic signals, and never sends real SMS or voice calls.
- Configurable demonstration thresholds (2.0 km advance warning, 300 m proximity alert)
  are explicitly labelled as demo thresholds, not validated emergency standards.
"""

from __future__ import annotations

import asyncio
import json
import math
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, AsyncGenerator, Dict, List, Literal, Optional, Set, Tuple

EmergencyStage = Literal["inactive", "advance_warning", "proximity_alert", "cleared"]
CorridorMode = Literal["demo", "real"]

REAL_EMERGENCY_DISABLED_MESSAGE = (
    "Real-world emergency activation is disabled until official dispatch authority "
    "verification is integrated. Use Demonstration Mode only."
)

THRESHOLD_DISCLAIMER = (
    "Configurable demonstration thresholds (2.0 km advance warning, 300 m proximity alert). "
    "Not a validated emergency response standard."
)

MANDATORY_SAFETY_NOTICE = (
    "Follow traffic signals and local laws. Pull over safely only when clear; "
    "never cross a red light or make unsafe maneuvers."
)

# Confirmed Google Campus Demo corridor (Google Ananta -> Google Office, Bagmane Tech Park)
DEFAULT_CORRIDOR_COORDS: List[List[float]] = [
    [12.982827, 77.691729],
    [12.984120, 77.684500],
    [12.983450, 77.676200],
    [12.981200, 77.668100],
    [12.978774, 77.658857],
]

SUPPORTED_LANGUAGES: Dict[str, Dict[str, Any]] = {
    "en": {"code": "en", "label": "English", "speech_lang": "en-IN", "rtl": False},
    "hi": {"code": "hi", "label": "हिन्दी (Hindi)", "speech_lang": "hi-IN", "rtl": False},
    "kn": {"code": "kn", "label": "ಕನ್ನಡ (Kannada)", "speech_lang": "kn-IN", "rtl": False},
    "ta": {"code": "ta", "label": "தமிழ் (Tamil)", "speech_lang": "ta-IN", "rtl": False},
    "te": {"code": "te", "label": "తెలుగు (Telugu)", "speech_lang": "te-IN", "rtl": False},
    "mr": {"code": "mr", "label": "मराठी (Marathi)", "speech_lang": "mr-IN", "rtl": False},
    "ar": {"code": "ar", "label": "العربية (Arabic)", "speech_lang": "ar-SA", "rtl": True},
}

# Safe, cautious multilingual templates (never instruct red-light crossing)
ALERT_TEMPLATES: Dict[str, Dict[str, str]] = {
    "en": {
        "advance_warning": "Demo Emergency Alert: Ambulance approaching along {route} ({distance} away, ~{eta} min). Prepare to keep left lane clear when safe. Follow all traffic signals.",
        "proximity_alert": "Demo Proximity Alert: Ambulance is very close ({distance} away) on {route}. Yield safely to the side when clear; do not cross red lights.",
        "cleared": "Demo Corridor Cleared: The ambulance has passed your stretch on {route}. Resume normal driving safely.",
    },
    "hi": {
        "advance_warning": "डेमो आपातकालीन सूचना: {route} पर एम्बुलेंस आ रही है ({distance} दूर, लगभग {eta} मिनट)। सुरक्षित होने पर बाईं ओर रास्ता देने की तैयारी करें। ट्रैफ़िक सिग्नल का पालन करें।",
        "proximity_alert": "डेमो निकटता चेतावनी: {route} पर एम्बुलेंस बहुत पास है ({distance} दूर)। सुरक्षित होने पर किनारे होकर रास्ता दें; लाल बत्ती न पार करें।",
        "cleared": "डेमो कॉरिडोर साफ़: एम्बुलेंस {route} से आगे निकल गई है। सुरक्षित रूप से सामान्य ड्राइविंग जारी रखें।",
    },
    "kn": {
        "advance_warning": "ಡೆಮೊ ತುರ್ತು ಎಚ್ಚರಿಕೆ: {route} ನಲ್ಲಿ ಆಂಬ್ಯುಲೆನ್ಸ್ ಬರುತ್ತಿದೆ ({distance} ದೂರ, ಸುಮಾರು {eta} ನಿಮಿಷ). ಸುರಕ್ಷಿತವಾದಾಗ ದಾರಿ ಬಿಡಲು ಸಿದ್ಧರಾಗಿ. ಟ್ರಾಫಿಕ್ ಸಿಗ್ನಲ್ ಪಾಲಿಸಿ.",
        "proximity_alert": "ಡೆಮೊ ಸಮೀಪದ ಎಚ್ಚರಿಕೆ: {route} ನಲ್ಲಿ ಆಂಬ್ಯುಲೆನ್ಸ್ ಬಹಳ ಹತ್ತಿರದಲ್ಲಿದೆ ({distance} ದೂರ). ಸುರಕ್ಷಿತವಾಗಿ ಬದಿಗೆ ಸರಿದು ದಾರಿ ಬಿಡಿ; ಕೆಂಪು ದೀಪ ದಾಟಬೇಡಿ.",
        "cleared": "ಡೆಮೊ ಕಾರಿಡಾರ್ ತೆರವಾಗಿದೆ: ಆಂಬ್ಯುಲೆನ್ಸ್ {route} ದಾಟಿ ಹೋಗಿದೆ. ಸುರಕ್ಷಿತವಾಗಿ ಸಾಮಾನ್ಯ ಚಾಲನೆ ಮುಂದುವರಿಸಿ.",
    },
    "ta": {
        "advance_warning": "டெமோ அவசர எச்சரிக்கை: {route} வழியாக ஆம்புலன்ஸ் வருகிறது ({distance} தொலைவில், ~{eta} நிமிடம்). பாதுகாப்பாக வழி விட தயாராகுங்கள். போக்குவரத்து சிக்னலைப் பின்பற்றுங்கள்.",
        "proximity_alert": "டெமோ அருகாமையில் எச்சரிக்கை: {route} இல் ஆம்புலன்ஸ் மிக அருகில் உள்ளது ({distance}). பாதுகாப்பாக ஓரமாக வழி விடுங்கள்; சிவப்பு விளக்கைக் கடக்க வேண்டாம்.",
        "cleared": "டெமோ வழித்தடம் தெளிவானது: ஆம்புலன்ஸ் {route} பகுதியைக் கடந்துவிட்டது. பாதுகாப்பாக வழக்கமான பயணத்தைத் தொடருங்கள்.",
    },
    "te": {
        "advance_warning": "డెమో అత్యవసర హెచ్చరిక: {route} పై అంబులెన్స్ వస్తోంది ({distance} దూరంలో, ~{eta} నిమిషాలు). సురక్షితంగా దారి ఇవ్వడానికి సిద్ధంగా ఉండండి. ట్రాఫిక్ సిగ్నల్స్ పాటించండి.",
        "proximity_alert": "డెమో సమీప హెచ్చరిక: {route} పై అంబులెన్స్ చాలా దగ్గరగా ఉంది ({distance}). సురక్షితంగా పక్కకు జరిగి దారి ఇవ్వండి; రెడ్ లైట్ దాటకండి.",
        "cleared": "డెమో కారిడార్ క్లియర్ అయింది: అంబులెన్స్ {route} దాటి వెళ్ళింది. సురక్షితంగా సాధారణ డ్రైవింగ్ కొనసాగించండి.",
    },
    "mr": {
        "advance_warning": "डेमो आपत्कालीन सूचना: {route} वर रुग्णवाहिका येत आहे ({distance} अंतरावर, ~{eta} मिनिटे). सुरक्षित असताना बाजूला होऊन रस्ता देण्याची तयारी ठेवा. वाहतूक सिग्नल पाळा.",
        "proximity_alert": "डेमो जवळील इशारा: {route} वर रुग्णवाहिका खूप जवळ आहे ({distance}). सुरक्षितपणे कडेला होऊन रस्ता द्या; लाल सिग्नल ओलांडू नका.",
        "cleared": "डेमो कॉरिडॉर मोकळा: रुग्णवाहिका {route} वरून पुढे गेली आहे. सुरक्षितपणे सामान्य वाहन चालवा.",
    },
    "ar": {
        "advance_warning": "تنبيه طوارئ تجريبي: سيارة إسعاف تقترب على {route} (على بُعد {distance}، حوالي {eta} دقيقة). استعد لإفساح المجال بأمان والتزم بإشارات المرور.",
        "proximity_alert": "تنبيه اقتراب تجريبي: سيارة الإسعاف قريبة جدًا ({distance}) على {route}. أفسح الطريق بأمان عند إمكانية ذلك ولا تتجاوز الإشارة الحمراء.",
        "cleared": "تم إخلاء الممر التجريبي: تجاوزت سيارة الإسعاف موقعك على {route}. يمكنك متابعة القيادة بأمان.",
    },
}


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _interpolate_along_polyline(
    coords: List[List[float]], progress: float
) -> Tuple[List[float], float]:
    """Return ([lat, lng], total_km) at fractional progress in [0.0, 1.0]."""
    if not coords:
        return [12.9784, 77.6408], 0.0
    if len(coords) == 1:
        return [coords[0][0], coords[0][1]], 0.0

    seg_lengths: List[float] = []
    total_km = 0.0
    for i in range(len(coords) - 1):
        d = _haversine_km(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])
        seg_lengths.append(d)
        total_km += d

    if total_km <= 0:
        return [coords[0][0], coords[0][1]], 0.0

    clamped = max(0.0, min(1.0, progress))
    target_km = clamped * total_km
    acc = 0.0
    for i, seg_len in enumerate(seg_lengths):
        if acc + seg_len >= target_km or i == len(seg_lengths) - 1:
            frac = (target_km - acc) / seg_len if seg_len > 0 else 0.0
            lat = coords[i][0] + (coords[i + 1][0] - coords[i][0]) * frac
            lng = coords[i][1] + (coords[i + 1][1] - coords[i][1]) * frac
            return [round(lat, 6), round(lng, 6)], round(total_km, 2)
        acc += seg_len

    return [coords[-1][0], coords[-1][1]], round(total_km, 2)


def _format_distance(distance_km: float) -> str:
    if distance_km < 1.0:
        meters = max(10, round(distance_km * 1000 / 10) * 10)
        return f"{meters} m"
    return f"{distance_km:.1f} km"


@dataclass
class CorridorState:
    corridor_id: Optional[str] = None
    active: bool = False
    demo_mode: bool = True
    route_name: str = "Google Ananta → Google Bagmane Tech Park"
    coordinates: List[List[float]] = field(default_factory=lambda: list(DEFAULT_CORRIDOR_COORDS))
    progress: float = 0.0  # 0.0 -> 1.0 along route
    driver_coord: Optional[List[float]] = None  # Actual position on route (no hardcoded 72%)
    advance_threshold_km: float = 2.0
    proximity_threshold_km: float = 0.3
    updated_at: float = field(default_factory=time.time)
    last_cleared_at: Optional[float] = None


def _cumulative_distances_km(coords: List[List[float]]) -> List[float]:
    if not coords:
        return [0.0]
    cum = [0.0]
    for i in range(1, len(coords)):
        d = _haversine_km(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1])
        cum.append(cum[-1] + d)
    return cum


def _project_point_distance_along_route(
    point: List[float], coords: List[List[float]]
) -> Tuple[float, float]:
    """Return (min_perpendicular_km, distance_along_route_km) projected continuously onto polyline segments."""
    if len(coords) < 2:
        return 0.0, 0.0
    cum = _cumulative_distances_km(coords)
    best_dist = 9999.0
    best_along = 0.0
    for i in range(len(coords) - 1):
        a, b = coords[i], coords[i + 1]
        dlat = b[0] - a[0]
        dlng = b[1] - a[1]
        denom = dlat * dlat + dlng * dlng
        t = ((point[0] - a[0]) * dlat + (point[1] - a[1]) * dlng) / denom if denom > 0 else 0.0
        t = max(0.0, min(1.0, t))
        proj = [a[0] + t * dlat, a[1] + t * dlng]
        d = _haversine_km(point[0], point[1], proj[0], proj[1])
        if d < best_dist:
            best_dist = d
            seg_len = cum[i + 1] - cum[i]
            best_along = cum[i] + t * seg_len
    return best_dist, best_along


def _pick_driver_coord_on_route(coords: List[List[float]]) -> List[float]:
    """Place simulated participating driver at a real coordinate ahead on the route (~65% of route length)."""
    pos, _ = _interpolate_along_polyline(coords, 0.65)
    return pos


DriverPlacement = Literal["ahead", "behind", "unrelated"]


@dataclass(eq=False)
class SubscriberClient:
    queue: asyncio.Queue[str]
    placement: DriverPlacement = "ahead"
    lat: Optional[float] = None
    lng: Optional[float] = None


def _evaluate_driver_eligibility(
    placement: DriverPlacement,
    corridor_coords: List[List[float]],
    ambulance_dist_km: float,
    total_km: float,
    default_driver_coord: List[float],
    driver_lat: Optional[float] = None,
    driver_lng: Optional[float] = None,
) -> Tuple[bool, str, float, List[float]]:
    """Evaluate route-aware driver targeting using actual route distances in km.

    Returns (eligible, exclusion_reason, driver_dist_km, driver_coord).
    """
    if placement == "unrelated":
        return False, "unrelated_road", 0.0, [0.0, 0.0]
    if placement == "behind":
        behind_km = max(0.0, ambulance_dist_km - 0.5)
        behind_pos, _ = _interpolate_along_polyline(
            corridor_coords, behind_km / max(total_km, 0.1)
        )
        return False, "behind_ambulance", behind_km, behind_pos

    if driver_lat is not None and driver_lng is not None and len(corridor_coords) >= 2:
        off_route_km, along_km = _project_point_distance_along_route(
            [driver_lat, driver_lng], corridor_coords
        )
        if off_route_km > 0.25:
            return False, "unrelated_road", 0.0, [driver_lat, driver_lng]
        return True, "", along_km, [driver_lat, driver_lng]

    _, along_km = _project_point_distance_along_route(default_driver_coord, corridor_coords)
    return True, "", along_km, default_driver_coord


class EmergencyCorridorManager:
    """In-memory session-isolated deterministic emergency corridor engine & selective SSE broadcaster.

    NOTE: State is stored in single-process memory (designed for a single-instance /
    1-worker demonstration deployment). Each session_id is isolated so public users
    cannot control or interfere with another user's emergency simulation.
    """

    def __init__(self) -> None:
        self._sessions: Dict[str, CorridorState] = {}
        self._subscribers: Dict[str, Set[SubscriberClient]] = {}

    def _get_state(self, session_id: str = "default") -> CorridorState:
        sid = (session_id or "default").strip()[:48] or "default"
        if sid not in self._sessions:
            # Bound in-memory sessions to prevent unbounded growth on public hosts
            if len(self._sessions) > 200:
                oldest_key = min(self._sessions, key=lambda k: self._sessions[k].updated_at)
                if oldest_key != "default":
                    self._sessions.pop(oldest_key, None)
                    self._subscribers.pop(oldest_key, None)
            self._sessions[sid] = CorridorState()
        return self._sessions[sid]

    def build_snapshot(
        self,
        lang: str = "en",
        placement: DriverPlacement = "ahead",
        driver_lat: Optional[float] = None,
        driver_lng: Optional[float] = None,
        session_id: str = "default",
    ) -> Dict[str, Any]:
        state = self._get_state(session_id)
        lang_code = lang if lang in SUPPORTED_LANGUAGES else "en"
        lang_meta = SUPPORTED_LANGUAGES[lang_code]
        amb_pos, total_km = _interpolate_along_polyline(state.coordinates, state.progress)
        effective_total_km = max(total_km, 0.5)
        ambulance_dist_km = round(state.progress * effective_total_km, 3)

        default_driver_coord = state.driver_coord or _pick_driver_coord_on_route(state.coordinates)
        eligible, exclusion_reason, driver_dist_km, driver_pos = _evaluate_driver_eligibility(
            placement=placement,
            corridor_coords=state.coordinates,
            ambulance_dist_km=ambulance_dist_km,
            total_km=effective_total_km,
            default_driver_coord=default_driver_coord,
            driver_lat=driver_lat,
            driver_lng=driver_lng,
        )

        distance_ahead_km = round(driver_dist_km - ambulance_dist_km, 2)

        stage: EmergencyStage = "inactive"
        eta_min = 0
        targeted = False
        if state.active and eligible:
            targeted = True
            if distance_ahead_km < -0.08:
                stage = "cleared"
                distance_ahead_km = 0.0
            elif distance_ahead_km <= state.proximity_threshold_km:
                stage = "proximity_alert"
                eta_min = 1
            elif distance_ahead_km <= state.advance_threshold_km:
                stage = "advance_warning"
                eta_min = max(1, round((distance_ahead_km / 40.0) * 60))
            else:
                stage = "advance_warning"
                eta_min = max(2, round((distance_ahead_km / 40.0) * 60))

        messages: Dict[str, str] = {}
        if stage != "inactive":
            dist_str = _format_distance(max(0.0, distance_ahead_km))
            for code, tmpls in ALERT_TEMPLATES.items():
                messages[code] = tmpls[stage].format(
                    route=state.route_name,
                    distance=dist_str,
                    eta=eta_min,
                )

        return {
            "session_id": (session_id or "default").strip()[:48] or "default",
            "corridor_id": state.corridor_id,
            "active": state.active,
            "targeted": targeted,
            "exclusion_reason": exclusion_reason if (state.active and not eligible) else "",
            "placement": placement,
            "demo_mode": True,
            "stage": stage,
            "route_name": state.route_name,
            "progress": round(state.progress, 3),
            "ambulance_position": amb_pos,
            "driver_position": driver_pos,
            "distance_ahead_km": max(0.0, distance_ahead_km),
            "distance_label": _format_distance(max(0.0, distance_ahead_km)) if targeted else "",
            "eta_min": eta_min,
            "thresholds": {
                "advance_warning_km": state.advance_threshold_km,
                "proximity_alert_km": state.proximity_threshold_km,
                "disclaimer": THRESHOLD_DISCLAIMER,
            },
            "safety_notice": MANDATORY_SAFETY_NOTICE,
            "language": lang_meta,
            "message": messages.get(lang_code, ""),
            "messages_by_language": messages,
            "supported_languages": list(SUPPORTED_LANGUAGES.values()),
            "updated_at": state.updated_at,
        }

    def start_corridor(
        self,
        route_name: str,
        coordinates: Optional[List[List[float]]] = None,
        mode: CorridorMode = "demo",
        session_id: str = "default",
    ) -> Dict[str, Any]:
        if mode != "demo":
            raise PermissionError(REAL_EMERGENCY_DISABLED_MESSAGE)

        sid = (session_id or "default").strip()[:48] or "default"
        coords = coordinates if coordinates and len(coordinates) >= 2 else list(DEFAULT_CORRIDOR_COORDS)
        self._sessions[sid] = CorridorState(
            corridor_id=f"demo-corridor-{uuid.uuid4().hex[:8]}",
            active=True,
            demo_mode=True,
            route_name=route_name.strip() or "Google Ananta → Google Bagmane Tech Park",
            coordinates=coords,
            progress=0.05,
            driver_coord=_pick_driver_coord_on_route(coords),
            updated_at=time.time(),
        )
        self._broadcast_selective(sid)
        return self.build_snapshot(session_id=sid)

    def update_progress(self, progress: float, session_id: str = "default") -> Dict[str, Any]:
        sid = (session_id or "default").strip()[:48] or "default"
        state = self._get_state(sid)
        if not state.active:
            return self.build_snapshot(session_id=sid)
        clamped = max(0.0, min(1.0, float(progress)))
        if clamped >= 0.99:
            return self.end_corridor(session_id=sid)
        state.progress = clamped
        state.updated_at = time.time()
        self._broadcast_selective(sid)
        return self.build_snapshot(session_id=sid)

    def end_corridor(self, session_id: str = "default") -> Dict[str, Any]:
        sid = (session_id or "default").strip()[:48] or "default"
        state = self._get_state(sid)
        was_active = state.active
        state.active = False
        state.corridor_id = None
        state.progress = 0.0
        state.updated_at = time.time()
        state.last_cleared_at = time.time() if was_active else None
        self._broadcast_selective(sid)
        return self.build_snapshot(session_id=sid)

    def _broadcast_selective(self, session_id: str = "default") -> None:
        sid = (session_id or "default").strip()[:48] or "default"
        subs = self._subscribers.get(sid)
        if not subs:
            return
        dead: List[SubscriberClient] = []
        for sub in list(subs):
            payload = self.build_snapshot(
                placement=sub.placement,
                driver_lat=sub.lat,
                driver_lng=sub.lng,
                session_id=sid,
            )
            encoded = f"data: {json.dumps(payload)}\n\n"
            try:
                sub.queue.put_nowait(encoded)
            except asyncio.QueueFull:
                dead.append(sub)
        for sub in dead:
            subs.discard(sub)

    async def subscribe(
        self,
        placement: DriverPlacement = "ahead",
        driver_lat: Optional[float] = None,
        driver_lng: Optional[float] = None,
        session_id: str = "default",
    ) -> AsyncGenerator[str, None]:
        sid = (session_id or "default").strip()[:48] or "default"
        sub = SubscriberClient(
            queue=asyncio.Queue(maxsize=25),
            placement=placement,
            lat=driver_lat,
            lng=driver_lng,
        )
        self._subscribers.setdefault(sid, set()).add(sub)
        try:
            initial = self.build_snapshot(
                placement=sub.placement,
                driver_lat=sub.lat,
                driver_lng=sub.lng,
                session_id=sid,
            )
            yield f"data: {json.dumps(initial)}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(sub.queue.get(), timeout=20.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            if sid in self._subscribers:
                self._subscribers[sid].discard(sub)


emergency_manager = EmergencyCorridorManager()
