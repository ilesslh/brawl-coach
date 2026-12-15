'use strict';
/* Maps and Brawlers tabs, brawler and map sheets, recommended equipment. */
/* ---------- views ---------- */
function viewMaps() {
  const live = S.q === 't' && S.mapScope === 'live';
  const all = mapList();
  const modes = [...new Set(all.map(m => m.mode))];
  if (S.mode && !modes.includes(S.mode)) S.mode = '';
  const q = S.mapSearch.toLowerCase().trim();
  const maps = all.filter(m => (!S.mode || m.mode === S.mode) && (!q || m.map.toLowerCase().includes(q)));
  let html = `<div class="section-head"><h1>Maps</h1><span class="muted small">${live ? 'en rotation maintenant' : S.q === 'r' ? 'pool du Classé' : 'toutes les maps jouées'} · ${maps.length} maps</span></div>
    ${S.q === 't' ? `<div class="seg wide" role="group" aria-label="Maps affichées"><button data-action="scope" data-k="live" aria-pressed="${live}">En rotation</button><button data-action="scope" data-k="all" aria-pressed="${!live}">Toutes les maps</button></div>` : ''}
    <input class="search" id="mapFilter" placeholder="Rechercher une map" value="${esc(S.mapSearch)}" aria-label="Rechercher une map">
    ${modeChips('mode', S.mode, modes)}`;
  if (!maps.length) return html + `<div class="card empty">${all.length ? 'Aucune map ne correspond.' : 'Pas encore assez de parties pour cette file. Reviens après la prochaine collecte.'}</div>`;
  const groups = {};
  for (const m of maps) (groups[m.mode] ||= []).push(m);
  for (const [mode, list] of Object.entries(groups)) {
    html += `<section class="mode-group"><div class="mode-head">${modeIcon(mode, 'mico lg')}<h2>${esc(modeName(mode))}</h2><span class="muted small">${list.length} map${list.length > 1 ? 's' : ''}</span></div><div class="maps">`;
    for (const m of list) html += mapCard(m);
    html += '</div></section>';
  }
  return html;
}
function mapCard(m) {
  const top = topOnMap(m.id, 5), g = mapGames(m.id);
  return `<button class="mapcard" data-action="map" data-id="${esc(m.id)}">
    <span class="thumb"><img src="${img.map(m.id)}" alt="" loading="lazy" onerror="imgFallback(this)">${modeIcon(m.mode, 'mico badge')}</span>
    <span class="info">
      <span class="name">${esc(m.map || 'Map ' + m.id)}</span>
      <span class="muted small">${num(g)} parties${m.end ? ' · finit ' + esc(endIn(m.end)) : ''}</span>
      <span class="picks">${top.length ? top.map(x => `<span class="pick">${av(x.id, 'sm')}<span class="wr ${wrCls(x.s)}">${Math.round(x.s * 100)}%</span></span>`).join('') : '<span class="muted small">Pas assez de données</span>'}</span>
    </span></button>`;
}
function endIn(s) {
  const t = new Date(s.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2}).*$/, '$1-$2-$3T$4:$5:$6Z'));
  const h = Math.round((t - Date.now()) / 3600000);
  return h <= 0 ? 'bientôt' : h < 24 ? `dans ${h} h` : `dans ${Math.round(h / 24)} j`;
}

