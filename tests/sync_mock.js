const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = 'https://pompe39-79a21-default-rtdb.firebaseio.com';
async function run(localDest, dirty, remoteDest) {
  const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const context = await browser.newContext();
  const page = await context.newPage();
  let puts = [];
  await page.route(`${base}/**`, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: { ETag: '"v1"', 'Access-Control-Expose-Headers': 'ETag', 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }, body: JSON.stringify({ rec: [{ id: 'same', plate: '01374.291.43', date: '2026-12-08', dest: remoteDest, qty: 5, price: '' }], del: [] }) });
    puts.push({ headers: route.request().headers(), body: route.request().postDataJSON() });
    return route.fulfill({ status: 200, body: '{}' });
  });
  await page.addInitScript(({ localDest, dirty }) => {
    localStorage.setItem('shpcfg', JSON.stringify({ key: 'test', url: 'https://pompe39-79a21-default-rtdb.firebaseio.com', rt: 'refresh', idt: 'token', exp: Date.now() + 3600000, uid: 'u', email: 'test@example.com' }));
    localStorage.setItem('shp4', JSON.stringify({ v: 7, ts: Date.now(), rec: [{ id: 'same', plate: '01374.291.43', date: '2026-12-08', dest: localDest, qty: 5, price: '' }] }));
    localStorage.setItem('shpsyncdirty', dirty ? '1' : '0');
  }, { localDest, dirty });
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('shp4')).rec[0].dest);
  await browser.close();
  return { stored, puts };
}
(async () => {
  const clean = await run('محلي قديم', false, 'سحابي أحدث');
  const dirty = await run('محلي معدّل', true, 'سحابي قديم');
  const result = { clean, dirty };
  console.log(JSON.stringify(result, null, 2));
  if (clean.stored !== 'سحابي أحدث' || dirty.stored !== 'محلي معدّل' || !dirty.puts.length || !dirty.puts[0].headers['if-match']) process.exitCode = 1;
})();
