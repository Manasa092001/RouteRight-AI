"""Bundled demo routes for Indiranagar -> Ulsoor Lake, Bengaluru.

These realistic mock routes guarantee that the demo NEVER breaks — even
completely offline or without API keys.

Design of the key demo moment:
- Route A (via 5th Cross): Shortest (2.6 km, 8 min) but passes through a narrow
  residential lane (~3.2 m). Great for Bike / Auto / Car, Unsuitable for Bus /
  Truck / Ambulance.
- Route B (via 100ft Rd & Old Madras Rd): Slightly longer (3.3 km, 10 min) on a
  wide, verified arterial road (~9.5 m). Recommended for Bus / Truck / Ambulance.
- Route C (via 12th Main & Double Rd): Medium (3.0 km, 11 min) with roadside
  parked cars (~5.4 m). Risky for large vehicles and Ambulance.
"""

from typing import Any, Dict, List

DEMO_START_LABEL = "Indiranagar 100ft Rd, Bengaluru"
DEMO_DEST_LABEL = "Ulsoor Lake, Bengaluru"
DEMO_START_COORDS = (12.9784, 77.6408)
DEMO_DEST_COORDS = (12.9817, 77.6203)


def get_demo_routes() -> List[Dict[str, Any]]:
    """Return 3 realistic alternative routes between Indiranagar and Ulsoor."""
    return [
        {
            "id": "route-a-5th-cross",
            "name": "Via 5th Cross & CMH Inner Lane",
            "distance_km": 2.6,
            "duration_min": 8,
            # [lat, lng] polyline along Indiranagar 5th Cross -> Ulsoor
            "coordinates": [
                [12.9784, 77.6408],
                [12.9776, 77.6382],
                [12.9771, 77.6355],
                [12.9778, 77.6326],
                [12.9789, 77.6295],
                [12.9798, 77.6261],
                [12.9808, 77.6232],
                [12.9817, 77.6203],
            ],
            "segment_ids": ["seg-100ft-start", "seg-5th-cross", "seg-cmh-inner", "seg-ulsoor-east"],
        },
        {
            "id": "route-b-old-madras",
            "name": "Via 100ft Rd & Old Madras Rd",
            "distance_km": 3.3,
            "duration_min": 10,
            # [lat, lng] polyline north on 100ft Rd -> Old Madras Rd -> Ulsoor
            "coordinates": [
                [12.9784, 77.6408],
                [12.9815, 77.6406],
                [12.9844, 77.6402],
                [12.9852, 77.6358],
                [12.9849, 77.6312],
                [12.9841, 77.6268],
                [12.9830, 77.6230],
                [12.9817, 77.6203],
            ],
            "segment_ids": ["seg-100ft-north", "seg-omr-junction", "seg-omr-main", "seg-ulsoor-north"],
        },
        {
            "id": "route-c-12th-main",
            "name": "Via 12th Main & Double Road",
            "distance_km": 3.0,
            "duration_min": 9,
            # [lat, lng] polyline south via 12th Main -> Double Rd -> Ulsoor
            "coordinates": [
                [12.9784, 77.6408],
                [12.9752, 77.6401],
                [12.9736, 77.6372],
                [12.9742, 77.6331],
                [12.9756, 77.6290],
                [12.9774, 77.6252],
                [12.9796, 77.6224],
                [12.9817, 77.6203],
            ],
            "segment_ids": ["seg-12th-main", "seg-double-rd", "seg-indira-cross", "seg-ulsoor-south"],
        },
    ]
