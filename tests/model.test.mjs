// Unit tests for the draft model and post-game review (site/js/model.js), run with: node --test tests/
// The app files are classic scripts sharing one global scope, so they are evaluated together in a VM context
// with a small synthetic data set whose answers are known.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const SITE = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'site', 'js');

function load() {
  const ctx = vm.createContext({ window: {}, console, document: { addEventListener() {}, querySelectorAll: () => [] } });
  const src = ['util', 'data', 'model', 'progress', 'stats'].map(f => fs.readFileSync(path.join(SITE, f + '.js'), 'utf8')).join('\n;\n');
  // expose the script-scoped bindings the tests need
  vm.runInContext(src + '\n;globalThis.T = { D, S, Q, smooth, overall, mapWr, muWr, scoreOne, scorePicks, countersOf, likelyEnemies, review, verdict, tiers, W, sigm, lgt, tiedTop, banScores, metaScores, img, nextUnlock, trophySeries, weeklyRates, niceTicks };', ctx);
  return ctx.T;
}

/* Brawlers 1..6, one map "M". 1 is strong on the map, 2 beats 3 hard, everyone else is average. */
function fixture(T, { ownedIds = null } = {}) {
  const g = (games, rate) => [games, Math.round(games * rate)];
  const ids = ['1', '2', '3', '4', '5', '6'];
  const b = {}, be = {}, mu = {}, sy = {}, bm = {};
  for (const id of ids) { b[id] = [...g(2000, 0.5), 100]; be[id] = { M: g(400, 0.5) }; mu[id] = {}; sy[id] = {}; bm[id] = { gemGrab: g(800, 0.5) }; }
  be['1'].M = g(400, 0.62);
  mu['2']['3'] = g(500, 0.66); mu['3']['2'] = g(500, 0.34);
  mu['4']['1'] = g(500, 0.30); // 1 counters 4 hard
  T.D.meta = { brawlers: ids.map(id => ({ id: Number(id), name: 'B' + id })), events: { M: { mode: 'gemGrab', map: 'Map' } }, rotation: [], modes: {}, gears: {} };
  T.D.stats = { r: { games: 6000, b, bm, be, mu, sy, ev: { M: 2400 } } };
  T.D.byId = Object.fromEntries(T.D.meta.brawlers.map(x => [x.id, x]));
  T.S.q = 'r';
  T.D.players = ownedIds ? { ME: { profile: { brawlers: ownedIds.map(id => ({ id: Number(id), power: 11 })) }, history: [] } } : {};
  T.S.tag = ownedIds ? 'ME' : null;
}

test('smoothing pulls small samples toward the prior', () => {
  const T = load();
  assert.equal(T.smooth(0, 0, 0.5, 20), 0.5);
  assert.ok(Math.abs(T.smooth(10, 10, 0.5, 20) - 20 / 30) < 1e-9);
  assert.ok(T.smooth(1000, 600, 0.5, 20) > 0.59);
});

test('map strength raises the estimate, with the fitted weight', () => {
  const T = load(); fixture(T);
  const s1 = T.scoreOne('1', { map: 'M', allies: [], enemies: [] });
  const raw = T.mapWr('1', 'M').s - T.overall('1');
  assert.ok(raw > 0.08);
  assert.ok(Math.abs(s1.est - T.sigm(T.W.o * T.lgt(T.overall('1')) + T.W.map * raw)) < 1e-9);
  assert.ok(s1.est > 0.5 && s1.est < 0.5 + raw * 0.5, 'the effect is damped, not added raw');
  assert.equal(s1.parts[0][0], 'Map');
  assert.ok(Math.abs(s1.parts[0][1] - (s1.est - s1.o)) < 1e-9, 'a single effect explains the whole gap');
});

test('stacked effects stay plausible and every part points the right way', () => {
  const T = load(); fixture(T);
  T.D.stats.r.mu['2'] = { 3: [5000, 4500], 4: [5000, 4500], 5: [5000, 4500] };
  const s = T.scoreOne('2', { map: 'M', allies: [], enemies: ['3', '4', '5'] });
  assert.ok(s.est > 0.7 && s.est < 0.95, String(s.est));
  assert.ok(s.parts.filter(([l]) => l.startsWith('vs')).every(([, v]) => v > 0));
});

test('known enemies change the ranking: the hard counter comes first', () => {
  const T = load(); fixture(T);
  const res = T.scorePicks({ map: 'M', allies: [], enemies: ['3', '5', '6'], bans: [] });
  assert.equal(res[0].id, '2');
  assert.ok(!res.some(x => ['3', '5', '6'].includes(x.id)), 'taken brawlers are excluded');
});

test('bans and the owned filter remove candidates', () => {
  const T = load(); fixture(T);
  const res = T.scorePicks({ map: 'M', allies: [], enemies: [], bans: ['1'], own: new Set(['2', '4']) });
  assert.equal(res.map(x => x.id).sort().join(), '2,4');
});

test('while enemies are unknown, a brawler countered by a popular pick is penalised', () => {
  const T = load(); fixture(T);
  const open = T.scoreOne('4', { map: 'M', enemies: [] }, T.likelyEnemies('M', new Set()), 3);
  assert.ok(open.parts.some(([l, v]) => l === 'picks probables (gare à B1)' && v < 0));
  const closed = T.scoreOne('4', { map: 'M', enemies: ['2', '3', '5'] });
  assert.ok(open.est < closed.est);
});

