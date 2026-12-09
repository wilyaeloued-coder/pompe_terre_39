const fs = require('fs');
const vm = require('vm');
const assert = require('assert/strict');
const path = require('path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const catalog = require('../wilayas.js');
const engine = require('../audit-engine.js');

function parserContext() {
  const helpers = html.slice(html.indexOf("const AR='٠١٢٣٤٥٦٧٨٩'"), html.indexOf('/* ---------- قراءة xlsx ---------- */'))
    .split('\n').filter(x => !x.includes('(()=>') && !x.startsWith('const themeBtn') && !x.startsWith('const netBadge') && !x.startsWith('addEventListener')).join('\n');
  const parser = html.slice(html.indexOf('async function inflate'), html.indexOf('/* ---------- كتابة xlsx بنفس شكل ملف الحصيلة ---------- */'));
  const persistence = html.slice(html.indexOf('const norm0='), html.indexOf('async function boot()'));
  const duplicates = html.slice(html.indexOf('const plateDuplicateKey='), html.indexOf('const toast='));
  const writer = html.slice(html.indexOf('/* ---------- كتابة xlsx بنفس شكل ملف الحصيلة ---------- */'), html.indexOf('/*UI*/'));
  const csv = html.slice(html.indexOf('const csvCell='), html.indexOf('const isoDate='));
  const ctx = {console, TextEncoder, TextDecoder, Date, Map, Set, Number, String, Array, Math, RegExp, JSON, WilayaCatalog:catalog, rec:[],
    Blob, Response, DecompressionStream, Uint8Array, DataView, BigInt};
  vm.createContext(ctx);
  vm.runInContext(helpers + persistence + parser + duplicates + writer + csv, ctx);
  return ctx;
}
const valid = (plate, qty, date='2026-12-07', dest='الوادي') => ({id:plate+date, plate, qty, date, dest, price:''});
const test = async (name, fn) => { await fn(); console.log('PASS ' + name); };

(async () => {
  await test('1: مجموع خمس شاحنات بدقة 581.20', () => {
    const rows = [142.60,115.60,61.80,125,136.20].map((q,i)=>valid('0000'+i+'.001.01',q));
    assert.equal(engine.audit(rows).total, '581.2');
  });
  await test('2: صف الإجمالي مستبعد من تدقيق السجلات', () => {
    const rows = [valid('00001.001.01',100),valid('المجموع 44',26653.02)];
    const a=engine.audit(rows); assert.equal(a.eligible,1); assert.equal(a.excluded.length,1);
  });
  await test('3: صيغ التسجيل المختلفة للوحة نفسها في اليوم نفسه تُكتشف دون حذف', () => {
    const a=engine.audit(['00001.001.01','0000100101','00001-001-01','00001 001 01'].map((p,i)=>valid(p,10+i)));
    assert.equal(a.eligible,4); assert.equal(a.sameDayDuplicates.length,1);
  });
  await test('4: اللوحة نفسها في يوم آخر تُقبل بلا تنبيه تكرار', () => {
    const a=engine.audit([valid('00001.001.01',10,'2026-12-07'),valid('00001.001.01',20,'2026-12-08')]);
    assert.equal(a.eligible,2); assert.equal(a.sameDayDuplicates.length,0); assert.equal(a.crossDay.length,0);
  });
  await test('5: اللوحة الطويلة والأصفار البادئة نص محفوظ', () => {
    const plate='000012345678901234567890123456';
    const a=engine.audit([valid(plate,1)]); assert.equal(a.eligible,1); assert.equal(a.days[0].records[0].plate,plate);
  });
  await test('5ب: التطبيع/التنقية لا يغيّران نص اللوحة عند إعادة التحميل', () => {
    const ctx=parserContext(), plate='00012 345 67';
    ctx.raw=valid(plate,1);
    assert.equal(vm.runInContext('dedupe([norm0(raw)]).o[0].plate',ctx),plate);
  });
  await test('5ج: الأشكال الأربعة تُوحّد إلى نص واحد مع حفظ الأصفار البادئة', () => {
    const ctx=parserContext(),forms=['01234 - 224 - 39','0123422439','01234.224.39','01234 224 39'];
    ctx.forms=forms;
    assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('forms.map(normalizePlate)',ctx))),Array(4).fill('0123422439'));
    assert.equal(vm.runInContext('fmtOk(forms[0])&&fmtOk(forms[1])&&fmtOk(forms[2])&&fmtOk(forms[3])',ctx),true);
    assert.notEqual(vm.runInContext("normalizePlate('AB-123')",ctx),vm.runInContext("normalizePlate('AB123')",ctx));
    assert.notEqual(engine.cleanPlate('AB-123'),engine.cleanPlate('AB123'));
    assert.equal(vm.runInContext("fmtOk('1-2-3')",ctx),false);
    assert.notEqual(vm.runInContext("normalizePlate('1-2-3')",ctx),'123');
  });
  await test('5د: الأشكال الأربعة في اليوم نفسه تتعرف كتكرار محتمل', () => {
    const ctx=parserContext(),forms=['01234 - 224 - 39','0123422439','01234.224.39','01234 224 39'];
    ctx.rows=forms.map(plate=>({plate,date:'2026-12-07',dest:'الوادي',qty:10,price:''}));
    const r=ctx.analyzeImportRows(ctx.rows),commit=ctx.addBatch(ctx.rows,false);
    assert.equal(r.addable,4);assert.equal(r.duplicates,0);assert.equal(r.conflicts,3);
    assert.equal(commit.A.length,4);assert.equal(commit.D.length,0);assert.equal(commit.C.length,3);
  });
  await test('5هـ: الرقم نفسه في يومين مختلفين يُقبل مع إبقاء نص اللوحة الأصلي', () => {
    const ctx=parserContext();ctx.rec=[];ctx.rows=[valid('01234 - 224 - 39',10,'2026-12-07'),valid('0123422439',20,'2026-12-08')];
    const r=ctx.addBatch(ctx.rows,false);assert.equal(r.A.length,2);assert.equal(r.D.length,0);assert.equal(r.A[0].plate,'01234 - 224 - 39');assert.equal(r.A[1].plate,'0123422439');
  });
  await test('5و: اختلاف الوزن في اليوم نفسه مراجعة لا حذف تلقائي', () => {
    const ctx=parserContext();ctx.rec=[];ctx.rows=[valid('01234.224.39',10),valid('01234-224-39',20)];
    const analysis=ctx.analyzeImportRows(ctx.rows),commit=ctx.addBatch(ctx.rows,false);
    assert.equal(analysis.addable,2);assert.equal(analysis.conflicts,1);assert.equal(commit.A.length,2);assert.equal(commit.C.length,1);
    ctx.rowsForDedupe=[{id:'a',...ctx.rows[0]},{id:'b',...ctx.rows[1]}];
    assert.equal(vm.runInContext('dedupe(rowsForDedupe).o.length',ctx),2);
  });
  await test('5ز: رقم مختلف في اليوم نفسه يُقبل دون تعارض', () => {
    const ctx=parserContext();ctx.rec=[];ctx.rows=[valid('01234.224.39',10),valid('01235.224.39',20)];
    const r=ctx.analyzeImportRows(ctx.rows);assert.equal(r.addable,2);assert.equal(r.conflicts,0);assert.equal(r.duplicates,0);
  });
  await test('5ح: معرّف السجل نفسه يثبت إعادة النسخة، وتغيير محتواه يظل للمراجعة', () => {
    const ctx=parserContext(),existing={...valid('00001.001.01',10),id:'stable-id'};
    ctx.rec=[existing];ctx.rows=[{...existing}];
    const identical=ctx.analyzeImportRows(ctx.rows),sameCommit=ctx.addBatch(ctx.rows,false);
    assert.equal(identical.duplicates,1);assert.equal(identical.addable,0);assert.equal(sameCommit.D.length,1);assert.equal(sameCommit.A.length,0);
    ctx.rows=[{...existing,qty:12}];const changed=ctx.analyzeImportRows(ctx.rows),changedCommit=ctx.addBatch(ctx.rows,false);
    assert.equal(changed.conflicts,1);assert.equal(changed.addable,1);assert.equal(changedCommit.C.length,1);assert.equal(changedCommit.A.length,1);
    ctx.rec=[];ctx.rows=[{...existing},{...existing}];const repeatedInBatch=ctx.addBatch(ctx.rows,false);
    assert.equal(repeatedInBatch.A.length,1);assert.equal(repeatedInBatch.D.length,1);
  });
  await test('6: صفوف وجهة مدمجة/موروثة تُجمع دون تكرار', () => {
    const ctx=parserContext();
    const sheets=[{n:'07-12-2026',merges:[{r1:0,c1:1,r2:2,c2:1}],g:[['ترقيم الشاحنة','الوجهة','الكمية الموزونة'],['00001.001.01','الوادي','1.10'],['00002.001.01',null,'2.20']]}];
    const out=ctx.extract(sheets); assert.equal(out.length,2); assert.equal(engine.audit(out).total,'3.3');
  });
  await test('6ب: تهجئات الولاية المختلفة تُجمع كوجهة واحدة دون تعديل السجلات', () => {
    const rows=[valid('00001.001.01',1,'2026-12-07','أدرار'),valid('00002.001.01',2,'2026-12-07','ادرار'),valid('00003.001.01',3,'2026-12-07',' وِلَايَة أدرار  ')];
    const a=engine.audit(rows,{dest:'أدرار'});
    assert.equal(a.eligible,3); assert.equal(a.destinations.length,1); assert.equal(a.destinations[0].sum,'6');
    assert.deepEqual(rows.map(r=>r.dest),['أدرار','ادرار',' وِلَايَة أدرار  ']);
  });
  await test('6ج: أداة توحيد أسماء الولايات في الواجهة تعيد الاسم الرسمي نفسه', () => {
    const ctx=vm.createContext({WilayaCatalog:catalog});
    const start=html.indexOf('const W=WilayaCatalog.names'); const end=html.indexOf('const normalizePlate',start);
    assert(start>=0&&end>start); vm.runInContext(html.slice(start,end),ctx);
    assert.equal(vm.runInContext("groupDest('ادرار')",ctx),'أدرار');
    assert.equal(vm.runInContext("groupDest('أدرار  ')",ctx),'أدرار');
    assert.equal(vm.runInContext("groupDest('وِلَايَة أدرار')",ctx),'أدرار');
    const states=vm.runInContext('W',ctx); assert.equal(states.length,69); assert.equal(states[15],'الجزائر العاصمة');
    for(const state of states) assert.equal(vm.runInContext(`groupDest(${JSON.stringify('ولاية '+state)})`,ctx),state);
  });
  await test('6د: المرادفات والصيغ البديلة تُوحّد دون مطابقة جزئية', () => {
    const expected = new Map([
      ['الجزائر','الجزائر العاصمة'],['ولاية الجزائر','الجزائر العاصمة'],['16 - الجزائر','الجزائر العاصمة'],['Alger','الجزائر العاصمة'],
      ['Oran','وهران'],['وهران.','وهران'],['وهران (حي)','وهران'],['تيزي-وزو','تيزي وزو'],['ايليزي','إليزي'],['إيليزي','إليزي'],
      ['عين الدفلة','عين الدفلى'],['عين تيموشنت','عين تموشنت'],['ورڤلة','ورقلة'],['وادي سوف','الوادي'],['برج بوعريرج','برج بوعريريج'],
      ['تامنغست','تمنراست'],['تمنغست','تمنراست'],['مسيلة','المسيلة'],['توقرت','تقرت'],['إن قزام','عين قزام'],['إن صالح','عين صالح'],['شلف','الشلف'],
      ['المنيعة (غرداية)','المنيعة'],['عين وسارا','عين وسارة'],['بو سعادة','بوسعادة'],['بير العاتر','بئر العاتر']
    ]);
    for (const [input,name] of expected) assert.equal(catalog.canon(input),name,input);
    assert.equal(catalog.group('البرج'),'غير معروف');
    assert.equal(catalog.canon('ميلة'),'ميلة'); assert.notEqual(catalog.canon('ميلة'),'المسيلة');
    assert.equal(catalog.canon('البيض'),'البيض'); assert.notEqual(catalog.canon('البيض'),'الأبيض سيدي الشيخ');
    assert.equal(catalog.table.length,69);
    const aliasOwners=new Map(); for(const entry of catalog.table) for(const alias of entry.aliases){const key=catalog.dk(alias);if(aliasOwners.has(key))assert.equal(aliasOwners.get(key),entry.name,`alias collision: ${alias}`);else aliasOwners.set(key,entry.name)}
    assert.equal(new Set(catalog.table.map(x=>x.name)).size,69);
  });
  await test('6د-أ: سجلات الوجهة «شلف» تُستورد ضمن ولاية الشلف في التاريخ الصحيح', () => {
    const ctx=parserContext(),g=[['ترقيم الشاحنة','الوجهة','الكمية الموزونة'],
      ['00001.001.01','شلف','1'],['00002.001.01',null,'2'],['00003.001.01',null,'3'],['00004.001.01',null,'4']];
    const out=ctx.extract([{n:'2026-11-18',g,merges:[{r1:1,c1:1,r2:4,c2:1}]}]);
    assert.equal(out.length,4); assert.equal(out.errors.length,0);
    assert.deepEqual(JSON.parse(JSON.stringify(out.map(r=>[r.dest,r.date]))),Array.from({length:4},()=>['الشلف','2026-11-18']));
    assert.equal(engine.audit(out,{normalizeDest:catalog.group}).total,'10');
  });
  await test('6هـ: محرك التدقيق والواجهة يجمعان المرادفات في وجهة واحدة', () => {
    const rows=['الجزائر','ولاية الجزائر','16 - الجزائر','Alger','الجزائر العاصمة'].map((dest,i)=>valid(`0000${i+1}.001.01`,i+1,'2026-12-07',dest));
    const a=engine.audit(rows,{normalizeDest:catalog.group});
    assert.equal(a.destinations.length,1); assert.equal(a.destinations[0].key,'الجزائر العاصمة'); assert.equal(a.total,'15'); assert.equal(a.destinationTotal,'15');
  });
  await test('6و-1: الوجهة غير المعروفة محفوظة كمجموعة منفصلة ولا تدخل عداد الولايات', () => {
    const ctx=vm.createContext({WilayaCatalog:catalog});
    const start=html.indexOf('const W=WilayaCatalog.names'); const end=html.indexOf('const normalizePlate',start);
    const rows=[valid('00001.001.01',1,'2026-12-07','البرج'),valid('00002.001.01',2,'2026-12-07','وهران')];
    ctx.rows=rows;
    const result=vm.runInContext(`${html.slice(start,end)};groupDest('البرج')`,ctx);
    const knownCount=new Set(rows.filter(r=>catalog.isKnown(r.dest)).map(r=>catalog.canon(r.dest))).size;
    assert.equal(result,'غير معروف');
    assert.equal(knownCount,1);
    assert.equal(rows[0].dest,'البرج');
  });
  await test('6و: استيراد عشر صيغ لولاية واحدة يحافظ على العدد والمجموع', () => {
    const ctx=parserContext(), variants=['الجزائر','ولاية الجزائر','16 - الجزائر','Alger','الجزائر العاصمة','(16) الجزائر','الجزائر.','Alger.','ولاية 16 - الجزائر','الجزائر (وسط)'];
    const g=[['ترقيم الشاحنة','الوجهة','الكمية الموزونة'],...variants.map((dest,i)=>[`000${String(i+1).padStart(2,'0')}.001.01`,dest,'1'])];
    const out=ctx.extract([{n:'07-12-2026',g}]); const a=engine.audit(out,{normalizeDest:catalog.group});
    assert.equal(out.length,10); assert.equal(a.destinations.length,1); assert.equal(a.total,'10'); assert.equal(a.destinationTotal,'10');
  });

  await test('7: الكمية الفارغة وغير الصالحة مستبعدة ومفسرة', () => {
    const ctx=parserContext();
    const rows=ctx.extract([{n:'07-12-2026',g:[['ترقيم الشاحنة','الوجهة','الكمية الموزونة'],['00001.001.01','الوادي',''],['00002.001.01','الوادي','abc']]}]);
    assert.equal(rows.length,0); assert.equal(rows.errors.length,2); assert(rows.errors.every(r=>r.reason.includes('الكمية')));
  });
  await test('8: التاريخ غير الصالح مستبعد من السجلات القابلة للحساب', () => {
    const a=engine.audit([valid('00001.001.01',10,'2026-02-30')]); assert.equal(a.eligible,0); assert.equal(a.excluded[0].reason,'تاريخ غير صالح');
  });
  await test('9: كشف فرق المجموع المعروض عن مجموع التفاصيل', () => {
    const a=engine.audit([valid('00001.001.01',100),valid('00002.001.01',200)],{expectedTotal:'301'});
    assert.equal(a.total,'300'); assert.equal(a.expectedComparison.expected,'301'); assert.equal(a.expectedComparison.difference,'-1'); assert.equal(a.detailMatches,true);
  });
  await test('10: تصدير XLSX وإعادة استيراد مع تطابق العدد والمجموع واللوحة', async () => {
    const ctx=parserContext(), rows=[valid('000000000000000123456.001.01',142.6),valid('00002.001.01',438.6)];
    ctx.testRows=rows; const blob=vm.runInContext('buildXlsx(testRows)',ctx), buffer=await blob.arrayBuffer();
    ctx.importBuffer=buffer; const sheets=await vm.runInContext('readXlsx(importBuffer)',ctx); const imported=ctx.extract(sheets);
    assert.equal(imported.length,2); assert.equal(imported[0].plate,rows[0].plate);
    assert.equal(engine.audit(imported).total,engine.audit(rows).total);
  });
  await test('11: تُقرأ كل الأيام حسب علاقات أوراق XLSX لا حسب اسم sheetN', async () => {
    const ctx=parserContext();
    const sheet=(plate,dest,qty)=>`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>ترقيم الشاحنة</t></is></c><c r="B1" t="inlineStr"><is><t>الوجهة</t></is></c><c r="C1" t="inlineStr"><is><t>الكمية الموزونة</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>${plate}</t></is></c><c r="B2" t="inlineStr"><is><t>${dest}</t></is></c><c r="C2"><v>${qty}</v></c></row></sheetData></worksheet>`;
    const files={
      'xl/workbook.xml':'<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="2026-12-07" sheetId="1" r:id="rId2"/><sheet name="2026-12-08" sheetId="2" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/><Relationship Id="rId2" Target="worksheets/sheet2.xml" Type="worksheet"/></Relationships>',
      'xl/worksheets/sheet1.xml':sheet('00002.001.01','وهران','2'),
      'xl/worksheets/sheet2.xml':sheet('00001.001.01','الوادي','1')
    };
    ctx.testFiles=files; const blob=vm.runInContext('zip(testFiles)',ctx),buffer=await blob.arrayBuffer();ctx.testBuffer=buffer;
    const sheets=await vm.runInContext('readXlsx(testBuffer)',ctx),rows=ctx.extract(sheets);
    assert.deepEqual(JSON.parse(JSON.stringify(rows.map(r=>[r.plate,r.date]))),[['00001.001.01','2026-12-07'],['00002.001.01','2026-12-08']]);
  });
  await test('حماية CSV: قيم نصية قد تُفسر كصيغة تُسبق بعلامة نصية', () => {
    const ctx=parserContext();
    assert.equal(vm.runInContext('csvCell("=1+1")',ctx),"'=1+1");
    assert.equal(vm.runInContext('csvCell("  @SUM(A1)")',ctx),"'  @SUM(A1)");
    assert.equal(vm.runInContext('csvCell("0000123")',ctx),'0000123');
  });
  await test('دقة عشرية: 1.005 + 2.675 تُجمع عشرياً بلا binary float', () => {
    assert.equal(engine.sumDecimal(['1.005','2.675']).exact,'3.680');
    assert.equal(engine.sumDecimal(['0.1','0.2']).exact,'0.3');
  });
})().catch(e=>{console.error(e);process.exit(1)});
