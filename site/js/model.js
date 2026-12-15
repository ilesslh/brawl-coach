'use strict';
/* Draft model and post-game review logic (no DOM): tested in tests/model.test.mjs. */
/* Draft model. Estimated win rate = overall rate + map effect + each known enemy matchup + half of each ally synergy,
   the sum shrunk by SHRINK and capped at ±CAP: the effects overlap and small samples are noisy, so adding them raw overshoots.
   While enemy picks are still unknown, a brawler that one of the map's popular picks counters hard is penalised:
   in a draft the other team will pick that counter. ctx = { map, allies, enemies, bans, own: Set|null } */
const bname = id => D.byId[id]?.name || String(id);
function likelyEnemies(map, exclude, n = 10) {
  if (!map) return [];
  return Object.keys(Q().be).filter(id => !exclude.has(id)).map(id => ({ id, g: Q().be[id]?.[map]?.[0] || 0 }))
    .filter(x => x.g >= MIN_MAP).sort((a, b) => b.g - a.g).slice(0, n);
}
const SHRINK = 0.5, CAP = 0.1;
function scoreOne(id, ctx, likely = [], unknown = 0) {
  id = String(id);
  const o = overall(id), parts = [];
  const m = ctx.map ? mapWr(id, ctx.map) : null;
  if (m && m.g >= 10) parts.push(['Map', m.s - o]);
  for (const e of ctx.enemies || []) { const x = muWr(id, e); if (x && x.g >= 15) parts.push(['vs ' + bname(e), x.s - o]); }
  for (const a of ctx.allies || []) { const x = syWr(id, a); if (x && x.g >= 15) parts.push(['avec ' + bname(a), (x.s - o) * 0.5]); }
  if (unknown && likely.length) {
    let worst = null;
    for (const l of likely) {
      if (l.id === id) continue;
      const x = muWr(id, l.id);
      if (x && x.g >= 10 && (!worst || x.s - o < worst.d)) worst = { id: l.id, d: x.s - o };
    }
    if (worst && worst.d < -0.02) parts.push(['contrable par ' + bname(worst.id), worst.d * 0.5 * unknown / 3]);
  }
  const shown = parts.map(([l, v]) => [l, v * SHRINK]);
  const delta = Math.max(-CAP, Math.min(CAP, shown.reduce((t, [, v]) => t + v, 0)));
  return { id, est: o + delta, o, parts: shown, conf: m?.g || 0 };
}
function scorePicks(ctx) {
  const taken = new Set([...(ctx.allies || []), ...(ctx.enemies || []), ...(ctx.bans || [])].map(String));
  const unknown = Math.max(0, 3 - (ctx.enemies || []).length);
  const likely = unknown ? likelyEnemies(ctx.map, taken) : [];
  const out = [];
  for (const b of D.meta.brawlers) {
    const id = String(b.id);
    if (taken.has(id) || games(id) < 100 || (ctx.own && !ctx.own.has(id))) continue;
    out.push(scoreOne(id, ctx, likely, unknown));
  }
  return out.sort((a, b) => b.est - a.est);
}
function draftScores() { const d = S.draft; return scorePicks({ ...d, own: d.owned ? owned() : null }); }
/* Best answers to one enemy brawler, by smoothed matchup win rate */
function countersOf(enemy, ctx, n = 3) {
  const taken = new Set([...(ctx.allies || []), ...(ctx.enemies || []), ...(ctx.bans || [])].map(String));
  return D.meta.brawlers.map(b => String(b.id)).filter(id => !taken.has(id) && (!ctx.own || ctx.own.has(id)))
    .map(id => ({ id, ...muWr(id, enemy) })).filter(x => x.g >= 15).sort((a, b) => b.s - a.s).slice(0, n);
}
const reasons = parts => parts.map(([l, v]) => `<span class="${v >= 0 ? 'p' : 'n'}">${esc(l)} ${signed(v)}</span>`).join('') || '<span>moyenne générale</span>';
const battleDate = t => new Date(t.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2}).*$/, '$1-$2-$3T$4:$5:$6Z'));
const is3v3 = h => h.enemies?.length === 3 && h.allies?.length === 2;
/* With hindsight (all picks known): how your pick scored, and what scored best among your brawlers */
function review(h) {
  const ctx = { map: String(h.e), allies: (h.allies || []).map(String), enemies: (h.enemies || []).map(String), bans: [], own: owned() };
  const mine = scoreOne(h.brawler, ctx);
  const best = scorePicks({ ...ctx, allies: ctx.allies }).filter(x => x.id !== String(h.brawler)).slice(0, 3);
  const o = overall(h.brawler);
  const hardest = ctx.enemies.map(e => ({ e, x: muWr(String(h.brawler), e) })).filter(y => y.x && y.x.g >= 10)
    .sort((a, b) => a.x.s - b.x.s)[0];
  return { ctx, mine, best, hardest: hardest && hardest.x.s < o ? hardest : null, gap: best[0] ? best[0].est - mine.est : 0 };
}
function verdict(r, win) {
  if (!r.best.length) return 'Pas assez de données pour juger ce pick.';
  if (r.gap < 0.02) return 'Bon pick : c’était un des meilleurs choix possibles parmi tes brawlers.';
  if (r.gap < 0.05) return 'Pick correct, mais il y avait un peu mieux.';
  const alt = `${bname(r.best[0].id)} aurait eu environ ${Math.round(r.gap * 100)} points de win rate en plus`;
  return win ? `Gagné malgré un pick risqué : ${alt}.` : `Il y avait nettement mieux : ${alt}.`;
}
