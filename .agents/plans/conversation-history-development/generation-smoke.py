import json
import os
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx
import uvicorn


CODE = "<!doctype html><html><body><button>继续</button></body></html>"
received_requests = []


class MockLLMHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("content-length", "0"))
        received_requests.append(json.loads(self.rfile.read(length)))
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        events = [
            {"choices": [{"delta": {"content": f"```html\n{CODE}\n```"}, "finish_reason": None}]},
            {"choices": [{"delta": {}, "finish_reason": "stop"}]},
        ]
        for event in events:
            self.wfile.write(f"data: {json.dumps(event)}\n\n".encode())
            self.wfile.flush()
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()

    def log_message(self, *_args):
        return


def collect_events(response):
    events = []
    for line in response.iter_lines():
        if line.startswith("data: "):
            payload = line[6:]
            if payload != "[DONE]":
                events.append(json.loads(payload))
    return events


temp_path = Path(tempfile.gettempdir()) / "quickwidget-generation-smoke.sqlite3"
for suffix in ("", "-wal", "-shm"):
    try:
        Path(f"{temp_path}{suffix}").unlink()
    except FileNotFoundError:
        pass

os.environ.update(
    {
        "LLM_API_KEY": "test-key",
        "LLM_BASE_URL": "http://127.0.0.1:8765/v1",
        "DATABASE_PATH": str(temp_path),
        "PORT": "8766",
    }
)

mock = ThreadingHTTPServer(("127.0.0.1", 8765), MockLLMHandler)
mock_thread = threading.Thread(target=mock.serve_forever, daemon=True)
mock_thread.start()

import sys

sys.path.insert(0, str(Path(__file__).parents[3] / "server"))
import main

server = uvicorn.Server(uvicorn.Config(main.app, host="127.0.0.1", port=8766, log_level="error"))
server_thread = threading.Thread(target=server.run, daemon=True)
server_thread.start()
time.sleep(0.7)

with httpx.Client(base_url="http://127.0.0.1:8766", timeout=10.0) as client:
    session = client.post("/api/sessions", json={}).json()
    with client.stream(
        "POST",
        f"/api/sessions/{session['id']}/generations",
        json={"request_id": "first", "prompt": "做一个按钮", "base_version": 0},
    ) as response:
        events = collect_events(response)
    assistant_id = next(event["assistant_id"] for event in events if event["type"] == "ready")
    detail = client.get(f"/api/sessions/{session['id']}").json()
    assert detail["active_generation"]["status"] == "awaiting_commit"
    committed = client.post(
        f"/api/sessions/{session['id']}/generations/{assistant_id}/commit",
        json={"base_version": 0, "code": CODE, "processing_version": "1"},
    ).json()
    assert committed["session"]["version"] == 1

    with client.stream(
        "POST",
        f"/api/sessions/{session['id']}/generations",
        json={"request_id": "second", "prompt": "再加一个暂停按钮", "base_version": 1},
    ) as response:
        second_events = collect_events(response)
    second_assistant_id = next(
        event["assistant_id"] for event in second_events if event["type"] == "ready"
    )
    client.post(
        f"/api/sessions/{session['id']}/generations/{second_assistant_id}/commit",
        json={"base_version": 1, "code": CODE, "processing_version": "1"},
    )

assert any(CODE in message["content"] for message in received_requests[1]["messages"])
print("generation smoke test passed")

server.should_exit = True
mock.shutdown()
for suffix in ("", "-wal", "-shm"):
    try:
        Path(f"{temp_path}{suffix}").unlink()
    except PermissionError:
        pass
