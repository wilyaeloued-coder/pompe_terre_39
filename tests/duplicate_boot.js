const { chromium } = require('playwright');
const { createServer } = require('http');
const { readFileSync, statSync } = require('fs');
const { join, normalize } = require('path');

const root = join(__dirname, '..');
const server = createServer((req, res) => {
  const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = normalize(join(root, pathname === '/' ? 'index.html' : pathname.slice(1)));
  try { if (!file.startsWith(root) || !statSync(file).isFile()) throw new Error('not found'); }
  catch { return res.writeHead(404).end(); }
  res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' });
  res.end(readFileSync(file));
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    const records = [
      {id:'same-a', plate:'00001.001.01', date:'2026-12-08', dest:'الوادي', qty:12.5, price:'100'},
      {id:'same-b', plate:'0000100101', date:'2026-12-08', dest:'وادي سوف', qty:'١٢٫٥', price:'100'},
      {id:'different-qty', plate:'00001-001-01', date:'2026-12-08', dest:'وهران', qty:13, price:'100'},
      {id:'different-day', plate:'00001/001/01', date:'2026-12-09', dest:'الوادي', qty:12.5, price:'100'}
    ];
    await page.addInitScript(records => {
      localStorage.clear();
      localStorage.setItem('shp4', JSON.stringify({v:7, ts:Date.now(), rec:records, del:{}}));
    }, records);
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    const result = await page.evaluate(() => ({
      ids: rec.map(r => r.id),
      plates: rec.map(r => r.plate),
      cleanup: lastCleanup
    }));
    if (pageErrors.length) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
    if (result.ids.includes('same-b')) throw new Error(`confirmed duplicate remained: ${JSON.stringify(result)}`);
    if (!result.ids.includes('different-qty') || !result.ids.includes('different-day')) throw new Error(`valid review/day record removed: ${JSON.stringify(result)}`);
    if (result.cleanup.duplicates !== 1) throw new Error(`expected one confirmed duplicate, got ${JSON.stringify(result)}`);
    console.log('PASS duplicate boot: exact duplicate removed; differing quantity and next-day record retained');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => { console.error(err.stack || err); process.exitCode = 1; });
