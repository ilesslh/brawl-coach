"""Offline check of the draft suggestions against real ranked games.

Stats are built from older days only (train), then the model predicts the result of each
player in the most recent days (test), which it has never seen. A better model has a lower
log loss and separates winners from losers better (AUC).

    python tools/eval_draft.py [--queue r] [--test-days 4] [--train-days 21]

It compares the weights used by the app (W in site/js/model.js) with weights fitted again
on recent days (logistic regression): if the fitted ones clearly do better, copy them into W
(the script prints them in the same form).
"""
import argparse
import gzip
import json
import math
import os
import random
import re

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BATTLES = os.path.join(ROOT, "store", "battles")
HALF_LIFE = 7


def smooth(g, w, prior, k):
    return (w + k * prior) / (g + k)


def load_days(days):
    out = []
    for d in days:
        with gzip.open(os.path.join(BATTLES, d + ".jsonl.gz"), "rt", encoding="utf-8") as f:
            out.append([json.loads(line) for line in f if line.strip()])
    return out


class Stats:
    """Same counts as collector/run.py aggregate(), recency-weighted."""

    def __init__(self, days_rows, q):
        self.b, self.be, self.mu, self.sy, self.ev = {}, {}, {}, {}, {}
        n = len(days_rows)
        for i, rows in enumerate(days_rows):
            wt = 0.5 ** ((n - 1 - i) / HALF_LIFE)
            for r in rows:
                if r["q"] != q or "w" not in r:
                    continue
                e = r["e"]
                self.ev[e] = self.ev.get(e, 0) + wt
                for win, team, other in ((1, r["w"], r["l"]), (0, r["l"], r["w"])):
                    for a in team:
                        self._bump(self.b, a, win, wt)
                        self._bump(self.be.setdefault(a, {}), e, win, wt)
                        for o in other:
                            self._bump(self.mu.setdefault(a, {}), o, win, wt)
                        for m in team:
                            if m != a:
                                self._bump(self.sy.setdefault(a, {}), m, win, wt)

    @staticmethod
    def _bump(d, k, win, wt):
        x = d.setdefault(k, [0.0, 0.0])
        x[0] += wt
        x[1] += win * wt

    def overall(self, a):
        x = self.b.get(a)
        return x[1] / x[0] if x else 0.5

    def games(self, a):
        return self.b.get(a, [0])[0]

    def rate(self, table, a, k2, k, min_g):
        x = table.get(a, {}).get(k2)
        if not x or x[0] < min_g:
            return None
        return smooth(x[0], x[1], self.overall(a), k)

    def likely(self, e, exclude, n=10):
        """The map's most played brawlers, with their share: the picks still to come."""
        cand = [(a, self.be[a][e][0]) for a in self.be if a not in exclude and e in self.be[a] and self.be[a][e][0] >= 8]
        cand.sort(key=lambda x: -x[1])
        cand = cand[:n]
        tot = sum(g for _, g in cand) or 1
        return [(a, g / tot) for a, g in cand]


def features(st, a, allies, enemies, e, hidden):
    """Terms of one player's win chance. hidden = enemy picks not known yet."""
    o = st.overall(a)
    m = st.rate(st.be, a, e, 15, 10)
    dm = (m - o) if m is not None else 0.0
    dmu = sum((x - o) for x in (st.rate(st.mu, a, b, 25, 15) for b in enemies) if x is not None)
    dsy = sum((x - o) for x in (st.rate(st.sy, a, b, 25, 15) for b in allies) if x is not None)
    # unknown enemy picks: expected matchup over the map's popular picks, weighted by play rate
    exp_mu = 0.0
    if hidden:
        lk = st.likely(e, set([a, *allies, *enemies]))
        vals = []
        for b, share in lk:
            x = st.rate(st.mu, a, b, 25, 10)
            vals.append(((x - o) if x is not None else 0.0, share))
        if vals:
            exp_mu = hidden * sum(d * s for d, s in vals) / sum(s for _, s in vals)
    return o, dm, dmu, dsy, exp_mu


NAMES = ["o", "map", "mu", "sy", "exp"]


def app_weights():
    """W as written in site/js/model.js."""
    src = open(os.path.join(ROOT, "site", "js", "model.js"), encoding="utf-8").read()
    body = re.search(r"const W = \{([^}]*)\}", src).group(1)
    w = dict((k.strip(), float(v)) for k, v in (kv.split(":") for kv in body.split(",")))
    return np.array([0.0] + [w[n] for n in NAMES])


