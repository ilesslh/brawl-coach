'use strict';
/* Mon compte > Progression: which brawlers to level up, missing gadgets / star powers / gears,
   trophy curve and weekly win rate. Unlock levels: gadget 7, gears 8, star power 9, hypercharge 11. */
const UNLOCKS = [[7, 'gadget'], [8, 'gears'], [9, 'star power'], [11, 'hypercharge']];
const nextUnlock = power => UNLOCKS.find(([lvl]) => power < lvl) || null;

/* Strength of a brawler on the current map pool of the queue (weighted by how much each map is played) */
function poolStrength(id, maps) {
  let sw = 0, sv = 0;
  for (const m of maps) {
    const x = mapWr(id, m.id), w = mapGames(m.id) || 1;
    if (x && x.g >= MIN_MAP) { sv += x.s * w; sw += w; }
  }
  return sw ? sv / sw : overall(id);
}
function upgradeAdvice(profile) {
  const maps = mapList(S.q === 't' ? 'live' : 'all').filter(m => !isShowdown(m.mode)).slice(0, 12);
  const ready = new Set(profile.brawlers.filter(b => b.power >= 9).map(b => String(b.id)));
  /* maps where a brawler would enter your top 3 among brawlers already at 9+ */
  const top3 = maps.map(m => Object.keys(Q().be).filter(id => ready.has(id)).map(id => mapWr(id, m.id)?.s || 0).sort((a, b) => b - a)[2] || 0);
  return profile.brawlers.filter(b => b.power < 11 && games(String(b.id)) >= 100).map(b => {
    const id = String(b.id), strength = poolStrength(id, maps);
    const cover = maps.filter((m, i) => { const x = mapWr(id, m.id); return x && x.g >= MIN_MAP && x.s > top3[i]; }).length;
    return { id, power: b.power, strength, cover, next: nextUnlock(b.power), score: (strength - 0.5) * 100 + cover * 1.5 - Math.max(0, 9 - b.power) * 0.8 };   /* far-off levels cost a lot */
  }).filter(x => x.strength > 0.5 || x.cover).sort((a, b) => b.score - a.score).slice(0, 5);
}
/* Recommended equipment you have not unlocked yet, on the brawlers you actually play */
function missingGear(profile, hist) {
  if (!D.equip) return [];
  const played = {};
  for (const h of hist) played[h.brawler] = (played[h.brawler] || 0) + 1;
  const out = [];
  for (const b of profile.brawlers) {
    const id = String(b.id), e = D.equip[id], info = D.byId[id];
    if (!e || !info) continue;
    const miss = [];
    const best = data => data?.n ? String(data.pick[0][0]) : null;
    const g = best(e.gadget), sp = best(e.sp);
    if (b.power >= 7 && g && !b.gadgets.includes(Number(g))) miss.push(['gadget', info.gadgets.find(x => String(x.id) === g)?.name, img.gadget(g)]);
    if (b.power >= 9 && sp && !b.starPowers.includes(Number(sp))) miss.push(['star power', info.starPowers.find(x => String(x.id) === sp)?.name, img.sp(sp)]);
    if (b.power >= 8) for (const [gear] of (e.gears || []).slice(0, 2)) if (!(b.gears || []).includes(gear)) miss.push(['gear', gearName(gear), img.gear(gear)]);
    if (miss.length) out.push({ id, miss, played: played[id] || 0, power: b.power });
  }
  return out.sort((a, b) => b.played - a.played || b.power - a.power).slice(0, 6);
}

/* Trophy curve rebuilt backwards from the current total with each recorded trophy change */
function trophySeries(profile, history) {
  const pts = [];
  let v = profile.trophies;
  for (const h of history) {
    if (typeof h.tc !== 'number') continue;
    pts.push({ t: battleDate(h.t).getTime(), v });
    v -= h.tc;
  }
  if (pts.length) pts.push({ t: pts[pts.length - 1].t - 1, v });
  return pts.reverse();
}
function weeklyRates(hist, weeks = 8) {
  const byW = new Map();
  for (const h of hist) {
    const d = battleDate(h.t), monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - (d.getUTCDay() + 6) % 7));
    const k = monday.getTime(), x = byW.get(k) || { k, g: 0, w: 0 };
    x.g++; x.w += isWin(h) ? 1 : 0; byW.set(k, x);
  }
  return [...byW.values()].sort((a, b) => a.k - b.k).slice(-weeks);
}
const dayLabel = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/* ---------- SVG charts: one series each, recessive grid, touch/hover tooltip (see chartHover) ---------- */
const CW = 340, CH = 150, PAD = { l: 44, r: 10, t: 10, b: 22 };
function niceTicks(lo, hi, n = 4) {
  const step0 = (hi - lo) / n || 1, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= step0);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}
