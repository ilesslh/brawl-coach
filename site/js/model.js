'use strict';
/* Draft model and post-game review logic (no DOM): tested in tests/model.test.mjs. */
/* Draft model, fitted on real ranked games (tools/eval_draft.py: weights learned on some days, checked on later days
   the model never saw). logit(win) = W.o·logit(overall) + W.map·map effect + W.mu·Σ known enemy matchups
   + W.sy·Σ ally synergies + W.exp·expected matchups against the picks still to come (the map's popular brawlers,
   weighted by how often they are played there). Each effect is a smoothed win rate minus the brawler's overall rate.
   ctx = { map, allies, enemies, bans, own: Set|null } */
const bname = id => D.byId[id]?.name || String(id);
function likelyEnemies(map, exclude, n = 10) {
  if (!map) return [];
  return Object.keys(Q().be).filter(id => !exclude.has(id)).map(id => ({ id, g: Q().be[id]?.[map]?.[0] || 0 }))
    .filter(x => x.g >= MIN_MAP).sort((a, b) => b.g - a.g).slice(0, n);
}
const W = { o: 0.87, map: 1.2, mu: 2.0, sy: 1.56, exp: 0.92 };
const sigm = z => 1 / (1 + Math.exp(-z));
const lgt = p => { p = Math.min(Math.max(p, 1e-4), 1 - 1e-4); return Math.log(p / (1 - p)); };
function scoreOne(id, ctx, likely = [], unknown = 0) {
  id = String(id);
  const o = overall(id), terms = [];
  const m = ctx.map ? mapWr(id, ctx.map) : null;
  if (m && m.g >= 10) terms.push(['Map', W.map * (m.s - o)]);
  for (const e of ctx.enemies || []) { const x = muWr(id, e); if (x && x.g >= 15) terms.push(['vs ' + bname(e), W.mu * (x.s - o)]); }
  for (const a of ctx.allies || []) { const x = syWr(id, a); if (x && x.g >= 15) terms.push(['avec ' + bname(a), W.sy * (x.s - o)]); }
  if (unknown && likely.length) {
    let sum = 0, tot = 0, worst = null;
    for (const l of likely) {
      if (l.id === id) continue;
      const x = muWr(id, l.id), d = x && x.g >= 10 ? x.s - o : 0;
      sum += d * l.g; tot += l.g;
      if (!worst || d < worst.d) worst = { id: l.id, d };
    }
    if (tot) {
      const label = worst && worst.d < -0.03 ? 'picks probables (gare à ' + bname(worst.id) + ')' : 'picks probables';
      terms.push([label, W.exp * unknown * sum / tot]);
    }
  }
  const base = W.o * lgt(o), z = terms.reduce((t, [, v]) => t + v, base);
  const est = sigm(z), center = sigm(base);
  /* shown parts, in win-rate points: what each effect adds on top of the others */
  const parts = terms.map(([l, v]) => [l, est - sigm(z - v)]);
  return { id, est, o: center, parts, conf: m?.g || 0 };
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
const reasons = parts => parts.filter(([, v]) => Math.abs(v) >= 0.0005).map(([l, v]) => `<span class="${v >= 0 ? 'p' : 'n'}">${esc(l)} ${signed(v)}</span>`).join('') || '<span>moyenne générale</span>';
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
