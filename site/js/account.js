'use strict';
/* Mon compte: profile, last game, review sheet, trends, on-demand refresh. */
/* ---------- account ---------- */
function viewCompte() {
  const tracked = D.meta.tracked || [];
  if (!S.tag) S.tag = tracked[0];
  const p = D.players[S.tag];
  const head = `<div class="section-head"><h1>Mon compte</h1>${tracked.length > 1 ? `<select id="tagSel" class="chip">${tracked.map((t, i) => `<option value="${esc(t)}" ${t === S.tag ? 'selected' : ''}>${D.meta.private ? 'Compte ' + (i + 1) : '#' + esc(t)}</option>`).join('')}</select>` : ''}</div>`;
  if (p === undefined) { loadPlayer(S.tag).then(() => render()); return head + `<div class="loading">${CUBE}Chargement…</div>`; }
  if (!p) return head + `<div class="card empty">Aucune donnée pour #${esc(S.tag || '')}. Le compte doit être ajouté dans config.json du collecteur.</div>`;
  if (p.locked) return head + unlockCard(p.wrong);
  const pr = p.profile || {};
  const exposed = D.meta.private ? '' : `<div class="notice bad">Ton historique est lisible par n’importe qui : le site est public. Pour le chiffrer, ajoute le secret PLAYER_KEY au dépôt GitHub.</div>`;
  const hist = p.history.filter(h => queueOfType(h.type) === S.q && isDecided(h));
  const wins = hist.filter(isWin).length;
  const first = p.history.length ? p.history[p.history.length - 1].t : null;
  let html = head + exposed + `<div class="card"><div class="hero">${pr.icon ? `<span class="av lg"><img src="${CDN}/profile-icons/regular/${pr.icon}.png" alt="">${esc((pr.name || '?').slice(0, 2))}</span>` : ''}
      <div><h1>${esc(pr.name || '#' + (p.tag || S.tag))}</h1><div class="small muted">#${esc(p.tag || S.tag)}${pr.club ? ' · ' + esc(pr.club) : ''}</div></div></div>
      <div class="kpis"><div class="kpi"><small>Trophées</small><b>${num(pr.trophies)}</b><small>record ${num(pr.highest)}</small></div>
      <div class="kpi"><small>Win rate ${S.q === 'r' ? 'Classé' : 'Trophées'}</small><b class="wr ${hist.length ? wrCls(wins / hist.length) : 'mid'}">${hist.length ? pct(wins / hist.length) : '—'}</b><small>${hist.length} parties suivies</small></div>
      <div class="kpi"><small>Brawlers</small><b>${pr.brawlers?.length || 0}</b><small>${pr.brawlers?.filter(b => b.power >= 11).length || 0} niveau 11</small></div></div>
      <div class="small muted">Historique gardé depuis le ${first ? esc(fmtDate(first)) : '—'} : le jeu n’en montre que 25, l’appli garde tout.</div></div>
    <div class="seg wide" role="group" aria-label="Affichage du compte"><button data-action="cview" data-k="bilan" aria-pressed="${S.cview !== 'progress'}">Bilan</button><button data-action="cview" data-k="progress" aria-pressed="${S.cview === 'progress'}">Progression</button></div>`;
  if (S.cview === 'progress') return html + viewProgress(p, hist);
  html += refreshCard();
  if (hist[0]) html += lastGameCard(hist[0]);
  html += rotationRecos();
  if (!hist.length) return html + `<div class="card empty">Pas encore de parties ${S.q === 'r' ? 'classées' : 'en trophées'} enregistrées. Change de file en haut, ou joue quelques parties.</div>`;

  const byB = {};
  for (const h of hist) { const x = byB[h.brawler] ||= { g: 0, w: 0, maps: {} }; x.g++; x.w += isWin(h) ? 1 : 0; }
  const rowsB = Object.entries(byB).map(([id, x]) => ({ id, ...x, wr: x.w / x.g, meta: overall(id) })).sort((a, b) => b.g - a.g);
  const weak = rowsB.filter(x => x.g >= 4 && x.wr < x.meta - 0.1).sort((a, b) => (a.wr - a.meta) - (b.wr - b.meta)).slice(0, 4);
  const strong = rowsB.filter(x => x.g >= 4 && x.wr > x.meta + 0.05).sort((a, b) => (b.wr - b.meta) - (a.wr - a.meta)).slice(0, 4);
  const cmp = x => `<button class="row" data-action="brawler" data-id="${x.id}">${av(x.id, 'sm')}<span style="min-width:0"><div class="name">${esc(D.byId[x.id]?.name)}</div><div class="sub">${x.g} parties · méta ${pct(x.meta)}</div></span><span class="right"><span class="wr ${wrCls(x.wr)}">${pct(x.wr)}</span><span class="small muted">${signed(x.wr - x.meta)}</span></span></button>`;
  if (weak.length || strong.length) html += `<div class="two">
    <div class="card"><h3>Tes points forts</h3><div class="muted small">Tu fais mieux que la moyenne du top.</div><div class="rows">${strong.map(cmp).join('') || '<div class="muted small">Joue au moins 4 parties avec un brawler.</div>'}</div></div>
    <div class="card"><h3>À travailler</h3><div class="muted small">Nettement sous la moyenne du top.</div><div class="rows">${weak.map(cmp).join('') || '<div class="muted small">Rien d’alarmant.</div>'}</div></div></div>`;

  const byM = {};
  for (const h of hist) { const x = byM[h.mode] ||= { g: 0, w: 0 }; x.g++; x.w += isWin(h) ? 1 : 0; }
  html += `<div class="card"><h3>Par mode</h3><div class="rows">${Object.entries(byM).sort((a, b) => b[1].g - a[1].g).map(([m, x]) => `<div class="row">${modePill(m)}<span><div class="bar"><i style="width:${x.w / x.g * 100}%"></i></div></span><span class="right"><span class="wr ${wrCls(x.w / x.g)}">${pct(x.w / x.g)}</span><span class="small muted">${x.g} parties</span></span></div>`).join('')}</div></div>`;
  html += trendsCard(hist, wins / hist.length);
  html += `<div class="card"><h3>Tes brawlers</h3><div class="rows">${rowsB.slice(0, 15).map(cmp).join('')}</div></div>`;
  html += `<div class="card"><div class="section-head"><h3>Dernières parties</h3><span class="small muted">touche une partie pour son bilan</span></div><div class="rows">${hist.slice(0, 20).map(h => `<button class="row" data-action="review" data-id="${esc(h.t)}"><span style="display:flex;gap:8px;align-items:center"><span class="res ${isWin(h) ? 'v' : 'd'}"></span>${av(h.brawler, 'sm')}</span>
    <span style="min-width:0"><div class="name">${esc(h.map || '')}</div><div class="sub">${modeIcon(h.mode)}${esc(modeName(h.mode))}${h.rank ? ' · ' + h.rank + 'e' : ''}${h.star ? ' · ★ star player' : ''}${h.enemies?.length ? ' · contre ' + h.enemies.map(e => esc(D.byId[e]?.name || '')).join(', ') : ''}</div></span>
    <span class="right small">${h.tc ? `<span class="wr ${h.tc > 0 ? 'hi' : 'lo'}">${h.tc > 0 ? '+' : ''}${h.tc}</span>` : ''}<span class="muted">${esc(fmtDate(h.t))}</span></span></button>`).join('')}</div></div>`;
  return html;
}
/* ---------- post-game review ---------- */
function lastGameCard(h) {
  const win = isWin(h), r = is3v3(h) ? review(h) : null;
  return `<button class="card lastgame ${win ? 'won' : 'lost'}" data-action="review" data-id="${esc(h.t)}">
    <div class="section-head"><h3>Dernière partie</h3><span class="small muted">${esc(ago(battleDate(h.t).toISOString()))}</span></div>
    <div class="lg-body">${av(h.brawler)}<span style="min-width:0"><b class="lg-res">${win ? 'Victoire' : 'Défaite'}</b>${h.tc ? ` <span class="wr ${h.tc > 0 ? 'hi' : 'lo'}">${h.tc > 0 ? '+' : ''}${h.tc}</span>` : ''}
      <div class="small muted">${modeIcon(h.mode)}${esc(h.map || '')}</div></span></div>
    ${r ? `<div class="small">${esc(verdict(r, win))}</div>` : ''}<span class="link small">Voir le bilan →</span></button>`;
}
function reviewSheet(t) {
  const h = D.players[S.tag]?.history?.find(x => x.t === t);
  if (!h) return `<div class="sheet-head"><h2>Partie introuvable</h2><button class="x" data-close aria-label="Fermer">×</button></div>`;
  const win = isWin(h);
  const team = (ids, cls) => `<div class="team ${cls}">${ids.map(id => `<button class="tcell" data-action="brawler" data-id="${id}">${av(id, 'sm')}<span class="small">${esc(bname(id))}</span></button>`).join('')}</div>`;
  let html = `<div class="sheet-head"><div class="hero">${modeIcon(h.mode, 'mico xl')}<div><h2>${win ? 'Victoire' : 'Défaite'}${h.rank ? ' · ' + h.rank + 'e' : ''}</h2>
      <div class="small muted">${esc(h.map || '')} · ${esc(modeName(h.mode))} · ${esc(fmtDate(h.t))}${h.tc ? ` · ${h.tc > 0 ? '+' : ''}${h.tc} trophées` : ''}${h.star ? ' · ★ star player' : ''}</div></div></div><button class="x" data-close aria-label="Fermer">×</button></div>`;
  if (!is3v3(h)) {
    const own = owned(), top = h.e ? topOnMap(String(h.e), 40).filter(x => !own || own.has(x.id)).slice(0, 5) : [];
    return html + `<div class="card"><h3>Ton brawler</h3><div class="rows">${rowOf(h.brawler, mapWr(String(h.brawler), String(h.e)))}</div></div>
      <div class="card"><h3>Les meilleurs ici parmi tes brawlers</h3><div class="rows">${top.map(x => rowOf(x.id, x)).join('') || '<div class="muted small">Pas assez de données.</div>'}</div></div>`;
  }
  const r = review(h);
  html += `<div class="card"><div class="vs">${team([h.brawler, ...h.allies], 'ally')}<span class="vs-mark">VS</span>${team(h.enemies, 'enemy')}</div></div>
    <div class="notice ${r.gap < 0.02 ? 'good' : r.gap < 0.05 ? '' : 'bad'}">${esc(verdict(r, win))}</div>
    <div class="card"><h3>Ton pick</h3><div class="rows"><button class="row" data-action="brawler" data-id="${h.brawler}">${av(h.brawler, 'sm')}<span style="min-width:0"><div class="name">${esc(bname(h.brawler))}</div><div class="reason">${reasons(r.mine.parts)}</div></span><span class="right"><span class="score wr ${wrCls(r.mine.est)}">${Math.round(r.mine.est * 100)}%</span></span></button></div>
      ${r.hardest ? `<div class="small muted">Matchup le plus dur : ${esc(bname(r.hardest.e))}, ${pct(r.hardest.x.s)} de victoires face à lui.</div>` : ''}</div>
    <div class="card"><div class="section-head"><h3>Avec le recul, les meilleurs choix</h3><span class="small muted">${r.ctx.own ? 'parmi tes brawlers 9+' : 'tous les brawlers'}</span></div><div class="rows">
      ${r.best.map(x => `<button class="row" data-action="brawler" data-id="${x.id}">${av(x.id, 'sm')}<span style="min-width:0"><div class="name">${esc(bname(x.id))}</div><div class="reason">${reasons(x.parts)}</div></span><span class="right"><span class="score wr ${wrCls(x.est)}">${Math.round(x.est * 100)}%</span></span></button>`).join('')}</div></div>
    <button class="btn" data-action="redraft" data-id="${esc(h.t)}">Rejouer ce draft</button>
    <div class="muted small">Win rate estimé avec toutes les équipes connues ; pendant le draft tu n’avais pas forcément toutes ces infos.</div>`;
  return html;
}
const rowOf = (id, x) => `<button class="row" data-action="brawler" data-id="${id}">${av(id, 'sm')}<span style="min-width:0"><div class="name">${esc(bname(id))}</div><div class="sub">${x ? num(x.g) + ' parties sur cette map' : 'pas assez de données'}</div></span><span class="right">${x ? `<span class="wr ${wrCls(x.s)}">${pct(x.s)}</span>` : ''}</span></button>`;
/* Enemy brawlers and maps you lose to most, compared with your own average */
function trendsCard(hist, base) {
  const byE = {}, byMap = {};
  for (const h of hist) {
    const w = isWin(h) ? 1 : 0;
    for (const e of h.enemies || []) { const x = byE[e] ||= { g: 0, w: 0 }; x.g++; x.w += w; }
    if (h.e && h.map) { const x = byMap[h.e] ||= { g: 0, w: 0, map: h.map, mode: h.mode }; x.g++; x.w += w; }
  }
  const worst = (o, min) => Object.entries(o).filter(([, x]) => x.g >= min && x.w / x.g < base - 0.05).sort((a, b) => a[1].w / a[1].g - b[1].w / b[1].g).slice(0, 4);
  const en = worst(byE, 4), mp = worst(byMap, 3);
  if (!en.length && !mp.length) return '';
  const line = (x, label) => `<span class="right"><span class="wr ${wrCls(x.w / x.g)}">${pct(x.w / x.g)}</span><span class="small muted">${x.g} ${label}</span></span>`;
  return `<div class="two">
    <div class="card"><h3>Tes bêtes noires</h3><div class="muted small">Brawlers adverses contre qui tu perds le plus.</div><div class="rows">${en.map(([id, x]) => `<button class="row" data-action="brawler" data-id="${id}">${av(id, 'sm')}<span style="min-width:0"><div class="name">${esc(bname(id))}</div><div class="sub">${(c => c ? 'à contrer avec ' + esc(c) : '')(countersOf(id, { own: owned() }, 2).map(c => bname(c.id)).join(', '))}</div></span>${line(x, 'parties')}</button>`).join('') || '<div class="muted small">Rien qui ressorte.</div>'}</div></div>
    <div class="card"><h3>Maps difficiles</h3><div class="muted small">Sous ta moyenne (${pct(base)}).</div><div class="rows">${mp.map(([e, x]) => `<button class="row" data-action="map" data-id="${esc(e)}"><span class="av sm"><img src="${img.map(e)}" alt="" loading="lazy"></span><span style="min-width:0"><div class="name">${esc(x.map)}</div><div class="sub">${modeIcon(x.mode)}${esc(modeName(x.mode))}</div></span>${line(x, 'parties')}</button>`).join('') || '<div class="muted small">Rien qui ressorte.</div>'}</div></div></div>`;
}

