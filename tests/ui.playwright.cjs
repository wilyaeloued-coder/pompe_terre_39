const { chromium } = require('playwright');
const { createServer } = require('http');
const { readFileSync, statSync } = require('fs');
const { join, normalize } = require('path');

const root = join(__dirname, '..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  if (pathname === '/favicon.ico') return res.writeHead(204).end();
  const file = normalize(join(root, pathname === '/' ? 'index.html' : pathname.slice(1)));
  if (!file.startsWith(root) || !statSafe(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': mime[file.slice(file.lastIndexOf('.'))] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
function statSafe(file) { try { return statSync(file).isFile(); } catch { return false; } }

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(`${msg.text()}${msg.location().url ? ` [${msg.location().url}]` : ''}`); });
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.WilayaCatalog && typeof window.WilayaCatalog.resolve === 'function');
    const checks = await page.evaluate(() => {
      const aliases = ['الجزائر', 'ولاية الجزائر', '16 - الجزائر', 'Alger', 'Oran', 'وادي سوف', 'تامنغست', 'مسيلة', 'توقرت', 'إن صالح', 'إن قزام', 'ايليزي'];
      const expected = ['الجزائر العاصمة', 'الجزائر العاصمة', 'الجزائر العاصمة', 'الجزائر العاصمة', 'وهران', 'الوادي', 'تمنراست', 'المسيلة', 'تقرت', 'عين صالح', 'عين قزام', 'إليزي'];
      const resolved = aliases.map(x => window.WilayaCatalog.resolve(x).name);
      const unknown = window.WilayaCatalog.resolve('البرج');
      return { resolved, expected, unknown: { known: unknown.known, value: unknown.value }, officialCount: window.WilayaCatalog.names.length };
    });
    if (JSON.stringify(checks.resolved) !== JSON.stringify(checks.expected)) throw new Error(`alias mismatch: ${JSON.stringify(checks)}`);
    if (checks.unknown.known || checks.officialCount !== 69) throw new Error(`unknown/count mismatch: ${JSON.stringify(checks)}`);
    for (const width of [360, 390, 768, 1365]) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) throw new Error(`horizontal overflow at ${width}px`);
    }
    await page.evaluate(() => {
      rec = [
        {id:'repeat-a',plate:'00001.001.01',date:'2026-12-07',dest:'الوادي',qty:1,price:''},
        {id:'repeat-b',plate:'0000100101',date:'2026-12-07',dest:'وهران',qty:2,price:''},
        {id:'next-day',plate:'00001-001-01',date:'2026-12-08',dest:'وهران',qty:2,price:''},
        {id:'single',plate:'00002.001.01',date:'2026-12-08',dest:'الوادي',qty:3,price:''}
      ];
      prevIds = new Set(rec.map(r => r.id));
      draw(); tab('r');
    });
    const sourceSnapshot = await page.evaluate(() => JSON.stringify(rec.map(r => [r.id, r.plate, r.date])));
    await page.locator('#dupPlateFilter').selectOption('duplicates');
    const duplicates = await page.locator('#tb tbody tr').allTextContents();
    if (duplicates.length !== 2 || !duplicates.join(' ').includes('00001.001.01') || !duplicates.join(' ').includes('0000100101')) throw new Error(`same-day duplicate filter mismatch: ${JSON.stringify(duplicates)}`);
    await page.locator('#dupPlateFilter').selectOption('unique');
    const unique = await page.locator('#tb tbody tr').allTextContents();
    if (unique.length !== 2 || !unique.join(' ').includes('00001-001-01') || !unique.join(' ').includes('00002.001.01')) throw new Error(`unique-per-day filter mismatch: ${JSON.stringify(unique)}`);
    await page.locator('#dupPlateFilter').selectOption('all');
    if (await page.evaluate(() => JSON.stringify(rec.map(r => [r.id, r.plate, r.date]))) !== sourceSnapshot) throw new Error('duplicate filter changed stored truck records');
    await page.evaluate(() => {
      tab('e');
      $('#mdt').value = '2026-12-07'; $('#mpl').value = '00001 001 01';
      $('#mds').value = 'الوادي'; $('#mq').value = '5'; chk();
    });
    const manualStatus = await page.locator('#mst').textContent();
    if (manualStatus.includes('صيغة غير معتادة') || await page.locator('#ma').isDisabled()) throw new Error(`accepted format incorrectly rejected: ${manualStatus}`);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#ma').click();
    const preserved = await page.evaluate(() => rec.find(r => r.plate === '00001 001 01'));
    if (!preserved || preserved.date !== '2026-12-07' || preserved.qty !== 5) throw new Error(`manual plate text/record not preserved: ${JSON.stringify(preserved)}`);
    await page.locator('#f').setInputFiles({
      name: 'same-day-review.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('ترقيم الشاحنة,الوجهة,الكمية الموزونة,التاريخ\n00001.001.01,الوادي,7,2026-12-07\n00001.001.01,الوادي,9,2026-12-09\n00001.001.01,الوادي,1,2026-12-07\n', 'utf8')
    });
    await page.locator('#importPreview').waitFor({ state: 'visible' });
    if (await page.locator('#confirmImport').isEnabled()) throw new Error('import allowed before conflict review acknowledgement');
    if (!(await page.locator('#importErrors').innerText()).includes('اختلاف الكمية')) throw new Error('same-day conflict was not shown in import preview');
    await page.locator('#ackImportConflicts').check();
    if (await page.locator('#confirmImport').isDisabled()) throw new Error('import confirmation stayed disabled after conflict acknowledgement');
    await page.locator('#confirmImport').click();
    await page.locator('#importPreview').waitFor({ state: 'hidden' });
    const imported = await page.evaluate(() => rec.filter(r => r.date === '2026-12-09' && r.plate === '00001.001.01'));
    if (imported.length !== 1 || imported[0].qty !== 9) throw new Error(`new-day import not accepted: ${JSON.stringify(imported)}`);
    if (!(await page.locator('#rep').innerText()).includes('تحتاج مراجعة أو تصحيحاً')) throw new Error('post-import review rows are not visible');
    if (errors.length) throw new Error(`console/page errors: ${errors.join(' | ')}`);
    console.log('PASS UI: aliases, unknown destination, 69-count, responsive layout, same-day duplicate filter, original plate preservation, and import conflict review');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => { console.error(err.stack || err); process.exitCode = 1; });
