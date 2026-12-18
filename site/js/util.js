'use strict';
/* Helpers, image sources, game mode names, small formatting functions. */
/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = x => (x * 100).toFixed(1).replace('.', ',') + ' %';
const num = n => Math.round(n || 0).toLocaleString('fr-FR');   /* stats are weighted counts: show whole games */
const signed = x => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1).replace('.', ',');
const LS = { get(k, d) { try { const v = localStorage.getItem('bc.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('bc.' + k, JSON.stringify(v)); } catch (e) {} } };
/* Icon ids: the official API gives a numeric modeId (game mode icon = 48000000 + modeId) and gear ids.
   The collector publishes both in meta.json; these tables are the fallback for older data. */
const MODE_ID = { gemGrab: 0, heist: 2, bounty: 3, brawlBall: 5, soloShowdown: 6, duoShowdown: 9, hotZone: 17, knockout: 20, deathmatch: 25,
  knockout5V5: 35, trioShowdown: 38, airHockey: 45, brawlArena: 48, loadedShowdown: 72, megaDuoShowdown: 86 };
const GEAR_ID = { SPEED: 62000000, HEALTH: 62000001, DAMAGE: 62000002, VISION: 62000003, SHIELD: 62000004, 'GADGET COOLDOWN': 62000005,
  'EXHAUSTING STORM': 62000012, 'PET POWER': 62000014 };
/* Images are copied into the site at deploy time (tools/fetch_images.py); if one is missing, try Brawlify, then its GitHub repo */
const CDN = 'img';
const MIRRORS = ['https://cdn.brawlify.com', 'https://raw.githubusercontent.com/Brawlify/CDN/master'];
window.imgFallback = el => {
  const i = Number(el.dataset.m || 0), path = el.dataset.p || (el.getAttribute('src') || '').replace(/^img(?=\/)/, '');
  if (i >= MIRRORS.length || !path.startsWith('/')) return el.remove();
  el.dataset.p = path; el.dataset.m = i + 1; el.src = MIRRORS[i] + path;
};
/* Image errors do not bubble: one capturing listener replaces inline onerror= attributes (blocked by the CSP) */
document.addEventListener('error', e => {
  const el = e.target;
  if (el instanceof HTMLImageElement && (el.dataset.p || /^img\//.test(el.getAttribute('src') || ''))) window.imgFallback(el);
}, true);
const img = {
  brawler: id => `${CDN}/brawlers/borderless/${id}.png`,
  map: id => `${CDN}/maps/regular/${id}.png`,
  gadget: id => `${CDN}/gadgets/borderless/${id}.png`,
  sp: id => `${CDN}/star-powers/borderless/${id}.png`,
  mode: m => { const id = D.meta?.modes?.[m] ?? MODE_ID[m]; return id == null ? null : `${CDN}/game-modes/regular/${48000000 + id}.png`; },
  gear: g => { const id = D.meta?.gears?.[g] ?? GEAR_ID[g]; return id ? `${CDN}/gears/regular/${id}.png` : null; }
};
const icon = (src, cls = 'mico') => src ? `<img class="${cls}" src="${src}" alt="" loading="lazy">` : '';
const modeIcon = (m, cls) => icon(img.mode(m), cls);
const modePill = m => `<span class="mode-pill">${modeIcon(m)}${esc(modeName(m))}</span>`;
const MODES = {
  gemGrab: 'Razzia de gemmes', brawlBall: 'Brawl Ball', heist: 'Braquage', bounty: 'Prime', hotZone: 'Zone réservée', knockout: 'Hors-jeu',
  soloShowdown: 'Survivant solo', duoShowdown: 'Survivant duo', trioShowdown: 'Survivant trio', wipeout: 'Élimination', duels: 'Duels',
  basketBrawl: 'Basket Brawl', volleyBrawl: 'Volley Brawl', brawlHockey: 'Hockey Brawl', payload: 'Convoi', siege: 'Siège', paintBrawl: 'Paint Brawl',
  trophyThieves: 'Voleurs de trophées', holdTheTrophy: 'Garde le trophée', dodgebrawl: 'Dodgebrawl', brawlArena: 'Brawl Arena',
  airHockey: 'Air Hockey', knockout5V5: 'Hors-jeu 5c5', deathmatch: 'Combat à mort', bossFight: 'Combat de boss', roboRumble: 'Robo-ravage',
  loadedShowdown: 'Survivant chargé', megaDuoShowdown: 'Méga survivant duo'
};
const modeName = m => MODES[m] || String(m || '?').replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const SD_WIN = { soloShowdown: 4, duoShowdown: 2, trioShowdown: 1 };
const isShowdown = m => m in SD_WIN;
const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} j`;
}
function av(id, cls = '') {
  const b = D.byId[id];
  return `<span class="av ${cls}"><img src="${img.brawler(id)}" alt="${esc(b?.name || '')}" loading="lazy">${esc((b?.name || '?').slice(0, 2))}</span>`;
}
const CUBE = '<i class="cube" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></i>';
function wrCls(x) { return x >= 0.53 ? 'hi' : x <= 0.47 ? 'lo' : 'mid'; }

/* Smoothed win rate: pulls small samples toward a prior (the brawler's overall rate) */
const smooth = (g, w, prior = 0.5, k = 20) => (w + k * prior) / (g + k);
const MIN_MAP = 8, MIN_MU = 20, MIN_TIER = 150;
