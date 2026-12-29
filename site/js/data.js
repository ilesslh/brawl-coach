'use strict';
/* Loaded data (D), UI state (S) and stat accessors for the current queue. */
/* ---------- data ---------- */
const D = { meta: null, stats: null, equip: null, players: {}, byId: {} };
const S = {
  q: LS.get('q', 'r'), view: LS.get('view', 'maps'), search: '', sort: 'win',
  mode: LS.get('mode', ''), bmode: LS.get('bmode', ''), bmap: LS.get('bmap', ''), bmine: LS.get('bmine', false), bview: LS.get('bview', 'tiers'), mapScope: LS.get('mapScope', 'live'),
  mapSearch: '', mapSort: 'win', mpMode: '',
  draft: LS.get('draft', { map: null, allies: [], enemies: [], bans: [], owned: false }),
  tag: LS.get('tag', null), cview: LS.get('cview', 'bilan')
};
const Q = () => D.stats[S.q];

function overall(id) { const b = Q().b[id]; return b ? b[1] / b[0] : 0.5; }
function games(id) { return Q().b[id]?.[0] || 0; }
function mapWr(id, e) { const x = Q().be[id]?.[e]; return x ? { g: x[0], w: x[1], s: smooth(x[0], x[1], overall(id), 15) } : null; }
function muWr(a, b) { const x = Q().mu[a]?.[b]; return x ? { g: x[0], w: x[1], s: smooth(x[0], x[1], overall(a), 25) } : null; }
function syWr(a, b) { const x = Q().sy[a]?.[b]; return x ? { g: x[0], w: x[1], s: smooth(x[0], x[1], overall(a), 25) } : null; }
function mapGames(e) { return Q().ev[e] || 0; }
function eventOf(e) { return D.meta.events[e] || {}; }

/* [games, wins] of a brawler, overall or restricted to one game mode */
function bStat(id, mode = '') { const v = mode ? Q().bm[id]?.[mode] : Q().b[id]; return v ? [v[0], v[1]] : [0, 0]; }
const minTier = mode => mode ? 40 : MIN_TIER;
function tiers(mode = '') {
  const list = Object.keys(Q().b).map(id => { const [g, w] = bStat(id, mode); return { id, g, s: smooth(g, w, 0.5, 60) }; })
    .filter(x => x.g >= minTier(mode)).sort((a, b) => b.s - a.s);
  const out = {}, n = list.length;
  list.forEach((x, i) => { const r = i / n; out[x.id] = r < 0.1 ? 'S' : r < 0.3 ? 'A' : r < 0.6 ? 'B' : r < 0.85 ? 'C' : 'D'; });
  return out;
}
/* Game modes with enough data in the current queue, most played first */
function playedModes() {
  const tot = {};
  for (const [e, g] of Object.entries(Q().ev)) { const m = eventOf(e).mode; if (m && g >= 40) tot[m] = (tot[m] || 0) + g; }
  return Object.entries(tot).sort((a, b) => b[1] - a[1]).map(([m]) => m);
}
function modeChips(action, cur, modes) {
  return `<div class="chips hscroll" role="group" aria-label="Filtrer par mode"><button class="chip" data-action="${action}" data-k="" aria-pressed="${!cur}">Tous</button>${modes.map(m =>
    `<button class="chip ichip" data-action="${action}" data-k="${esc(m)}" aria-pressed="${cur === m}" title="${esc(modeName(m))}">${modeIcon(m)}<span>${esc(modeName(m))}</span></button>`).join('')}</div>`;
}

/* Maps to show: Trophies defaults to the live rotation, otherwise every map with enough games */
function mapList(scope = S.q === 't' ? S.mapScope : 'all') {
  if (scope === 'live') {
    const rot = D.meta.rotation.filter(r => !/^(duels)$/.test(r.mode));
    const seen = new Set();
    return rot.filter(r => !seen.has(r.id) && seen.add(r.id)).map(r => ({ id: String(r.id), mode: r.mode, map: r.map, end: r.end, live: true }));
  }
  return Object.entries(Q().ev).filter(([, g]) => g >= 40).sort((a, b) => b[1] - a[1])
    .map(([id]) => ({ id, ...eventOf(id) })).filter(x => x.map);
}
function topOnMap(e, n = 5) {
  return Object.keys(Q().be).map(id => ({ id, ...mapWr(id, e) })).filter(x => x.g >= MIN_MAP).sort((a, b) => b.s - a.s).slice(0, n);
}

/* ---------- player ---------- */
const queueOfType = t => (t === 'soloRanked' || t === 'teamRanked') ? 'r' : t === 'ranked' ? 't' : null;
function isWin(h) { return isShowdown(h.mode) ? (h.rank && h.rank <= SD_WIN[h.mode]) : h.result === 'victory'; }
function isDecided(h) { return isShowdown(h.mode) ? !!h.rank : (h.result === 'victory' || h.result === 'defeat'); }
/* Player files may be encrypted (collector/vault.py: AES-256-GCM, key from the PLAYER_KEY passphrase via PBKDF2-SHA256).
   The passphrase is typed once per device; a missing or wrong one leaves the account locked, never half-read. */
async function unseal(o, pass) {
  const b = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), c = crypto.subtle;
  const base = await c.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  const k = await c.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b(o.salt), iterations: o.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await c.decrypt({ name: 'AES-GCM', iv: b(o.iv) }, k, b(o.ct))));
}
async function loadPlayer(tag) {
  if (D.players[tag] !== undefined) return D.players[tag];
  let data = null;
  try { const r = await fetch(`data/players/${tag}.json`, { cache: 'no-cache' }); data = r.ok ? await r.json() : null; } catch (e) { data = null; }
  if (data?.enc) {
    const pass = LS.get('pkey', '');
    try { data = pass ? await unseal(data, pass) : { locked: true }; } catch (e) { data = { locked: true, wrong: true }; }
  }
  D.players[tag] = data;
  return data;
}
function owned(minPower = 9) {
  const p = D.players[S.tag]?.profile;
  if (!p) return null;
  return new Set(p.brawlers.filter(b => (b.power || 0) >= minPower).map(b => String(b.id)));
}
