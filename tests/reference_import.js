const { chromium } = require('playwright');
const { createServer } = require('http');
const { readFileSync, statSync } = require('fs');
const { join, normalize } = require('path');

const root = join(__dirname, '..');
const server = createServer((req, res) => {
  const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  if (pathname === '/favicon.ico') return res.writeHead(204).end();
  const file = normalize(join(root, pathname === '/' ? 'index.html' : pathname.slice(1)));
  try { if (!file.startsWith(root) || !statSync(file).isFile()) throw new Error('not found'); }
  catch { return res.writeHead(404).end(); }
  res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' });
  res.end(readFileSync(file));
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const file = '/home/ubuntu/upload/__البطاطاالموجهخارجالولايةحسبالكمياتالموزونةعلىمستوىالجسورالوازنة24-11-2026.xlsx';
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'networkidle' });
  await page.locator('#f').setInputFiles(file);
  await page.waitForTimeout(3000);
  const preview = await page.locator('#importSummary').innerText();
  if (!preview.trim()) throw new Error(`empty preview url=${page.url()} errors=${errors.join(' | ')}`);
  if (!preview.includes('204\nسجلات ستُضاف') || !preview.includes('7\nعمليات مطابقة ستُستبعد') || !preview.includes('2\nعمليات مختلفة ستُحفظ للمراجعة') || !preview.includes('1\nصفوف إجمالي مستبعدة')) {
    const repeated = await page.evaluate(() => { const m = new Map(); for (const r of pendingImport.rows) { const k = dupKey(r.plate, r.date); const a = m.get(k) || []; a.push([r.plate, r.date, r.dest, r.qty, r.price]); m.set(k, a); } return [...m.values()].filter(a => a.length > 1); });
    throw new Error(`unexpected preview:\n${preview}\nrepeated=${JSON.stringify(repeated)}`);
  }
  const acknowledge = page.locator('#ackImportConflicts');
  if (await acknowledge.count()) await acknowledge.check();
  await page.locator('#confirmImport').click();
  await page.waitForTimeout(150);
  const result = await page.evaluate(() => ({ count: rec.length, total: sum(rec), report: $('#rep').innerText }));
  if (result.count !== 204 || result.total !== '20951.4' || !result.report.includes('عمليات مختلفة محفوظة')) {
    throw new Error(`unexpected result: ${JSON.stringify(result)}`);
  }
  if (errors.length) throw new Error(`browser errors: ${errors.join(' | ')}`);
  console.log('PASS reference import: 204 kept, 7 exact duplicates removed, 2 conflicts retained, total 20951.4');
  await browser.close();
  server.close();
})().catch(err => { console.error(err.stack || err); process.exitCode = 1; });
