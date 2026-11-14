import json
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from database import Database
from model_settings import ModelSettings


class MigrationTest(unittest.TestCase):
    def test_upgrade_preserves_existing_data_and_version(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "upgrade.sqlite3"
            with closing(sqlite3.connect(path)) as connection, connection:
                connection.execute("CREATE TABLE sessions (id TEXT PRIMARY KEY)")
                connection.execute("INSERT INTO sessions VALUES ('existing')")
                connection.execute("PRAGMA user_version = 1")
            database = Database(path)
            database.initialize()
            with database.transaction() as connection:
                self.assertEqual(connection.execute("PRAGMA user_version").fetchone()[0], 2)
                self.assertEqual(connection.execute("SELECT id FROM sessions").fetchone()[0], "existing")
                self.assertIsNotNone(connection.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name='settings'"
                ).fetchone())

    def test_failed_upgrade_does_not_advance_version(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "failed.sqlite3"
            with closing(sqlite3.connect(path)) as connection, connection:
                connection.execute("CREATE TABLE settings (other TEXT)")
                connection.execute("PRAGMA user_version = 1")
            with self.assertRaises(sqlite3.OperationalError):
                Database(path).initialize()
            with closing(sqlite3.connect(path)) as connection, connection:
                self.assertEqual(connection.execute("PRAGMA user_version").fetchone()[0], 1)


class SettingsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.old_database_path = os.environ.get("DATABASE_PATH")
        os.environ["DATABASE_PATH"] = str(Path(cls.directory.name) / "api.sqlite3")
        import main
        cls.main = main
        cls.defaults = SimpleNamespace(
            LLM_BASE_URL="https://default.example/v1",
            LLM_API_KEY="default-secret",
            LLM_MODEL="default-model",
        )
        cls.main.model_settings = ModelSettings(cls.main.database, cls.defaults)

    @classmethod
    def tearDownClass(cls):
        if cls.old_database_path is None:
            os.environ.pop("DATABASE_PATH", None)
        else:
            os.environ["DATABASE_PATH"] = cls.old_database_path
        cls.directory.cleanup()

    def setUp(self):
        self.main.model_settings.update({"base_url": None, "api_key": None, "model": None})
        self.client = TestClient(self.main.app)

    def tearDown(self):
        self.client.close()

    def test_partial_overrides_clear_fallback_and_secret_not_returned(self):
        initial = self.client.get("/api/settings")
        self.assertEqual(initial.json()["api_key_source"], "environment")
        self.assertNotIn("default-secret", initial.text)
        saved = self.client.patch("/api/settings", json={
            "base_url": "https://example.test/v1/",
            "api_key": "saved-secret",
            "model": "custom-model",
        })
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["base_url"], "https://example.test/v1")
        self.assertEqual(saved.json()["api_key_source"], "settings")
        self.assertNotIn("saved-secret", saved.text)
        self.assertNotIn("saved-secret", self.client.get("/api/settings").text)
        self.client.patch("/api/settings", json={"model": None})
        effective = self.main.model_settings.effective()
        self.assertEqual((effective.base_url, effective.api_key, effective.model),
                         ("https://example.test/v1", "saved-secret", "default-model"))
        self.client.patch("/api/settings", json={"api_key": None, "base_url": None})
        effective = self.main.model_settings.effective()
        self.assertEqual((effective.base_url, effective.api_key, effective.model),
                         ("https://default.example/v1", "default-secret", "default-model"))

    def test_invalid_url_does_not_update_other_fields(self):
        for url in ("file:///etc/passwd", "https://user:pass@example.com", "https://host/?token=x", "https://host:bad"):
            result = self.client.patch("/api/settings", json={"base_url": url, "model": "should-not-save"})
            self.assertEqual(result.status_code, 422)
            self.assertEqual(self.main.model_settings.effective().model, "default-model")

    def test_generation_uses_saved_settings(self):
        captured = {}

        class FakeResponse:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                return False

            def raise_for_status(self):
                pass

            async def aiter_lines(self):
                yield "data: " + json.dumps({"choices": [{"delta": {"content": "<html><body>ok</body></html>"}}]})
                yield "data: " + json.dumps({"choices": [{"delta": {}, "finish_reason": "stop"}]})
                yield "data: [DONE]"

        class FakeClient:
            def __init__(self, **_kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                return False

            def stream(self, method, url, **kwargs):
                captured.update(method=method, url=url, **kwargs)
                return FakeResponse()

        self.client.patch("/api/settings", json={
            "base_url": "https://saved.example/v1",
            "api_key": "saved-secret",
            "model": "saved-model",
        })
        session = self.client.post("/api/sessions", json={}).json()
        with patch.object(self.main.httpx, "AsyncClient", FakeClient):
            result = self.client.post(
                f"/api/sessions/{session['id']}/generations",
                json={"request_id": "settings-test", "prompt": "测试", "base_version": 0},
            )
        self.assertIn('"type": "ready"', result.text)
        self.assertEqual(captured["url"], "https://saved.example/v1/chat/completions")
        self.assertEqual(captured["headers"]["Authorization"], "Bearer saved-secret")
        self.assertEqual(captured["json"]["model"], "saved-model")


if __name__ == "__main__":
    unittest.main()
