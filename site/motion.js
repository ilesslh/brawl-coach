/* Motion layer: 3D entrances, touch tilt, count-ups, bottom-sheet physics, scroll parallax and iOS haptics.
   Self-contained; app.js calls window.Motion. Everything degrades to static when prefers-reduced-motion is set. */
(() => {
'use strict';
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => reduce.matches;
const raf = requestAnimationFrame;

/* ---------- haptics (iOS 18+: toggling a native switch gives a light tap) ---------- */
let hapticLabel = null;
function haptic() {
  if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} return; }
  if (!/iP(hone|ad|od)/.test(navigator.userAgent)) return;
  if (!hapticLabel) {
    hapticLabel = document.createElement('label');
    hapticLabel.setAttribute('aria-hidden', 'true');
    hapticLabel.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-9px;top:-9px';
    hapticLabel.innerHTML = '<input type="checkbox" switch tabindex="-1">';
    document.body.appendChild(hapticLabel);
  }
  hapticLabel.click();
}

/* ---------- staggered 3D entrances ---------- */
const ITEMS = '.qmap, .mapcard, .tierrow, .tcell, .kpi, .item, .modecell, .slot, .gcell, .rows > .row, .trow:not(.head), .mode-head, .notice';
let batch = 0, batchFrame = 0;
const io = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    const el = en.target;
    if (!batchFrame) batchFrame = raf(() => { batch = 0; batchFrame = 0; });
    el.style.setProperty('--d', Math.min(batch++, 16) * 38 + 'ms');
    el.classList.add('in');
    io.unobserve(el);
    if (el.matches('.kpi, .modecell')) countUp(el);
    const done = ev => { if (ev.target !== el) return; el.removeEventListener('animationend', done); el.classList.remove('rv', 'in'); el.style.removeProperty('--d'); };
    el.addEventListener('animationend', done);
  }
}, { rootMargin: '0px 0px -4% 0px' }) : null;

/* kind: 'none' (no animation), 'soft' (cascade), { kind: 'view', dir: ±1 } (3D swing between tabs) */
function enter(root, anim = 'soft') {
  if (!root || anim === 'none' || still() || !io) return;
  if (anim.kind === 'view') {
    root.classList.add(anim.dir < 0 ? 'swing-l' : 'swing-r');
    const done = e => { if (e.target !== root) return; root.removeEventListener('animationend', done); root.classList.remove('swing-l', 'swing-r'); };
    root.addEventListener('animationend', done);
  }
  const els = [...root.children, ...root.querySelectorAll(ITEMS)];
  for (const el of new Set(els)) {
    if (el.matches('details, .chips, .seg, input, .section-head')) continue;
    el.classList.add('rv');
    io.observe(el);
  }
}

/* ---------- number count-up (fr-FR: "3 346", "56,7 %") ---------- */
function countUp(scope) {
  if (still()) return;
  scope.querySelectorAll('.kpi b, .modecell b').forEach(el => {
    const m = el.textContent.trim().match(/^([\d\s  ]+)(?:,(\d+))?(\s*%)?$/);
    if (!m) return;
    const dec = m[2] ? m[2].length : 0, target = parseFloat(m[1].replace(/[\s  ]/g, '') + (m[2] ? '.' + m[2] : '')), suffix = m[3] || '';
    if (!isFinite(target) || target === 0) return;
    const fmt = v => v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suffix;
    const t0 = performance.now(), dur = 900;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      el.textContent = fmt(target * e);
      if (k < 1) raf(step); else el.textContent = fmt(target);
    };
    raf(step);
  });
}