/* ---------- on-demand refresh: starts the "comptes suivis" collection on GitHub Actions ---------- */
const REFRESH = { state: 'idle', t0: 0, msg: '' };
function ghRepo() {
  if (D.meta.repo) return D.meta.repo;
  const name = location.pathname.split('/')[1];
  return location.hostname.endsWith('.github.io') && name ? `${location.hostname.split('.')[0]}/${name}` : null;
}
function refreshCard() {
  const busy = REFRESH.state === 'running';
  const secs = busy ? Math.round((Date.now() - REFRESH.t0) / 1000) : 0;
  return `<div class="card refresh"><div class="section-head"><h3>Actualiser</h3><span class="small muted" id="dataAge">données ${esc(ago(D.meta.generated))}</span></div>
    <div class="small muted">Après une session, récupère tes dernières parties (l’API les donne une fois la partie finie, en ~1 min).${LS.get('ghToken', '') ? ' À l’ouverture, si les stats ont plus de 45 min, l’appli relance aussi la collecte complète.' : ''}</div>
    <button class="btn ${busy ? 'busy' : ''}" data-action="refresh" ${busy ? 'disabled' : ''}>${busy ? `${CUBE}<span id="refreshTxt">Collecte en cours… ${secs} s</span>` : 'Actualiser mon compte'}</button>
    ${REFRESH.msg ? `<div class="small ${REFRESH.state === 'error' ? 'bad-txt' : 'muted'}">${esc(REFRESH.msg)}</div>` : ''}
    ${LS.get('ghToken', '') ? '<button class="link small" data-action="token">Gérer le jeton GitHub</button>' : ''}</div>`;
}
function tokenSheet() {
  const has = !!LS.get('ghToken', '');
  return `<div class="sheet-head"><h2>Autoriser l’actualisation</h2><button class="x" data-close aria-label="Fermer">×</button></div>
    <div class="small">Le bouton lance la collecte de ton compte sur GitHub. Il faut pour ça un jeton GitHub limité à ce dépôt, à créer une seule fois :</div>
    <ol class="steps small">
      <li>Ouvre <a class="ext" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com › Nouveau jeton ↗</a></li>
      <li>Nom : <b>Brawl Coach</b>, expiration : 90 jours (tu en referas un ensuite ; un jeton volé expire vite)</li>
      <li>Repository access : <b>Only select repositories</b> › <b>${esc(ghRepo() || 'brawl-coach')}</b></li>
      <li>Permissions › Repository › <b>Actions : Read and write</b> (rien d’autre)</li>
      <li>Génère le jeton et colle-le ici</li></ol>
    <input class="search plain" id="ghToken" type="password" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Jeton GitHub">
    <button class="btn" data-action="token-save">Enregistrer et actualiser</button>
    ${has ? '<button class="btn ghost" data-action="token-del">Supprimer le jeton de cet appareil</button>' : ''}
    ${LS.get('pkey', '') ? '<button class="btn ghost" data-action="pkey-del">Oublier la phrase secrète sur cet appareil</button>' : ''}
    <div class="muted small">Le jeton reste uniquement sur cet appareil. Il ne permet que de lancer ou voir les collectes de ce dépôt.</div>`;
}
let refreshTimer = null;
/* full: the whole collection (top players + your account, ~4 min); otherwise your account only (~1 min).
   quiet: started automatically at launch, shown only as a line under the header and a toast at the end. */
