'use strict';
/* Draft from a screenshot. The player imports a screenshot of the draft screen and taps each portrait; around the tap
   the app tries several square crops (sizes and offsets) and compares them with every brawler portrait the site
   hosts (img/brawlers/borderless), mirrored too, by normalised cross-correlation on a small colour thumbnail.
   Everything runs on the device; nothing is uploaded. */
const SCAN = { url: null, w: 0, h: 0, work: null, scale: 1, target: 'enemy', zoom: false, found: [], busy: false };
const scanSizes = () => SCAN.found.filter(f => !f.fixed).map(f => f.size);
const FEAT = 16;            /* thumbnails are FEAT x FEAT RGB */
const HUB = 0.5;            /* weight of the per-portrait average subtracted from its best score */
const INNER = 0.7;          /* compare the central 70 % of a portrait: frames and badges sit on the edges */
let templates = null;

/* zero-mean, unit-norm feature vector from RGBA pixels. One mean for all channels (not one per channel), so the
   portrait's overall hue still counts: brightness changes cancel out, colour differences don't. */
function feature(px) {
  const n = FEAT * FEAT, v = new Float32Array(n * 3);
  let m = 0;
  for (let i = 0; i < n; i++) m += px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
  m /= n * 3;
  for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) v[c * n + i] = px[i * 4 + c] - m;
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}
const thumbCanvas = () => { const c = document.createElement('canvas'); c.width = c.height = FEAT; return c.getContext('2d', { willReadFrequently: true }); };
function loadImage(src) {
  return new Promise((ok, ko) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = ko; im.src = src; });
}
async function loadTemplates() {
  if (templates) return templates;
  const t = thumbCanvas();
  t.imageSmoothingQuality = 'high';
  const list = await Promise.all(D.meta.brawlers.map(async b => {
    let im;
    try { im = await loadImage(img.brawler(b.id)); } catch (e) {
      try { im = await loadImage(`https://raw.githubusercontent.com/Brawlify/CDN/master/brawlers/borderless/${b.id}.png`); } catch (e2) { return null; }
    }
    const s = Math.min(im.width, im.height), inner = s * INNER, o = (s - inner) / 2;
    const out = [];
    for (const flip of [false, true]) {
      t.save(); t.clearRect(0, 0, FEAT, FEAT);
      if (flip) { t.translate(FEAT, 0); t.scale(-1, 1); }
      t.drawImage(im, (im.width - s) / 2 + o, (im.height - s) / 2 + o, inner, inner, 0, 0, FEAT, FEAT);
      t.restore();
      out.push(feature(t.getImageData(0, 0, FEAT, FEAT).data));
    }
    return { id: String(b.id), f: out };
  }));
  templates = list.filter(Boolean);
  return templates;
}

/* The screenshot, downscaled once so its shorter side is 540 px (enough detail, fast crops) */
async function loadShot(file) {
  if (SCAN.url) URL.revokeObjectURL(SCAN.url);
  SCAN.url = URL.createObjectURL(file);
  const im = await loadImage(SCAN.url);
  SCAN.w = im.naturalWidth; SCAN.h = im.naturalHeight;
  SCAN.scale = Math.min(1, 540 / Math.min(SCAN.w, SCAN.h));
  const c = document.createElement('canvas');
  c.width = Math.round(SCAN.w * SCAN.scale); c.height = Math.round(SCAN.h * SCAN.scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(im, 0, 0, c.width, c.height);
  SCAN.work = c;
  SCAN.found = [];
}

/* Best matches around (x, y), in work-canvas pixels. Portrait size is unknown at first: try 6 % to 30 % of the shorter
   side. All portraits of a draft screen share one size, so once some are recognised (sizes = their crop sizes),
   search only close to that size: far fewer wrong crops. */
function identifyAt(x, y, work = SCAN.work, tpl = templates, sizes = []) {
  const t = thumbCanvas();
  t.imageSmoothingQuality = 'high';
  const short = Math.min(work.width, work.height), best = new Map(), bestSize = new Map(), sum = new Map();
  let crops = 0;
  const med = sizes.length ? [...sizes].sort((a, b) => a - b)[sizes.length >> 1] : 0;
  const scales = med ? [0.8, 0.87, 0.94, 1, 1.07, 1.15, 1.25].map(f => med * f) : Array.from({ length: 9 }, (_, k) => short * (0.06 + k * 0.03));
  for (const size of scales) {
    const inner = size * INNER;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const cx = x + dx * size * 0.12, cy = y + dy * size * 0.12;
      t.clearRect(0, 0, FEAT, FEAT);
      t.drawImage(work, cx - inner / 2, cy - inner / 2, inner, inner, 0, 0, FEAT, FEAT);
      const f = feature(t.getImageData(0, 0, FEAT, FEAT).data);
      crops++;
      for (const tp of tpl) {
        let top = -2;
        for (const g of tp.f) {
          let s = 0;
          for (let i = 0; i < f.length; i++) s += f[i] * g[i];
          if (s > top) top = s;
        }
        if (top > (best.get(tp.id) ?? -2)) { best.set(tp.id, top); bestSize.set(tp.id, size); }
        sum.set(tp.id, (sum.get(tp.id) || 0) + top);
      }
    }
  }
  /* A portrait that looks a bit like every crop (dark, plain) would win on bad crops: subtract part of its average */
  return [...best.entries()].map(([id, b]) => ({ id, score: b - HUB * sum.get(id) / crops, size: bestSize.get(id) }))
    .sort((a, b) => b.score - a.score).slice(0, 3);
}