function mapSheet(e) {
  const ev = eventOf(e), g = mapGames(e);
  const per = isShowdown(ev.mode) ? 1 : 6;
  const sorts = { win: (a, b) => b.s - a.s, pick: (a, b) => b.g - a.g, raw: (a, b) => b.w / b.g - a.w / a.g };
  const rows = Object.keys(Q().be).map(id => ({ id, ...mapWr(id, e) })).filter(x => x.g >= 3).sort(sorts[S.mapSort] || sorts.win);
  const own = owned(), TM = tiers(ev.mode);
  let html = `<div class="sheet-head"><div class="hero">${modeIcon(ev.mode, 'mico xl')}<div><h2>${esc(ev.map || e)}</h2>${modePill(ev.mode)} <span class="muted small">${num(g)} parties · ${S.q === 'r' ? 'Classé' : 'Trophées'}</span></div></div><button class="x" data-close aria-label="Fermer">×</button></div>
    <img src="${img.map(e)}" alt="" style="border-radius:14px;max-height:220px;object-fit:cover;width:100%" onerror="imgFallback(this)">
    <button class="btn" data-action="draft-map" data-id="${esc(e)}">Préparer un draft sur cette map</button>
    <div class="chips">${[['win', 'Win rate'], ['pick', 'Plus joués'], ['raw', 'Win rate brut']].map(([k, l]) => `<button class="chip" data-action="msort" data-id="${esc(e)}" data-k="${k}" aria-pressed="${(S.mapSort || 'win') === k}">${l}</button>`).join('')}</div>
    <div class="muted small">Win rate lissé : les brawlers peu joués sont ramenés vers leur moyenne. Grisé = moins de ${MIN_MAP * 3} parties.</div><div class="rows">`;
  rows.forEach((x, i) => {
    html += `<button class="row" data-action="brawler" data-id="${x.id}" style="${x.g < MIN_MAP * 3 ? 'opacity:.55' : ''}">
      <span style="display:flex;gap:10px;align-items:center"><span class="muted small" style="width:20px">${i + 1}</span>${av(x.id, 'sm')}</span>
      <span style="min-width:0"><div class="name">${tierBadge(TM[x.id])}${esc(D.byId[x.id]?.name)}${own?.has(x.id) ? ' <span class="mode-pill">à toi</span>' : ''}</div><div class="sub">${num(x.g)} parties · brut ${pct(x.w / x.g)}${per > 1 && g ? ' · pick ' + pct(x.g / (g * per)) : ''}</div></span>
      <span class="right"><span class="wr ${wrCls(x.s)}">${pct(x.s)}</span></span></button>`;
  });
  return html + '</div>';
}

const tierBadge = t => t ? `<span class="tier ${t} inline">${t}</span>` : '';
const TIER_ORDER = ['S', 'A', 'B', 'C', 'D'];
const TIER_HINT = { S: 'les plus forts', A: 'très bons', B: 'solides', C: 'en dessous', D: 'à éviter' };
function viewBrawlers() {
  const modes = playedModes();
  if (S.bmode && !modes.includes(S.bmode)) S.bmode = '';
  const mode = S.bmode, T = tiers(mode);
  let total = 0;
  const list = D.meta.brawlers.map(b => {
    const [g, w] = bStat(String(b.id), mode); total += g;
    return { ...b, sid: String(b.id), g, w, o: g ? w / g : 0, s: smooth(g, w, 0.5, 60) };
  }).filter(b => !S.search || b.name.toLowerCase().includes(S.search.toLowerCase()));
  let html = `<div class="section-head"><h1>Brawlers</h1><span class="muted small">${mode ? esc(modeName(mode)) + ' · ' : ''}${S.q === 'r' ? 'Classé' : 'Trophées'} · ${D.meta.window_days} derniers jours</span></div>
    ${modeChips('bmode', mode, modes)}
    <div class="section-head"><div class="seg" role="group" aria-label="Affichage"><button data-action="bview" data-k="tiers" aria-pressed="${S.bview === 'tiers'}">Tier list</button><button data-action="bview" data-k="table" aria-pressed="${S.bview === 'table'}">Tableau</button></div></div>
    <input class="search" id="search" placeholder="Rechercher un brawler" value="${esc(S.search)}" aria-label="Rechercher un brawler">`;
  return html + (S.bview === 'table' ? brawlerTable(list, T, total) : tierRows(list, T, mode));
}
function tierRows(list, T, mode) {
  let html = '';
  for (const t of TIER_ORDER) {
    const row = list.filter(b => T[b.sid] === t).sort((a, b) => b.s - a.s);
    if (!row.length) continue;
    html += `<div class="tierrow"><div class="tierlabel ${t}"><b>${t}</b><small>${TIER_HINT[t]}</small></div><div class="tiercells">${row.map(b => `<button class="tcell" data-action="brawler" data-id="${b.sid}" title="${esc(b.name)}">${av(b.sid)}<span class="wr ${wrCls(b.s)}">${Math.round(b.s * 100)}%</span></button>`).join('')}</div></div>`;
  }
  const rest = list.filter(b => !T[b.sid]);
  if (rest.length) html += `<details class="card"><summary class="small muted">${rest.length} brawlers avec moins de ${minTier(mode)} parties${mode ? ' dans ce mode' : ''}</summary><div class="grid">${rest.map(b => `<button class="gcell" data-action="brawler" data-id="${b.sid}">${av(b.sid)}<span class="nm">${esc(b.name)}</span><span class="muted small">${num(b.g)} p.</span></button>`).join('')}</div></details>`;
  return html || '<div class="card empty">Pas encore assez de parties.</div>';
}
function brawlerTable(list, T, total) {
  const keyed = { win: b => b.g >= 30 ? b.s : -1, pick: b => b.g, raw: b => b.g >= 30 ? b.o : -1, az: null };
  const k = keyed[S.sort] !== undefined ? S.sort : 'win';
  list.sort(k === 'az' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => keyed[k](b) - keyed[k](a));
  const th = (key, label) => `<button class="th" data-action="sort" data-k="${key}" aria-pressed="${k === key}">${label}${k === key ? ' ▾' : ''}</button>`;
  return `<div class="card table"><div class="trow head">${th('az', 'Brawler')}${th('win', 'Win rate')}${th('pick', 'Picks')}</div>
    ${list.map((b, i) => `<button class="trow" data-action="brawler" data-id="${b.sid}"><span class="tb"><span class="muted small rank">${i + 1}</span>${av(b.sid, 'sm')}<span class="name">${esc(b.name)}</span>${tierBadge(T[b.sid])}</span>
      <span class="wr ${b.g >= 30 ? wrCls(b.s) : 'mid'}">${b.g >= 30 ? pct(b.s) : '—'}</span>
      <span class="pk"><span class="bar"><i style="width:${total ? Math.min(100, b.g / total * 100 * 12) : 0}%"></i></span><span class="small muted">${total ? pct(b.g / total) : '—'}</span></span></button>`).join('')}</div>
    <div class="muted small">Picks : part de toutes les apparitions de brawlers sur la période. Win rate lissé vers 50 % pour les petits échantillons.</div>`;
}

