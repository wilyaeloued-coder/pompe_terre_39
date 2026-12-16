const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push('console: ' + m.text()); });
  await page.addInitScript(() => {
    const rec = [
      { id: 'a', plate: '01374.291.43', date: '2026-12-08', dest: 'الوادي', qty: 10, price: '' },
      { id: 'b', plate: '02345.111.22', date: '2026-12-08', dest: 'بسكرة', qty: 5, price: '' },
      { id: 'c', plate: '03333.222.11', date: '2026-12-09', dest: 'الوادي', qty: 7, price: '' }
    ];
    localStorage.setItem('shp4', JSON.stringify({ v: 7, ts: Date.now(), rec, del: {} }));
  });
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle' });
  await page.locator('details.tools').first().evaluate(el => { el.open = true; });
  const downloadPromise = page.waitForEvent('download');
  await page.click('#xl');
  const download = await downloadPromise;
  const path = '/tmp/pompe-roundtrip.xlsx';
  await download.saveAs(path);
  const importContext = await browser.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true });
  const importPage = await importContext.newPage();
  await importPage.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle' });
  await importPage.locator('#f').setInputFiles(path);
  const preview = await importPage.locator('#importSummary').innerText();
  const result = { path, preview, errors };
  console.log(JSON.stringify(result, null, 2));
  if (!preview.includes('3\nصفوف صالحة للإضافة') || !preview.includes('0\nصفوف إجمالي مستبعدة') || errors.length) process.exitCode = 1;
  await importContext.close();
  await browser.close();
})();
