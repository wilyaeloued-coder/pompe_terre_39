const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  const old = [{ id: 'legacy', plate: '0137429143', date: '2026-12-08', dest: 'أفلو', qty: 12.5, price: '' }];
  await page.addInitScript(data => localStorage.setItem('shp4', JSON.stringify({ v: 7, ts: Date.now(), rec: data })), old);
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle' });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('shp4')).rec);
  const result = { storedPlate: stored[0].plate, count: stored.length, qty: stored[0].qty, migrationButton: await page.locator('#migratePlates').count() };
  console.log(JSON.stringify(result, null, 2));
  if (result.storedPlate !== '0137429143' || result.count !== 1 || result.qty !== 12.5 || result.migrationButton !== 1) process.exitCode = 1;
  await browser.close();
})();