def logloss(p, y):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def auc(p, y):
    order = np.argsort(p)
    ranks = np.empty(len(p))
    ranks[order] = np.arange(1, len(p) + 1)
    pos = y == 1
    n1, n0 = pos.sum(), (~pos).sum()
    return float((ranks[pos].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def fit_logistic(X, y, l2=1.0, iters=50):
    X1 = np.hstack([np.ones((len(X), 1)), X])
    w = np.zeros(X1.shape[1])
    for _ in range(iters):  # Newton steps
        p = 1 / (1 + np.exp(-X1 @ w))
        g = X1.T @ (p - y) + l2 * np.r_[0, w[1:]]
        H = (X1 * (p * (1 - p))[:, None]).T @ X1 + l2 * np.diag(np.r_[0, np.ones(len(w) - 1)])
        w -= np.linalg.solve(H, g)
    return w


def logit(p):
    p = min(max(p, 1e-4), 1 - 1e-4)
    return math.log(p / (1 - p))


def design(rows):
    """logit(overall) then the raw effects: the weights are those of W in model.js."""
    return np.array([[logit(o), dm, dmu, dsy, emu] for (o, dm, dmu, dsy, emu) in rows])


def predict(w, X):
    return 1 / (1 + np.exp(-(np.hstack([np.ones((len(X), 1)), X]) @ w)))


def samples(st, days_rows, q, rng, hide_mode):
    F, Y, H = [], [], []
    for rows in days_rows:
        for r in rows:
            if r["q"] != q or "w" not in r or len(r["w"]) != 3 or len(r["l"]) != 3:
                continue
            for win, team, other in ((1, r["w"], r["l"]), (0, r["l"], r["w"])):
                for a in team:
                    if st.games(a) < 100:
                        continue
                    allies = [m for m in team if m != a]
                    hidden = rng.randint(0, 3) if hide_mode == "random" else hide_mode
                    known = rng.sample(other, 3 - hidden)
                    F.append(features(st, a, allies, known, r["e"], hidden))
                    Y.append(win)
                    H.append(hidden)
    return F, np.array(Y, float), np.array(H)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--queue", default="r")
    ap.add_argument("--test-days", type=int, default=4)
    ap.add_argument("--train-days", type=int, default=21)
    args = ap.parse_args()
    days = sorted(f[:-9] for f in os.listdir(BATTLES) if f.endswith(".jsonl.gz"))
    test_d = days[-args.test_days:]
    fit_d = days[-args.test_days - 3:-args.test_days]          # the model's weights are fitted on these…
    train_d = days[-args.test_days - 3 - args.train_days:-args.test_days - 3]  # …with stats from these
    rng = random.Random(1)
    print(f"stats : {train_d[0]} → {train_d[-1]} · réglage : {fit_d[0]} → {fit_d[-1]} · test : {test_d[0]} → {test_d[-1]}")

    st_fit = Stats(load_days(train_d), args.queue)
    Ff, yf, _ = samples(st_fit, load_days(fit_d), args.queue, rng, "random")
    w = fit_logistic(design(Ff), yf)
    wa = app_weights()

    # test: stats rebuilt with every day before the test, as the app would have them
    st = Stats(load_days(days[-args.test_days - args.train_days:-args.test_days]), args.queue)
    test_rows = load_days(test_d)
    for hide in (0, 1, 2, 3):
        F, y, _ = samples(st, test_rows, args.queue, random.Random(2), hide)
        X = design(F)
        base, cur, new = np.array([f[0] for f in F]), predict(wa, X), predict(w, X)
        print(f"ennemis inconnus={hide} ({len(y)} joueurs) | log loss : global {logloss(base, y):.4f} · appli {logloss(cur, y):.4f} · réajusté {logloss(new, y):.4f}"
              f" | AUC : global {auc(base, y):.4f} · appli {auc(cur, y):.4f} · réajusté {auc(new, y):.4f}")
    print("const W = { " + ", ".join(f"{n}: {v:.2f}" for n, v in zip(NAMES, w[1:], strict=True)) + " };  (biais " + f"{w[0]:.3f})")


if __name__ == "__main__":
    main()
