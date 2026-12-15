'use strict';
/* Shell: render loop, sheets, event wiring, boot, service worker. */
/* ---------- shell ---------- */
const BUILD = 'v9'; /* keep in step with VERSION in sw.js */
const VIEWS = ['maps', 'brawlers', 'draft', 'compte'];
const M = window.Motion || { enter() {}, openSheet() {}, closeSheet(w, d) { d?.(); }, haptic() {}, centerChips() {} };
/* anim: 'soft' (cascade), 'none' (typing, background refresh) or { kind: 'view', dir } when switching tabs */
function render(anim = 'soft') {
  if (!D.stats) return;
  document.querySelectorAll('#queueSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.q === S.q));
  $('#queueSeg').style.setProperty('--i', S.q === 'r' ? 0 : 1);
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.view === S.view ? 'page' : 'false'));
  $('#tabs').style.setProperty('--i', Math.max(0, VIEWS.indexOf(S.view)));
  $('#fresh').textContent = `${num(D.meta.games[S.q])} parties ${S.q === 'r' ? 'classées' : 'en trophées'} · top de 10 pays · ${D.meta.window_days} derniers jours, les plus récents comptent plus · mis à jour ${ago(D.meta.generated)}${REFRESH.state === 'running' ? ' · actualisation en cours…' : ''} · ${BUILD}`;
  const v = { maps: viewMaps, brawlers: viewBrawlers, draft: viewDraft, compte: viewCompte }[S.view] || viewMaps;
  const fid = ['search', 'mapFilter'].includes(document.activeElement?.id) ? document.activeElement.id : null;
  const focus = fid ? document.activeElement.selectionStart : null;
  $('#main').innerHTML = `<div class="view">${v()}</div>`;
  if (fid && $('#' + fid)) { $('#' + fid).focus(); $('#' + fid).setSelectionRange(focus, focus); }
  M.centerChips($('#main'));
  M.enter($('#main').firstElementChild, anim);
}
let sheetFn = null;
/* nav: true when moving to another brawler/map from inside an open sheet (content cascades in again) */
function openSheet(fn, nav = false) {
  const fresh = !sheetFn;
  sheetFn = fn; $('#sheet').innerHTML = `<div class="grab" aria-hidden="true"></div>${fn()}`; $('#sheet').scrollTop = 0;
  M.centerChips($('#sheet')); M.openSheet(fresh);
  $('#sheet').scrollTop = 0;   /* again once visible: a hidden element ignores it and may keep the last sheet's offset */
  if (nav && !fresh) M.enter($('#sheet'), 'soft');
}
function closeSheet() { sheetFn = null; M.closeSheet(); }
document.addEventListener('sheet:dismiss', closeSheet);
function saveDraft() { LS.set('draft', S.draft); }

