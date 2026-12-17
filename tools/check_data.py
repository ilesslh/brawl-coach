"""Sanity check of the published data before it is saved and deployed.

Exits with status 1 (and the site keeps its previous version) when the data
is malformed or the number of games collapsed compared with the last good run.

    python tools/check_data.py            # check and remember the counts
    python tools/check_data.py --dry-run  # check only
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "site", "data")
HEALTH = os.path.join(ROOT, "store", "health.json")
MIN_RATIO = 0.5  # refuse if a queue lost more than half its games at once


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def pair_ok(v):
    """[games, wins, ...] with 0 <= wins <= games (+ rounding slack)."""
    return (isinstance(v, list) and len(v) >= 2
            and all(isinstance(x, (int, float)) and x >= 0 for x in v)
            and v[1] <= v[0] + 0.2)


def check(stats, meta, previous):
    errors = []
    err = errors.append

    for key in ("generated", "games", "brawlers", "events", "rotation"):
        if key not in meta:
            err(f"meta.json : clé « {key} » absente")
    brawlers = meta.get("brawlers") or []
    if len(brawlers) < 50:
        err(f"meta.json : seulement {len(brawlers)} brawlers")
    if any(not isinstance(b, dict) or "id" not in b or "name" not in b for b in brawlers):
        err("meta.json : brawler sans id ou nom")
    for eid, ev in (meta.get("events") or {}).items():
        if not isinstance(ev, dict) or not ev.get("mode") or not ev.get("map"):
            err(f"meta.json : event {eid} sans mode ou map")
            break

    for q in ("r", "t"):
        s = stats.get(q)
        if not isinstance(s, dict):
            err(f"stats.json : file « {q} » absente")
            continue
        games = s.get("games") or 0
        if games <= 0:
            err(f"stats.json [{q}] : aucune partie")
        b = s.get("b") or {}
        if len(b) < 30:
            err(f"stats.json [{q}] : seulement {len(b)} brawlers avec des stats")
        bad = [k for k, v in b.items() if not pair_ok(v)]
        if bad:
            err(f"stats.json [{q}] : valeurs invalides pour {len(bad)} brawlers (ex. {bad[0]})")
        for table in ("bm", "be", "mu"):
            t = s.get(table)
            if not isinstance(t, dict):
                err(f"stats.json [{q}] : table « {table} » absente")
                continue
            for bid, row in t.items():
                wrong = next((k for k, v in row.items() if not pair_ok(v)), None)
                if wrong is not None:
                    err(f"stats.json [{q}].{table} : valeur invalide {bid}/{wrong} = {row[wrong]}")
                    break
        before = (previous.get("games") or {}).get(q) or 0
        if before and games < before * MIN_RATIO:
            err(f"stats.json [{q}] : {games} parties contre {before} au dernier passage (chute anormale)")
    return errors


def main():
    dry = "--dry-run" in sys.argv
    try:
        stats = load(os.path.join(DATA, "stats.json"))
        meta = load(os.path.join(DATA, "meta.json"))
    except (OSError, ValueError) as e:
        print(f"✗ données illisibles : {e}")
        return 1
    try:
        previous = load(HEALTH)
    except (OSError, ValueError):
        previous = {}

    errors = check(stats, meta, previous)
    players = os.path.join(DATA, "players")
    for name in sorted(os.listdir(players)) if os.path.isdir(players) else []:
        try:
            load(os.path.join(players, name))
        except (OSError, ValueError) as e:
            errors.append(f"players/{name} illisible : {e}")

    if errors:
        print("✗ données refusées, le site garde sa version précédente :")
        for e in errors:
            print("  -", e)
        return 1
    games = {q: stats[q]["games"] for q in ("r", "t")}
    print(f"✓ données valides : {games['r']} parties classées, {games['t']} en trophées")
    if not dry:
        os.makedirs(os.path.dirname(HEALTH), exist_ok=True)
        with open(HEALTH, "w", encoding="utf-8") as f:
            json.dump({"games": games, "generated": meta.get("generated")}, f)
    return 0


if __name__ == "__main__":
    sys.exit(main())
