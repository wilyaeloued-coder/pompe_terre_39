const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const records = Array.from({ length: 20000 }, (_, i) => ({ id: 'p' + i, plate: String(10000 + (i % 90000)).slice(-5) + '.' + String(i % 1000).padStart(3, '0') + '.' + String(i % 100).padStart(2, '0'), date: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, dest: i % 2 ? 'أفلو' : 'بريكة', qty: (i % 100) + 1, price: '' }));
  const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(data => localStorage.setItem('shp4', JSON.stringify({ v: 7, ts: Date.now(), rec: data })), records);
  const start = Date.now();
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle', timeout: 30000 });
  const elapsedMs = Date.now() - start;
  const count = await page.locator('#tb tbody tr').count();
  const result = { elapsedMs, renderedRows: count, errors };
  console.log(JSON.stringify(result, null, 2));
  if (errors.length || elapsedMs > 10000 || count === 0) process.exitCode = 1;
  await browser.close();
})();
