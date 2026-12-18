// End-to-end smoke test: serves site/ (with its generated data), opens every tab and sheet on an emulated iPhone
// and fails on any JavaScript error. Run after the aggregation step: node tests/smoke.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');   // require() also finds a global install

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'site');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

const errors = [];
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { errors.push(`${name}: ${e.message.split('\n')[0]}`); console.log('FAIL', name); } };
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], serviceWorkers: 'block' });
  await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());   // offline except the local site
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('page error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::|boom/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(base);
  await page.waitForSelector('#main .view', { timeout: 15000 });
  const tab = async v => { await page.tap(`#tabs [data-view=${v}]`); await page.waitForTimeout(500); };
  const closeSheet = async () => { await page.tap('#sheet .x'); await page.waitForTimeout(400); };
  const sheetOpen = async sel => { await page.waitForSelector(`#sheetWrap:not([hidden]) ${sel || ''}`, { timeout: 5000 }); await page.waitForTimeout(300); };

  await step('Maps : liste et fiche de map', async () => {
    await tab('maps'); await page.waitForSelector('.mapcard');
    await page.tap('.mapcard'); await sheetOpen('.rows .row'); await closeSheet();
  });
  await step('Brawlers : tier list, tableau, fiche', async () => {
    await tab('brawlers'); await page.waitForSelector('.tierrow');
    await page.tap('[data-action=bview][data-k=table]'); await page.waitForSelector('.trow:not(.head)');
    await page.tap('[data-action=bview][data-k=tiers]'); await page.waitForSelector('.tcell');
    await page.tap('.tcell'); await sheetOpen('.kpis'); await closeSheet();
  });
  await step('Draft : map rapide, ban conseillé, 3 ennemis à la suite, picks et counters', async () => {
    await tab('draft');
    await page.tap('[data-action=draft-reset]');
    await page.tap('.qmap[data-action=set-map]'); await page.waitForSelector('.mapline');
    await page.waitForSelector('.bans.sugg .chip');
    await page.tap('.bans.sugg .chip'); await page.waitForSelector('.chip.ban.on');
    await page.tap('.slot.enemy'); await sheetOpen('#pickGrid');
    for (let i = 0; i < 3; i++) {
      await page.waitForFunction(n => document.querySelector('#sheet h2')?.textContent === `Ennemi ${n}/3`, i + 1);
      await page.tap(`#pickGrid .gcell:not([data-taken]) >> nth=${i * 5}`);
    }
    await page.waitForFunction(() => document.querySelectorAll('.slot.enemy.filled').length === 3);
    await page.waitForSelector('.row.ctr');
    if ((await page.locator('.picks-card .score').count()) < 3) throw new Error('pas de suggestions');
    if (!(await page.locator('.picks-card .se').first().textContent()).startsWith('±')) throw new Error('marge absente');
    const [top, vh] = await page.evaluate(() => [document.querySelector('.picks-card .row').getBoundingClientRect().top, innerHeight]);
    if (top > vh) throw new Error('premier pick hors écran (' + Math.round(top) + ' px)');
  });
  await step('Mon compte : bilan de partie', async () => {
    await tab('compte');
    await page.waitForSelector('.refresh', { timeout: 10000 });
    if (await page.locator('[data-action=review]').count()) { await page.tap('[data-action=review] >> nth=0'); await sheetOpen(); await closeSheet(); }
  });
  await step('Mon compte : progression et graphiques', async () => {
    await page.tap('[data-action=cview][data-k=progress]');
    await page.waitForSelector('.chart svg', { timeout: 5000 });
    await page.tap('[data-action=cview][data-k=bilan]'); await page.waitForSelector('.refresh');
  });
  await step('Draft depuis une capture : reconnaissance de 5 portraits', async () => {
    const res = await page.evaluate(async () => {
      const W = 2556, H = 1179, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      x.fillStyle = '#1c2c70'; x.fillRect(0, 0, W, H);
      const ids = D.meta.brawlers.slice(0, 5).map(b => String(b.id)), spots = [];
      for (const [i, id] of ids.entries()) {
        const im = await new Promise((ok, ko) => { const m = new Image(); m.onload = () => ok(m); m.onerror = ko; m.src = img.brawler(id); });
        const cx = i < 2 ? 300 : 2256, cy = i < 2 ? 400 + i * 300 : 300 + (i - 2) * 290;
        x.fillStyle = i < 2 ? '#3b82f6' : '#ef4444'; x.fillRect(cx - 83, cy - 83, 166, 166); x.drawImage(im, cx - 75, cy - 75, 150, 150);
        spots.push([id, cx, cy]);
      }
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.75));
      await loadShot(new File([blob], 'draft.jpg', { type: 'image/jpeg' }));
      await loadTemplates();
      const sizes = [];
      return spots.map(([id, cx, cy]) => { const r = identifyAt((cx + 12) * SCAN.scale, (cy - 9) * SCAN.scale, SCAN.work, templates, sizes)[0]; sizes.push(r.size); return r.id === id; });
    });
    if (res.filter(Boolean).length < 4) throw new Error('reconnus : ' + res.filter(Boolean).length + '/5');
  });
  await step('Changement de file', async () => {
    await page.tap('#queueSeg [data-q=t]'); await page.waitForTimeout(400);
    await page.tap('#queueSeg [data-q=r]'); await page.waitForTimeout(400);
  });
  await step('Un écran qui plante affiche une carte, pas une page blanche', async () => {
    const ok = await page.evaluate(() => {
      const orig = viewMaps; viewMaps = () => { throw new Error('boom'); };
      S.view = 'maps'; render('none');
      const card = !!document.querySelector('#main .crash [data-action=reset-ui]');
      viewMaps = orig; render('none');
      return card && !!document.querySelector('#main .mapcard, #main .qmap, #main .card:not(.crash)');
    });
    if (!ok) throw new Error('pas de carte d\'erreur, ou la vue ne revient pas');
  });
} finally {
  await browser.close();
  server.close();
}
if (errors.length) { console.error('\n' + errors.join('\n')); process.exit(1); }
console.log('\nsmoke test : tout est bon');
