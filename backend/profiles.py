"""Vehicle profiles for RouteRight AI.

IMPORTANT: These are STARTING PROFILES, NOT GUARANTEES.
Real-world clearance depends on specific vehicle models, mirrors, cargo,
temporary encroachments, and oncoming traffic. Always use your judgement.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Literal

VehicleId = Literal["bike", "auto", "car", "bus", "truck", "ambulance"]
WidthClass = Literal["narrow", "compact", "standard", "wide", "extra_wide", "emergency"]
ParkingSensitivity = Literal["low", "medium", "high", "strict"]

PROFILES_DISCLAIMER = "Starting profiles, not guarantees."


@dataclass(frozen=True)
class VehicleProfile:
    id: VehicleId
    label: str
    width_class: WidthClass
    min_road_class: str
    suitable_width_m: float
    risky_width_m: float
    parking_sensitivity: ParkingSensitivity
    avoid_risky_when_alternative_exists: bool
    notes: str


# Starting profiles, not guarantees.
VEHICLE_PROFILES: Dict[VehicleId, VehicleProfile] = {
    "bike": VehicleProfile(
        id="bike",
        label="Bike",
        width_class="narrow",
        min_road_class="lane",
        suitable_width_m=2.2,
        risky_width_m=1.5,
        parking_sensitivity="low",
        avoid_risky_when_alternative_exists=False,
        notes="Starting profile, not a guarantee. Fits most residential lanes; watch for surface hazards and pedestrians.",
    ),
    "auto": VehicleProfile(
        id="auto",
        label="Auto",
        width_class="compact",
        min_road_class="lane",
        suitable_width_m=2.8,
        risky_width_m=2.2,
        parking_sensitivity="low",
        avoid_risky_when_alternative_exists=False,
        notes="Starting profile, not a guarantee. Compact turning radius, but very tight lanes can bottleneck with oncoming traffic.",
    ),
    "car": VehicleProfile(
        id="car",
        label="Car",
        width_class="standard",
        min_road_class="residential",
        suitable_width_m=3.0,
        risky_width_m=2.5,
        parking_sensitivity="medium",
        avoid_risky_when_alternative_exists=False,
        notes="Starting profile, not a guarantee. Fits most urban cross streets; parked cars on both sides can reduce passing room.",
    ),
    "bus": VehicleProfile(
        id="bus",
        label="Bus",
        width_class="wide",
        min_road_class="collector",
        suitable_width_m=6.4,
        risky_width_m=5.0,
        parking_sensitivity="medium",
        avoid_risky_when_alternative_exists=False,
        notes="Starting profile, not a guarantee. Requires wide roads and generous turning space; avoid narrow cross lanes.",
    ),
    "truck": VehicleProfile(
        id="truck",
        label="Truck",
        width_class="extra_wide",
        min_road_class="collector",
        suitable_width_m=6.5,
        risky_width_m=5.2,
        parking_sensitivity="high",
        avoid_risky_when_alternative_exists=False,
        notes="Starting profile, not a guarantee. Wide wheelbase and limited visibility; roadside parking and narrow lanes pose high risk.",
    ),
    "ambulance": VehicleProfile(
        id="ambulance",
        label="Ambulance",
        width_class="emergency",
        min_road_class="arterial",
        suitable_width_m=7.5,
        risky_width_m=5.5,
        parking_sensitivity="strict",
        avoid_risky_when_alternative_exists=True,
        notes=(
            "Starting profile, not a guarantee. Strictest rules: avoids Risky segments "
            "and parking-narrowed roads whenever a clearer corridor exists. Verify before use."
        ),
    ),
}


def get_profile(vehicle: VehicleId) -> VehicleProfile:
    """Return the starting profile for a vehicle."""
    return VEHICLE_PROFILES[vehicle]
