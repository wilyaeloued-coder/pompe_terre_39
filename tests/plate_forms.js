const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle' });
  await page.click('button[data-t="e"]');
  const forms = ['01374 291 43', '01374.291.43', '01374-291-43', '٠١٣٧٤ ٢٩١ ٤٣', '0137429143', '1374.291.43'];
  for (let i = 0; i < forms.length; i++) {
    await page.fill('#mdt', `2026-12-${String(10 + i).padStart(2, '0')}`);
    await page.fill('#mpl', forms[i]);
    await page.fill('#mds', 'أفلو');
    await page.fill('#mq', '1');
    await page.click('#ma');
  }
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('shp4')).rec.map(r => r.plate));
  const expected = ['01374.291.43','01374.291.43','01374.291.43','01374.291.43','01374.291.43','1374.291.43'];
  const result = { forms, records, errors, count: records.length };
  console.log(JSON.stringify(result, null, 2));
  if (errors.length || JSON.stringify(records) !== JSON.stringify(expected)) process.exitCode = 1;
  await browser.close();
})();