/* ---------- UI ---------- */
const SCAN_KINDS = { enemy: ['Ennemis', 'enemies', 3], ally: ['Alliés', 'allies', 2], ban: ['Bans', 'bans', 6] };
function scanSheet() {
  const kinds = Object.entries(SCAN_KINDS);
  return `<div class="sheet-head"><h2>Draft depuis une capture</h2><button class="x" data-close aria-label="Fermer">×</button></div>
    <div class="small muted">Choisis l’équipe, puis touche chaque portrait sur ta capture. Tout est analysé sur ton téléphone.</div>
    <div class="seg wide three" role="group" aria-label="Ce que tu touches">${kinds.map(([k, [label, key, max]]) =>
      `<button data-action="scan-target" data-k="${k}" aria-pressed="${SCAN.target === k}">${label} ${S.draft[key].length}/${max === 6 ? '–' : max}</button>`).join('')}</div>
    <div class="scan-stage ${SCAN.zoom ? 'zoom' : ''}" id="scanStage"><div class="scan-inner">
      <img class="shot" src="${SCAN.url}" alt="Capture d’écran du draft" draggable="false">
      ${SCAN.found.map((f, i) => `<span class="scan-mark ${f.kind}" style="left:${f.x / SCAN.work.width * 100}%;top:${f.y / SCAN.work.height * 100}%">${av(f.id, 'sm')}</span>`).join('')}
      ${SCAN.busy ? `<span class="scan-busy">${CUBE}</span>` : ''}
    </div></div>
    <div class="section-head"><button class="link small" data-action="scan-zoom">${SCAN.zoom ? 'Taille normale' : 'Agrandir l’image'}</button><button class="link small" data-action="scan-new">Autre capture</button></div>
    ${SCAN.found.length ? `<div class="rows">${SCAN.found.map((f, i) => `<div class="row scan-row"><span class="tag ${f.kind === 'enemy' ? 'alt' : ''}">${esc(SCAN_KINDS[f.kind][0].slice(0, -1))}</span>
      <span class="scan-pick">${av(f.id, 'sm')}<b>${esc(bname(f.id))}</b>${f.alts.map(a => `<button class="chip" data-action="scan-alt" data-i="${i}" data-id="${a}">${esc(bname(a))} ?</button>`).join('')}</span>
      <button class="x sm" data-action="scan-del" data-i="${i}" aria-label="Retirer">×</button></div>`).join('')}</div>` : ''}
    <button class="btn" data-action="scan-done">Voir les meilleurs picks</button>
    <div class="muted small">Si un portrait est mal reconnu, touche le bon nom parmi les propositions, ou retire-le.</div>`;
}
function rerenderSheet() {
  const top = $('#sheet').scrollTop, left = $('#scanStage')?.scrollLeft || 0;
  openSheet(sheetFn);
  $('#sheet').scrollTop = top;
  if ($('#scanStage')) $('#scanStage').scrollLeft = left;
}
async function scanTap(e) {
  const stage = e.target.closest('#scanStage');
  if (!stage || SCAN.busy || !SCAN.work) return;
  const im = stage.querySelector("img.shot"), r = im.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * SCAN.work.width, y = (e.clientY - r.top) / r.height * SCAN.work.height;
  const [label, key, max] = SCAN_KINDS[SCAN.target];
  if (S.draft[key].length >= max) { toast(`Déjà ${max} ${label.toLowerCase()}`); return; }
  SCAN.busy = true; rerenderSheet();
  await loadTemplates();
  await new Promise(r => setTimeout(r, 20));    /* let the spinner paint */
  const taken = new Set([...S.draft.allies, ...S.draft.enemies, ...S.draft.bans].map(String));
  const res = identifyAt(x, y, SCAN.work, templates, scanSizes()).filter(m => !taken.has(m.id));
  SCAN.busy = false;
  if (!res.length) { rerenderSheet(); return; }
  S.draft[key].push(res[0].id); saveDraft();
  SCAN.found.push({ kind: SCAN.target, id: res[0].id, alts: res.slice(1).map(m => m.id), x, y, size: res[0].size });
  M.haptic(); rerenderSheet();
}
document.addEventListener('click', e => { if (e.target.closest('#scanStage')) scanTap(e); });
function scanAction(a, t) {
  const i = Number(t.dataset.i), f = SCAN.found[i];
  switch (a) {
    case 'scan-target': SCAN.target = t.dataset.k; break;
    case 'scan-zoom': SCAN.zoom = !SCAN.zoom; break;
    case 'scan-alt': {
      const list = S.draft[SCAN_KINDS[f.kind][1]], j = list.indexOf(f.id);
      f.alts = f.alts.map(a => a === t.dataset.id ? f.id : a);
      f.id = t.dataset.id; f.fixed = true; if (j >= 0) list[j] = f.id; saveDraft(); break;
    }
    case 'scan-del': {
      const list = S.draft[SCAN_KINDS[f.kind][1]], j = list.indexOf(f.id);
      if (j >= 0) list.splice(j, 1);
      SCAN.found.splice(i, 1); saveDraft(); break;
    }
    case 'scan-new': $('#shotInput').click(); return;
    case 'scan-done': closeSheet(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return;
  }
  rerenderSheet();
}
async function scanFile(file) {
  if (!file) return;
  await loadShot(file);
  SCAN.target = S.draft.enemies.length < 3 ? 'enemy' : 'ally';
  if (sheetFn) rerenderSheet(); else openSheet(scanSheet);
  loadTemplates();   /* warm up while the player looks for the first portrait */
}
