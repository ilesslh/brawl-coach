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
  /* CI runs without PLAYER_KEY: when the account file is missing or encrypted, serve a made-up account instead */
  await page.route('**/data/players/*.json', async route => {
    const res = await route.fetch().catch(() => null);
    const body = res && res.ok() ? await res.json().catch(() => null) : null;
    if (body && !body.enc) return route.fulfill({ response: res });
    const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'meta.json'), 'utf8'));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(demoPlayer(meta)) });
  });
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
  await step('Brawlers : choix de la map, « Pour toi », filtre « Les miens »', async () => {
    await page.waitForSelector('.foryou .row');
    await page.tap('.bmap[data-id]:not([data-id=""]) >> nth=1'); await page.waitForSelector('.mapbanner');
    const [map, mode] = await page.evaluate(() => [S.bmap, S.bmode]);
    if (!map || !mode) throw new Error('map ou mode non retenus');
    await page.waitForSelector('.foryou h3');
    if (!(await page.textContent('.foryou h3')).includes('sur ')) throw new Error('« Pour toi » ne suit pas la map');
    const levels = await page.$$eval('.foryou .row .lvl', els => els.map(e => Number(e.textContent.replace(/\D/g, ''))));
    if (levels.some(l => l < 9)) throw new Error('brawler sous le niveau 9 dans « Pour toi »');
    const meta = await page.$$eval('.metaup .row .lvl', els => els.map(e => e.textContent));
    if (!meta.length || meta.some(t => !/→ 9|débloquer/.test(t))) throw new Error('suggestions « à monter » incorrectes : ' + meta.join(', '));
    await page.tap('[data-action=bmine][data-k="1"]');
    await page.waitForFunction(() => !document.querySelector('.tcell.notmine'));
    await page.tap('[data-action=bmine][data-k=""]');
    await page.tap('[data-action=bmap-more]'); await sheetOpen('#mapRows');
    await page.tap('#mapRows .row >> nth=2'); await page.waitForFunction(m => S.bmap && S.bmap !== m, map);
    await page.waitForSelector('#sheetWrap[hidden]', { state: 'attached' });
    await page.tap('.mapbanner [data-action=bmap]'); await page.waitForFunction(() => !S.bmap && !document.querySelector('.mapbanner'));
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
  await step('Historique chiffré : verrouillé, mauvaise phrase refusée, bonne phrase acceptée', async () => {
    const pass = 'phrase de test smoke';
    const real = await page.evaluate(() => fetch(`data/players/${S.tag}.json`).then(r => r.json()));
    const c = globalThis.crypto.subtle, salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const base = await c.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const k = await c.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 1000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const ct = new Uint8Array(await c.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(real))));
    const b64 = u => Buffer.from(u).toString('base64');
    const sealed = JSON.stringify({ enc: 'aes-256-gcm', kdf: 'pbkdf2-sha256', iter: 1000, salt: b64(salt), iv: b64(iv), ct: b64(ct) });
    await page.route('**/data/players/*.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: sealed }));
    await tab('maps');
    await page.evaluate(() => { localStorage.removeItem('bc.pkey'); D.players = {}; D.meta.private = true; });
    await tab('compte');
    await page.waitForSelector('#pkeyInput');
    await page.fill('#pkeyInput', 'mauvaise'); await page.tap('[data-action=pkey-save]');
    await page.waitForSelector('.unlock .notice.bad');
    await page.fill('#pkeyInput', pass); await page.press('#pkeyInput', 'Enter');
    await page.waitForSelector('.hero h1');
    if (await page.locator('.notice.bad', { hasText: 'lisible par' }).count()) throw new Error('alerte « public » affichée alors que les données sont chiffrées');
    await page.unroute('**/data/players/*.json');
  });
  await step('Images : la copie de secours prend le relais (sans onerror en ligne)', async () => {
    const hits = [];
    await page.route('**/img/brawlers/**', r => r.abort());
    await page.route('https://raw.githubusercontent.com/**', r => { hits.push(r.request().url()); r.abort(); });
    await page.route('https://cdn.brawlify.com/**', r => { hits.push(r.request().url()); r.abort(); });
    await tab('brawlers'); await page.waitForTimeout(1500);
    await page.unroute('**/img/brawlers/**');
    if (!hits.length) throw new Error('aucune image de secours demandée');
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

function demoPlayer(meta) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ids = meta.brawlers.map(b => b.id), pick = n => { const out = new Set(); while (out.size < n) out.add(ids[Math.floor(rnd() * 40)]); return [...out]; };
  const evs = Object.entries(meta.events).filter(([, e]) => !/Showdown/.test(e.mode)).slice(0, 8);
  const history = [];
  for (let i = 0; i < 80; i++) {
    const [e, ev] = evs[i % evs.length], [me, a1, a2, x, y, z] = pick(6), win = rnd() < 0.52;
    const d = new Date(Date.UTC(2026, 10, 1) + (80 - i) * 6 * 3600e3).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '.000Z');
    history.push({ t: d, e: Number(e), mode: ev.mode, map: ev.map, type: i % 2 ? 'soloRanked' : 'ranked', result: win ? 'victory' : 'defeat', tc: i % 2 ? undefined : (win ? 8 : -5), brawler: me, allies: [a1, a2], enemies: [x, y, z] });
  }
  history.reverse();
  return { tag: 'DEMO', history, profile: { name: 'Démo', trophies: 20000, highest: 21000, brawlers: ids.slice(0, 40).map((id, i) => ({ id, power: i % 3 ? 11 : 9, rank: 20, trophies: 500, gadgets: [], starPowers: [], gears: [] })) } };
}
