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
    <span class="thumb"><img src="${img.map(m.id)}" alt="" loading="lazy">${modeIcon(m.mode, 'mico badge')}</span>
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
    <img src="${img.map(e)}" alt="" style="border-radius:14px;max-height:220px;object-fit:cover;width:100%">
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
/* Brawlers tab context: all maps, one mode, or one map. Stats and tiers follow it. */
function bContext() {
  const modes = playedModes();
  if (S.bmode && !modes.includes(S.bmode)) S.bmode = '';
  let map = S.bmap && Q().ev[S.bmap] ? S.bmap : '';
  if (map && S.bmode && eventOf(map).mode !== S.bmode) map = '';
  return { modes, mode: S.bmode, map };
}
/* {g, s} of a brawler in the context: map rate pulled toward its overall rate, mode/overall toward 50 % */
function ctxStat(id, c) {
  if (c.map) { const x = mapWr(id, c.map); return x ? { g: x.g, s: x.s } : { g: 0, s: overall(id) }; }
  const [g, w] = bStat(id, c.mode);
  return { g, s: smooth(g, w, 0.5, 60) };
}
const ctxMin = c => c.map ? 15 : minTier(c.mode);
function ctxTiers(c) {
  if (!c.map) return tiers(c.mode);
  const list = Object.keys(Q().b).map(id => ({ id, ...ctxStat(id, c) })).filter(x => x.g >= ctxMin(c)).sort((a, b) => b.s - a.s);
  const out = {}, n = list.length;
  list.forEach((x, i) => { const r = i / n; out[x.id] = r < 0.1 ? 'S' : r < 0.3 ? 'A' : r < 0.6 ? 'B' : r < 0.85 ? 'C' : 'D'; });
  return out;
}
/* Maps offered in the strip: the mode's maps (or every mode), live rotation first */
function bMaps(mode) {
  const live = new Set(D.meta.rotation.map(r => String(r.id)));
  return Object.entries(Q().ev).filter(([e, g]) => g >= 40 && eventOf(e).map && (!mode || eventOf(e).mode === mode))
    .map(([id, g]) => ({ id, g, live: live.has(id), ...eventOf(id) }))
    .sort((a, b) => (b.live - a.live) || b.g - a.g).slice(0, mode ? 24 : 16);
}
/* Your brawlers (level by id), or null without a profile */
function myLevels() {
  const p = D.players[S.tag]?.profile;
  return p ? Object.fromEntries(p.brawlers.map(b => [String(b.id), b.power || 1])) : null;
}
/* For you: the best of your brawlers in the context, and the strong ones you are missing or have too low */
function forYou(c, lv) {
  const played = playedCounts();
  const score = id => c.map ? (() => { const r = scoreOne(id, { map: c.map, allies: [], enemies: [] }); return { s: r.est, se: r.se }; })()
    : { ...ctxStat(id, c), se: 0 };
  const pool = Object.keys(Q().b).filter(id => games(id) >= 100).map(id => ({ id, ...score(id), g: ctxStat(id, c).g }))
    .filter(x => x.g >= (c.map ? 10 : 30)).sort((a, b) => b.s - a.s);
  /* level 9+ only: below that a brawler lacks its star power and gears and has lower stats than the players the data comes from */
  const mine = pool.filter(x => lv[x.id] >= 9).slice(0, 5);
  const top = pool.slice(0, 12);
  const want = top.filter(x => !lv[x.id] || lv[x.id] < 9).slice(0, 3);
  const where = c.map ? 'sur ' + (eventOf(c.map).map || 'cette map') : c.mode ? 'en ' + modeName(c.mode) : 'toutes maps confondues';
  const row = (x, i) => `<button class="row" data-action="brawler" data-id="${x.id}"><span class="muted small" style="width:14px">${i + 1}</span>${av(x.id, 'sm')}
      <span style="min-width:0"><div class="name">${esc(bname(x.id))} <span class="lvl ${lv[x.id] < 9 ? 'low' : ''}">niv. ${lv[x.id]}</span></div>
      <div class="sub">${played[x.id] ? `joué ${played[x.id]}× · ` : ''}${num(x.g)} parties ${c.map ? 'sur la map' : 'analysées'}</div></span>
      <span class="right"><span class="wr ${wrCls(x.s)}">${pct(x.s)}</span>${x.se ? `<span class="se">±${Math.max(1, Math.round(x.se * 100))}</span>` : ''}</span></button>`;
  const rank = x => pool.indexOf(x) + 1;
  return `<div class="card foryou"><div class="section-head"><h3>Pour toi ${esc(where)}</h3></div><div class="small muted fy-sub">Tes brawlers niveau 9+ (${Object.values(lv).filter(v => v >= 9).length} sur ${Object.keys(lv).length}), les mieux placés ici</div>
    <div class="rows">${mine.map(row).join('') || '<div class="muted small">Aucun de tes brawlers niveau 9+ n’a assez de parties ici.</div>'}</div>
    ${upgradeMeta(c, lv)}
    ${want.length ? `<div class="want"><div class="small muted">Selon le win rate seul, dans le top ${esc(where)} :</div>
      <div class="wantrow">${want.map(x => `<button class="wcell" data-action="brawler" data-id="${x.id}">${av(x.id, 'sm')}<span><b>${esc(bname(x.id))}</b><small>${lv[x.id] ? `niv. ${lv[x.id]} → 9` : 'à débloquer'} · n°${rank(x)} ici</small></span></button>`).join('')}</div></div>` : ''}
  </div>`;
}
/* Meta score: how popular a brawler is (pick rate, on a log scale since a few brawlers take most picks) and how
   much it wins, each as a z-score among brawlers with enough games in the context. Top players pick what is strong,
   so popularity is a second signal next to a win rate that may still be noisy. */