async function startRefresh({ full = false, quiet = false } = {}) {
  const token = LS.get('ghToken', ''), repo = ghRepo();
  if (!token || !repo) { if (!quiet) openSheet(tokenSheet); return; }
  if (REFRESH.state === 'running') return;
  REFRESH.state = 'running'; REFRESH.t0 = Date.now(); REFRESH.msg = ''; REFRESH.quiet = quiet; render('none');
  const before = D.meta.generated;
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/collect.yml/dispatches`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      body: JSON.stringify({ ref: 'main', inputs: { compte: full ? 'false' : 'true' } })
    });
    if (r.status === 401 || r.status === 403 || r.status === 404) { REFRESH.state = 'error'; REFRESH.msg = 'GitHub refuse le jeton (expiré, ou sans la permission Actions).'; render('none'); if (!quiet) openSheet(tokenSheet); return; }
    if (!r.ok) throw new Error(r.status);
  } catch (e) { REFRESH.state = 'error'; REFRESH.msg = 'Impossible de joindre GitHub. Vérifie ta connexion.'; return render('none'); }
  clearInterval(refreshTimer);
  let n = 0;
  refreshTimer = setInterval(async () => {
    n++;
    const el = $('#refreshTxt'); if (el) el.textContent = `Collecte en cours… ${Math.round((Date.now() - REFRESH.t0) / 1000)} s`;
    if (n % 5) return;   /* tick every second, check the data every 5 s */
    try {
      const meta = await fetch('data/meta.json', { cache: 'no-store' }).then(r => r.json());
      if (meta.generated !== before) {
        clearInterval(refreshTimer); await reloadData(meta); REFRESH.state = 'idle'; REFRESH.msg = '';
        if (!quiet) M.haptic();
        toast(full ? 'Stats et compte à jour' : 'Compte à jour'); render(quiet && !sheetFn ? 'none' : 'soft'); return;
      }
    } catch (e) {}
    if (Date.now() - REFRESH.t0 > (full ? 12 : 7) * 60000) { clearInterval(refreshTimer); REFRESH.state = 'error'; REFRESH.msg = 'Toujours rien après 7 min : GitHub est peut-être lent, réessaie plus tard.'; render('none'); }
  }, 1000);
}
/* At launch: if a token is set and the data is over 45 min old, start a full collection in the background
   (GitHub's own schedule only runs a few times a day). At most one every 30 min per device. */
function autoRefresh() {
  const age = Date.now() - new Date(D.meta.generated).getTime();
  if (!LS.get('ghToken', '') || age < 45 * 60000 || Date.now() - LS.get('autoAt', 0) < 30 * 60000) return;
  LS.set('autoAt', Date.now());
  startRefresh({ full: true, quiet: true });
}
async function reloadData(meta) {
  const stats = await fetch('data/stats.json', { cache: 'no-store' }).then(r => r.json());
  D.meta = meta; D.stats = stats; D.players = {};
  for (const b of meta.brawlers) D.byId[b.id] = b;
  if (S.tag) await loadPlayer(S.tag);
}
function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.hidden = false; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
}

function fmtDate(t) { const d = new Date(t.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2}).*$/, '$1-$2-$3T$4:$5:$6Z')); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); }
function rotationRecos() {
  const own = owned();
  if (!own) return '';
  const maps = mapList().filter(m => !isShowdown(m.mode)).slice(0, 6);
  if (!maps.length) return '';
  let html = `<div class="card"><div class="section-head"><h3>Quoi jouer ${S.q === 'r' ? 'en Classé' : 'maintenant'}</h3><span class="small muted">parmi tes brawlers niveau 9+</span></div><div class="rows">`;
  for (const m of maps) {
    const picks = Object.keys(Q().be).filter(id => own.has(id)).map(id => ({ id, ...mapWr(id, m.id) })).filter(x => x.g >= MIN_MAP).sort((a, b) => b.s - a.s).slice(0, 3);
    html += `<button class="row" data-action="map" data-id="${esc(m.id)}"><span class="av sm"><img src="${img.map(m.id)}" alt="" loading="lazy"></span>
      <span style="min-width:0"><div class="name">${esc(m.map)}</div><div class="sub">${modeIcon(m.mode)}${esc(modeName(m.mode))}</div></span>
      <span class="picks">${picks.map(x => `<span class="pick">${av(x.id, 'sm')}<span class="wr ${wrCls(x.s)}">${Math.round(x.s * 100)}%</span></span>`).join('') || '<span class="small muted">—</span>'}</span></button>`;
  }
  return html + '</div></div>';
}

function unlockCard(wrong) {
  return `<div class="card unlock"><h2>Historique protégé</h2>
    <p class="sub">Il est chiffré : sans ta phrase secrète (le secret PLAYER_KEY du dépôt), personne ne peut le lire. Entre-la une fois sur cet appareil.</p>
    ${wrong ? '<div class="notice bad">Phrase incorrecte, ou elle a changé.</div>' : ''}
    <input class="search" id="pkeyInput" type="password" autocomplete="current-password" placeholder="Phrase secrète" aria-label="Phrase secrète" enterkeyhint="go">
    <button class="btn" data-action="pkey-save">Déverrouiller</button></div>`;
}
