const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle' });
  await page.click('button[data-t="e"]');
  await page.fill('#mdt', '2026-12-08');
  await page.fill('#mpl', '01374 291 43');
  await page.fill('#mds', 'أفلو');
  await page.fill('#mq', '12.5');
  const beforePlate = await page.inputValue('#mpl');
  const beforeWarning = await page.locator('#mst').innerText();
  await page.click('#ma');
  const firstRows = await page.locator('#tb tbody tr').count();
  await page.fill('#mdt', '2026-12-08');
  await page.fill('#mpl', '01374.291.43');
  await page.fill('#mds', 'بريكة');
  await page.fill('#mq', '2');
  const duplicateDisabled = await page.locator('#ma').isDisabled();
  await page.fill('#mdt', '2026-12-09');
  await page.fill('#mq', '2');
  const nextDayDisabled = await page.locator('#ma').isDisabled();
  const result = {
    beforePlate,
    beforeWarning,
    firstRows,
    duplicateDisabled,
    nextDayDisabled,
    errors,
    viewport: await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))
  };
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})();
