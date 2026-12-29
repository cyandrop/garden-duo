"""Local-only HTTP relay for the Garden Duo fish seat. Python 3.9+, standard library."""
from __future__ import annotations

import argparse
import hmac
import json
import os
from pathlib import Path
import secrets
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PORT = 17835
TTL = 10.0
STALE = 3.5
WAIT = 2.4
MIME = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".webp": "image/webp",
    ".wav": "audio/wav", ".mp3": "audio/mpeg"
}


def failure(code: str) -> dict:
    return {"ok": False, "code": code}


def short_string(value, limit=64) -> bool:
    return isinstance(value, str) and 0 < len(value) <= limit


def static_file(path: str):
    """Exact allowlist. No .git, session files, Python sources or directory listings."""
    if path == "/":
        path = "/index.html"
    if not path.startswith("/") or "\\" in path or "%" in path or ":" in path:
        return None
    parts = path[1:].split("/")
    if any(not part or part.startswith(".") for part in parts):
        return None
    file = ROOT.joinpath(*parts)
    ext = file.suffix.lower()
    allowed = (path == "/index.html" or
               (len(parts) == 2 and parts[0] == "src" and ext in {".css", ".js"}) or
               (len(parts) == 3 and parts[:2] == ["assets", "art"] and ext == ".webp") or
               (len(parts) == 3 and parts[:2] == ["assets", "audio"] and ext in {".mp3", ".wav"}))
    if not allowed or file.resolve() != file or not file.is_file():
        return None
    return file, MIME[ext]


class Relay:
    """The browser is authoritative. A queued move is never reported as success."""

    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = threading.Condition()
        self.browser_key = secrets.token_urlsafe(32)
        self.bot_key = secrets.token_urlsafe(32)
        self.state = None
        self.page = None
        self.seen = -1e12
        self.client = None
        self.until = 0
        self.jobs = {}

    def _cancel(self, code: str):
        for job in self.jobs.values():
            if job["answer"] is None:
                job["answer"] = failure("delivery_unknown" if job["sent"] else code)
        self.lock.notify_all()

    def _expire(self):
        if self.client and self.clock() >= self.until:
            self.client = None
            self._cancel("lease_expired")

    def _fresh(self):
        return self.state is not None and self.clock() - self.seen < STALE

    def sync(self, packet: dict) -> tuple:
        state, acks, page = packet.get("state"), packet.get("acks"), packet.get("page")
        if (not isinstance(state, dict) or not isinstance(state.get("control"), dict)
                or state.get("version") != 1 or not isinstance(acks, list)
                or not short_string(page) or len(acks) > 64):
            return 400, failure("bad_sync")
        with self.lock:
            if page != self.page:
                if self._fresh():
                    return 409, failure("another_page")
                self._cancel("page_changed")
                self.page = page
            self.seen = self.clock()
            self.state = state
            for ack in acks:
                if not isinstance(ack, dict) or not short_string(ack.get("ticket")):
                    continue
                job = self.jobs.get(ack["ticket"])
                if job and isinstance(ack.get("result"), dict):
                    job["answer"] = ack["result"]
            self._expire()
            if state["control"].get("mode") == "local":
                self.client = None
                self.until = 0
                self._cancel("external_disabled")
            self.lock.notify_all()
            actions = []
            for ticket, job in self.jobs.items():
                if job["answer"] is not None:
                    continue
                if job["client"] != self.client or self.clock() >= job["deadline"]:
                    continue
                job["sent"] = True
                actions.append({"ticket": ticket, "action": job["action"]})
            lease = max(0, int((self.until - self.clock())*1000)) if self.client else 0
            return 200, {"ok": True, "actions": actions, "leaseMs": lease}

    def snapshot(self) -> tuple:
        with self.lock:
            if not self._fresh():
                return 503, failure("browser_offline")
            return 200, {"ok": True, "state": self.state, "ageMs": int((self.clock()-self.seen)*1000)}

    def command(self, op: str, body: dict) -> tuple:
        if op not in ("claim", "release", "action"):
            return 404, failure("not_found")
        client = body.get("client")
        if not short_string(client):
            return 400, failure("bad_client")
        with self.lock:
            self._expire()
            if op == "release":
                if self.client is not None and self.client != client:
                    return 409, failure("not_controller")
                self.until = 0
                self.client = None
                self._cancel("released")
                return 200, {"ok": True, "code": "released"}
            if not self._fresh():
                return 503, failure("browser_offline")
            control = self.state["control"]
            if control.get("mode") == "local":
                return 409, failure("external_disabled")
            if op == "claim":
                if control.get("active") == "js" or self.client and self.client != client:
                    return 409, failure("seat_busy")
                self.client = client
                self.until = self.clock() + TTL
                return 200, {"ok": True, "code": "claimed", "leaseMs": int(TTL*1000)}
            if client != self.client:
                return 409, failure("not_controller")
            if not short_string(body.get("id")):
                return 400, failure("bad_id")
            if body.get("owner", "fish") != "fish":
                return 403, failure("not_allowed")
            if body.get("type") not in ("plant", "discard", "remove", "ping"):
                return 400, failure("unknown_action")
            if not self.state.get("round"):
                return 409, failure("no_match")
            if body.get("round") != self.state["round"]:
                return 409, failure("stale_round")
            if len(self.jobs) >= 16:
                return 429, failure("busy")
            ticket = secrets.token_urlsafe(14)
            job = {
                "client": client, "action": {k: v for k, v in body.items() if k != "client"},
                "deadline": self.clock()+WAIT, "answer": None, "sent": False
            }
            self.jobs[ticket] = job
            try:
                self.lock.wait_for(lambda: job["answer"] is not None, timeout=WAIT)
                reply = job["answer"]
                if reply is None:
                    return 504, failure("delivery_unknown" if job["sent"] else "not_delivered")
                return (200 if reply.get("ok") else 409), reply
            finally:
                del self.jobs[ticket]


