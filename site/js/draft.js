'use strict';
/* Draft tab and its pickers. */
/* Ranked draft goes 1-2-2-1: what to aim for depends on how many enemy picks are already known */
const draftOrder = d => ['Tu choisis en 1er', 'Tu choisis 2e ou 3e', 'Tu choisis 4e ou 5e', 'Tu choisis en dernier'][Math.min(d.enemies.length, 3)];
function draftHint(d) {
  const n = d.enemies.length;
  if (!d.map) return 'Choisis la map : c’est elle qui compte le plus.';
  if (n === 0) return `Prends un brawler solide sur la map et peu contrable, ils choisiront après toi.`;
  if (n < 3) return `Contre leurs premiers picks, sans te rendre trop contrable par ceux qui restent.`;
  return 'Leur équipe est connue : contre-la directement.';
}
function viewDraft() {
  const d = S.draft, ev = d.map ? eventOf(d.map) : null;
  const slot = (list, i, kind) => {
    const id = list[i];
    const label = id ? bname(id) : kind === 'ally' ? 'Allié' : 'Ennemi';
    return `<button class="slot mini ${kind} ${id ? 'filled' : ''}" data-action="slot" data-kind="${kind}" data-i="${id ? i : list.length}" aria-label="${esc(label)}">${id ? av(id) : '<span class="plus">+</span>'}<span class="nm">${esc(label)}</span></button>`;
  };
  const own = d.owned ? owned() : null;
  const ctx = { ...d, own };
  const played = playedCounts();
  const { tied, rest } = tiedTop(draftScores(), played);
  const ownAvail = !!D.players[S.tag]?.profile;
  const quick = mapList(S.q === 't' ? 'live' : 'all').filter(m => !isShowdown(m.mode)).slice(0, 14);
  const pct = x => `<span class="right"><span class="score wr ${wrCls(x.est)}">${Math.round(x.est * 100)}%</span><span class="se">±${Math.max(1, Math.round(x.se * 100))}</span></span>`;
  const pickRow = (x, rank) => `<button class="row" data-action="brawler" data-id="${x.id}"><span style="display:flex;gap:10px;align-items:center"><span class="muted small" style="width:18px">${rank}</span>${av(x.id, 'sm')}</span>
      <span style="min-width:0"><div class="name">${esc(bname(x.id))}${played[x.id] ? ` <span class="mode-pill">joué ${played[x.id]}×</span>` : ''}</div><div class="reason">${reasons(x.parts)}</div></span>${pct(x)}</button>`;
  const shownTied = tied.slice(0, 5), more = tied.length - shownTied.length;
  const bans = banScores(ctx);
  /* bans come first in the game: shown above the picks until someone has picked */
  const banPhase = d.map && !d.enemies.length && !d.allies.length;
  const banBlock = d.map ? `<div class="card bans-card"><div class="bans"><span class="small muted">Bans</span>${d.bans.map(b => `<button class="chip ban on" data-action="ban-del" data-id="${b}" aria-label="Retirer le ban de ${esc(bname(b))}">${av(b, 'xs')}${esc(bname(b))} ×</button>`).join('')}
        ${d.bans.length < 6 ? `<button class="chip" data-action="slot" data-kind="ban" data-i="${d.bans.length}">+ Ban</button>` : ''}</div>
      ${bans.length && d.bans.length < 6 ? `<div class="bans sugg"><span class="small muted">Conseillés</span>${bans.map(b => `<button class="chip" data-action="ban-add" data-id="${b.id}" title="Dans ${Math.round(b.share * 100)} % des parties sur la map">${av(b.id, 'xs')}${esc(bname(b.id))}<span class="muted"> ${Math.round(b.share * 100)}%</span></button>`).join('')}</div>` : ''}</div>` : '';
  const counterCard = d.enemies.length ? `<div class="card"><div class="section-head"><h3>Counters par adversaire</h3><span class="small muted">${own ? 'parmi tes brawlers' : 'tous les brawlers'}</span></div><div class="rows">
    ${d.enemies.map(e => { const c = countersOf(e, ctx); return `<div class="row ctr"><span class="ctr-vs">${av(e, 'sm')}<span class="small muted">contre<br><b>${esc(bname(e))}</b></span></span>
      <span class="picks">${c.map(x => `<button class="pick" data-action="brawler" data-id="${x.id}">${av(x.id, 'sm')}<span class="wr ${wrCls(x.s)}">${Math.round(x.s * 100)}%</span></button>`).join('') || '<span class="small muted">Pas assez de données</span>'}</span></div>`; }).join('')}</div></div>` : '';
  const mapBlock = d.map
    ? `<button class="card pickmap mapline" data-action="pick-map"><span class="av"><img src="${img.map(d.map)}" alt="" onerror="imgFallback(this)"></span>
        <span style="min-width:0"><b>${esc(ev.map || 'Map')}</b><div class="small muted">${modeIcon(ev.mode)}${esc(modeName(ev.mode))} · ${num(mapGames(d.map))} parties</div></span><span class="link">Changer</span></button>`
    : `${quick.length ? `<div class="qmaps hscroll" role="group" aria-label="Map rapide">${quick.map(m => `<button class="qmap" data-action="set-map" data-id="${esc(m.id)}"><span class="qthumb"><img src="${img.map(m.id)}" alt="" loading="lazy" onerror="imgFallback(this)">${modeIcon(m.mode, 'mico badge')}</span><span class="qname">${esc(m.map)}</span></button>`).join('')}
      <button class="qmap more" data-action="pick-map"><span class="qthumb">…</span><span class="qname">Autre map</span></button></div>` : ''}
      <div class="notice hint">Choisis la map : c’est elle qui compte le plus.</div>`;
  return `<div class="section-head"><h1>Draft</h1><span class="head-actions">
      <button class="iconbtn" data-action="scan-open" aria-label="Remplir depuis une capture d’écran"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
      <button class="link" data-action="draft-reset">Tout effacer</button></span></div>
    ${mapBlock}
    <div class="card lineup-card"><div class="lineup">
      <div class="side"><span class="lbl">En face</span><div class="slots3">${slot(d.enemies, 0, 'enemy')}${slot(d.enemies, 1, 'enemy')}${slot(d.enemies, 2, 'enemy')}</div></div>
      <span class="vs">VS</span>
      <div class="side"><span class="lbl">Ton équipe</span><div class="slots3">${slot(d.allies, 0, 'ally')}${slot(d.allies, 1, 'ally')}<div class="slot mini filled me"><span class="plus">★</span><span class="nm">Toi</span></div></div></div></div>
    </div>
    ${banPhase ? banBlock : ''}
    ${d.map ? `<div class="card picks-card"><div class="section-head"><h3>Meilleurs picks</h3>${ownAvail ? `<button class="chip mine" data-action="owned-toggle" aria-pressed="${!!d.owned}">Mes brawlers 9+</button>` : ''}</div>
      <div class="small muted situ">${esc(draftOrder(d))}${tied.length > 1 ? ` · <b>${tied.length} choix à égalité</b> (écart dans la marge d’erreur) : prends celui que tu maîtrises` : ''}</div>
      <div class="rows">${shownTied.map((x, i) => pickRow(x, i + 1)).join('') || '<div class="muted small">Aucun brawler disponible.</div>'}
      ${more > 0 ? `<div class="small muted">+ ${more} autre${more > 1 ? 's' : ''} à égalité</div>` : ''}
      ${rest.slice(0, Math.max(0, 8 - shownTied.length)).map((x, i) => pickRow(x, tied.length + i + 1)).join('')}</div></div>` : ''}
    ${d.map ? `<div class="notice hint">${esc(draftHint(d))}</div>` : ''}
    ${banPhase ? '' : banBlock}
    ${counterCard}`;
}
/* Brawler picker: the map's most played brawlers and your recent picks first, then everyone; type to filter, Enter picks */
function pickerSheet(kind, i) {
  const max = kind === 'ally' ? 2 : kind === 'enemy' ? 3 : 6, list = kind === 'ally' ? S.draft.allies : kind === 'enemy' ? S.draft.enemies : S.draft.bans;
  const title = (kind === 'ally' ? 'Allié' : kind === 'enemy' ? 'Ennemi' : 'Ban') + ` ${Math.min(i + 1, max)}/${max}`;
  const chosen = list.length ? `<div class="chosen">${list.map(id => `<span class="chip on">${av(id, 'xs')}${esc(bname(id))}</span>`).join('')}<button class="btn ghost done" data-close>Terminé</button></div>` : '';
  const cur = kind === 'ally' ? S.draft.allies[i] : kind === 'enemy' ? S.draft.enemies[i] : null;
  const taken = new Set([...S.draft.allies, ...S.draft.enemies, ...S.draft.bans].map(String));
  const all = [...D.meta.brawlers].sort((a, b) => a.name.localeCompare(b.name));
  const cell = id => `<button class="gcell" data-action="pick" data-kind="${kind}" data-i="${i}" data-id="${id}" data-name="${esc(bname(id).toLowerCase())}" ${taken.has(String(id)) ? 'data-taken' : ''}>${av(id)}<span class="nm">${esc(bname(id))}</span></button>`;
  const popular = S.draft.map ? likelyEnemies(S.draft.map, taken, 12).map(x => x.id) : [];
  const recent = LS.get('recent', []).filter(id => D.byId[id] && !taken.has(String(id))).slice(0, 8);
  const section = (label, ids) => ids.length ? `<div class="quick"><div class="small muted">${label}</div><div class="grid">${ids.map(cell).join('')}</div></div>` : '';
  return `<div class="sheet-head"><h2>${title}</h2><button class="x" data-close aria-label="Fermer">×</button></div>
    <input class="search" id="pickSearch" placeholder="Rechercher (Entrée pour choisir)" aria-label="Rechercher un brawler" enterkeyhint="done" autocomplete="off" autocorrect="off" spellcheck="false">
    ${chosen}
    ${cur ? `<button class="btn ghost" data-action="pick" data-kind="${kind}" data-i="${i}" data-id="">Retirer ${esc(bname(cur))}</button>` : ''}
    <div id="pickWrap">${section('Les plus joués sur cette map', popular)}${section('Récents', recent)}
    <div class="small muted quick">Tous les brawlers</div><div class="grid" id="pickGrid">${all.map(b => cell(b.id)).join('')}</div></div>`;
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
