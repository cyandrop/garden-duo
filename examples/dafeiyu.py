"""Replace decide() with your own local model or policy. Run from any directory."""
import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bridge.client import BridgeError, play


def decide(s):
    """Small illustrative policy, independent of the in-page practice partner."""
    belt = s["belts"]["fish"]
    if not belt["cards"] or belt["actIn"] > 0:
        return None
    friends = s["plants"]
    foes = s["enemies"]
    costs = []
    signal = s.get("signal")
    for r in range(s["rows"]):
        priority = sum(12 - z["x"] for z in foes if z["row"] == r)
        priority += sum(5 for z in s["incoming"] if z["row"] == r)
        damage = sum(1 for p in friends if p["row"] == r and p["kind"] not in ("peach", "durian"))
        priority += 15 if not damage else -damage * 5
        if signal and signal["owner"] == "human" and signal["row"] == r:
            priority += 42
        costs.append(priority)

    def use(card, row, col):
        return {"type": "plant", "cardId": card["id"], "row": row, "col": col}

    for card in belt["cards"]:
        kind = card["kind"]
        if kind == "wind":
            close = [z for z in foes if z["x"] < 3]
            if close:
                return use(card, min(close, key=lambda z: z["x"])["row"], 4)
            continue
        if kind == "dragon":
            targets = [z for z in foes if z["x"] < 8.4]
            if targets:
                def score(z):
                    return sum(min(q["hp"], 680) for q in targets
                               if abs(q["x"] - z["x"]) <= 1.1 and abs(q["row"] - z["row"]) <= 1)
                target = max(targets, key=score)
                if score(target) > 560 or target["x"] < 3:
                    return use(card, target["row"], max(0, min(7, round(target["x"]))))
            continue
        cols = {"durian": [5, 4, 3], "peach": [4, 3, 2], "bell": [2, 1, 0, 3]}.get(kind, [1, 0, 2, 3])
        for row in sorted(range(s["rows"]), key=lambda n: costs[n], reverse=True):
            nearby = [p for p in friends if p["row"] == row]
            if kind in ("durian", "peach") and any(p["kind"] == kind for p in nearby):
                continue
            for col in cols:
                if any(p["col"] == col for p in nearby):
                    continue
                if any(z["row"] == row and z["x"] < col + .47 for z in foes):
                    continue
                return use(card, row, col)
    if belt["full"] and not belt["discardIn"]:
        return {"type": "discard", "cardId": belt["cards"][0]["id"]}
    return None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Garden Duo | Sample external teammate")
    parser.add_argument("--port", type=int, default=17835)
    parser.add_argument("--once", action="store_true", help="return after the first accepted command")
    args = parser.parse_args()
    try:
        print("Sample teammate. Plant the first card in the game. Press Ctrl+C to release.", flush=True)
        play(decide, port=args.port, poll=.78, report=lambda x: print(x, flush=True), once=args.once)
    except KeyboardInterrupt:
        print("Released.")
    except BridgeError as exc:
        print("Bridge error:", exc.code)
        print("Start bridge/server.py, open its own game tab and allow external control.")
        sys.exit(1)
