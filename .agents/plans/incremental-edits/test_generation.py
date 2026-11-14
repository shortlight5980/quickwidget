import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

workspace = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(workspace / "server"))
os.environ["DATABASE_PATH"] = str(Path(tempfile.mkdtemp(prefix="quickwidget-patch-")) / "test.sqlite3")
os.environ["LLM_API_KEY"] = "test-key"

from fastapi.testclient import TestClient
import main


CODE = "<!doctype html><html><body><button>开始</button></body></html>"
PATCH = json.dumps(
    {"edits": [{"search": "<button>开始</button>", "replace": "<button>暂停</button>"}]},
    ensure_ascii=False,
)
requests = []


class MockResponse:
    def __init__(self, output):
        self.output = output

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    def raise_for_status(self):
        pass

    async def aiter_lines(self):
        yield "data: " + json.dumps({"choices": [{"delta": {"content": self.output}}]})
        yield "data: " + json.dumps({"choices": [{"delta": {}, "finish_reason": "stop"}]})
        yield "data: [DONE]"


class MockAsyncClient:
    def __init__(self, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    def stream(self, _method, _url, **kwargs):
        requests.append(kwargs["json"])
        return MockResponse(f"```html\n{CODE}\n```" if len(requests) == 1 else PATCH)


def events(response):
    return [
        json.loads(line[6:])
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]


class GenerationProtocolTest(unittest.TestCase):
    def test_first_generation_and_incremental_edit(self):
        with patch.object(main.httpx, "AsyncClient", MockAsyncClient), TestClient(main.app) as client:
            session_id = client.post("/api/sessions", json={}).json()["id"]
            first = client.post(
                f"/api/sessions/{session_id}/generations",
                json={"request_id": "first", "prompt": "创建按钮", "base_version": 0},
            )
            first_events = events(first)
            self.assertIn("完整", requests[0]["messages"][0]["content"])
            assistant_id = next(event["assistant_id"] for event in first_events if event["type"] == "ready")
            commit = client.post(
                f"/api/sessions/{session_id}/generations/{assistant_id}/commit",
                json={"base_version": 0, "code": CODE, "processing_version": "1"},
            )
            self.assertEqual(commit.json()["session"]["version"], 1)

            second = client.post(
                f"/api/sessions/{session_id}/generations",
                json={"request_id": "second", "prompt": "改成暂停", "base_version": 1},
            )
            second_events = events(second)
            self.assertIn('"edits"', requests[1]["messages"][0]["content"])
            self.assertTrue(any(CODE in message["content"] for message in requests[1]["messages"]))
            self.assertEqual(
                "".join(event["content"] for event in second_events if event["type"] == "text"),
                PATCH,
            )
            second_id = next(event["assistant_id"] for event in second_events if event["type"] == "ready")
            updated_code = CODE.replace("开始", "暂停")
            result = client.post(
                f"/api/sessions/{session_id}/generations/{second_id}/commit",
                json={"base_version": 1, "code": updated_code, "processing_version": "1"},
            )
            self.assertEqual(result.json()["session"]["version"], 2)
            self.assertEqual(client.get(f"/api/sessions/{session_id}").json()["current_code"], updated_code)


if __name__ == "__main__":
    unittest.main()
