"""Lightweight unit tests that run without a PostgreSQL database."""
import sys
import time
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

FASTAPI_DIR = Path(__file__).resolve().parents[1]
if str(FASTAPI_DIR) not in sys.path:
    sys.path.insert(0, str(FASTAPI_DIR))

from app import auth, maps, services  # noqa: E402
from app.main import app  # noqa: E402


class AuditUnitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Avoid calling lifespan DB migrations during unit tests.
        cls.client = TestClient(app)

    def test_health_live_without_db(self):
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"ok": True, "service": "yago-api"})

    def test_security_headers_on_api_and_health(self):
        for path in ("/health", "/api/config"):
            res = self.client.get(path)
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.headers.get("x-content-type-options"), "nosniff")
            self.assertEqual(res.headers.get("x-frame-options"), "DENY")
            self.assertEqual(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin")
            self.assertEqual(res.headers.get("cross-origin-opener-policy"), "same-origin")
            self.assertIn("default-src 'none'", res.headers.get("content-security-policy", ""))

    def test_docs_skip_restrictive_csp(self):
        res = self.client.get("/docs")
        self.assertEqual(res.status_code, 200)
        self.assertNotIn("content-security-policy", {k.lower() for k in res.headers.keys()})

    def test_password_hash_and_verify(self):
        encoded = auth.password_hash("Strong-Password-2026!")
        self.assertTrue(encoded.startswith("scrypt$16384$"))
        self.assertTrue(auth.verify_password("Strong-Password-2026!", encoded))
        self.assertFalse(auth.verify_password("Wrong-Password-2026!", encoded))
        self.assertFalse(auth.verify_password("Strong-Password-2026!", "malformed"))

    def test_totp_validation(self):
        secret = "JBSWY3DPEHPK3PXP"
        code = auth.totp(secret, int(time.time() // 30))
        self.assertTrue(auth.valid_totp(secret, code))
        self.assertFalse(auth.valid_totp(secret, "abcdef"))
        self.assertFalse(auth.valid_totp(secret, "12345"))

    def test_routes_rejects_out_of_range_coordinates(self):
        res = self.client.get("/api/routes?startLat=999&startLng=71.4&endLat=51.1&endLng=71.4")
        self.assertEqual(res.status_code, 422)
        res2 = self.client.get("/api/routes?startLat=51.1&startLng=-200&endLat=51.1&endLng=71.4")
        self.assertEqual(res2.status_code, 422)

    def test_maps_cache_prunes_expired_and_caps_size(self):
        original = dict(maps.cache)
        try:
            maps.cache.clear()
            now = time.monotonic()
            maps.cache[("old", ())] = (now - maps.CACHE_TTL_SECONDS - 10, {"old": True})
            for i in range(maps.CACHE_MAX_SIZE + 5):
                maps.cache[("item", (i,))] = (now + i, {"i": i})
            maps._prune_cache(now)
            self.assertNotIn(("old", ()), maps.cache)
            self.assertLess(len(maps.cache), maps.CACHE_MAX_SIZE)
        finally:
            maps.cache.clear()
            maps.cache.update(original)

    def test_profile_update_normalizes_whitespace_phone(self):
        model = services.ProfileUpdate(fullName="Айдана Нур", phone="   ")
        self.assertIsNone(model.phone)
        model2 = services.ProfileUpdate(fullName="Айдана Нур", phone=" +77001234567 ")
        self.assertEqual(model2.phone, "+77001234567")

    def test_uuid_path_validation_returns_422(self):
        fake_user = {
            "id": "00000000-0000-0000-0000-000000000001",
            "session_id": "00000000-0000-0000-0000-000000000002",
            "roles": ["client", "operator", "admin"],
        }
        app.dependency_overrides[auth.current] = lambda: fake_user
        app.dependency_overrides[auth.get_db] = lambda: None
        try:
            self.assertEqual(self.client.get("/api/orders/not-a-uuid").status_code, 422)
            self.assertEqual(self.client.delete("/api/auth/sessions/not-a-uuid").status_code, 422)
            self.assertEqual(self.client.patch("/api/operator/zones/not-a-uuid/status", json={"active": False}).status_code, 422)
            self.assertEqual(self.client.delete("/api/admin/sessions/not-a-uuid").status_code, 422)
        finally:
            app.dependency_overrides.pop(auth.current, None)
            app.dependency_overrides.pop(auth.get_db, None)


if __name__ == "__main__":
    unittest.main()
