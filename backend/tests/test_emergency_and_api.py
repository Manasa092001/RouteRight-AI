"""API & unit tests for FastAPI endpoints, Emergency Corridor, and Road Photo Upload."""

from __future__ import annotations

import base64
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.analyzer import DecisionSignalSummary, RoadImageAnalysis, SuitabilityByVehicle
from backend.emergency import emergency_manager
from backend.main import app


class TestEmergencyCorridorAndApi(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)
        emergency_manager.end_corridor()

    def tearDown(self) -> None:
        emergency_manager.end_corridor()

    def test_health_and_metadata_endpoints(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["status"], "ok")
        self.assertIn("gemini_model", body)
        self.assertIn("decision_model", body)

        prof = self.client.get("/api/profiles")
        self.assertEqual(prof.status_code, 200)
        self.assertEqual(len(prof.json()["profiles"]), 6)

        segs = self.client.get("/api/segments")
        self.assertEqual(segs.status_code, 200)
        self.assertGreaterEqual(len(segs.json()["segments"]), 10)

    def test_routes_demo_and_ambulance_warning(self) -> None:
        resp = self.client.post(
            "/api/routes",
            json={"vehicle": "ambulance", "use_demo_trip": True},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["has_unsuitable"])
        self.assertEqual(len(data["routes"]), 3)
        self.assertIn("Old Madras", data["routes"][0]["name"])

        # Selecting Ambulance alone must NEVER activate the emergency corridor
        status = self.client.get("/api/emergency/status").json()
        self.assertFalse(status["active"])
        self.assertEqual(status["stage"], "inactive")

    def test_real_emergency_mode_blocked_with_403(self) -> None:
        resp = self.client.post(
            "/api/emergency/start",
            json={"mode": "real", "route_name": "Via Old Madras Rd"},
        )
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(resp.json()["detail"]["error_code"], "REAL_EMERGENCY_DISABLED")

    def test_demo_corridor_stage_progression_and_multilingual_safety(self) -> None:
        start = self.client.post(
            "/api/emergency/start",
            json={"mode": "demo", "route_name": "Via Old Madras Rd"},
        )
        self.assertEqual(start.status_code, 200)
        s1 = start.json()
        self.assertTrue(s1["active"])
        self.assertEqual(s1["stage"], "advance_warning")
        for lang_code in ("en", "hi", "kn", "ta", "te", "mr", "ar"):
            self.assertIn(lang_code, s1["messages_by_language"])
            self.assertTrue(len(s1["messages_by_language"][lang_code]) > 10)
        # Never instruct red-light crossing
        self.assertNotIn("cross the red light", s1["messages_by_language"]["en"].lower())

        # Move close to driver (distance_ahead <= 0.3 km -> proximity alert)
        s2 = self.client.post("/api/emergency/progress", json={"progress": 0.62}).json()
        self.assertEqual(s2["stage"], "proximity_alert")

        # Pass driver along route -> cleared
        s3 = self.client.post("/api/emergency/progress", json={"progress": 0.85}).json()
        self.assertEqual(s3["stage"], "cleared")

        # At 100% journey completion -> automatically ends & clears corridor!
        s4 = self.client.post("/api/emergency/progress", json={"progress": 1.0}).json()
        self.assertFalse(s4["active"])
        self.assertEqual(s4["stage"], "inactive")

    def test_selective_corridor_targeting_excludes_behind_and_unrelated(self) -> None:
        self.client.post(
            "/api/emergency/start",
            json={"mode": "demo", "route_name": "Via Old Madras Rd"},
        )
        ahead = self.client.get("/api/emergency/status?placement=ahead").json()
        self.assertTrue(ahead["targeted"])
        self.assertEqual(ahead["stage"], "advance_warning")

        behind = self.client.get("/api/emergency/status?placement=behind").json()
        self.assertFalse(behind["targeted"])
        self.assertEqual(behind["exclusion_reason"], "behind_ambulance")
        self.assertEqual(behind["stage"], "inactive")

        unrelated = self.client.get("/api/emergency/status?placement=unrelated").json()
        self.assertFalse(unrelated["targeted"])
        self.assertEqual(unrelated["exclusion_reason"], "unrelated_road")
        self.assertEqual(unrelated["stage"], "inactive")

        # Far-away coordinates in Mumbai while corridor is in Bengaluru -> excluded
        off_route = self.client.get("/api/emergency/status?placement=ahead&lat=19.0760&lng=72.8777").json()
        self.assertFalse(off_route["targeted"])
        self.assertEqual(off_route["exclusion_reason"], "unrelated_road")

        # Verify SSE subscribe + selective broadcast works (SubscriberClient is hashable)
        import asyncio
        import json

        async def _check_sse() -> tuple[dict, dict]:
            ahead_gen = emergency_manager.subscribe(placement="ahead")
            unrel_gen = emergency_manager.subscribe(placement="unrelated")
            msg_ahead = await anext(ahead_gen)
            msg_unrel = await anext(unrel_gen)
            await ahead_gen.aclose()
            await unrel_gen.aclose()
            return (
                json.loads(msg_ahead.removeprefix("data: ").strip()),
                json.loads(msg_unrel.removeprefix("data: ").strip()),
            )

        a_evt, u_evt = asyncio.run(_check_sse())
        self.assertTrue(a_evt["targeted"])
        self.assertFalse(u_evt["targeted"])
        self.assertEqual(u_evt["exclusion_reason"], "unrelated_road")

    def test_live_gps_reverse_geocode_and_coordinate_preservation(self) -> None:
        # Reject international GPS coordinates (London)
        bad_gps = self.client.get("/api/places/reverse?lat=51.5074&lng=-0.1278")
        self.assertEqual(bad_gps.status_code, 400)
        self.assertIn("India", bad_gps.json()["detail"])

        # Exact GPS coordinates inside India must be preserved verbatim in routing
        gps_lat, gps_lng = 12.934512, 77.611234
        dest_lat, dest_lng = 12.971598, 77.594566
        with patch("backend.routing._fetch_osrm_routes", return_value=None):
            r = self.client.post(
                "/api/routes",
                json={
                    "vehicle": "car",
                    "start": "Some Displayed Address Text",
                    "destination": "MG Road, Bengaluru",
                    "start_lat": gps_lat,
                    "start_lng": gps_lng,
                    "dest_lat": dest_lat,
                    "dest_lng": dest_lng,
                    "use_demo_trip": False,
                },
            )
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertEqual(body["origin_coords"], [gps_lat, gps_lng])
            self.assertEqual(body["destination_coords"], [dest_lat, dest_lng])
            # Traffic light must be present on every route
            for route in body["routes"]:
                self.assertIn(route["traffic_light"], ("green", "orange", "red"))

        # Reject international destination coordinates in /api/routes
        intl = self.client.post(
            "/api/routes",
            json={
                "vehicle": "car",
                "start": "Bengaluru",
                "destination": "London",
                "start_lat": 12.9716,
                "start_lng": 77.5946,
                "dest_lat": 51.5074,
                "dest_lng": -0.1278,
            },
        )
        self.assertEqual(intl.status_code, 400)

    def test_google_maps_link_import_and_ssrf_india_guards(self) -> None:
        # SSRF guard: reject non-Google host
        bad_host = self.client.post(
            "/api/places/import-maps-link",
            json={"url": "https://evil.example.com/maps/@12.9716,77.5946,15z"},
        )
        self.assertEqual(bad_host.status_code, 400)

        # Reject international Google Maps link (London)
        intl_link = self.client.post(
            "/api/places/import-maps-link",
            json={"url": "https://www.google.com/maps/@51.5074,-0.1278,15z"},
        )
        self.assertEqual(intl_link.status_code, 400)

        # Valid Indian Google Maps link with !3d!4d pin coordinates (AIIMS New Delhi)
        with patch(
            "backend.places.reverse_geocode_india",
            return_value={
                "id": "gps-28.5672-77.21",
                "label": "AIIMS New Delhi",
                "full_address": "AIIMS, Ansari Nagar, New Delhi, Delhi",
                "area": "Ansari Nagar",
                "city": "New Delhi",
                "state": "Delhi",
                "lat": 28.5672,
                "lng": 77.21,
                "country_code": "in",
                "source": "gps_live",
            },
        ):
            ok_link = self.client.post(
                "/api/places/import-maps-link",
                json={"url": "https://www.google.com/maps/place/AIIMS/@28.5672,77.2100,16z/data=!3d28.5672!4d77.2100"},
            )
            self.assertEqual(ok_link.status_code, 200)
            place = ok_link.json()["place"]
            self.assertEqual(place["lat"], 28.5672)
            self.assertEqual(place["lng"], 77.21)
            self.assertEqual(place["source"], "google_maps_link")

    def test_india_wide_offline_search_cities_and_towns(self) -> None:
        from backend.places import search_offline_places

        for query in ("Bengaluru", "New Delhi", "Mumbai", "Mysuru", "Udupi"):
            res = search_offline_places(query)
            self.assertGreaterEqual(len(res), 1, f"Expected match for {query}")
            self.assertEqual(res[0]["country_code"], "in")

    def test_analyze_cached_pilot_image_and_path_traversal(self) -> None:
        resp = self.client.post(
            "/api/analyze",
            json={"image_filename": "5th_cross_narrow.jpg", "force_refresh": False},
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["image_filename"], "5th_cross_narrow.jpg")
        self.assertIn(body["analysis"]["confidence"], ("Likely", "Uncertain"))

        bad = self.client.post(
            "/api/analyze",
            json={"image_filename": "../../etc/passwd", "force_refresh": False},
        )
        self.assertEqual(bad.status_code, 404)

    def test_upload_validation_and_mocked_gemini_pipeline(self) -> None:
        # Reject unsupported MIME type
        bad_mime = self.client.post(
            "/api/analyze/upload",
            json={
                "image_base64": base64.b64encode(b"fakebytes12345678").decode(),
                "mime_type": "application/pdf",
                "filename": "doc.pdf",
            },
        )
        self.assertEqual(bad_mime.status_code, 400)

        # Mocked non-road fast rejection via gemini-decision-1
        fake_img_b64 = base64.b64encode(b"\xff\xd8\xff\xe0" + b"0" * 64).decode()
        with (
            patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}),
            patch(
                "backend.analyzer.run_decisions_prescreen",
                return_value=(
                    "gemini-decision-1",
                    [DecisionSignalSummary(question="is_road_image", value="No", confidence=0.95)],
                    False,
                ),
            ),
        ):
            rej = self.client.post(
                "/api/analyze/upload",
                json={"image_base64": fake_img_b64, "mime_type": "image/jpeg", "filename": "desk.jpg"},
            )
            self.assertEqual(rej.status_code, 200)
            analysis = rej.json()["analysis"]
            self.assertFalse(analysis["is_road_image"])
            self.assertEqual(analysis["confidence"], "Uncertain")
            self.assertEqual(analysis["suitability_by_vehicle"]["car"], "Uncertain")

        # Mocked road photo accepted via gemini-decision-1 + gemini-4-neon
        mock_vision = RoadImageAnalysis(
            is_road_image=True,
            road_width_estimate="wide",
            obstacles=[],
            parking_on_road=False,
            suitability_by_vehicle=SuitabilityByVehicle(
                bike="Suitable",
                auto="Suitable",
                car="Suitable",
                bus="Suitable",
                truck="Suitable",
                ambulance="Suitable",
            ),
            confidence="Likely",
            reasoning="Wide paved arterial with clear lane markings appears passable.",
            model_used="gemini-4-neon",
        )
        with (
            patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}),
            patch(
                "backend.analyzer.run_decisions_prescreen",
                return_value=(
                    "gemini-decision-1",
                    [DecisionSignalSummary(question="is_road_image", value="Yes", confidence=0.97)],
                    None,
                ),
            ),
            patch(
                "backend.analyzer._call_gemini_vision",
                return_value=(mock_vision, "gemini-4-neon"),
            ),
        ):
            ok = self.client.post(
                "/api/analyze/upload",
                json={"image_base64": fake_img_b64, "mime_type": "image/jpeg", "filename": "road.jpg"},
            )
            self.assertEqual(ok.status_code, 200)
            analysis = ok.json()["analysis"]
            self.assertTrue(analysis["is_road_image"])
            self.assertEqual(analysis["confidence"], "Likely")
            self.assertEqual(analysis["model_used"], "gemini-4-neon")
            self.assertEqual(analysis["decision_model_used"], "gemini-decision-1")


if __name__ == "__main__":
    unittest.main()
