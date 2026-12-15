'use strict';
/* Draft tab and its pickers. */
/* Ranked draft goes 1-2-2-1: what to aim for depends on how many enemy picks are already known */
function draftHint(d) {
  const n = d.enemies.length;
  if (!d.map) return 'Choisis la map : c’est elle qui compte le plus.';
  if (n === 0) return 'Pas encore de pick adverse : prends un brawler solide sur la map et peu contrable, ils choisiront après toi.';
  if (n < 3) return 'Contre leurs premiers picks, sans te rendre trop contrable par ceux qui restent.';
  return 'Leur équipe est connue : contre-la directement.';
}
function viewDraft() {
  const d = S.draft, ev = d.map ? eventOf(d.map) : null;
  const slot = (list, i, kind) => {
    const id = list[i];
    return `<button class="slot ${kind} ${id ? 'filled' : ''}" data-action="slot" data-kind="${kind}" data-i="${i}">${id ? av(id) + `<span>${esc(bname(id))}</span>` : `<span style="font-size:22px">+</span><span>${kind === 'ally' ? 'Allié' : 'Ennemi'}</span>`}</button>`;
  };
  const own = d.owned ? owned() : null;
  const ctx = { ...d, own };
  const res = draftScores().slice(0, 10);
  const ownAvail = !!D.players[S.tag]?.profile;
  const quick = mapList(S.q === 't' ? 'live' : 'all').filter(m => !isShowdown(m.mode)).slice(0, 14);
  const counterCard = d.enemies.length ? `<div class="card"><div class="section-head"><h3>Counters par adversaire</h3><span class="small muted">${own ? 'parmi tes brawlers' : 'tous les brawlers'}</span></div><div class="rows">
    ${d.enemies.map(e => { const c = countersOf(e, ctx); return `<div class="row ctr"><span class="ctr-vs">${av(e, 'sm')}<span class="small muted">contre<br><b>${esc(bname(e))}</b></span></span>
      <span class="picks">${c.map(x => `<button class="pick" data-action="brawler" data-id="${x.id}">${av(x.id, 'sm')}<span class="wr ${wrCls(x.s)}">${Math.round(x.s * 100)}%</span></button>`).join('') || '<span class="small muted">Pas assez de données</span>'}</span></div>`; }).join('')}</div></div>` : '';
  return `<div class="section-head"><h1>Draft</h1><button class="link" data-action="draft-reset">Tout effacer</button></div>
    <button class="btn ghost scanbtn" data-action="scan-open"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>Remplir depuis une capture d’écran</button>
    ${quick.length ? `<div class="qmaps hscroll" role="group" aria-label="Map rapide">${quick.map(m => `<button class="qmap" data-action="set-map" data-id="${esc(m.id)}" aria-pressed="${String(d.map) === String(m.id)}"><span class="qthumb"><img src="${img.map(m.id)}" alt="" loading="lazy" onerror="imgFallback(this)">${modeIcon(m.mode, 'mico badge')}</span><span class="qname">${esc(m.map)}</span></button>`).join('')}
      <button class="qmap more" data-action="pick-map"><span class="qthumb">…</span><span class="qname">Autre map</span></button></div>` : ''}
    <button class="card pickmap" data-action="pick-map" style="text-align:left;grid-template-columns:64px 1fr;align-items:center">
      <span class="av" style="width:64px;height:64px">${d.map ? `<img src="${img.map(d.map)}" alt="" onerror="imgFallback(this)">` : '?'}</span>
      <span><b>${ev ? esc(ev.map) : 'Choisir la map'}</b><div class="small muted">${ev ? modeIcon(ev.mode) + esc(modeName(ev.mode)) + ' · ' + num(mapGames(d.map)) + ' parties' : 'Les suggestions tiennent compte de la map'}</div></span></button>
    <div class="card"><h3>En face</h3><div class="slots">${slot(d.enemies, 0, 'enemy')}${slot(d.enemies, 1, 'enemy')}${slot(d.enemies, 2, 'enemy')}</div>
      <h3>Ton équipe</h3><div class="slots">${slot(d.allies, 0, 'ally')}${slot(d.allies, 1, 'ally')}<div class="slot filled me"><span style="font-size:22px">★</span><span>Toi</span></div></div>
      <div class="section-head"><span class="small muted">Bans : ${d.bans.length ? d.bans.map(b => esc(bname(b))).join(', ') : 'aucun'}</span><button class="link" data-action="slot" data-kind="ban" data-i="${d.bans.length}">+ Ban</button></div>
      ${ownAvail ? `<label class="toggle small"><input type="checkbox" id="ownedOnly" ${d.owned ? 'checked' : ''}> Seulement mes brawlers niveau 9+</label>` : ''}
    </div>
    <div class="notice hint">${esc(draftHint(d))}</div>
    <div class="card"><div class="section-head"><h3>Meilleurs picks</h3><span class="small muted">win rate estimé</span></div><div class="rows">
    ${res.map((x, i) => `<button class="row" data-action="brawler" data-id="${x.id}"><span style="display:flex;gap:10px;align-items:center"><span class="muted small" style="width:18px">${i + 1}</span>${av(x.id, 'sm')}</span>
      <span style="min-width:0"><div class="name">${esc(bname(x.id))}</div><div class="reason">${reasons(x.parts)}</div></span>
      <span class="right"><span class="score wr ${wrCls(x.est)}">${Math.round(x.est * 100)}%</span></span></button>`).join('') || '<div class="muted small">Aucun brawler disponible.</div>'}
    </div></div>
    ${counterCard}`;
}
/* Brawler picker: the map's most played brawlers and your recent picks first, then everyone; type to filter, Enter picks */
function pickerSheet(kind, i) {
  const title = kind === 'ally' ? 'Choisir un allié' : kind === 'enemy' ? 'Choisir un ennemi' : 'Bannir un brawler';
  const cur = kind === 'ally' ? S.draft.allies[i] : kind === 'enemy' ? S.draft.enemies[i] : null;
  const taken = new Set([...S.draft.allies, ...S.draft.enemies, ...S.draft.bans].map(String));
  const list = [...D.meta.brawlers].sort((a, b) => a.name.localeCompare(b.name));
  const cell = id => `<button class="gcell" data-action="pick" data-kind="${kind}" data-i="${i}" data-id="${id}" data-name="${esc(bname(id).toLowerCase())}" ${taken.has(String(id)) ? 'data-taken' : ''}>${av(id)}<span class="nm">${esc(bname(id))}</span></button>`;
  const popular = S.draft.map ? likelyEnemies(S.draft.map, taken, 12).map(x => x.id) : [];
  const recent = LS.get('recent', []).filter(id => D.byId[id] && !taken.has(String(id))).slice(0, 8);
  const section = (label, ids) => ids.length ? `<div class="quick"><div class="small muted">${label}</div><div class="grid">${ids.map(cell).join('')}</div></div>` : '';
  return `<div class="sheet-head"><h2>${title}</h2><button class="x" data-close aria-label="Fermer">×</button></div>
    <input class="search" id="pickSearch" placeholder="Rechercher (Entrée pour choisir)" aria-label="Rechercher un brawler" enterkeyhint="done" autocomplete="off" autocorrect="off" spellcheck="false">
    ${cur ? `<button class="btn ghost" data-action="pick" data-kind="${kind}" data-i="${i}" data-id="">Retirer ${esc(bname(cur))}</button>` : ''}
    <div id="pickWrap">${section('Les plus joués sur cette map', popular)}${section('Récents', recent)}
    <div class="small muted quick">Tous les brawlers</div><div class="grid" id="pickGrid">${list.map(b => cell(b.id)).join('')}</div></div>`;
}
function mapPickerSheet() {
  const every = Object.entries(Q().ev).sort((a, b) => b[1] - a[1]).map(([id, g]) => ({ id, g, ...eventOf(id) })).filter(x => x.map);
  const modes = [...new Set(every.map(x => x.mode))];
  const all = every.filter(x => !S.mpMode || x.mode === S.mpMode);
  const rot = new Set(D.meta.rotation.map(r => String(r.id)));
  return `<div class="sheet-head"><h2>Choisir la map</h2><button class="x" data-close aria-label="Fermer">×</button></div>
    <input class="search" id="mapSearch" placeholder="Rechercher une map" aria-label="Rechercher une map">
    ${modeChips('mpmode', S.mpMode, modes)}
    <div class="rows" id="mapRows">${all.map(x => `<button class="row" data-action="set-map" data-id="${x.id}" data-name="${esc((x.map + ' ' + modeName(x.mode)).toLowerCase())}"><span class="av sm"><img src="${img.map(x.id)}" alt="" loading="lazy" onerror="imgFallback(this)"></span><span style="min-width:0"><div class="name">${esc(x.map)}${rot.has(x.id) ? ' <span class="mode-pill">en rotation</span>' : ''}</div><div class="sub">${modeIcon(x.mode)}${esc(modeName(x.mode))}</div></span><span class="right small muted">${num(x.g)}</span></button>`).join('')}</div>`;
}
