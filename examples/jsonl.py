"""JSON-lines stdin/stdout interface for a local agent runtime. No prompts or terminal UI."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bridge.client import BridgeError, FishClient


def serve(port):
    client = FishClient(port)
    owns = False
    try:
        for line in sys.stdin:
            try:
                cmd = json.loads(line)
                if not isinstance(cmd, dict):
                    raise ValueError()
                op = cmd.get("type")
                if op == "state":
                    reply = {"ok": True, "state": client.state()}
                elif op == "claim":
                    if owns:
                        reply = client.claim()
                    else:
                        client.__enter__()
                        owns = True
                        reply = {"ok": True, "code": "claimed"}
                elif op == "release":
                    if owns:
                        client.__exit__(None, None, None)
                        owns = False
                    reply = {"ok": True, "code": "released"}
                elif op in ("plant", "remove", "ping", "discard"):
                    if not owns:
                        raise BridgeError("not_controller")
                    if not isinstance(cmd.get("id"), str) or not cmd.get("round"):
                        raise ValueError()
                    body = {k: cmd[k] for k in ("cardId", "plantId", "row", "col") if k in cmd}
                    reply = client.act(cmd, op, request_id=cmd["id"], **body)
                else:
                    reply = {"ok": False, "code": "unknown_action"}
            except BridgeError as exc:
                reply = exc.detail or {"ok": False, "code": exc.code}
            except (ValueError, TypeError, KeyError, RecursionError):
                reply = {"ok": False, "code": "bad_request"}
            print(json.dumps(reply, separators=(",", ":")), flush=True)
    finally:
        if owns:
            client.__exit__(None, None, None)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description="Garden Duo | stdin/stdout adapter")
    args.add_argument("--port", type=int, default=17835)
    try:
        serve(args.parse_args().port)
    except BridgeError as exc:
        print(json.dumps({"ok": False, "code": exc.code}), flush=True)
        sys.exit(1)
    except KeyboardInterrupt:
        pass
