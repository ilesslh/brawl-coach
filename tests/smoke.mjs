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
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push('console: ' + m.text()); });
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
  await step('Draft : map rapide, ennemis, picks et counters', async () => {
    await tab('draft');
    await page.tap('[data-action=draft-reset]');
    await page.tap('.qmap'); await page.waitForSelector('.qmap[aria-pressed=true]');
    for (let i = 0; i < 3; i++) {
      await page.tap(`.slot.enemy >> nth=${i}`); await sheetOpen('#pickGrid');
      await page.tap(`#pickGrid .gcell:not([data-taken]) >> nth=${i * 5}`); await page.waitForTimeout(400);
    }
    if ((await page.locator('.slot.enemy.filled').count()) !== 3) throw new Error('3 ennemis attendus');
    await page.waitForSelector('.row.ctr');
    if ((await page.locator('.score').count()) < 3) throw new Error('pas de suggestions');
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
  await step('Changement de file', async () => {
    await page.tap('#queueSeg [data-q=t]'); await page.waitForTimeout(400);
    await page.tap('#queueSeg [data-q=r]'); await page.waitForTimeout(400);
  });
} finally {
  await browser.close();
  server.close();
}
if (errors.length) { console.error('\n' + errors.join('\n')); process.exit(1); }
console.log('\nsmoke test : tout est bon');
