"""Run with python -B -m unittest discover -s tests. No external network or keys."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sys
import threading
import time
import unittest
from urllib import request, error

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from bridge.server import Relay, Server, static_file, TTL, STALE
from bridge.client import FishClient, BridgeError


def snapshot(page="one", phase="running", mode="auto", acks=None, seat="builtin"):
    return {"page": page, "acks": acks or [], "state": {
        "version": 1, "round": "match-id", "phase": phase,
        "control": {"mode": mode, "active": seat}, "tick": 812,
    }}


class RelayTests(unittest.TestCase):
    def setUp(self):
        self.now = 10
        self.relay = Relay(lambda: self.now)
        self.agent = {"client": "agent1"}

    def test_no_browser_or_expired_browser(self):
        self.assertEqual(self.relay.snapshot()[0], 503)
        self.assertEqual(self.relay.command("claim", self.agent)[0], 503)
        self.relay.sync(snapshot())
        self.assertEqual(self.relay.snapshot()[0], 200)
        self.now += STALE + .1
        self.assertEqual(self.relay.snapshot()[1]["code"], "browser_offline")

    def test_only_one_browser_at_a_time(self):
        self.relay.sync(snapshot())
        self.assertEqual(self.relay.sync(snapshot("two"))[1]["code"], "another_page")
        self.now += STALE + .1
        self.assertEqual(self.relay.sync(snapshot("two"))[0], 200)

    def test_competing_ai_cannot_release_or_act(self):
        self.relay.sync(snapshot())
        self.assertEqual(self.relay.command("claim", self.agent)[0], 200)
        for op in ("claim", "action", "release"):
            self.assertEqual(self.relay.command(op, {"client": "other"})[0], 409)
        self.assertGreater(self.relay.sync(snapshot())[1]["leaseMs"], 0)
        self.assertEqual(self.relay.command("release", self.agent)[0], 200)
        self.assertEqual(self.relay.sync(snapshot())[1]["leaseMs"], 0)

    def test_lease_timeout_and_renewal(self):
        self.relay.sync(snapshot())
        self.relay.command("claim", self.agent)
        self.now += TTL - 1
        self.relay.sync(snapshot())
        self.assertTrue(self.relay.command("claim", self.agent)[1]["ok"])
        self.now += 2
        self.assertGreater(self.relay.sync(snapshot())[1]["leaseMs"], 0)
        self.now += TTL
        self.assertEqual(self.relay.sync(snapshot())[1]["leaseMs"], 0)
        self.assertEqual(self.relay.command("action", self.agent)[1]["code"], "not_controller")

    def test_local_mode_and_js_control(self):
        self.relay.sync(snapshot(mode="local"))
        self.assertEqual(self.relay.command("claim", self.agent)[1]["code"], "external_disabled")
        self.relay.sync(snapshot(seat="js"))
        self.assertEqual(self.relay.command("claim", self.agent)[1]["code"], "seat_busy")

    def test_move_validation_precedes_delivery(self):
        self.relay.sync(snapshot())
        self.relay.command("claim", self.agent)
        action = {**self.agent, "type": "ping", "id": "check1", "round": "match-id"}
        for changes, expected in [
            ({"owner": "human"}, "not_allowed"), ({"round": "old"}, "stale_round"),
            ({"type": "pause"}, "unknown_action"), ({"id": ""}, "bad_id")
        ]:
            self.assertEqual(self.relay.command("action", {**action, **changes})[1]["code"], expected)
        self.assertFalse(self.relay.jobs)

    def test_allowlisted_static_assets_only(self):
        for page in ("/", "/index.html", "/src/app.js", "/src/style.css",
                     "/assets/audio/garden.mp3", "/assets/art/king.webp"):
            self.assertTrue(static_file(page), page)
        for private in ("/.runtime/session-17835.json", "/.git/config", "/bridge/server.py",
                        "/src/../index.html", "/assets/../../.git/config", "/docs/AI.md", "/src/file.py"):
            self.assertIsNone(static_file(private))


class HttpClientTests(unittest.TestCase):
    def setUp(self):
        self.server = Server(0)
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": .02}, daemon=True)
        self.thread.start()
        self.client = FishClient(port=self.server.server_port, token=self.server.relay.bot_key)

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(3)

    def request(self, path, body=None, key=None, origin=None):
        headers = {"Content-Type": "application/json"}
        if key:
            headers["Authorization"] = "Bearer " + key
        if origin:
            headers["Origin"] = origin
        req = request.Request(self.server.base + path, data=(None if body is None else json.dumps(body).encode()),
                              headers=headers)
        opener = request.build_opener(request.ProxyHandler({}))
        try:
            with opener.open(req, timeout=3) as result:
                return result.status, result.read()
        except error.HTTPError as e:
            return e.code, e.read()

    def browser(self, acks=None, phase="running"):
        status, data = self.request("/_game/sync", snapshot(acks=acks, phase=phase),
                                    self.server.relay.browser_key, self.server.base)
        self.assertEqual(status, 200)
        return json.loads(data)

    def test_auth_and_local_content(self):
        self.assertTrue(self.server.base.startswith("http://127.0.0.1:"))
        self.assertIn("萌植战僵尸".encode(), self.request("/")[1])
        self.assertEqual(self.request("/.runtime/session-17835.json")[0], 404)
        self.assertEqual(self.request("/api/v1/state")[0], 401)
        self.assertEqual(self.request("/api/v1/state", key=self.server.relay.browser_key)[0], 401)
        self.assertEqual(self.request("/api/v1/state", key=self.client._key, origin="https://other.invalid")[0], 403)
        self.assertEqual(self.request("/_game/sync", snapshot(), self.client._key)[0], 401)
        self.assertEqual(self.request("/api/v1/action", [], self.client._key)[0], 400)

    def test_real_http_request_waits_for_browser_acknowledgement(self):
        self.browser()
        world = self.client.state()
        with self.client:
            self.assertGreater(self.browser()["leaseMs"], 0)
            with ThreadPoolExecutor(max_workers=1) as pool:
                job = pool.submit(self.client.plant, world, "F1", 2, 1, request_id="sample-1")
                for _ in range(50):
                    pending = self.browser()["actions"]
                    if pending:
                        break
                    time.sleep(.01)
                self.assertEqual(len(pending), 1)
                action = pending[0]
                self.assertEqual(action["action"]["round"], "match-id")
                self.assertNotIn("client", action["action"])
                self.assertFalse(job.done())
                # No confirmation yet, so the relay repeats the same ticket.
                self.assertEqual(self.browser()["actions"][0]["ticket"], action["ticket"])
                ack = {"ticket": action["ticket"], "result": {"ok": True, "code": "planted", "tick": 813}}
                self.browser([ack])
                self.assertEqual(job.result(timeout=3)["tick"], 813)
        self.assertFalse(self.browser()["actions"])
        self.assertEqual(self.browser()["leaseMs"], 0)

    def test_client_reports_errors_instead_of_silently_accepting(self):
        with self.assertRaisesRegex(BridgeError, "browser_offline"):
            self.client.state()
        self.browser()
        with self.assertRaisesRegex(BridgeError, "not_controller"):
            self.client.ping(self.client.state(), 2, 0)
        with self.client:
            with self.assertRaisesRegex(BridgeError, "stale_round"):
                self.client.discard({"round": "past"}, "F2")


if __name__ == "__main__":
    unittest.main()
