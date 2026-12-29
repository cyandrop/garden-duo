"""Minimal local control API. No third-party imports, files outside the project or cloud keys."""
from __future__ import annotations

import json
import secrets
from pathlib import Path
import threading
import time
from urllib import error, request

ROOT = Path(__file__).resolve().parent.parent


class BridgeError(Exception):
    def __init__(self, code, detail=None):
        self.code = code
        self.detail = detail
        super().__init__(str(code))


class _NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class FishClient:
    """Call claim before playing. The context manager renews the lease as you think."""

    def __init__(self, port=17835, token=None, client=None):
        self.port = int(port)
        self.base = f"http://127.0.0.1:{self.port}"
        self.client = client or "fish-" + secrets.token_hex(8)
        if token is None:
            try:
                config = json.loads((ROOT / ".runtime" / f"session-{self.port}.json").read_text(encoding="utf-8"))
                if config.get("base") != self.base:
                    raise ValueError()
                token = config["token"]
            except (OSError, KeyError, ValueError) as e:
                raise BridgeError("start_bridge_first") from e
        self._key = token
        self._stop = threading.Event()
        self._renew = None
        self.lease_error = None

    def _request(self, endpoint, payload=None):
        data = None if payload is None else json.dumps(payload, allow_nan=False).encode("utf-8")
        req = request.Request(self.base + "/api/v1/" + endpoint, data=data, headers={
            "Content-Type": "application/json", "Authorization": "Bearer " + self._key
        })
        opener = request.build_opener(request.ProxyHandler({}), _NoRedirect())
        try:
            with opener.open(req, timeout=4) as response:
                result = json.load(response)
        except error.HTTPError as e:
            try:
                result = json.loads(e.read())
            except ValueError:
                raise BridgeError("http_" + str(e.code)) from e
        except (OSError, ValueError) as e:
            raise BridgeError("bridge_unreachable") from e
        if not result.get("ok"):
            raise BridgeError(result.get("code", "unexpected_reply"), result)
        return result

    def state(self):
        return self._request("state")["state"]

    def claim(self):
        return self._request("claim", {"client": self.client})

    def release(self):
        return self._request("release", {"client": self.client})

    def act(self, state, kind, *, request_id=None, **kwargs):
        """Use the snapshot's round. Never silently retry an ambiguous delivery."""
        cmd = {**kwargs, "type": kind, "round": state["round"], "client": self.client,
               "id": request_id or secrets.token_hex(12)}
        try:
            return self._request("action", cmd)
        except BridgeError as e:
            e.request_id = cmd["id"]
            raise

    def plant(self, state, card, row, col, *, request_id=None):
        card_id = card["id"] if isinstance(card, dict) else card
        return self.act(state, "plant", request_id=request_id, cardId=card_id, row=row, col=col)

    def remove(self, state, plant, *, request_id=None):
        return self.act(state, "remove", request_id=request_id, plantId=plant["id"],
                        row=plant["row"], col=plant["col"])

    def discard(self, state, card, *, request_id=None):
        card_id = card["id"] if isinstance(card, dict) else card
        return self.act(state, "discard", request_id=request_id, cardId=card_id)

    def ping(self, state, row, col, *, request_id=None):
        return self.act(state, "ping", request_id=request_id, row=row, col=col)

    def _heartbeat(self):
        while not self._stop.wait(3):
            try:
                self.claim()
                self.lease_error = None
            except BridgeError as e:
                self.lease_error = e.code
                if e.code in {"external_disabled", "seat_busy", "unauthorized"}:
                    break

    def __enter__(self):
        self.claim()
        self.lease_error = None
        self._stop.clear()
        self._renew = threading.Thread(target=self._heartbeat, name="GardenDuo-lease", daemon=True)
        self._renew.start()
        return self

    def __exit__(self, *_):
        self._stop.set()
        if self._renew:
            self._renew.join(timeout=4.5)
        try:
            self.release()
        except BridgeError:
            pass  # A missing relay expires the lease on its own.


def play(decide, *, port=17835, poll=.45, report=None, once=False):
    """Run a state -> action-or-None policy. The action can omit round, id and client."""
    with FishClient(port) as fish:
        if report:
            report("claimed")
        while True:
            if fish.lease_error:
                raise BridgeError(fish.lease_error)
            world = fish.state()
            if world["phase"] == "running" and world["control"]["active"] == "http":
                move = decide(world)
                if move:
                    data = dict(move)
                    kind = data.pop("type")
                    action_id = data.pop("id", None)
                    try:
                        result = fish.act(world, kind, request_id=action_id, **data)
                        if report:
                            report(result)
                        if once:
                            return result
                    except BridgeError as e:
                        if report:
                            report({"ok": False, "code": e.code, "id": getattr(e, "request_id", None)})
                        if e.code in {"not_controller", "external_disabled", "seat_busy",
                                      "bridge_unreachable", "unauthorized", "delivery_unknown"}:
                            raise
            time.sleep(max(.15, poll))
