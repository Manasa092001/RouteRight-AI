"""Unit tests for backend/profiles.py and backend/scoring.py."""

from __future__ import annotations

import unittest

from backend.mock_routes import get_demo_routes
from backend.profiles import PROFILES_DISCLAIMER, VEHICLE_PROFILES, get_profile
from backend.scoring import get_profiles_metadata, rank_routes, score_route, score_segment


class TestProfilesAndScoring(unittest.TestCase):
    def test_six_motorized_vehicles_present(self) -> None:
        expected = {"bike", "auto", "car", "bus", "truck", "ambulance"}
        self.assertEqual(set(VEHICLE_PROFILES.keys()), expected)
        meta = get_profiles_metadata()
        self.assertEqual(meta["disclaimer"], PROFILES_DISCLAIMER)

    def test_measured_width_overrides_ai_and_sets_verified(self) -> None:
        seg = {
            "id": "seg-test-measured",
            "name": "Measured Test Lane",
            "measured_width_m": 3.2,
            "image": "5th_cross_narrow.jpg",
            "parking_on_road": True,
        }
        car_res = score_segment(seg, "car")
        self.assertEqual(car_res["confidence"], "Verified")
        self.assertEqual(car_res["analysis_source"], "measured_width")
        self.assertEqual(car_res["rating"], "Suitable")

        truck_res = score_segment(seg, "truck")
        self.assertEqual(truck_res["confidence"], "Verified")
        self.assertEqual(truck_res["rating"], "Unsuitable")

    def test_unmeasured_with_image_uses_gemini_not_verified(self) -> None:
        seg = {
            "id": "seg-test-ai",
            "name": "AI Only Collector",
            "measured_width_m": None,
            "image": "12th_main_parked.jpg",
            "parking_on_road": True,
        }
        res = score_segment(seg, "car")
        self.assertIn(res["confidence"], ("Likely", "Uncertain"))
        self.assertEqual(res["analysis_source"], "gemini_image_analysis")

    def test_no_measurement_and_no_image_is_always_uncertain(self) -> None:
        seg = {
            "id": "seg-empty",
            "name": "Unknown Lane",
            "measured_width_m": None,
            "image": None,
            "parking_on_road": False,
        }
        for vid in ("bike", "auto", "car", "bus", "truck", "ambulance"):
            res = score_segment(seg, vid)  # type: ignore[arg-type]
            self.assertEqual(res["rating"], "Uncertain")
            self.assertEqual(res["confidence"], "Uncertain")
            self.assertNotEqual(res["rating"], "Suitable")

    def test_distinct_demo_recommendations_by_vehicle(self) -> None:
        def top_route(vehicle: str) -> dict:
            routes = [score_route(r, vehicle) for r in get_demo_routes()]  # type: ignore[arg-type]
            ranked = rank_routes(routes, vehicle)  # type: ignore[arg-type]
            return ranked[0]

        car_top = top_route("car")
        bus_top = top_route("bus")
        truck_top = top_route("truck")
        amb_top = top_route("ambulance")

        self.assertIn("5th Cross", car_top["name"])
        self.assertTrue(car_top["recommended"])

        self.assertIn("12th Main", bus_top["name"])
        self.assertTrue(bus_top["recommended"])

        self.assertIn("Old Madras", truck_top["name"])
        self.assertTrue(truck_top["recommended"])

        self.assertIn("Old Madras", amb_top["name"])
        self.assertTrue(amb_top["recommended"])
        self.assertNotIn("guaranteed safe", amb_top["reason"].lower())

    def test_uncovered_route_never_recommended_and_is_uncertain(self) -> None:
        remote_route = {
            "id": "remote-1",
            "name": "Via Mumbai-Pune Expy",
            "distance_km": 148.0,
            "duration_min": 165,
            "coordinates": [[19.076, 72.8777], [18.5204, 73.8567]],
            "segment_ids": [],
        }
        scored = score_route(remote_route, "car")
        ranked = rank_routes([scored], "car")
        self.assertEqual(ranked[0]["rating"], "Uncertain")
        self.assertEqual(ranked[0]["coverage_pct"], 0)
        self.assertFalse(ranked[0]["recommended"])


if __name__ == "__main__":
    unittest.main()
