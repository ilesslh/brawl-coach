"""Tests for the collector: battle normalisation, personal history records and aggregation.
Run with: python -m pytest tests/"""
import datetime as dt
import gzip
import json
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "collector"))
import run  # noqa: E402

NOW = dt.datetime.now(dt.timezone.utc)


def stamp(days_ago=0):
    return (NOW - dt.timedelta(days=days_ago)).strftime("%Y%m%dT%H%M%S.000Z")


def p(tag, bid):
    return {"tag": "#" + tag, "brawler": {"id": bid}}


def battle_3v3(result="victory", t=None, typ="soloRanked", star="ME"):
    return {
        "battleTime": t or stamp(),
        "event": {"id": 15000001, "mode": "gemGrab", "map": "Hard Rock Mine", "modeId": 0},
        "battle": {"mode": "gemGrab", "type": typ, "result": result, "duration": 120, "trophyChange": 8,
                   "starPlayer": {"tag": "#" + star, "brawler": {"id": 1}},
                   "teams": [[p("ME", 1), p("A1", 2), p("A2", 3)], [p("E1", 4), p("E2", 5), p("E3", 6)]]},
    }


def test_queue_of():
    assert run.queue_of({"type": "soloRanked"}) == "r"
    assert run.queue_of({"type": "ranked"}) == "t"
    assert run.queue_of({"type": "friendly"}) is None


def test_normalise_victory_puts_owner_team_as_winner():
    key, rec = run.normalise(battle_3v3("victory"), "ME")
    assert rec["q"] == "r" and rec["w"] == [1, 2, 3] and rec["l"] == [4, 5, 6] and rec["sp"] == 1
    assert len(key) == 16


def test_normalise_defeat_and_same_key_from_both_sides():
    key_me, rec = run.normalise(battle_3v3("defeat"), "ME")
    assert rec["w"] == [4, 5, 6]
    # the same battle seen from an opponent's log must dedupe to the same key
    from_enemy = battle_3v3("victory")
    key_enemy, rec2 = run.normalise(from_enemy, "E1")
    assert key_me == key_enemy


def test_normalise_skips_draws_other_queues_and_strangers():
    assert run.normalise(battle_3v3("draw"), "ME") is None
    assert run.normalise(battle_3v3(typ="friendly"), "ME") is None
    assert run.normalise(battle_3v3(), "NOBODY") is None


def test_normalise_showdown_rank():
    it = {"battleTime": stamp(), "event": {"id": 9, "mode": "soloShowdown", "map": "Skull Creek"},
          "battle": {"mode": "soloShowdown", "type": "ranked", "rank": 3, "players": [p("ME", 7), p("X", 8)]}}
    _, rec = run.normalise(it, "ME")
    assert rec == {"t": it["battleTime"], "e": 9, "q": "t", "b": 7, "win": 1}
    it["battle"]["rank"] = 6
    assert run.normalise(it, "ME")[1]["win"] == 0


def test_personal_record():
    rec = run.personal(battle_3v3("victory"), "ME")
    assert rec["brawler"] == 1 and rec["allies"] == [2, 3] and rec["enemies"] == [4, 5, 6]
    assert rec["star"] is True and rec["map"] == "Hard Rock Mine" and rec["tc"] == 8


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STORE", str(tmp_path / "store"))
    monkeypatch.setattr(run, "SITE_DATA", str(tmp_path / "site"))
    monkeypatch.setattr(run, "CONFIG", {**run.CONFIG, "tracked": ["ME"], "window_days": 14})
    os.makedirs(tmp_path / "store")
    run.save_json(os.path.join(run.STORE, "events.json"), {"15000001": {"mode": "gemGrab", "map": "Hard Rock Mine", "mid": 0}})
    run.save_json(os.path.join(run.STORE, "api_meta.json"), {"brawlers": [{"id": i, "name": f"B{i}"} for i in range(1, 7)], "rotation": []})
    return tmp_path


def write_battles(rows_by_days_ago):
    by_day = {}
    for days_ago, rec in rows_by_days_ago:
        by_day.setdefault((NOW - dt.timedelta(days=days_ago)).strftime("%Y-%m-%d"), []).append(rec)
    for day, rows in by_day.items():
        run.write_day(day, rows)


def test_aggregate_counts_wins_matchups_and_synergies(store):
    win = {"t": stamp(), "e": 15000001, "q": "r", "w": [1, 2, 3], "l": [4, 5, 6], "sp": 1}
    write_battles([(0, win), (1, dict(win, w=[4, 5, 6], l=[1, 2, 3], sp=4))])
    run.aggregate()
    stats = json.load(open(os.path.join(run.SITE_DATA, "stats.json")))
    meta = json.load(open(os.path.join(run.SITE_DATA, "meta.json")))
    r = stats["r"]
    assert meta["games"]["r"] == 2
    g1, w1, s1 = r["b"]["1"]
    assert round(g1) == 2 and 0 < w1 < g1 and s1 > 0
    assert set(r["mu"]["1"]) == {"4", "5", "6"} and set(r["sy"]["1"]) == {"2", "3"}
    assert r["bm"]["1"]["gemGrab"][0] == pytest.approx(g1)
    assert meta["events"]["15000001"]["map"] == "Hard Rock Mine"


