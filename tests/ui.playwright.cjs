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
    page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('403 (Forbidden)')) errors.push(`${msg.text()}${msg.location().url ? ` [${msg.location().url}]` : ''}`); });
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.WilayaCatalog && typeof window.WilayaCatalog.resolve === 'function');

    if (await page.locator('#dashboardDetails').evaluate(e => e.open)) throw new Error('detailed dashboard should be collapsed by default');
    const syncHeight = await page.locator('#cs').evaluate(e => e.getBoundingClientRect().height);
    if (syncHeight < 48) throw new Error(`prominent sync button is too short: ${syncHeight}px`);
    await page.locator('#drawerToggle').click();
    await page.waitForFunction(() => !document.querySelector('#drawerRoot').hidden && document.querySelector('#drawerRoot').classList.contains('open'));
    if (await page.locator('#drawerToggle').getAttribute('aria-expanded') !== 'true') throw new Error('drawer expanded state was not announced');
    const kpiColumns = await page.locator('#st').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
    if (kpiColumns !== 2) throw new Error(`phone KPI grid should use two columns, got ${kpiColumns}`);
    await page.locator('#drawerBackdrop').click({ position: { x: 386, y: 300 } });
    await page.waitForFunction(() => document.querySelector('#drawerRoot').hidden);
    await page.locator('#drawerToggle').click();
    await page.locator('#openAnalytics').click();
    await page.waitForFunction(() => document.querySelector('#drawerRoot').hidden && document.querySelector('#dashboardDetails').open);
    await page.locator('#dashboardDetails > summary').click();
    if (await page.locator('#dashboardDetails').evaluate(e => e.open)) throw new Error('detailed dashboard did not collapse');
    await page.locator('#dashboardDetails > summary').click();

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
      rec=[{id:'refresh-now',plate:'٠٠٠١٢\u200f،٣٤٥؛٦٧',date:'2026-12-07',dest:'الوادي',qty:'1.005',price:'72.00'}];
      prevIds=new Set(rec.map(r=>r.id));save();
    });
    let immediateAudit=await page.locator('#auditResult').innerText();
    if (!immediateAudit.includes('1.005') || !(await page.locator('#st').innerText()).includes('1')) throw new Error(`save() failed to immediately refresh the dashboard/audit: ${immediateAudit}`);
    await page.evaluate(() => { rec[0].qty='2.675';save(); });
    immediateAudit=await page.locator('#auditResult').innerText();
    if (!immediateAudit.includes('2.675')) throw new Error(`edit failed to refresh exact audit values immediately: ${immediateAudit}`);
    await page.evaluate(() => { rec=[];save(); });
    if (!(await page.locator('#auditResult').innerText()).includes('0') || !(await page.locator('#st').innerText()).includes('0')) throw new Error('delete failed to refresh dashboard/audit immediately');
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
    if (unique.length !== 2 || !unique.some(x => x.includes('00001-001-01')) || !unique.some(x => x.includes('00002.001.01'))) throw new Error(`unique filter mismatch: ${JSON.stringify(unique)}`);
    await page.locator('#dupPlateFilter').selectOption('all');
    if (await page.evaluate(() => JSON.stringify(rec.map(r => [r.id, r.plate, r.date]))) !== sourceSnapshot) throw new Error('duplicate filter changed stored truck records');
    await page.evaluate(() => {
      rec = [
        {id:'exact-low',plate:'00003.001.01',date:'2026-12-07',dest:'الوادي',qty:'9007199254740993.125',price:''},
        {id:'exact-mid',plate:'00004.001.01',date:'2026-12-08',dest:'وهران',qty:'9007199254740993.15',price:''},
        {id:'exact-high',plate:'00005.001.01',date:'2026-12-09',dest:'ورقلة',qty:'9007199254740993.2',price:''}
      ];
      prevIds = new Set(rec.map(r => r.id));
      draw();
    });
    await page.locator('#rqMin').fill('9007199254740993.15');
    await page.waitForTimeout(350);
    let filteredQty = await page.locator('#tb tbody tr td:nth-child(5)').allTextContents();
    if (filteredQty.length !== 2 || !filteredQty.includes('9007199254740993.15') || !filteredQty.includes('9007199254740993.2')) throw new Error(`exact lower quantity filter failed: ${JSON.stringify(filteredQty)}`);
    await page.locator('button[data-sort="qty"]').click();
    if (await page.locator('th[data-s="qty"]').getAttribute('aria-sort') !== 'ascending') throw new Error('quantity sort direction is not announced as ascending');
    filteredQty = await page.locator('#tb tbody tr td:nth-child(5)').allTextContents();
    if (filteredQty.join('|') !== '9007199254740993.15|9007199254740993.2') throw new Error(`exact ascending quantity sort failed: ${JSON.stringify(filteredQty)}`);
    await page.locator('button[data-sort="qty"]').click();
    filteredQty = await page.locator('#tb tbody tr td:nth-child(5)').allTextContents();
    if (filteredQty.join('|') !== '9007199254740993.2|9007199254740993.15') throw new Error(`exact descending quantity sort failed: ${JSON.stringify(filteredQty)}`);
    await page.locator('#rqMax').fill('9007199254740993.15');
    await page.waitForTimeout(350);
    filteredQty = await page.locator('#tb tbody tr td:nth-child(5)').allTextContents();
    if (filteredQty.join('|') !== '9007199254740993.15') throw new Error(`exact upper quantity filter failed: ${JSON.stringify(filteredQty)}`);
    await page.locator('#rqMin').fill('not-a-number');
    await page.waitForTimeout(350);
    if (!(await page.locator('#qtyFilterNote').innerText()).includes('غير صالحة') || await page.locator('#tb tbody tr').count() !== 0) throw new Error('invalid quantity bound was not rejected visibly');
    await page.locator('#rqMin').fill('5'); await page.locator('#rqMax').fill('2'); await page.waitForTimeout(350);
    if (!(await page.locator('#qtyFilterNote').innerText()).includes('أكبر من الحد الأقصى') || await page.locator('#tb tbody tr').count() !== 0) throw new Error('reversed quantity bounds were not rejected visibly');
    await page.locator('#clearSearch').click();
    if (await page.locator('#tb tbody tr').count() !== 3 || !(await page.locator('#recordSummary').innerText()).includes('27,021,597,764,222,979.475')) throw new Error('exact result count/total summary failed');
    await page.evaluate(() => { rec.push({id:'review-zero',plate:'00005.001.01',date:'2026-12-09',dest:'الوادي',qty:'0',price:''},{id:'review-bad-date',plate:'00006.001.01',date:'2026-02-30',dest:'ورقلة',qty:'5',price:''}); draw(); });
    const reviewRows = await page.locator('#tb tbody tr').allTextContents();
    const reviewSummary = await page.locator('#recordSummary').innerText();
    const badQtyTitle = await page.locator('#tb tbody tr').filter({hasText:'00005.001.01'}).locator('td:nth-child(5) span').getAttribute('title');
    const badDateTitle = await page.locator('#tb tbody tr').filter({hasText:'00006.001.01'}).locator('td:nth-child(2) span').getAttribute('title');
    if (reviewRows.length !== 5 || !reviewSummary.includes('للمراجعة 2') || !reviewSummary.includes('27,021,597,764,222,979.475') || !badQtyTitle?.includes('غير موجبة') || !badDateTitle?.includes('غير صالح')) throw new Error(`invalid rows must remain visible without affecting exact totals: ${JSON.stringify({reviewRows,reviewSummary,badQtyTitle,badDateTitle})}`);
    await page.evaluate(async () => {
      rec = [{id:'base',plate:'00001.001.01',date:'2026-12-07',dest:'الوادي',qty:'1.0050000000000001',price:''}];
      draw();
      const rows = [
        {plate:'0000100101',date:'2026-12-07',dest:'الوادي',qty:'1.005000000000000100',price:''},
        {plate:'00001 - 001 - 01',date:'2026-12-07',dest:'ورقلة',qty:'2.0050000000000001',price:'72'},
        {plate:'00001.001.01',date:'2026-12-08',dest:'الوادي',qty:'3.12500000000000001',price:''}
      ];
      await imp([new File([JSON.stringify(rows)], 'conflicts.json', {type:'application/json'})]);
    });
    const previewText = await page.locator('#importSummary').innerText();
    if (!previewText.includes('عمليات مختلفة ستُحفظ للمراجعة') || !previewText.includes('1')) throw new Error(`conflict preview missing: ${previewText}`);
    if (!previewText.includes('لم يُضف أي سجل من هذا الملف بعد') || !previewText.includes('حتى السجلات غير المتعارضة')) throw new Error(`import acknowledgment warning missing: ${previewText}`);
    const previewConflictRows = await page.locator('#importSummary table tbody tr').count();
    if (previewConflictRows !== 1) throw new Error(`expected one conflict preview row, got ${previewConflictRows}`);
    if (!previewText.includes('اختلاف الوجهة') || !previewText.includes('اختلاف الكمية') || !previewText.includes('اختلاف السعر')) throw new Error(`conflict reason missing: ${previewText}`);
    if (!(await page.locator('#confirmImport').isDisabled())) throw new Error('import confirm should require conflict acknowledgment');
    await page.locator('#ackImportConflicts').check();
    await page.locator('#confirmImport').click();
    const importReport = await page.locator('#rep').innerText();
    if (!importReport.includes('عمليات مختلفة محفوظة للمراجعة') || !importReport.includes('اختلاف الوجهة')) throw new Error(`post-import conflict report missing: ${importReport}`);
    const imported = await page.evaluate(() => rec.map(r => [r.date, r.qty]));
    if (imported.length !== 3 || imported[0][1] !== '1.0050000000000001' || imported[1][1] !== '2.0050000000000001' || imported[2][1] !== '3.12500000000000001') throw new Error(`exact quantities or duplicate handling mismatch: ${JSON.stringify(imported)}`);
    await page.evaluate(() => tab('e'));
    await page.locator('#mdt').fill('2026-12-07');
    await page.locator('#mpl').fill('00001.001.01');
    await page.locator('#mds').fill('ورقلة');
    await page.locator('#mq').fill('4.25');
    let manualDialogMessage = '';
    page.once('dialog', dialog => { manualDialogMessage = dialog.message(); dialog.accept(); });
    await page.locator('#ma').click({timeout:5000});
    if (!manualDialogMessage.includes('عمليات مختلفة بهذا الترقيم')) throw new Error(`unexpected manual conflict dialog: ${manualDialogMessage}`);
    if (await page.evaluate(() => rec.length) !== 4) throw new Error('confirmed manual distinct operation was not saved');
    await page.locator('#jf').setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([{plate:'00003.004.02',date:'2026-12-09',dest:'ورقلة',qty:'999999999999999999999.00000000000000001'}]))});
    await page.waitForFunction(() => rec.some(r => r.plate === '00003.004.02'));
    const restoredQuantity = await page.evaluate(() => rec.find(r => r.plate === '00003.004.02').qty);
    if (restoredQuantity !== '999999999999999999999.00000000000000001') throw new Error(`JSON restore lost exact quantity: ${restoredQuantity}`);
    let cloudMeta=null, cloudV2=null;
    const legacyCloud={rec:[{id:'legacy-record',plate:'00005.001.01',date:'2026-12-09',dest:'الوادي',qty:'2.5',price:''}],del:{'deleted-record':1765300000000}};
    let patchCount=0, markerAfterPatch=false, denyNextRead=false;
    const requests=[];
    let resolveMigration;
    const migrationDone=new Promise(resolve=>{resolveMigration=resolve});
    await page.route('https://sync-test.invalid/**', async route => {
      const request=route.request(), method=request.method(), url=new URL(request.url()), origin=request.headers().origin||'*';
      const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'OPTIONS,GET,PATCH,PUT','Access-Control-Allow-Headers':'content-type','Access-Control-Expose-Headers':'ETag'};
      if (method==='OPTIONS') return route.fulfill({status:204,headers:cors});
      if (method==='GET' && denyNextRead && url.pathname.endsWith('/shp2/meta.json')) {
        denyNextRead=false;
        return route.fulfill({status:403,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify({error:'Permission denied'})});
      }
      if (method==='GET') {
        const value=url.pathname.endsWith('/shp2/meta.json')?cloudMeta:url.pathname.endsWith('/shp2.json')?cloudV2:url.pathname.endsWith('/shp.json')?legacyCloud:null;
        requests.push({method,path:url.pathname});
        return route.fulfill({status:200,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify(value)});
      }
      if (method==='PATCH' && url.pathname.endsWith('/shp2.json')) {
        patchCount++; requests.push({method,path:url.pathname,body:request.postDataJSON()});
        cloudV2=cloudV2||{};
        for (const [path,value] of Object.entries(request.postDataJSON())) {
          const [group,key]=path.split('/'); cloudV2[group]=cloudV2[group]||{};
          if (value===null) delete cloudV2[group][key]; else cloudV2[group][key]=value;
        }
        return route.fulfill({status:200,headers:cors,body:'null'});
      }
      if (method==='PUT' && url.pathname.endsWith('/shp2/meta.json')) {
        requests.push({method,path:url.pathname,body:request.postDataJSON()});
        cloudMeta=request.postDataJSON(); markerAfterPatch=patchCount>0;
        if (cloudMeta.ready) resolveMigration();
        return route.fulfill({status:200,headers:cors,body:'null'});
      }
      return route.fulfill({status:405,headers:cors,body:'{}'});
    });
    await page.evaluate(() => {
      const local=[{id:'sync-local',plate:'00004.001.01',date:'2026-12-10',dest:'الوادي',qty:'7.125',price:''}];
      localStorage.setItem('shpcfg',JSON.stringify({key:'test-key',url:'https://sync-test.invalid',rt:'test-refresh',idt:'test-id-token',exp:Date.now()+3600000,uid:'test-user',email:'sync-test@example.test'}));
      localStorage.setItem('shp4',JSON.stringify({v:7,ts:Date.now(),rec:local,del:{}}));localStorage.setItem('shpsyncdirty','1');
    });
    await page.reload({waitUntil:'networkidle'});
    await page.waitForFunction(() => document.querySelector('#syncTitle').textContent==='تهيئة المزامنة الجديدة');
    let migrationConfirm='';page.once('dialog',dialog=>{migrationConfirm=dialog.message();dialog.accept()});
    await page.locator('#cs').click();
    await Promise.race([migrationDone,new Promise((_,reject)=>setTimeout(()=>reject(new Error('mocked Firebase migration timed out')),10000))]);
    const savedRecord=Object.values(cloudV2.records||{}).find(r=>r.id==='sync-local');
    const migratedRecord=Object.values(cloudV2.records||{}).find(r=>r.id==='legacy-record');
    if (!markerAfterPatch || patchCount!==1 || !savedRecord || savedRecord.qty!=='7.125' || !migratedRecord || migratedRecord.qty!=='2.5' || !Object.values(cloudV2.deleted||{}).includes(1765300000000) || !migrationConfirm.includes('حدّث التطبيق')) throw new Error(`mocked Firebase batch migration mismatch: ${JSON.stringify({patchCount,markerAfterPatch,cloudMeta,cloudV2,migrationConfirm,requests})}`);
    const markerIndex=requests.findIndex(x=>x.method==='PUT'&&x.path.endsWith('/shp2/meta.json'));
    const patchIndex=requests.findIndex(x=>x.method==='PATCH'&&x.path.endsWith('/shp2.json'));
    if (patchIndex<0 || markerIndex<patchIndex) throw new Error('migration marker must be written after all data batches');
    denyNextRead=true;let syncErrorAlert='';page.once('dialog',dialog=>{syncErrorAlert=dialog.message();dialog.accept()});await page.locator('#cs').click();
    await page.waitForFunction(()=>document.querySelector('#syncTitle').textContent==='تعذّرت المزامنة');
    if (!syncErrorAlert.includes('Permission denied') || !(await page.locator('#syncMeta').innerText()).includes('Permission denied')) throw new Error(`Firebase error detail not exposed: ${syncErrorAlert}`);
    if (errors.length) throw new Error(`console/page errors: ${errors.join(' | ')}`);
    console.log('PASS UI: precise audits/imports, mobile drawer, guarded Firebase batch migration, tombstones, and permission diagnostics');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => { console.error(err.stack || err); process.exitCode = 1; });
