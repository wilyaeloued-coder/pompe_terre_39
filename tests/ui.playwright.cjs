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
    if (errors.length) throw new Error(`console/page errors: ${errors.join(' | ')}`);
    console.log('PASS UI: Playwright aliases, unknown destination, 69-count, console, and responsive-width checks');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => { console.error(err.stack || err); process.exitCode = 1; });