def test_aggregate_ignores_battles_outside_the_window(store):
    old = {"t": stamp(30), "e": 15000001, "q": "r", "w": [1, 2, 3], "l": [4, 5, 6]}
    write_battles([(30, old)])
    run.aggregate()
    stats = json.load(open(os.path.join(run.SITE_DATA, "stats.json")))
    assert stats["r"]["b"] == {}


def test_day_files_round_trip(store):
    rows = [{"a": 1}, {"b": 2}]
    run.write_day("2026-01-01", rows)
    assert run.read_day("2026-01-01") == rows
    with gzip.open(run.day_file("2026-01-01"), "rt") as f:
        assert len(f.readlines()) == 2


def test_corrupt_day_file_is_skipped_not_fatal(store):
    write_battles([(0, {"t": stamp(), "e": 1, "q": "r", "w": [1, 2, 3], "l": [4, 5, 6], "sp": 1})])
    day = NOW.strftime("%Y-%m-%d")
    path = run.day_file(day)
    with open(path, "r+b") as f:  # cut the gzip stream in the middle
        f.truncate(os.path.getsize(path) // 2)
    assert isinstance(run.read_day(day), list)
    run.aggregate()  # must not raise


def test_save_json_leaves_no_temp_file(store):
    path = os.path.join(run.STORE, "x.json")
    run.save_json(path, {"a": 1})
    assert json.load(open(path)) == {"a": 1}
    assert not os.path.exists(path + ".tmp")


sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import check_data  # noqa: E402


def good_data():
    row = {"games": 100, "b": {str(i): [10, 5, 1] for i in range(40)},
           "bm": {"1": {"gemGrab": [4, 2]}}, "be": {"1": {"15": [4, 3]}}, "mu": {"1": {"2": [4, 1]}}}
    meta = {"generated": "x", "games": {"r": 100, "t": 100}, "rotation": [],
            "brawlers": [{"id": i, "name": f"B{i}"} for i in range(60)],
            "events": {"15": {"mode": "gemGrab", "map": "M"}}}
    return {"r": row, "t": json.loads(json.dumps(row))}, meta


def test_check_data_accepts_valid_data():
    stats, meta = good_data()
    assert check_data.check(stats, meta, {"games": {"r": 120, "t": 90}}) == []


def test_check_data_rejects_broken_or_collapsed_data():
    stats, meta = good_data()
    stats["r"]["b"]["3"] = [5, 9, 0]  # more wins than games
    assert any("invalides" in e for e in check_data.check(stats, meta, {}))
    stats, meta = good_data()
    assert any("chute" in e for e in check_data.check(stats, meta, {"games": {"r": 1000, "t": 100}}))
    stats, meta = good_data()
    del stats["t"]
    assert check_data.check(stats, meta, {})


def test_player_data_is_encrypted_and_renamed_when_player_key_is_set(store, monkeypatch):
    import vault
    plain = {"tag": "ME", "history": [{"t": "20261201T000000.000Z", "brawler": 1}], "profile": {"name": "Moi"}}
    run.save_json(os.path.join(run.STORE, "players", "ME.json"), plain)  # older readable file
    monkeypatch.setenv("PLAYER_KEY", "phrase de test")
    write_battles([(0, {"t": stamp(), "e": 15000001, "q": "r", "w": [1, 2, 3], "l": [4, 5, 6], "sp": 1})])
    run.aggregate()
    meta = json.load(open(os.path.join(run.SITE_DATA, "meta.json")))
    fid = vault.file_id("ME")
    assert meta["private"] is True and meta["tracked"] == [fid] and fid != "ME"
    for base in (run.SITE_DATA, run.STORE):
        raw = open(os.path.join(base, "players", f"{fid}.json")).read()
        assert "Moi" not in raw and '"ME"' not in raw
        assert vault.open_sealed(json.loads(raw), json.loads) == plain
    assert not os.path.exists(os.path.join(run.STORE, "players", "ME.json")), "the readable copy is removed"
    assert run.load_player("ME") == plain


def test_without_player_key_nothing_changes(store, monkeypatch):
    monkeypatch.delenv("PLAYER_KEY", raising=False)
    run.save_json(os.path.join(run.STORE, "players", "ME.json"), {"tag": "ME", "history": [{"t": "x", "brawler": 1}]})
    write_battles([(0, {"t": stamp(), "e": 15000001, "q": "r", "w": [1, 2, 3], "l": [4, 5, 6], "sp": 1})])
    run.aggregate()
    meta = json.load(open(os.path.join(run.SITE_DATA, "meta.json")))
    assert meta["private"] is False and meta["tracked"] == ["ME"]
    assert json.load(open(os.path.join(run.SITE_DATA, "players", "ME.json")))["tag"] == "ME"


def test_encrypted_store_without_key_stops_instead_of_overwriting(store, monkeypatch):
    import vault
    monkeypatch.setenv("PLAYER_KEY", "k")
    run.save_player(run.STORE, "ME", {"tag": "ME", "history": []})
    fid = vault.file_id("ME")
    monkeypatch.delenv("PLAYER_KEY")
    monkeypatch.setattr(vault, "file_id", lambda tag: fid)  # same file, key now missing
    with pytest.raises(SystemExit):
        run.load_player("ME")