document.addEventListener('click', e => {
  const t = e.target.closest('button, [data-close]');
  if (!t) return;
  if (t.hasAttribute('data-close')) return closeSheet();
  if (t.dataset.q) { if (S.q === t.dataset.q) return; S.q = t.dataset.q; LS.set('q', S.q); M.haptic(); render(); if (sheetFn) openSheet(sheetFn); return; }
  if (t.dataset.view && t.closest('#tabs')) {
    if (t.dataset.view === S.view) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const dir = VIEWS.indexOf(t.dataset.view) - VIEWS.indexOf(S.view);
    S.view = t.dataset.view; LS.set('view', S.view); M.haptic(); window.scrollTo(0, 0); render({ kind: 'view', dir }); return;
  }
  const a = t.dataset.action, id = t.dataset.id;
  switch (a) {
    case 'map': S.fam = familyOf(eventOf(id).mode); openSheet(() => mapSheet(id), true); break;
    case 'brawler': { const f = t.closest('#sheet') ? S.fam : t.closest('#main') && S.view === 'draft' && S.draft.map ? familyOf(eventOf(S.draft.map).mode) : 'general'; S.fam = f; openSheet(() => brawlerSheet(id, f), true); break; }
    case 'fam': S.fam = t.dataset.k; { const top = $('#sheet').scrollTop; openSheet(() => brawlerSheet(id, S.fam)); $('#sheet').scrollTop = top; } break;
    case 'sort': S.sort = t.dataset.k; render(); break;
    case 'mode': S.mode = t.dataset.k; LS.set('mode', S.mode); render(); break;
    case 'bmode': S.bmode = t.dataset.k; LS.set('bmode', S.bmode); render(); break;
    case 'bview': S.bview = t.dataset.k; LS.set('bview', S.bview); render(); break;
    case 'scope': S.mapScope = t.dataset.k; LS.set('mapScope', S.mapScope); render(); break;
    case 'msort': { S.mapSort = t.dataset.k; const top = $('#sheet').scrollTop; openSheet(() => mapSheet(id)); $('#sheet').scrollTop = top; break; }
    case 'mpmode': S.mpMode = t.dataset.k; openSheet(mapPickerSheet); break;
    case 'draft-map': S.draft.map = id; saveDraft(); closeSheet(); S.view = 'draft'; LS.set('view', 'draft'); render(); window.scrollTo(0, 0); break;
    case 'pick-map': openSheet(mapPickerSheet); break;
    case 'set-map': S.draft.map = id; saveDraft(); closeSheet(); render(); break;
    case 'slot': { const k = t.dataset.kind, i = Number(t.dataset.i); openSheet(() => pickerSheet(k, i)); break; }
    case 'pick': {
      const k = t.dataset.kind, i = Number(t.dataset.i), list = k === 'ally' ? S.draft.allies : k === 'enemy' ? S.draft.enemies : S.draft.bans;
      if (id) { list[i] = id; LS.set('recent', [id, ...LS.get('recent', []).filter(x => x !== id)].slice(0, 12)); } else list.splice(i, 1);
      for (let j = list.length - 1; j >= 0; j--) if (!list[j]) list.splice(j, 1);
      saveDraft(); M.haptic(); closeSheet(); render(); break;
    }
    case 'review': openSheet(() => reviewSheet(id), true); break;
    case 'redraft': {
      const h = D.players[S.tag]?.history.find(x => x.t === id);
      if (h) { S.draft = { map: String(h.e), allies: (h.allies || []).map(String), enemies: (h.enemies || []).map(String), bans: [], owned: S.draft.owned }; saveDraft(); }
      closeSheet(); S.view = 'draft'; LS.set('view', 'draft'); window.scrollTo(0, 0); render({ kind: 'view', dir: -1 }); break;
    }
    case 'scan-open': $('#shotInput').value = ''; $('#shotInput').click(); break;
    case 'scan-target': case 'scan-zoom': case 'scan-alt': case 'scan-del': case 'scan-new': case 'scan-done': scanAction(a, t); break;
    case 'cview': S.cview = t.dataset.k; LS.set('cview', S.cview); render(); break;
    case 'refresh': startRefresh(); break;
    case 'token': openSheet(tokenSheet); break;
    case 'token-save': { const v = ($('#ghToken')?.value || '').trim(); if (!v) return; LS.set('ghToken', v); closeSheet(); startRefresh(); break; }
    case 'token-del': LS.set('ghToken', ''); closeSheet(); render('none'); break;
    case 'draft-reset': S.draft = { map: null, allies: [], enemies: [], bans: [], owned: S.draft.owned }; saveDraft(); render(); break;
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'search') { S.search = e.target.value; render('none'); }
  if (e.target.id === 'mapFilter') { S.mapSearch = e.target.value; render('none'); }
  if (e.target.id === 'pickSearch' || e.target.id === 'mapSearch') {
    const q = e.target.value.toLowerCase().trim();
    $('#pickWrap')?.classList.toggle('searching', !!q);
    const els = [...document.querySelectorAll(e.target.id === 'pickSearch' ? '#pickGrid [data-name]' : '#mapRows [data-name]')];
    els.forEach(el => { el.hidden = !!q && !el.dataset.name.includes(q); });
    /* names starting with the typed letters come first */
    if (q) els.filter(el => el.dataset.name.startsWith(q)).reverse().forEach(el => el.parentNode.prepend(el));
    else if (e.target.id === 'pickSearch') els.sort((x, y) => x.dataset.name.localeCompare(y.dataset.name)).forEach(el => el.parentNode.append(el));
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'ownedOnly') { S.draft.owned = e.target.checked; saveDraft(); M.haptic(); render(); }
  if (e.target.id === 'shotInput') scanFile(e.target.files[0]);
  if (e.target.id === 'tagSel') { S.tag = e.target.value; LS.set('tag', S.tag); render(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && sheetFn) closeSheet();
  if (e.key === 'Enter' && (e.target.id === 'pickSearch' || e.target.id === 'mapSearch')) {
    e.preventDefault();
    document.querySelector(e.target.id === 'pickSearch' ? '#pickGrid [data-name]:not([hidden])' : '#mapRows [data-name]:not([hidden])')?.click();
  }
});

async function boot() {
  try {
    const [meta, stats] = await Promise.all(['meta', 'stats'].map(n => fetch(`data/${n}.json`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(n); return r.json(); })));
    D.meta = meta; D.stats = stats;
    for (const b of meta.brawlers) D.byId[b.id] = b;
    if (!S.tag || !(meta.tracked || []).includes(S.tag)) S.tag = (meta.tracked || [])[0] || null;
    if (S.q === 'r' && meta.games.r < 500 && meta.games.t > meta.games.r) S.q = 't';
    fetch('data/equip.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(x => { D.equip = x; }).catch(() => {});
    if (S.tag) loadPlayer(S.tag).then(() => render(S.view === 'compte' ? 'soft' : 'none'));
    render();
    autoRefresh();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && D.meta) autoRefresh(); });
  } catch (e) {
    $('#main').innerHTML = '<div class="card empty">Impossible de charger les stats. Vérifie ta connexion puis recharge la page.</div>';
  }
}
boot();
/* Updates: look for a new version at launch and whenever the app comes back to the foreground (iOS keeps home-screen
   apps alive in the background), then reload as soon as the new service worker takes over. */
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {}));
}