class Handler(BaseHTTPRequestHandler):
    server_version = "GardenDuo/1"
    sys_version = ""

    def setup(self):
        super().setup()
        self.connection.settimeout(6)

    def log_message(self, fmt, *args):
        # Never log request targets or authentication material.
        return

    def respond(self, status: int, body, mime="application/json; charset=utf-8"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, TimeoutError):
                pass

    def allowed(self):
        expected = "127.0.0.1:" + str(self.server.server_port)
        origin = self.headers.get("Origin")
        return (self.headers.get("Host") == expected and
                (origin is None or origin == "http://" + expected) and
                self.headers.get("Sec-Fetch-Site") != "cross-site")

    def auth(self, key):
        raw = self.headers.get("Authorization", "")
        return raw.isascii() and hmac.compare_digest(raw, "Bearer " + key)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self.allowed():
            return self.respond(403, failure("bad_origin"))
        path = urlsplit(self.path).path
        relay = self.server.relay
        if path == "/api/v1/state":
            if not self.auth(relay.bot_key):
                return self.respond(401, failure("unauthorized"))
            return self.respond(*relay.snapshot())
        if path == "/health":
            return self.respond(200, {"ok": True, "version": 1})
        asset = static_file(path)
        if not asset:
            return self.respond(404, failure("not_found"))
        try:
            self.respond(200, asset[0].read_bytes(), asset[1])
        except OSError:
            self.respond(404, failure("not_found"))

    def do_POST(self):
        if not self.allowed():
            return self.respond(403, failure("bad_origin"))
        relay = self.server.relay
        game = self.path == "/_game/sync"
        if not self.auth(relay.browser_key if game else relay.bot_key):
            return self.respond(401, failure("unauthorized"))
        if self.headers.get_content_type() != "application/json":
            return self.respond(415, failure("expected_json"))
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size < 2 or size > (262144 if game else 4096) or self.headers.get("Transfer-Encoding"):
                return self.respond(413, failure("bad_size"))
            body = json.loads(self.rfile.read(size).decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError()
            # Reject non-standard numbers and invalid surrogate escapes.
            json.dumps(body, ensure_ascii=False, allow_nan=False).encode("utf-8")
        except (ValueError, UnicodeError, RecursionError, TimeoutError):
            return self.respond(400, failure("bad_json"))
        if game:
            return self.respond(*relay.sync(body))
        if self.path.startswith("/api/v1/"):
            return self.respond(*relay.command(self.path[len("/api/v1/"):], body))
        self.respond(404, failure("not_found"))


class Server(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True
    request_queue_size = 32

    def __init__(self, port=DEFAULT_PORT):
        super().__init__(("127.0.0.1", port), Handler)
        self.relay = Relay()
        self.base = f"http://127.0.0.1:{self.server_port}"
        self.game_url = self.base + "/#garden=" + self.relay.browser_key
        self.receipt = ROOT / ".runtime" / f"session-{self.server_port}.json"

    def prepare(self):
        self.receipt.parent.mkdir(mode=0o700, exist_ok=True)
        temp = self.receipt.with_suffix("." + secrets.token_hex(6))
        data = {"base": self.base, "token": self.relay.bot_key}
        with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(temp, self.receipt)

    def cleanup(self):
        try:
            current = json.loads(self.receipt.read_text(encoding="utf-8"))
            if current.get("token") == self.relay.bot_key:
                self.receipt.unlink()
        except (OSError, ValueError):
            pass


def main():
    parser = argparse.ArgumentParser(description="Garden Duo | Local AI bridge")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="port on 127.0.0.1")
    parser.add_argument("--no-open", action="store_true", help="print the private local game URL without opening the browser")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("Invalid port")
    try:
        server = Server(args.port)
    except OSError as e:
        raise SystemExit(f"Cannot open 127.0.0.1:{args.port}. Close the other launcher or use --port 17836. ({e})")
    with server:
        try:
            server.prepare()
            print("Garden Duo | AI bridge:", server.base)
            print("Use the game tab opened here. Keep this window open. Ctrl+C stops the bridge.")
            print("Local bot credentials:", server.receipt.relative_to(ROOT), "(private)")
            if args.no_open or not webbrowser.open(server.game_url):
                print("Private browser URL, do not share:", server.game_url, flush=True)
            server.serve_forever(poll_interval=0.25)
        except KeyboardInterrupt:
            print("Bridge stopped.")
        finally:
            server.cleanup()


if __name__ == "__main__":
    main()