function brawlerSheet(id, fam = S.fam || 'general') {
  const b = D.byId[id], v = Q().b[id] || [0, 0, 0], o = overall(id);
  const T = tiers()[id];
  const modes = Object.entries(Q().bm[id] || {}).filter(([, x]) => x[0] >= 10).map(([m, x]) => ({ m, g: x[0], s: smooth(x[0], x[1], o, 15) })).sort((a, b) => b.s - a.s);
  const maps = Object.keys(Q().be[id] || {}).map(e => ({ e, ...mapWr(id, e) })).filter(x => x.g >= MIN_MAP).sort((a, b) => b.s - a.s);
  const mus = Object.keys(Q().mu[id] || {}).map(e => ({ e, ...muWr(id, e) })).filter(x => x.g >= MIN_MU);
  const counters = mus.filter(x => x.s < o - 0.01).sort((a, b) => a.s - b.s).slice(0, 6);
  const beats = mus.filter(x => x.s > o + 0.01).sort((a, b) => b.s - a.s).slice(0, 6);
  const mates = Object.keys(Q().sy[id] || {}).map(e => ({ e, ...syWr(id, e) })).filter(x => x.g >= MIN_MU).sort((a, b) => b.s - a.s).slice(0, 6);
  const mine = D.players[S.tag]?.profile?.brawlers.find(x => String(x.id) === id);
  const muRow = (x, label) => `<button class="row" data-action="brawler" data-id="${x.e}">${av(x.e, 'sm')}<span style="min-width:0"><div class="name">${esc(D.byId[x.e]?.name)}</div><div class="sub">${num(x.g)} parties ${label}</div></span><span class="right"><span class="wr ${wrCls(x.s)}">${pct(x.s)}</span><span class="small muted">${signed(x.s - o)}</span></span></button>`;
  return `<div class="sheet-head"><div class="hero">${av(id, 'lg')}<div><h1>${esc(b?.name)}</h1>
      <div class="small muted">${T ? `Tier ${T} · ` : ''}${S.q === 'r' ? 'Classé' : 'Trophées'}${mine ? ` · ton niveau ${mine.power}` : ''}</div></div></div><button class="x" data-close aria-label="Fermer">×</button></div>
    <div class="kpis"><div class="kpi"><small>Win rate</small><b class="wr ${wrCls(o)}">${v[0] ? pct(o) : '—'}</b></div><div class="kpi"><small>Parties</small><b>${num(v[0])}</b></div><div class="kpi"><small>Star player</small><b>${v[1] ? pct(v[2] / v[1]) : '—'}</b><small>des victoires</small></div></div>
    ${v[0] < MIN_TIER ? '<div class="notice">Peu de parties pour ce brawler dans cette file : les chiffres sont encore indicatifs.</div>' : ''}
    <div class="card"><h3>Meilleurs modes</h3>${modes.length ? `<div class="modegrid">${modes.map(x => `<div class="modecell">${modeIcon(x.m, 'mico lg')}<span class="small">${esc(modeName(x.m))}</span><b class="wr ${wrCls(x.s)}">${pct(x.s)}</b><span class="small muted">${num(x.g)} parties</span></div>`).join('')}</div>` : '<div class="muted small">Pas assez de données.</div>'}</div>
    <div class="card"><h3>Meilleures maps</h3><div class="rows">${maps.slice(0, 6).map(x => `<button class="row" data-action="map" data-id="${x.e}"><span class="av sm"><img src="${img.map(x.e)}" alt="" loading="lazy" onerror="imgFallback(this)"></span><span style="min-width:0"><div class="name">${esc(eventOf(x.e).map || x.e)}</div><div class="sub">${modeIcon(eventOf(x.e).mode)}${esc(modeName(eventOf(x.e).mode))} · ${num(x.g)} parties</div></span><span class="right"><span class="wr ${wrCls(x.s)}">${pct(x.s)}</span></span></button>`).join('') || '<div class="muted small">Pas assez de données.</div>'}</div></div>
    <div class="two">
      <div class="card"><h3>Ses counters</h3><div class="muted small">Contre eux, ${esc(b?.name)} gagne le moins.</div><div class="rows">${counters.map(x => muRow(x, 'face à lui')).join('') || '<div class="muted small">Pas assez de données.</div>'}</div></div>
      <div class="card"><h3>Il les contre</h3><div class="muted small">Ses matchups les plus favorables.</div><div class="rows">${beats.map(x => muRow(x, 'face à lui')).join('') || '<div class="muted small">Pas assez de données.</div>'}</div></div>
    </div>
    <div class="card"><h3>Meilleurs coéquipiers</h3><div class="rows">${mates.map(x => muRow(x, 'ensemble')).join('') || '<div class="muted small">Pas assez de données.</div>'}</div></div>
    ${stuffCard(id, fam)}`;
}

