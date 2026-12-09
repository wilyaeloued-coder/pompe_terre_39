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
  const before = await page.locator('#st').innerText();
  const dayRows = await page.locator('#dm tbody tr').count();
  const day8 = page.locator('#dm tbody tr[data-d="2026-12-08"]');
  const day8Text = await day8.innerText();
  page.once('dialog', dialog => dialog.accept());
  await day8.locator('[data-day-delete]').click();
  const after = await page.locator('#st').innerText();
  const remaining = await page.locator('#tb tbody tr').count();

  await context.clearCookies();
  await page.evaluate(() => localStorage.clear());
  const csv = ['الرقم,التاريخ,ترقيم الشاحنة,الوجهة,الكمية الموزونة/قنطار,السعر', '1,2026-12-08,01374.291.43,الوادي,10,', 'المجموع حسب الوجهة,,,,10,'].join('\n');
  await page.locator('#f').setInputFiles({ name: 'حصيلة.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const preview = await page.locator('#importSummary').innerText();
  const result = { before, dayRows, day8Text, after, remaining, preview, errors };
  console.log(JSON.stringify(result, null, 2));
  if (dayRows !== 2 || !day8Text.includes('15') || remaining !== 1 || !after.includes('7') || !preview.includes('صفوف إجمالي مستبعدة') || !preview.includes('1') || errors.length) process.exitCode = 1;
  await browser.close();
})();