/* ---------- 3D tilt with specular glare (finger or mouse) ---------- */
const TILT = '.qmap .qthumb, .lastgame, .mapcard, .tierrow, .kpi, .item, .modecell, .slot, .gcell .av, .tcell .av, .hero .av, .pickmap';
let tiltEl = null, touchDown = false, tiltFrame = 0, last = null;
function untilt(el) {
  if (!el) return;
  el.classList.remove('tilting');
  el.style.removeProperty('--rx'); el.style.removeProperty('--ry');
}
function onMove(e) {
  if (still() || (e.pointerType === 'touch' && !touchDown)) return;
  last = e;
  if (tiltFrame) return;
  tiltFrame = raf(() => {
    tiltFrame = 0;
    const el = last.target.closest?.(TILT);
    if (el !== tiltEl) { untilt(tiltEl); tiltEl = el; }
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (last.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (last.clientY - r.top) / r.height));
    const max = r.width > 260 ? 5 : r.width > 90 ? 11 : 18;
    el.style.setProperty('--rx', ((0.5 - y) * max).toFixed(2) + 'deg');
    el.style.setProperty('--ry', ((x - 0.5) * max).toFixed(2) + 'deg');
    el.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
    el.classList.add('tilting');
  });
}
document.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { touchDown = true; onMove(e); } }, { passive: true });
document.addEventListener('pointermove', onMove, { passive: true });
const release = () => { touchDown = false; untilt(tiltEl); tiltEl = null; };
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, e => { if (e.pointerType === 'touch') release(); }, { passive: true }));
document.addEventListener('pointerout', e => { if (e.pointerType !== 'touch' && tiltEl && !tiltEl.contains(e.relatedTarget)) release(); }, { passive: true });
document.addEventListener('scroll', () => { if (tiltEl) release(); }, { passive: true, capture: true });

/* ---------- scroll parallax for the background scene ---------- */
let sy = -1;
(function loop() {
  if (window.scrollY !== sy) { sy = window.scrollY; document.documentElement.style.setProperty('--sy', sy.toFixed(0)); }
  raf(loop);
})();

/* ---------- bottom sheet: spring in, recede the page behind, swipe down to close ---------- */
const wrap = () => document.getElementById('sheetWrap');
const sheet = () => document.getElementById('sheet');
let closing = null;
function openSheet(fresh) {
  const w = wrap();
  if (closing) { clearTimeout(closing); closing = null; w.classList.remove('closing'); }
  document.documentElement.style.setProperty('--oy', (window.scrollY + innerHeight * 0.45).toFixed(0) + 'px');
  w.hidden = false;
  document.body.classList.add('sheet-open');
  if (fresh && !still()) {
    w.classList.remove('opening'); void w.offsetWidth; w.classList.add('opening');
    enter(sheet(), 'soft');
  }
}
function closeSheet(done) {
  const w = wrap(), s = sheet();
  document.body.classList.remove('sheet-open');
  if (w.hidden || still()) { w.hidden = true; s.style.transform = ''; done?.(); return; }
  w.classList.remove('opening');
  w.classList.add('closing');
  closing = setTimeout(() => { closing = null; w.hidden = true; w.classList.remove('closing'); s.style.transform = ''; s.style.transition = ''; done?.(); }, 260);
}
/* Drag down from the top of the sheet (or anywhere when it's scrolled to the top) to dismiss */
let drag = null;
document.addEventListener('touchstart', e => {
  const s = sheet();
  if (!s || wrap().hidden || !s.contains(e.target) || s.scrollTop > 0) return;
  drag = { y0: e.touches[0].clientY, t0: performance.now(), dy: 0, active: false };
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!drag) return;
  const s = sheet(), dy = e.touches[0].clientY - drag.y0;
  if (!drag.active) {
    if (dy < 6 || s.scrollTop > 0) { if (dy < -4) drag = null; return; }
    drag.active = true; s.style.transition = 'none';
  }
  e.preventDefault();
  drag.dy = Math.max(0, dy);
  const eased = drag.dy < 140 ? drag.dy : 140 + (drag.dy - 140) * 0.55;
  s.style.transform = `translate3d(0, ${eased}px, 0)`;
  wrap().style.setProperty('--pull', Math.min(1, drag.dy / 320).toFixed(3));
}, { passive: false });
document.addEventListener('touchend', () => {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.active) return;
  const s = sheet(), v = d.dy / Math.max(1, performance.now() - d.t0);
  wrap().style.removeProperty('--pull');
  s.style.transition = '';
  if (d.dy > 120 || v > 0.6) {
    haptic();
    s.style.transform = `translate3d(0, ${d.dy}px, 0)`;
    document.dispatchEvent(new CustomEvent('sheet:dismiss'));
  } else s.style.transform = '';
});

/* ---------- keep a pressed chip visible in its horizontal strip ---------- */
function centerChips(root) {
  root.querySelectorAll('.hscroll').forEach(strip => {
    const on = strip.querySelector('[aria-pressed="true"]');
    if (on && on !== strip.firstElementChild) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2;
  });
}

window.Motion = { enter, openSheet, closeSheet, haptic, centerChips, countUp };
})();
