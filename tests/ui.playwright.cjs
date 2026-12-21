const { chromium } = require('playwright');
const { createServer, get } = require('http');
const { readFileSync, statSync, realpathSync, writeFileSync, unlinkSync } = require('fs');
const { join, resolve, relative, sep, isAbsolute, basename } = require('path');

const root = realpathSync(join(__dirname, '..'));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const outsideRoot = value => value === '..' || value.startsWith('..' + sep) || isAbsolute(value);
const server = createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent((req.url || '/').split('?')[0]); }
  catch { return res.writeHead(400).end(); }
  if (pathname === '/favicon.ico') return res.writeHead(204).end();
  const file = resolve(root, pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''));
  if (outsideRoot(relative(root, file)) || !statSafe(file)) return res.writeHead(404).end();
  const realFile = realpathSafe(file);
  if (!realFile || outsideRoot(relative(root, realFile))) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': mime[realFile.slice(realFile.lastIndexOf('.'))] || 'application/octet-stream' });
  res.end(readFileSync(realFile));
});
function statSafe(file) { try { return statSync(file).isFile(); } catch { return false; } }
function realpathSafe(file) { try { return realpathSync(file); } catch { return null; } }

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const outsideFile = `${root}_outside_${process.pid}.txt`;
  writeFileSync(outsideFile, 'path traversal sentinel');
  try {
    const status = await new Promise((resolve, reject) => get({ hostname: '127.0.0.1', port, path: `/..%2f${basename(outsideFile)}` }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); }).on('error', reject));
    if (status !== 404) throw new Error(`test server path traversal was not blocked: HTTP ${status}`);
  } finally { try { unlinkSync(outsideFile); } catch {} }
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('403 (Forbidden)')) errors.push(`${msg.text()}${msg.location().url ? ` [${msg.location().url}]` : ''}`); });
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
    await page.locator('#accessCode').fill('WRONG');
    await page.locator('#loginButton').click();
    if (!(await page.locator('#loginStatus').innerText()).includes('غير صحيح') || await page.locator('.app').isVisible()) throw new Error('invalid access code was accepted');
    await page.locator('#accessCode').fill('ELOUED39');
    await page.locator('#loginButton').click();
    if (!(await page.locator('.app').isVisible()) || await page.locator('#loginScreen').isVisible()) throw new Error('valid access code did not unlock the app');
    if (!(await page.locator('#logoutSync').isVisible()) || !(await page.locator('#logoutSync').isDisabled())) throw new Error('sync logout button should be visible but disabled before account connection');
    if (await page.evaluate(() => window.POMPE_SUPABASE_URL) !== 'https://zkwqrmnnqvrclgmazgzc.supabase.co') throw new Error('Supabase URL is not configured');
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
    await page.setViewportSize({width:390,height:844});
    await page.locator('#menuBtn').click();
    if ((await page.locator('#sideDrawer').getAttribute('aria-hidden')) !== 'false' || !(await page.locator('#sideDrawer').isVisible())) throw new Error('mobile side drawer did not open');
    const drawerBox=await page.locator('#sideDrawer').boundingBox();
    if (!drawerBox || drawerBox.width < 380) throw new Error(`mobile side drawer does not cover the viewport: ${JSON.stringify(drawerBox)}`);
    await page.locator('#sideDrawer [data-side-t=\"r\"]').click();
    if (!(await page.locator('#s-r').isVisible())) throw new Error('side drawer navigation failed');
    await page.evaluate(() => tab('d'));
    if (await page.locator('#s-d .dashboard-secondary').first().isVisible()) throw new Error('mobile dashboard details should be collapsed initially');
    await page.locator('#dashboardDetails').click();
    if (!(await page.locator('#s-d .dashboard-secondary').first().isVisible())) throw new Error('mobile dashboard details did not open');
    await page.locator('#dashboardDetails').click();
    await page.setViewportSize({width:1365,height:844});
    await page.evaluate(() => {
      rec=[{id:'refresh-now',plate:'٠٠٠١٢\u200f،٣٤٥؛٦٧',date:'2026-12-07',dest:'الوادي',qty:'1.005',price:'72.00'}];
      prevIds=new Set(rec.map(r=>r.id));save();
    });
    let immediateAudit=await page.locator('#st').innerText();
    if (!immediateAudit.includes('1') || !immediateAudit.includes('1.005')) throw new Error(`save() failed to immediately refresh the dashboard: ${immediateAudit}`);
    await page.evaluate(() => { rec[0].qty='2.675';save(); });
    immediateAudit=await page.locator('#st').innerText();
    if (!immediateAudit.includes('2.675')) throw new Error(`edit failed to refresh exact dashboard values immediately: ${immediateAudit}`);
    await page.evaluate(() => { rec=[];save(); });
    if (!(await page.locator('#st').innerText()).includes('0')) throw new Error('delete failed to refresh dashboard immediately');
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
    const officialDashboard = await page.locator('#st').innerText();
    if (!officialDashboard.includes('2') || !officialDashboard.includes('5')) throw new Error(`same-day conflict leaked into official dashboard totals: ${officialDashboard}`);
    const sourceSnapshot = await page.evaluate(() => JSON.stringify(rec.map(r => [r.id, r.plate, r.date])));
    await page.locator('#plateSearch').fill('00002-001-01');
    await page.waitForTimeout(350);
    const plateSearchRows = await page.locator('#tb tbody tr').allTextContents();
    if (plateSearchRows.length !== 1 || !plateSearchRows[0].includes('00002.001.01')) throw new Error(`truck plate search failed: ${JSON.stringify(plateSearchRows)}`);
    await page.locator('#clearSearch').click();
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
        {id:'print-a',plate:'00003.001.01',date:'2026-12-07',dest:'الوادي',qty:1,price:''},
        {id:'print-b',plate:'00004.001.01',date:'2026-12-07',dest:'وهران',qty:2,price:''},
        {id:'print-next',plate:'00005.001.01',date:'2026-12-08',dest:'وهران',qty:2,price:''}
      ];
      prevIds = new Set(rec.map(r => r.id));
      draw(); tab('r');
      document.querySelector('#period').value='day';
      document.querySelector('#day').value='2026-12-07';
      document.querySelector('#state').value='الوادي';
      window.__printCapture=null;
      Object.defineProperty(window,'print',{configurable:true,value:()=>{window.__printCapture={title:document.title,html:document.querySelector('#pv').innerHTML,sections:[...document.querySelectorAll('#pv .pg')].map(s=>({type:s.classList.contains('shipment-detail')?'detail':s.classList.contains('wilaya-summary')?'summary':'other',date:s.dataset.reportDate,html:s.innerHTML}))};}});
    });
    await page.locator('details.tools').first().locator('summary').click();
    await page.locator('#pt').click();
    const printReport=await page.evaluate(()=>window.__printCapture);
    if(!printReport) throw new Error(`print handler exited before printing: ${JSON.stringify(await page.evaluate(()=>({period:document.querySelector('#period').value,day:document.querySelector('#day').value,state:document.querySelector('#state').value,toast:document.querySelector('#toast')?.textContent,pv:document.querySelector('#pv').innerHTML.slice(0,200),rows:rec.map(r=>({date:r.date,reportable:reportable(r),validDate:validImportDate(r.date),qty:positiveDecimal(r.qty),inRange:inRange(r,'2026-12-07','2026-12-07')}))})))}`);
    if(printReport.title!==''||!printReport.html.includes('00003.001.01')||!printReport.html.includes('00004.001.01')||printReport.html.includes('Pompe Terre 39')||printReport.html.includes('نظام متابعة الشاحنات المدقق')||printReport.html.includes('print-logo')) throw new Error(`daily print branding/content mismatch: ${JSON.stringify(printReport)}`);
    if(printReport.sections.length!==2||printReport.sections[0].type!=='detail'||printReport.sections[1].type!=='summary'||printReport.sections.some(s=>s.date!=='2026-12-07')) throw new Error(`daily print page structure mismatch: ${JSON.stringify(printReport.sections.map(s=>[s.type,s.date]))}`);
    if(!printReport.sections[0].html.includes('وهران')||!printReport.sections[1].html.includes('وهران')||!printReport.sections[1].html.includes('الوادي')) throw new Error('daily print failed to include all wilayas while a single-wilaya filter was selected');
    if(!await page.evaluate(()=>document.querySelector('style').textContent.includes('@page{size:A4;margin:0}'))) throw new Error('print margins may show browser-generated title/date/time headers');
    if(await page.title()!=='Pompe Terre 39 | نظام متابعة الشحنات المدقق') throw new Error('application page title was not restored after printing');
    await page.evaluate(() => {
      document.querySelector('#period').value='all';
      document.querySelector('#state').value='';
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
    const reviewCenterText = await page.locator('#reviewCenter').innerText();
    const reviewEditCount = await page.locator('#reviewCenter .review-edit').count();
    const reviewConfirmCount = await page.locator('#reviewCenter .review-confirm').count();
    if (!reviewCenterText.includes('حالات تحتاج مراجعة') || reviewEditCount < 2 || reviewConfirmCount < 1) throw new Error(`review center missing: ${reviewCenterText}`);
    await page.setViewportSize({width:390,height:844});
    const mobileReviewLayout = await page.locator('#reviewCenter .review-record').first().evaluate(el => ({columns: getComputedStyle(el).gridTemplateColumns.split(' ').length, buttonHeight: parseFloat(getComputedStyle(el.querySelector('.review-actions button')).minHeight)}));
    if (mobileReviewLayout.columns !== 1 || mobileReviewLayout.buttonHeight < 46) throw new Error(`mobile review layout is not touch-friendly: ${JSON.stringify(mobileReviewLayout)}`);
    await page.evaluate(() => { window.__reviewSnapshot=rec.map(r=>({...r})); localStorage.removeItem('pompe39-reports'); rec = [
      {id:'auto-a',plate:'00003.001.01',date:'2026-12-07',dest:'الوادي',qty:'10',price:''},
      {id:'auto-b',plate:'00004.001.01',date:'2026-12-08',dest:'وهران',qty:'20',price:''},
      {id:'auto-c',plate:'00005.001.01',date:'2026-12-20',dest:'وهران',qty:'40',price:''}
    ]; prevIds=new Set(rec.map(r=>r.id)); draw(); tab('p'); });
    await page.locator('#autoPeriod').selectOption('week');
    await page.locator('#autoDate').fill('2026-12-07');
    await page.locator('#generateReport').click();
    const generatedBody = await page.locator('#reportBody').inputValue();
    if (!generatedBody.includes('عدد الشاحنات والرحلات: 2') || !generatedBody.includes('إجمالي الكمية الموزونة: 30')) throw new Error(`automatic report generation failed: ${generatedBody}`);
    await page.locator('#saveReport').click();
    if (await page.locator('.saved-report').count() !== 1) throw new Error('automatic report save failed');
    await page.evaluate(() => { window.__downloadCapture=null; const old=URL.createObjectURL; URL.createObjectURL=blob=>{window.__downloadCapture={type:blob.type,size:blob.size};return old.call(URL,blob)}; });
    await page.locator('#exportReportWord').click();
    const wordCapture=await page.evaluate(()=>window.__downloadCapture);
    if (!wordCapture || wordCapture.type!=='application/msword' || wordCapture.size<100) throw new Error(`Word export failed: ${JSON.stringify(wordCapture)}`);
    await page.evaluate(() => { rec=window.__reviewSnapshot; draw(); tab('v'); });
    page.once('dialog', dialog => dialog.accept());
    await page.locator('.review-confirm').scrollIntoViewIfNeeded();
    await page.locator('.review-confirm').click({force:true});
    await page.evaluate(() => tab('d'));
    if (!(await page.locator('#st').innerText()).includes('6')) throw new Error('confirmed difference did not enter official dashboard');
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
    const beforeReviewDelete = await page.evaluate(() => rec.map(r => ({...r})));
    await page.evaluate(() => { rec.push({id:'review-delete-a',plate:'00009.009.09',date:'2026-12-11',dest:'الوادي',qty:'1',price:''},{id:'review-delete-b',plate:'00009.009.09',date:'2026-12-11',dest:'ورقلة',qty:'2',price:''}); save(); });
    await page.evaluate(() => tab('v'));
    const reviewDeleteGroup = page.locator('.review-item').filter({hasText:'00009.009.09'});
    if (await reviewDeleteGroup.locator('.review-delete').count() !== 2) throw new Error('review delete controls missing for conflicting records');
    page.once('dialog', dialog => dialog.accept());
    await reviewDeleteGroup.locator('.review-delete').first().click({force:true});
    if (await page.evaluate(() => rec.some(r => r.id === 'review-delete-a')) || await page.evaluate(() => rec.length) !== beforeReviewDelete.length + 1) throw new Error('review delete did not remove only the selected wrong record');
    await page.evaluate(rows => { rec = rows; save(); }, beforeReviewDelete);
    await page.locator('#jf').setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([{plate:'00003.004.02',date:'2026-12-09',dest:'ورقلة',qty:'999999999999999999999.00000000000000001'}]))});
    await page.waitForFunction(() => rec.some(r => r.plate === '00003.004.02'));
    const restoredQuantity = await page.evaluate(() => rec.find(r => r.plate === '00003.004.02').qty);
    if (restoredQuantity !== '999999999999999999999.00000000000000001') throw new Error(`JSON restore lost exact quantity: ${restoredQuantity}`);
    await page.evaluate(() => {
      rec = [{id:'pre-restore-only',plate:'00009.001.01',date:'2026-12-21',dest:'الوادي',qty:'2',price:''}];
      del = {older:Date.now()-1000};
      prevIds = new Set(rec.map(r => r.id));
      save();
    });
    const tombstoneTime = Date.now();
    const snapshot = {v:7,kind:'snapshot',ts:tombstoneTime,rec:[{id:'snapshot-kept',plate:'00010.001.01',date:'2026-12-21',dest:'الوادي',qty:'5.125',price:''}],del:{olderBackup:tombstoneTime-2000,'snapshot-kept':tombstoneTime-1000,'snapshot-deleted':tombstoneTime-500}};
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#jf').setInputFiles({name:'نسخة_احتياطية_2026-12-20.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(snapshot))});
    await page.waitForFunction(() => rec.length === 1 && rec[0].id === 'snapshot-kept' && document.querySelector('#toast').textContent.includes('تم استرجاع النسخة'));
    const restoredSnapshot = await page.evaluate(() => ({records:rec.map(r=>({...r})),deletes:{...del},stored:JSON.parse(localStorage.getItem('shp4'))}));
    if (restoredSnapshot.records[0].qty !== '5.125' || restoredSnapshot.records[0].id !== 'snapshot-kept') throw new Error(`snapshot restore changed its record: ${JSON.stringify(restoredSnapshot)}`);
    if (!restoredSnapshot.deletes.older || !restoredSnapshot.deletes.olderBackup || !restoredSnapshot.deletes['pre-restore-only'] || !restoredSnapshot.deletes['snapshot-deleted'] || restoredSnapshot.deletes['snapshot-kept']) throw new Error(`snapshot tombstones were not reconciled safely: ${JSON.stringify(restoredSnapshot.deletes)}`);
    if (restoredSnapshot.stored.rec[0].id !== 'snapshot-kept' || restoredSnapshot.stored.del['snapshot-deleted'] !== snapshot.del['snapshot-deleted']) throw new Error('snapshot data was not written to local storage');
    await page.reload({waitUntil:'networkidle'});
    await page.waitForFunction(() => rec.length === 1 && rec[0].id === 'snapshot-kept');
    if (!((await page.locator('#st').innerText()).includes('5.125'))) throw new Error('restored snapshot did not refresh dashboard statistics after reload');
    let supabaseRows = [], upsertBodies = [], denyNextRead = false;
    await page.route('https://zkwqrmnnqvrclgmazgzc.supabase.co/**', async route => {
      const request = route.request(), method = request.method(), origin = request.headers().origin || '*';
      const cors = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'OPTIONS,GET,POST','Access-Control-Allow-Headers':'content-type,apikey,authorization,prefer,range,range-unit'};
      if (method === 'OPTIONS') return route.fulfill({status:204,headers:cors});
      if (method === 'GET' && denyNextRead) { denyNextRead=false; return route.fulfill({status:403,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify({message:'Permission denied'})}); }
      if (method === 'GET') return route.fulfill({status:200,headers:{...cors,'Content-Type':'application/json','Content-Range':'*/0'},body:JSON.stringify(supabaseRows)});
      if (method === 'POST') { upsertBodies.push(request.postDataJSON()); return route.fulfill({status:201,headers:cors,body:''}); }
      return route.fulfill({status:405,headers:cors,body:'{}'});
    });
    await page.evaluate(() => {
      const local=[{id:'sync-local',plate:'00004.001.01',date:'2026-12-10',dest:'الوادي',qty:'7.125',price:''}];
      localStorage.setItem('shpcfg',JSON.stringify({provider:'supabase',rt:'test-refresh',idt:'test-id-token',exp:Date.now()+3600000,uid:'test-user',email:'sync-test@example.test'}));
      localStorage.setItem('shpsb-owner-uid','test-user');
      localStorage.setItem('shp4',JSON.stringify({v:7,ts:Date.now(),rec:local,del:{}}));localStorage.setItem('shpsyncdirty','1');
    });
    await page.reload({waitUntil:'networkidle'});
    if (!(await page.locator('#logoutSync').isVisible())) throw new Error('sync logout button is not visible for a connected account');
    await page.waitForFunction(() => document.querySelector('#syncTitle').textContent === 'تمت المزامنة ✓' || document.querySelector('#syncMeta').innerText.includes('الحساب متصل'));
    const posted = upsertBodies.flat();
    if (posted.length!==1 || posted[0]?.record_id!=='sync-local' || posted[0]?.record?.qty!=='7.125') throw new Error(`mocked Supabase sync mismatch: ${JSON.stringify({posted})}`);
    denyNextRead=true;let syncErrorAlert='';page.once('dialog',dialog=>{syncErrorAlert=dialog.message();dialog.accept()});await page.locator('#cs').click();
    await page.waitForFunction(()=>document.querySelector('#syncTitle').textContent==='تعذّرت المزامنة');
    if (!syncErrorAlert.includes('Permission denied') || !(await page.locator('#syncMeta').innerText()).includes('Permission denied')) throw new Error(`Supabase error detail not exposed: ${syncErrorAlert}`);
    if (errors.length) throw new Error(`console/page errors: ${errors.join(' | ')}`);
    console.log('PASS UI: plate/import regressions plus Supabase upsert and permission diagnostics');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => { console.error(err.stack || err); process.exitCode = 1; });