function lineChart(pts, label) {
  if (pts.length < 2) return '<div class="muted small">Pas encore assez de parties en trophées enregistrées.</div>';
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
  const padV = Math.max(10, (hi - lo) * 0.08); lo -= padV; hi += padV;
  const x = t => PAD.l + (t - t0) / ((t1 - t0) || 1) * (CW - PAD.l - PAD.r), y = v => PAD.t + (hi - v) / (hi - lo) * (CH - PAD.t - PAD.b);
  const ticks = niceTicks(lo, hi);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const area = `${path}L${x(t1).toFixed(1)},${CH - PAD.b}L${x(t0).toFixed(1)},${CH - PAD.b}Z`;
  const last = pts[pts.length - 1];
  const data = pts.map(p => [Math.round(x(p.t)), Math.round(y(p.v)), dayLabel(p.t), num(p.v) + ' trophées']);
  return `<div class="chart" data-pts='${esc(JSON.stringify(data))}'>
    <svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(label)}">
      ${ticks.map(v => `<line class="grid" x1="${PAD.l}" x2="${CW - PAD.r}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${PAD.l - 6}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`).join('')}
      <text class="axis" x="${PAD.l}" y="${CH - 6}">${dayLabel(t0)}</text><text class="axis" x="${CW - PAD.r}" y="${CH - 6}" text-anchor="end">${dayLabel(t1)}</text>
      <path class="area" d="${area}"/><path class="line" d="${path}"/>
      <circle class="end" cx="${x(last.t)}" cy="${y(last.v)}" r="4"/>
      <g class="cross" hidden><line x1="0" x2="0" y1="${PAD.t}" y2="${CH - PAD.b}"/><circle r="4.5"/></g>
    </svg><div class="tip" hidden></div></div>`;
}
function barChart(weeks) {
  if (!weeks.length) return '<div class="muted small">Pas encore de parties.</div>';
  const n = weeks.length, bw = (CW - PAD.l - PAD.r) / n, y = v => PAD.t + (1 - v) * (CH - PAD.t - PAD.b);
  const data = weeks.map((w, i) => [Math.round(PAD.l + bw * (i + 0.5)), Math.round(y(w.w / w.g)), 'semaine du ' + dayLabel(w.k), `${pct(w.w / w.g)} · ${w.g} parties`]);
  return `<div class="chart" data-pts='${esc(JSON.stringify(data))}' data-bars>
    <svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Win rate par semaine">
      ${[0, 0.25, 0.5, 0.75, 1].map(v => `<line class="grid ${v === 0.5 ? 'mid' : ''}" x1="${PAD.l}" x2="${CW - PAD.r}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${PAD.l - 6}" y="${y(v) + 4}" text-anchor="end">${v * 100} %</text>`).join('')}
      ${weeks.map((w, i) => { const h = (CH - PAD.b) - y(w.w / w.g), bx = PAD.l + bw * i + 3; return `<path class="bar ${w.g < 5 ? 'thin' : ''}" d="${roundTop(bx, y(w.w / w.g), bw - 6, h)}"/>`; }).join('')}
      ${weeks.map((w, i) => `<text class="axis" x="${PAD.l + bw * (i + 0.5)}" y="${CH - 6}" text-anchor="middle">${new Date(w.k).getUTCDate()}/${new Date(w.k).getUTCMonth() + 1}</text>`).join('')}
      <g class="cross" hidden><line x1="0" x2="0" y1="${PAD.t}" y2="${CH - PAD.b}"/></g>
    </svg><div class="tip" hidden></div></div>`;
}
/* bar with 4px rounded data end, square at the baseline */
const roundTop = (x, y, w, h) => { const r = Math.min(4, h, w / 2); return h <= 0 ? '' : `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
/* nearest point under the finger/mouse → crosshair + tooltip */
function chartHover(e) {
  const c = e.target.closest?.('.chart');
  document.querySelectorAll('.chart .tip:not([hidden])').forEach(t => { if (!c || !c.contains(t)) { t.hidden = true; t.parentNode.querySelector('.cross').setAttribute('hidden', ''); } });
  if (!c) return;
  const pts = JSON.parse(c.dataset.pts), svg = c.querySelector('svg'), r = svg.getBoundingClientRect();
  const sx = (e.clientX - r.left) / r.width * CW;
  let best = pts[0];
  for (const p of pts) if (Math.abs(p[0] - sx) < Math.abs(best[0] - sx)) best = p;
  const cross = c.querySelector('.cross'), tip = c.querySelector('.tip');
  cross.removeAttribute('hidden');
  cross.querySelector('line').setAttribute('x1', best[0]); cross.querySelector('line').setAttribute('x2', best[0]);
  const dot = cross.querySelector('circle'); if (dot) { dot.setAttribute('cx', best[0]); dot.setAttribute('cy', best[1]); }
  tip.innerHTML = `<b>${esc(best[3])}</b><span>${esc(best[2])}</span>`;
  tip.hidden = false;
  const px = best[0] / CW * r.width;
  tip.style.left = Math.max(4, Math.min(r.width - tip.offsetWidth - 4, px - tip.offsetWidth / 2)) + 'px';
}
document.addEventListener('pointermove', chartHover, { passive: true });
document.addEventListener('pointerdown', chartHover, { passive: true });

function viewProgress(p, hist) {
  const pr = p.profile;
  if (!pr) return '<div class="card empty">Profil pas encore collecté.</div>';
  const up = upgradeAdvice(pr), miss = missingGear(pr, hist);
  const trophies = trophySeries(pr, p.history), weeks = weeklyRates(hist);
  let html = `<div class="card"><div class="section-head"><h3>Quel brawler monter</h3><span class="small muted">${S.q === 'r' ? 'maps du Classé' : 'maps en rotation'}</span></div>
    <div class="muted small">Forts sur les maps actuelles, ou qui entreraient dans ton top 3 sur certaines.</div><div class="rows">
    ${up.map(x => `<button class="row" data-action="brawler" data-id="${x.id}">${av(x.id, 'sm')}<span style="min-width:0"><div class="name">${esc(bname(x.id))} <span class="mode-pill">niv. ${x.power}</span></div>
      <div class="sub">${x.cover ? `dans ton top 3 sur ${x.cover} map${x.cover > 1 ? 's' : ''}` : 'solide sur ces maps'}${x.next ? ` · niv. ${x.next[0]} : ${x.next[1]}` : ''}</div></span>
      <span class="right"><span class="wr ${wrCls(x.strength)}">${pct(x.strength)}</span><span class="small muted">sur ces maps</span></span></button>`).join('') || '<div class="muted small">Rien à signaler : tes meilleurs brawlers sont déjà au max.</div>'}</div></div>`;
  html += `<div class="card"><div class="section-head"><h3>Équipement à débloquer</h3><span class="small muted">sur les brawlers que tu joues</span></div><div class="rows">
    ${miss.map(x => `<button class="row" data-action="brawler" data-id="${x.id}">${av(x.id, 'sm')}<span style="min-width:0"><div class="name">${esc(bname(x.id))}</div>
      <div class="sub">${x.miss.map(([k, name]) => `${esc(k)} conseillé : <b>${esc(name || '?')}</b>`).join(' · ')}</div></span>
      <span class="right gearicons">${x.miss.map(([, , src]) => icon(src, 'mico lg')).join('')}</span></button>`).join('') || `<div class="muted small">${D.equip ? 'Tout l’équipement conseillé est débloqué.' : 'Données d’équipement en cours de chargement.'}</div>`}</div></div>`;
  html += `<div class="card"><div class="section-head"><h3>Trophées</h3><span class="small muted">${num(pr.trophies)} aujourd’hui</span></div>${lineChart(trophies, 'Trophées au fil des parties enregistrées')}
    <div class="muted small">Reconstruit à partir des parties en trophées enregistrées par l’appli.</div></div>`;
  html += `<div class="card"><div class="section-head"><h3>Win rate par semaine</h3><span class="small muted">${S.q === 'r' ? 'Classé' : 'Trophées'}</span></div>${barChart(weeks)}
    <details><summary class="small muted">Voir le tableau</summary><table class="tbl"><tr><th>Semaine</th><th>Parties</th><th>Win rate</th></tr>${weeks.map(w => `<tr><td>${esc(dayLabel(w.k))}</td><td>${w.g}</td><td>${pct(w.w / w.g)}</td></tr>`).join('')}</table></details></div>`;
  return html;
}