/* ---------- recommended equipment ---------- */
const FAMILIES = {
  general: { label: 'Général', modes: [] },
  control: { label: 'Contrôle', modes: ['gemGrab', 'hotZone'], why: 'il faut tenir la zone longtemps' },
  ball: { label: 'Ball', modes: ['brawlBall', 'basketBrawl', 'brawlHockey', 'volleyBrawl', 'airHockey'], why: 'la vitesse et la survie font marquer' },
  heist: { label: 'Braquage', modes: ['heist', 'siege', 'payload'], why: 'chaque point de dégâts sur le coffre compte' },
  elim: { label: 'Élimination', modes: ['bounty', 'knockout', 'knockout5V5', 'wipeout', 'deathmatch', 'duels'], why: 'on gagne en éliminant sans mourir' },
  showdown: { label: 'Survivant', modes: ['soloShowdown', 'duoShowdown', 'trioShowdown'], why: 'il faut durer et voir venir' }
};
const familyOf = mode => Object.keys(FAMILIES).find(k => FAMILIES[k].modes.includes(mode)) || 'general';
/* How much each gear matters per situation; brawler-specific gears keep weight 1 */
const GEAR_W = {
  general: { DAMAGE: 1, SHIELD: 1, 'GADGET COOLDOWN': .8, HEALTH: .8, SPEED: .8, VISION: .7 },
  control: { SHIELD: 1.25, DAMAGE: 1, 'GADGET COOLDOWN': 1, HEALTH: .9, SPEED: .6, VISION: .7 },
  ball: { SPEED: 1.3, SHIELD: 1.15, DAMAGE: .9, HEALTH: .8, 'GADGET COOLDOWN': .7, VISION: .5 },
  heist: { DAMAGE: 1.3, SPEED: 1.1, SHIELD: .85, HEALTH: .7, 'GADGET COOLDOWN': .7, VISION: .4 },
  elim: { DAMAGE: 1.15, VISION: 1.1, SHIELD: 1, HEALTH: .8, 'GADGET COOLDOWN': .8, SPEED: .6 },
  showdown: { HEALTH: 1.25, SHIELD: 1.1, VISION: 1.05, DAMAGE: .9, SPEED: .9, 'GADGET COOLDOWN': .7 }
};
const GEAR_FR = { DAMAGE: 'Dégâts', SHIELD: 'Bouclier', SPEED: 'Vitesse', VISION: 'Vision', HEALTH: 'Santé', 'GADGET COOLDOWN': 'Recharge gadget', 'SUPER CHARGE': 'Charge du super', 'RELOAD SPEED': 'Rechargement', 'PET POWER': 'Puissance du familier' };
const GEAR_WHY = { DAMAGE: '+dégâts quand tu es sous 50 % de vie', SHIELD: 'bouclier qui se recharge hors combat', SPEED: 'plus rapide dans les buissons', VISION: 'révèle les ennemis touchés dans les buissons', HEALTH: 'soin plus rapide hors combat', 'GADGET COOLDOWN': 'gadget plus souvent disponible' };
const gearName = g => GEAR_FR[g] || g.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
function stuffCard(id, fam) {
  const b = D.byId[id], e = D.equip?.[id], mine = D.players[S.tag]?.profile?.brawlers.find(x => String(x.id) === id);
  const noff = `<a class="ext" href="https://www.noff.gg/brawl-stars/brawler/${slug(b?.name || '')}" target="_blank" rel="noopener">Comparer avec les builds de Noff.gg ↗</a>`;
  const tabs = `<div class="chips">${Object.entries(FAMILIES).map(([k, f]) => `<button class="chip" data-action="fam" data-id="${id}" data-k="${k}" aria-pressed="${k === fam}">${f.label}</button>`).join('')}</div>`;
  const has = (kind, pid) => !mine ? null : (kind === 'sp' ? mine.starPowers : mine.gadgets).includes(Number(pid));
  /* Every gadget / star power of the brawler as an icon tile, the most chosen one flagged */
  const tiles = (kind, data, list) => {
    if (!list?.length) return '<div class="muted small">Aucun.</div>';
    const share = Object.fromEntries((data?.pick || []).map(([id, r]) => [String(id), r]));
    const best = data?.n ? String(data.pick[0][0]) : null;
    return `<div class="items">${list.map(x => {
      const id = String(x.id), r = share[id], h = has(kind, id);
      return `<div class="item ${id === best ? 'best' : ''}">${icon(kind === 'sp' ? img.sp(id) : img.gadget(id), 'iico')}
        <span class="iname">${esc(x.name)}</span>
        ${id === best ? '<span class="tag">conseillé</span>' : ''}
        <span class="small muted">${r != null ? pct(r) + ' des joueurs' : 'pas assez de données'}</span>
        ${h === false ? '<span class="small" style="color:var(--warn)">pas débloqué</span>' : h ? '<span class="small" style="color:var(--good)">tu l’as</span>' : ''}</div>`;
    }).join('')}</div>`;
  };
  const W = GEAR_W[fam];
  const gears = (e?.gears || []).map(([g, r]) => ({ g, r, s: r * (W[g] ?? 1) })).sort((a, b) => b.s - a.s).slice(0, 4);
  const famWhy = FAMILIES[fam].why;
  const thin = !e || (!e.sp.n && !e.gadget.n && !e.gears.length);
  return `<div class="card"><div class="section-head"><h3>Stuff recommandé</h3><span class="small muted">${thin ? 'données en cours de collecte' : num(e.owners) + ' profils analysés'}</span></div>${tabs}
    <div><div class="small muted">Gadgets</div>${tiles('gadget', e?.gadget, b?.gadgets)}</div>
    <div><div class="small muted">Star powers</div>${tiles('sp', e?.sp, b?.starPowers)}</div>
    <div><div class="small muted">Gears ${fam === 'general' ? '' : '· ' + esc(FAMILIES[fam].label.toLowerCase()) + ' : ' + esc(famWhy)}</div>
      ${gears.length ? `<div class="items">${gears.map((x, i) => `<div class="item ${i < 2 ? 'best' : ''}">${icon(img.gear(x.g), 'iico')}<span class="iname">${esc(gearName(x.g))}</span>
        <span class="tag ${i < 2 ? '' : 'alt'}">${i < 2 ? 'slot ' + (i + 1) : 'option'}</span><span class="small muted">${esc(GEAR_WHY[x.g] || 'gear propre à ce brawler')}</span><span class="small muted">${pct(x.r)} des niv. 8+</span></div>`).join('')}</div>` : '<div class="muted small">Pas assez de données.</div>'}</div>
    <div class="muted small">Gadget et star power : ce que les joueurs débloquent en premier quand ils n’en ont qu’un. Gears : ceux qu’ils achètent, pondérés selon la situation. Le jeu ne donne pas l’équipement utilisé en partie.</div>
    ${noff}</div>`;
}