function metaScores(c) {
  const rows = Object.keys(Q().b).map(id => ({ id, ...ctxStat(id, c) })).filter(x => x.g >= ctxMin(c));
  const tot = rows.reduce((t, x) => t + x.g, 0) || 1;
  rows.forEach(x => { x.pick = x.g / tot; x.lp = Math.log(x.pick); });
  const z = k => { const m = rows.reduce((t, x) => t + x[k], 0) / rows.length, sd = Math.sqrt(rows.reduce((t, x) => t + (x[k] - m) ** 2, 0) / rows.length) || 1; rows.forEach(x => { x['z' + k] = (x[k] - m) / sd; }); };
  z('s'); z('lp');
  rows.forEach(x => { x.meta = x.zs + x.zlp; });
  return rows.sort((a, b) => b.meta - a.meta);
}
/* Brawlers to level up: the best meta scores among those you have below 9 or not yet */
function upgradeMeta(c, lv) {
  const rows = metaScores(c), n = rows.length;
  const where = c.map ? 'sur cette map' : c.mode ? 'en ' + modeName(c.mode) : 'en ce moment';
  const pick = rows.filter(x => (lv[x.id] || 0) < 9).slice(0, 5);
  if (!pick.length) return '';
  const pc = v => (v * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: v < 0.1 ? 1 : 0 }) + ' %';
  return `<div class="metaup"><div class="section-head"><h3>À monter : les plus joués et gagnants</h3></div>
    <div class="small muted fy-sub">Pick rate et win rate ${esc(where)}, parmi tes brawlers sous le niveau 9 ou pas débloqués</div>
    <div class="rows">${pick.map(x => `<button class="row" data-action="brawler" data-id="${x.id}">${av(x.id, 'sm')}
      <span style="min-width:0"><div class="name">${esc(bname(x.id))} <span class="lvl ${lv[x.id] ? 'low' : 'none'}">${lv[x.id] ? `niv. ${lv[x.id]} → 9` : 'à débloquer'}</span></div>
      <div class="sub">n°${rows.indexOf(x) + 1} sur ${n} au score méta</div></span>
      <span class="right"><span class="kv"><small>pick</small><b>${pc(x.pick)}</b></span><span class="kv"><small>win</small><b class="wr ${wrCls(x.s)}">${pct(x.s)}</b></span></span></button>`).join('')}</div></div>`;
}
function viewBrawlers() {
  const c = bContext(), T = ctxTiers(c), lv = myLevels();
  const only = !!(lv && S.bmine);
  let total = 0;
  const list = D.meta.brawlers.map(b => {
    const sid = String(b.id), x = ctxStat(sid, c); total += x.g;
    return { ...b, sid, g: x.g, s: x.s, o: x.s, lvl: lv?.[sid] || 0 };
  }).filter(b => (!S.search || b.name.toLowerCase().includes(S.search.toLowerCase())) && (!only || b.lvl));
  const ev = c.map ? eventOf(c.map) : null;
  const maps = bMaps(c.mode);
  const strip = `<div class="bmaps hscroll" role="group" aria-label="Choisir une map">
      <button class="bmap all" data-action="bmap" data-id="" aria-pressed="${!c.map}"><span class="bthumb">${c.mode ? modeIcon(c.mode, 'mico xl') : '<span class="allicon">✦</span>'}</span><span class="qname">${c.mode ? 'Tout le mode' : 'Toutes'}</span></button>
      ${maps.map(m => `<button class="bmap" data-action="bmap" data-id="${esc(m.id)}" aria-pressed="${c.map === m.id}"><span class="bthumb"><img src="${img.map(m.id)}" alt="" loading="lazy">${m.live ? '<span class="live" title="En rotation en ce moment"></span>' : ''}${c.mode ? '' : modeIcon(m.mode, 'mico badge')}</span><span class="qname">${esc(m.map)}</span></button>`).join('')}
      <button class="bmap more" data-action="bmap-more"><span class="bthumb">…</span><span class="qname">Autre map</span></button></div>`;
  const banner = ev ? `<div class="card mapbanner"><span class="mthumb"><img src="${img.map(c.map)}" alt=""></span>
      <span style="min-width:0"><b>${esc(ev.map)}</b><div class="small muted">${modeIcon(ev.mode)}${esc(modeName(ev.mode))} · ${num(mapGames(c.map))} parties</div></span>
      <span class="mb-actions"><button class="link" data-action="map" data-id="${esc(c.map)}">Fiche</button><button class="x" data-action="bmap" data-id="" aria-label="Revenir à toutes les maps">×</button></span></div>` : '';
  const sub = `${ev ? esc(ev.map) : c.mode ? esc(modeName(c.mode)) : 'Toutes les maps'} · ${S.q === 'r' ? 'Classé' : 'Trophées'}`;
  let html = `<div class="section-head"><h1>Brawlers</h1><span class="muted small">${sub}</span></div>
    ${modeChips('bmode', c.mode, c.modes)}
    ${strip}
    ${banner}
    ${lv ? forYou(c, lv) : ''}
    <div class="section-head toolbar"><div class="seg" role="group" aria-label="Affichage"><button data-action="bview" data-k="tiers" aria-pressed="${S.bview === 'tiers'}">Tier list</button><button data-action="bview" data-k="table" aria-pressed="${S.bview === 'table'}">Tableau</button></div>
      ${lv ? `<div class="seg" role="group" aria-label="Brawlers affichés"><button data-action="bmine" data-k="" aria-pressed="${!only}">Tous</button><button data-action="bmine" data-k="1" aria-pressed="${only}">Les miens</button></div>` : ''}</div>
    <input class="search" id="search" placeholder="Rechercher un brawler" value="${esc(S.search)}" aria-label="Rechercher un brawler">`;
  return html + (S.bview === 'table' ? brawlerTable(list, T, total, c) : tierRows(list, T, c, lv));
}
function tierRows(list, T, c, lv) {
  let html = '';
  const lvl = b => lv ? (b.lvl ? `<span class="lvl mini ${b.lvl < 9 ? 'low' : ''}">${b.lvl}</span>` : '') : '';
  for (const t of TIER_ORDER) {
    const row = list.filter(b => T[b.sid] === t).sort((a, b) => b.s - a.s);
    if (!row.length) continue;
    html += `<div class="tierrow"><div class="tierlabel ${t}"><b>${t}</b><small>${TIER_HINT[t]}</small></div><div class="tiercells">${row.map(b => `<button class="tcell ${lv && !b.lvl ? 'notmine' : ''}" data-action="brawler" data-id="${b.sid}" title="${esc(b.name)}">${av(b.sid)}${lvl(b)}<span class="wr ${wrCls(b.s)}">${Math.round(b.s * 100)}%</span></button>`).join('')}</div></div>`;
  }
  const rest = list.filter(b => !T[b.sid]);
  if (rest.length) html += `<details class="card"><summary class="small muted">${rest.length} brawlers avec moins de ${ctxMin(c)} parties${c.map ? ' sur cette map' : c.mode ? ' dans ce mode' : ''}</summary><div class="grid">${rest.map(b => `<button class="gcell" data-action="brawler" data-id="${b.sid}">${av(b.sid)}<span class="nm">${esc(b.name)}</span><span class="muted small">${num(b.g)} p.</span></button>`).join('')}</div></details>`;
  if (lv && !html.includes('tierrow') && S.bmine) return '<div class="card empty">Aucun de tes brawlers n’a assez de parties ici.</div>';
  return html || '<div class="card empty">Pas encore assez de parties.</div>';
}
function brawlerTable(list, T, total, c) {
  const min = c.map ? 15 : 30;
  const keyed = { win: b => b.g >= min ? b.s : -1, pick: b => b.g, raw: b => b.g >= min ? b.o : -1, az: null };
  const k = keyed[S.sort] !== undefined ? S.sort : 'win';
  list.sort(k === 'az' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => keyed[k](b) - keyed[k](a));
  const th = (key, label) => `<button class="th" data-action="sort" data-k="${key}" aria-pressed="${k === key}">${label}${k === key ? ' ▾' : ''}</button>`;
  return `<div class="card table"><div class="trow head">${th('az', 'Brawler')}${th('win', 'Win rate')}${th('pick', 'Picks')}</div>
    ${list.map((b, i) => `<button class="trow" data-action="brawler" data-id="${b.sid}"><span class="tb"><span class="muted small rank">${i + 1}</span>${av(b.sid, 'sm')}<span class="name">${esc(b.name)}</span>${tierBadge(T[b.sid])}${b.lvl ? `<span class="lvl mini ${b.lvl < 9 ? 'low' : ''}">${b.lvl}</span>` : ''}</span>
      <span class="wr ${b.g >= min ? wrCls(b.s) : 'mid'}">${b.g >= min ? pct(b.s) : '—'}</span>
      <span class="pk"><span class="bar"><i style="width:${total ? Math.min(100, b.g / total * 100 * 12) : 0}%"></i></span><span class="small muted">${total ? pct(b.g / total) : '—'}</span></span></button>`).join('')}</div>
    <div class="muted small">Picks : part des apparitions${c.map ? ' sur cette map' : ''}. Win rate lissé pour les petits échantillons${c.map ? ' (vers le win rate global du brawler)' : ' (vers 50 %)'}.</div>`;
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
    <div class="card"><h3>Meilleures maps</h3><div class="rows">${maps.slice(0, 6).map(x => `<button class="row" data-action="map" data-id="${x.e}"><span class="av sm"><img src="${img.map(x.e)}" alt="" loading="lazy"></span><span style="min-width:0"><div class="name">${esc(eventOf(x.e).map || x.e)}</div><div class="sub">${modeIcon(eventOf(x.e).mode)}${esc(modeName(eventOf(x.e).mode))} · ${num(x.g)} parties</div></span><span class="right"><span class="wr ${wrCls(x.s)}">${pct(x.s)}</span></span></button>`).join('') || '<div class="muted small">Pas assez de données.</div>'}</div></div>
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