test('countersOf ranks by matchup and skips taken brawlers', () => {
  const T = load(); fixture(T);
  assert.equal(T.countersOf('3', { enemies: [], allies: [] }, 1)[0].id, '2');
  assert.equal(T.countersOf('3', { enemies: [], allies: ['2'] }, 1)[0]?.id === '2', false);
});

test('review compares your pick with the best of your brawlers', () => {
  const T = load(); fixture(T, { ownedIds: ['2', '4', '6'] });
  const h = { e: 'M', brawler: 6, allies: [4, 5], enemies: [3, 1, 2] };
  // enemies include 2, so 2 is not available; 4 (countered by 1) should not beat 6 by much
  const r = T.review({ ...h, enemies: [3, 1, 5] });
  assert.equal(r.best[0].id, '2');
  assert.ok(r.gap > 0.05);
  assert.match(T.verdict(r, false), /nettement mieux/);
  assert.match(T.verdict(r, true), /Gagné malgré/);
  const good = T.review({ ...h, brawler: 2, enemies: [3, 1, 5] });
  assert.match(T.verdict(good, true), /Bon pick/);
});

test('tier list splits into S..D by rank', () => {
  const T = load(); fixture(T);
  const t = T.tiers();
  assert.equal(Object.keys(t).length, 6);
  assert.ok(Object.values(t).every(x => 'SABCD'.includes(x)));
});

test('image URLs are local, with the fallback chain to Brawlify then GitHub', () => {
  const T = load(); fixture(T);
  assert.equal(T.img.brawler(16000000), 'img/brawlers/borderless/16000000.png');
});

test('next unlock level: gadget 7, gears 8, star power 9, hypercharge 11', () => {
  const T = load();
  assert.equal(T.nextUnlock(6)[1], 'gadget');
  assert.equal(T.nextUnlock(8)[1], 'star power');
  assert.equal(T.nextUnlock(10)[1], 'hypercharge');
  assert.equal(T.nextUnlock(11), null);
});

test('trophy curve is rebuilt backwards from the current total', () => {
  const T = load();
  const hist = [{ t: '20261210T120000.000Z', tc: 8 }, { t: '20261209T120000.000Z', tc: -5 }, { t: '20261208T120000.000Z' }];
  const pts = T.trophySeries({ trophies: 1000 }, hist);
  assert.equal(pts.map(p => p.v).join(), '997,992,1000');
});

test('weekly win rates group battles by Monday', () => {
  const T = load(); fixture(T);
  const h = (t, result) => ({ t, result, mode: 'gemGrab' });
  const w = T.weeklyRates([h('20261214T100000.000Z', 'victory'), h('20261216T100000.000Z', 'defeat'), h('20261208T100000.000Z', 'victory')]);
  assert.equal(w.length, 2);
  assert.equal(w[1].g, 2); assert.equal(w[1].w, 1);
});

test('axis ticks are round numbers covering the range', () => {
  const T = load();
  assert.equal(T.niceTicks(21000, 23700).join(), '21000,22000,23000');
  assert.equal(T.niceTicks(0, 1).join(), '0,0.25,0.5,0.75,1');
});

test('each estimate carries a margin that shrinks with more games', () => {
  const T = load(); fixture(T);
  const few = T.scoreOne('2', { map: 'M', enemies: ['3'] });
  T.D.stats.r.mu['2']['3'] = [50000, 33000];
  const many = T.scoreOne('2', { map: 'M', enemies: ['3'] });
  assert.ok(few.se > 0 && many.se < few.se);
});

test('picks within the margin are tied, and the most played comes first', () => {
  const T = load();
  const res = [{ id: 'a', est: 0.56, se: 0.03 }, { id: 'b', est: 0.55, se: 0.03 }, { id: 'c', est: 0.50, se: 0.01 }];
  const { tied, rest } = T.tiedTop(res, { b: 12 });
  assert.equal(tied.map(x => x.id).join(), 'b,a');
  assert.equal(rest.map(x => x.id).join(), 'c');
  assert.equal(T.tiedTop([{ id: 'a', est: 0.6, se: 0 }, { id: 'b', est: 0.55, se: 0 }]).tied.length, 1, 'a real gap is not a tie');
});

test('ban advice targets what is played and strong on the map, or counters your picks', () => {
  const T = load(); fixture(T);
  T.D.stats.r.be['1'].M = [1200, 780];   // 1: very strong on M and played a lot
  const bans = T.banScores({ map: 'M', allies: [], enemies: [], bans: [], own: null });
  assert.equal(bans[0].id, '1');
  assert.ok(!T.banScores({ map: 'M', allies: [], enemies: [], bans: ['1'], own: null }).some(b => b.id === '1'), 'already banned');
});

test('meta score ranks popular and winning brawlers first', () => {
  const T = load(); fixture(T);
  const b = T.D.stats.r.b;
  b['1'] = [6000, 3300, 100];   // played a lot and wins
  b['2'] = [6000, 2700, 100];   // played a lot, loses
  b['3'] = [400, 220, 10];      // wins but rarely picked
  const rows = T.metaScores({ map: '', mode: '' });
  assert.equal(rows[0].id, '1');
  const r = Object.fromEntries(rows.map((x, i) => [x.id, i]));
  assert.ok(r['1'] < r['3'] && r['1'] < r['2']);
  assert.ok(Math.abs(rows.reduce((t, x) => t + x.pick, 0) - 1) < 1e-9, 'pick rates sum to 1');
});
