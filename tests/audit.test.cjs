const fs = require('fs');
const vm = require('vm');
const assert = require('assert/strict');
const path = require('path');
const { deflateRawSync } = require('zlib');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const catalog = require('../wilayas.js');
const engine = require('../audit-engine.js');

function parserContext() {
  const helpers = html.slice(html.indexOf("const AR='٠١٢٣٤٥٦٧٨٩'"), html.indexOf('/* ---------- قراءة xlsx ---------- */'))
    .split('\n').filter(x => !x.includes('(()=>') && !x.startsWith('const themeBtn') && !x.startsWith('const netBadge') && !x.startsWith('addEventListener')).join('\n');
  const parser = html.slice(html.indexOf('async function inflate'), html.indexOf('/* ---------- كتابة xlsx بنفس شكل ملف الحصيلة ---------- */'));
  const persistence = html.slice(html.indexOf('const norm0='), html.indexOf('async function boot()'));
  const firebaseIdStart=html.indexOf('const validFirebaseId='),firebaseIdHelper=html.slice(firebaseIdStart,html.indexOf('\n',firebaseIdStart));
  const duplicates = html.slice(html.indexOf('const plateDuplicateKey='), html.indexOf('const mapK='));
  const importLogic = html.slice(html.indexOf('const mapK='), html.indexOf('const toast='));
  const writer = html.slice(html.indexOf('/* ---------- كتابة xlsx بنفس شكل ملف الحصيلة ---------- */'), html.indexOf('/*UI*/'));
  const csv = html.slice(html.indexOf('const csvCell='), html.indexOf('const isoDate='));
  const ctx = {console, TextEncoder, TextDecoder, Date, Map, Set, Number, String, Array, Math, RegExp, JSON, WilayaCatalog:catalog, PompeAudit:engine, rec:[],
    Blob, Response, DecompressionStream, Uint8Array, DataView, BigInt};
  vm.createContext(ctx);
  vm.runInContext(helpers + firebaseIdHelper + '\n' + persistence + parser + duplicates + importLogic + writer + csv, ctx);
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
  await test('3: تكرار لوحة بعد إزالة المسافات الزائدة يُعرض دون حذف', () => {
    const a=engine.audit([valid('00001.001.01',10),valid(' 00001.001.01 ',20)]);
    assert.equal(a.eligible,2); assert.equal(a.sameDayDuplicates.length,1);
  });
  await test('4: اللوحة نفسها في يوم آخر تبقى ويظهر التكرار العابر للأيام', () => {
    const a=engine.audit([valid('00001.001.01',10,'2026-12-07'),valid('00001.001.01',20,'2026-12-08')]);
    assert.equal(a.eligible,2); assert.equal(a.crossDay.length,1);
  });
  await test('4ب: عداد الإحصاء يحسب الشاحنة مرة في اليوم ويعيدها في يوم آخر', () => {
    const ctx=vm.createContext({PompeAudit:engine,Set});
    const start=html.indexOf('const uniqueTruckDayCount='); const end=html.indexOf('const scope=',start);
    assert(start>=0&&end>start); vm.runInContext(html.slice(start,end),ctx);
    const rows=[valid('00001.001.01',10,'2026-12-07'),valid('00001.001.01',10,'2026-12-07'),valid('00001.001.01',20,'2026-12-08'),valid('00002.001.01',30,'2026-12-08')];
    ctx.rows=rows; assert.equal(vm.runInContext('uniqueTruckDayCount(rows)',ctx),3); assert.equal(rows.length,4);
  });
  await test('5: اللوحة الطويلة والأصفار البادئة نص محفوظ', () => {
    const plate='000012345678901234567890123456';
    const a=engine.audit([valid(plate,1)]); assert.equal(a.eligible,1); assert.equal(a.days[0].records[0].plate,plate);
  });
  await test('5ب: الصيغ الموحدة تحفظ اللوحة الأصلية والأصفار عند التنقية', () => {
    const ctx=parserContext(), plate='00012 345 67';
    ctx.raw=valid(plate,1);
    assert.equal(vm.runInContext('dedupe([norm0(raw)]).o[0].plate',ctx),plate);
    ctx.raw.qty='0.123456789012345678900';assert.equal(vm.runInContext('dedupe([norm0(raw)]).o[0].qty',ctx),'0.123456789012345678900');
    for(const x of ['00012 - 345 - 67','0001234567','00012.345.67','00012 345 67']) assert.equal(engine.normalizePlate(x),'0001234567');
    for(const x of ['00012 - 345 - 67','0001234567','00012.345.67','00012 345 67']) assert.equal(engine.isConventionalPlate(x),true);
    for(const x of ['1-2-3','000012345678901234567890123456','AB-123']) assert.equal(engine.isConventionalPlate(x),false);
  });
  await test('5ج: التنقية تحذف العملية المطابقة فقط وتبقي تعارض الوزن والوجهة', () => {
    const ctx=parserContext();ctx.input=[valid('00012 - 345 - 67','1.005','2026-12-07','الوادي'),valid('0001234567','1.0050','2026-12-07','الوادي'),valid('00012.345.67','2.005','2026-12-07','ورقلة'),valid('0001234567','1.005','2026-12-08','الوادي')];
    const result=vm.runInContext('dedupe(input)',ctx);assert.equal(result.duplicates,1);assert.equal(result.conflicts,1);assert.equal(result.o.length,3);assert.deepEqual(JSON.parse(JSON.stringify(result.o.map(r=>r.plate))),['00012 - 345 - 67','00012.345.67','0001234567']);
    assert.deepEqual(JSON.parse(JSON.stringify(result.o.map(r=>r.qty))),['1.005','2.005','1.005']);
  });
  await test('5ج-أ: الصيغ الرقمية الجزئية واللوحات غير الرقمية لا تتطابق خطأً', () => {
    assert.notEqual(engine.normalizePlate('1-2-3'), engine.normalizePlate('123'));
    assert.notEqual(engine.normalizePlate('AB-123'), engine.normalizePlate('AB123'));
    for (const raw of ['000012345678901234567890123456','00001.001.01']) assert.equal(engine.normalizePlate(raw),raw.replace(/[.]/g,''));
  });
  await test('5ج-ب: الأرقام العربية والفارسية والفواصل ومحارف الاتجاه توحّد المقارنة مع إبقاء النص الأصلي', () => {
    const original='٠٠٠١٢\u200f،٣٤٥\u200b؛٦٧', normalized='0001234567';
    assert.equal(engine.normalizePlate(original),normalized);
    assert.equal(engine.normalizePlate('۰۰۰۱۲,۳۴۵;۶۷'),normalized);
    const ctx=parserContext();ctx.input=[valid(original,'1.2500'),valid(normalized,'1.25')];
    const result=vm.runInContext('dedupe(input)',ctx);
    assert.equal(result.duplicates,1);assert.equal(result.o.length,1);assert.equal(result.o[0].plate,original);
  });
  await test('5ج-ج: السعر العشري المكافئ يعد عملية مطابقة، والسعر المختلف يبقى تعارضاً', () => {
    const a={...valid('00012.345.67','1.005'),price:'72.00'},b={...valid('0001234567','1.0050'),price:'72.0'},c={...b,price:'72.01'};
    assert.equal(engine.sameOperation(a,b,catalog.group),true);
    assert.equal(engine.sameOperation(a,c,catalog.group),false);
    const ctx=parserContext();ctx.input=[a,b,c];const result=vm.runInContext('dedupe(input)',ctx);
    assert.equal(result.duplicates,1);assert.equal(result.conflicts,1);assert.equal(result.o.length,2);
    const report=engine.audit([a,b],{normalizeDest:catalog.group});
    assert.equal(report.sameDayDuplicates[0].differentPrice,false);
    assert.equal(report.sameDayDuplicates[0].conflict,false);
  });
  await test('5ج-د: السجلات بلا تاريخ أو بتاريخ غير صالح تبقى مستقلة ولا تدخل الإحصاء', () => {
    const ctx=parserContext();ctx.input=[valid('00001.001.01','1',''),valid('0000100101','1',''),valid('00002.001.01','2','2026-02-30')];
    const result=vm.runInContext('dedupe(input)',ctx),audit=engine.audit(result.o);
    assert.equal(result.duplicates,0);assert.equal(result.o.length,3);assert.equal(audit.eligible,0);assert.equal(audit.excluded.length,3);
  });
  await test('5ج-هـ: اليوم والأسبوع والشهر والوجهات والولايات تتطابق مع الإجمالي الدقيق بعد الاستبعاد', () => {
    const rows=[valid('00001.001.01','9007199254740993.125','2026-12-07','الوادي'),valid('00002.001.01','0.875','2026-12-08','ورقلة'),valid('00003.001.01','2.00','2026-12-14','الوادي'),valid('00004.001.01','999','2026-02-30'),valid('المجموع','500','2026-12-07'),valid('00005.001.01','0','2026-12-07')];
    const a=engine.audit(rows,{normalizeDest:catalog.group});
    assert.equal(a.total,'9007199254740996.000');
    assert.equal(a.dayTotal,a.total);assert.equal(a.weekTotal,a.total);assert.equal(a.monthTotal,a.total);assert.equal(a.destinationTotal,a.total);assert.equal(a.detailMatches,true);
    assert.equal(a.eligible,3);assert.equal(a.excluded.length,3);
  });
  await test('5ج-و: القسمة والمتوسطات والنسب تُحسب بدقة BigInt حتى للأعداد الكبيرة', () => {
    assert.equal(engine.divideDecimal('1','3',4).exact,'0.3333');
    assert.equal(engine.percentOf('1','3',2).exact,'33.33');
    assert.equal(engine.canonicalDecimal(engine.divideDecimal('99999999999999999999','3',2).exact),'33333333333333333333');
    assert.deepEqual(engine.percentChange('110','100',0),{direction:1,magnitude:'10'});
  });
  await test('5ج-ز: استعادة snapshot تحفظ المحذوفات وتزيل tombstone عن السجلات المستعادة', () => {
    const ctx=parserContext();
    ctx.current=[{...valid('00001.001.01','1'),id:'removed'},{...valid('00002.001.01','2'),id:'kept'}];
    ctx.currentDeletes={older:'100'};
    ctx.snapshot=[{...valid('00002.001.01','2'),id:'kept'},{...valid('00003.001.01','3'),id:'restored'}];
    ctx.snapshotDeletes={fromBackup:'200',restored:'300'};
    const result=vm.runInContext('restoreSnapshotState(current,currentDeletes,snapshot,snapshotDeletes)',ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(result.rec.map(r=>r.id))),['kept','restored']);
    assert.equal(result.del.older,'100');assert.equal(result.del.fromBackup,'200');assert.ok(result.del.removed>0);assert.equal('restored' in result.del,false);
  });
  await test('5ج-ز-أ: رفض snapshot المعطوبة دون استبدال السجل أو علامات الحذف الحالية', () => {
    const ctx=parserContext();
    ctx.current=[{...valid('00001.001.01','1'),id:'current'}];ctx.currentDeletes={existing:'100'};
    const good={...valid('00002.001.01','2'),id:'backup'};
    for(const bad of [
      {...valid('00003.001.01','3','2026-02-30'),id:'bad-date'},
      {...valid('00004.001.01','4'),id:'bad-dest',dest:''},
      {...valid('00005.001.01','5'),id:''},
      {...valid('00005.001.01','5'),id:'unsafe.id'},
      {...good,id:'backup',plate:'00006.001.01'}
    ]){
      ctx.snapshot=[good,bad];
      const beforeRecords=JSON.stringify(ctx.current),beforeDeletes=JSON.stringify(ctx.currentDeletes);
      const result=vm.runInContext('restoreSnapshotState(current,currentDeletes,snapshot,{fromBackup:"200"})',ctx);
      assert.equal(result.ok,false);assert.equal(result.invalid,1);
      assert.equal(JSON.stringify(result.rec),beforeRecords);assert.equal(JSON.stringify(result.del),beforeDeletes);
    }
  });
  await test('5د-أ: علامات الحذف السحابية تقرأ معرّفات المفاتيح لا طوابعها الزمنية', () => {
    const start=html.indexOf('const remoteDeletedIds='),end=html.indexOf('const firebaseErrorText=',start);
    assert(start>=0&&end>start);const ctx=vm.createContext({Array,Set,String});vm.runInContext(html.slice(start,end),ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("remoteDeletedIds(['id-a','id-b','id-a'])",ctx))),['id-a','id-b']);
    assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("remoteDeletedIds({'record-17':1765300000000,'record-18':1})",ctx))),['record-17','record-18']);
    const errorStart=end,errorEnd=html.indexOf('async function firebaseResponseError',errorStart);vm.runInContext(html.slice(errorStart,errorEnd),ctx);
    assert.equal(vm.runInContext("firebaseErrorText(403,{error:'Permission denied'})",ctx),'Permission denied');
    assert.equal(vm.runInContext("firebaseErrorText(503,{})",ctx),'HTTP 503');
  });
  await test('5د-ب: صيغ Firebase القديمة لا تُقرأ كسجل فارغ', () => {
    const start=html.indexOf('const remoteDeletedIds='),end=html.indexOf('const firebaseErrorText=',start);
    const ctx=vm.createContext({Array,Object,Set,String});vm.runInContext(html.slice(start,end),ctx);
    const legacy=[{id:'cloud-1',plate:'00001.001.01',date:'2026-12-10',dest:'الوادي',qty:'12.5'}];ctx.value=legacy;assert.equal(vm.runInContext('remotePayload(value).rec.length',ctx),1);
    ctx.value={'cloud-1':legacy[0]};assert.equal(vm.runInContext('remotePayload(value).rec.length',ctx),1);
    ctx.value={rec:legacy};assert.equal(vm.runInContext('remotePayload(value).rec.length',ctx),1);
  });
  await test('5ح: معرّف السجل نفسه يكشف إعادة النسخة أو تغيير المحتوى', () => {
    const ctx=parserContext(),existing={...valid('00001.001.01',10),id:'stable-id'};
    ctx.rec=[existing];ctx.incoming=[{...existing}];
    const exact=vm.runInContext('analyzeImportRows(incoming)',ctx),exactCommit=vm.runInContext('addBatch(incoming,false)',ctx);
    assert.equal(exact.duplicates,1);assert.equal(exact.addable,0);assert.equal(exactCommit.D.length,1);assert.equal(exactCommit.A.length,0);
    ctx.incoming=[{...existing,qty:12}];const changed=vm.runInContext('analyzeImportRows(incoming)',ctx),changedCommit=vm.runInContext('addBatch(incoming,false)',ctx);
    assert.equal(changed.conflicts,1);assert.equal(changed.addable,1);assert.equal(changedCommit.C.length,1);assert.equal(changedCommit.A.length,1);
    ctx.rec=[];ctx.incoming=[{...existing},{...existing}];const repeated=vm.runInContext('addBatch(incoming,false)',ctx);assert.equal(repeated.A.length,1);assert.equal(repeated.D.length,1);
  });
  await test('5د: الاستيراد المكرر والتعارض يطابقان المعاينة والتنفيذ', () => {
    const ctx=parserContext();ctx.rec=[valid('00012 - 345 - 67','1.005','2026-12-07','الوادي')];
    ctx.incoming=[valid('0001234567','1.0050','2026-12-07','الوادي'),valid('00012.345.67','2.005','2026-12-07','ورقلة'),valid('0001234567','3.125','2026-12-08','الوادي')];
    const preview=vm.runInContext('analyzeImportRows(incoming)',ctx),commit=vm.runInContext('addBatch(incoming,false)',ctx);ctx.preview=preview;ctx.commit=commit;
    assert.equal(preview.duplicates,1);assert.equal(preview.addable,2);assert.equal(preview.conflicts,1);assert.equal(commit.D.length,1);assert.equal(commit.A.length,2);assert.equal(commit.C.length,1);assert.equal(vm.runInContext('conflictFingerprint(preview.conflictRows)===conflictFingerprint(commit.C)',ctx),true);assert.equal(commit.A[0].qty,'2.005');assert.equal(commit.A[1].date,'2026-12-08');
  });
  await test('6-أ: تطبيع آثار الدقة الثنائية في القيم الرقمية الأصلية من XLSX', () => {
    const ctx=parserContext();
    const g=[['ترقيم الشاحنة','الوجهة','الكمية الموزونة'],['00001.001.01','الوادي','78.400000000000006']];
    g._numeric=new Set(['1:2']);
    const out=ctx.extract([{n:'2026-12-07',g,merges:[]}]);
    assert.equal(out.length,1);
    assert.equal(out[0].qty,'78.4');
    assert.equal(engine.sumDecimal(out.map(x=>x.qty)).exact,'78.4');
  });
  await test('6-أ-1: اعتماد الورقة الوحيدة التي يطابق مجموعها المعلن عدد سجلاتها', () => {
    const ctx=parserContext(),header=['ترقيم الشاحنة','الوجهة','الكمية الموزونة'];
    const sheets=[
      {n:'2026-12-11',g:[header,['00001.001.01','الوادي','10'],['00002.001.01','الوادي','20'],['00003.001.01','الوادي','30']]},
      {n:'2026-12-11 (2)',g:[header,['00001.001.01','الوادي','10'],['00002.001.01','ورقلة','22'],['00004.001.01','الوادي','40'],['المجموع 3',null,'72']]}
    ];
    const out=ctx.extract(sheets);
    assert.equal(out.length,3);
    assert.equal(engine.sumDecimal(out.map(r=>r.qty)).exact,'72');
    assert.deepEqual(JSON.parse(JSON.stringify(out.map(r=>r.plate))),['00001.001.01','00002.001.01','00004.001.01']);
    assert.deepEqual(JSON.parse(JSON.stringify(out.sheetSelection)),[{date:'2026-12-11',selected:'2026-12-11 (2)',count:3,ignored:['2026-12-11']}]);
    assert.equal(out.errors.length,0);
  });
  await test('6-أ-2: عدم إسقاط أوراق ملتبسة إذا طابق مجموع معلن في أكثر من ورقة', () => {
    const ctx=parserContext(),header=['ترقيم الشاحنة','الوجهة','الكمية الموزونة'];
    const sheets=[
      {n:'2026-12-11',g:[header,['00001.001.01','الوادي','10'],['المجموع 1']]},
      {n:'2026-12-11 (2)',g:[header,['00002.001.01','ورقلة','20'],['المجموع 1']]}
    ];
    const out=ctx.extract(sheets);
    assert.equal(out.length,2);
    assert.equal(out.sheetSelection.length,0);
  });
  await test('6: صفوف وجهة مدمجة/موروثة تُجمع دون تكرار', () => {
    const ctx=parserContext();
    const sheets=[{n:'07-12-2026',merges:[{r1:0,c1:1,r2:2,c2:1}],g:[['ترقيم الشاحنة','الوجهة','الكمية الموزونة'],['00001.001.01','الوادي','1.10'],['00002.001.01',null,'2.20']]}];
    const out=ctx.extract(sheets); assert.equal(out.length,2); assert.equal(engine.audit(out).total,'3.30');
  });
  await test('6ب: تهجئات الولاية المختلفة تُجمع كوجهة واحدة دون تعديل السجلات', () => {
    const rows=[valid('00001.001.01',1,'2026-12-07','أدرار'),valid('00002.001.01',2,'2026-12-07','ادرار'),valid('00003.001.01',3,'2026-12-07',' وِلَايَة أدرار  ')];
    const a=engine.audit(rows,{dest:'أدرار'});
    assert.equal(a.eligible,3); assert.equal(a.destinations.length,1); assert.equal(a.destinations[0].sum,'6');
    assert.deepEqual(rows.map(r=>r.dest),['أدرار','ادرار',' وِلَايَة أدرار  ']);
  });
  await test('6ج: أداة توحيد أسماء الولايات في الواجهة تعيد الاسم الرسمي نفسه', () => {
    const ctx=vm.createContext({WilayaCatalog:catalog});
    const start=html.indexOf('const W=WilayaCatalog.names'); const end=html.indexOf('const fmtOk=',start);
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
    const sourceVariants=new Map([['مستعانم','مستغانم'],['تسمسيلت','تيسمسيلت'],['تيسمسلت','تيسمسيلت'],['عين دفلى','عين الدفلى'],['بلعباس','سيدي بلعباس'],['برج بوعزريج','برج بوعريريج'],['عبن الدفلى','عين الدفلى'],['أم البوقي','أم البواقي'],['جلفة','الجلفة'],['اسطيف','سطيف'],['قصر البوخاري','قصر البخاري'],['تمتراست','تمنراست'],['سوق اهؤاس','سوق أهراس']]);
    for (const [input,name] of sourceVariants) assert.equal(catalog.canon(input),name,input);
    assert.equal(catalog.isKnown('سوق تغزوت'),false); assert.equal(catalog.isKnown('عين ولمان'),false);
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
  await test('6هـ-أ: حصيلة 20/11 تُقبل منها سجلات الجزائر بينما يطلب الإقرار بتعارض مستقل في تيزي وزو', () => {
    const ctx=parserContext(),g=[['ترقيم الشاحنة','الوجهة','الكمية الموزونة'],['07273-214-26','الجزائر','98'],['33810-212-26','الجزائر العاصمة','132.6'],['03791-217-15','تيزي وزو','103.6'],['03791-217-15','تيزي وزو','103.2']];
    ctx.sheets=[{n:'20-11-2026 و',g}];const result=vm.runInContext('(()=>{const rows=extract(sheets);return{rows,analysis:analyzeImportRows(rows)}})()',ctx),rows=result.rows,analysis=result.analysis;
    const alg=rows.filter(r=>r.date==='2026-11-20'&&catalog.canon(r.dest)==='الجزائر العاصمة');
    assert.equal(alg.length,2);assert.equal(engine.sumDecimal(alg.map(r=>r.qty)).exact,'230.6');
    assert.equal(analysis.addable,4);assert.equal(analysis.duplicates,0);assert.equal(analysis.conflicts,1);assert.match(analysis.conflictRows[0].reason,/اختلاف الكمية/);
  });
  await test('6و-1: الوجهة غير المعروفة محفوظة كمجموعة منفصلة ولا تدخل عداد الولايات', () => {
    const ctx=vm.createContext({WilayaCatalog:catalog});
    const start=html.indexOf('const W=WilayaCatalog.names'); const end=html.indexOf('const fmtOk=',start);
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
  await test('6ز: الكميات العشرية لا تتضخم عند الاستيراد', () => {
    const ctx=parserContext();
    assert.equal(vm.runInContext('parseQty("146.7")',ctx),146.7);
    assert.equal(vm.runInContext('parseQty("23.5")',ctx),23.5);
    assert.equal(vm.runInContext('parseQty("43")',ctx),43);
    assert.equal(vm.runInContext('parseQty("١٤٦٫٧")',ctx),146.7);
    assert.equal(vm.runInContext('sum([{qty:"146.7"},{qty:"23.5"},{qty:"43"}])',ctx),'213.2');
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
    const names=sheets.map(x=>x.n);assert(names.includes('ملخص الوجهات'));assert(names.includes('ملخص الأيام'));assert(names.includes('ملخص الأسابيع'));assert(names.includes('ملخص الأشهر'));
    for(const name of ['ملخص الوجهات','ملخص الأيام','ملخص الأسابيع','ملخص الأشهر']){const sh=sheets.find(x=>x.n===name);assert(sh.g.some(r=>r&&r.includes('581.2'))||sh.g.some(r=>r&&r.includes('581.20')),name+' total row');}
    assert(sheets.some(sh=>sh.merges.length>0),'daily worksheet keeps merged cells');
  });
  await test('10ب: XLSX يحفظ كميات كبيرة وعشرية حتى آخر منزلة عند التصدير وإعادة القراءة', async () => {
    const ctx=parserContext(), rows=[valid('000000000000000123456.001.01','9007199254740993.125'),valid('00002.001.01','0.000000000000000001')];
    ctx.testRows=rows;const blob=vm.runInContext('buildXlsx(testRows)',ctx),buffer=await blob.arrayBuffer();ctx.importBuffer=buffer;
    const sheets=await vm.runInContext('readXlsx(importBuffer)',ctx),imported=ctx.extract(sheets);
    assert.deepEqual(JSON.parse(JSON.stringify(imported.map(r=>r.qty))),['9007199254740993.125','0.000000000000000001']);
    assert.equal(engine.audit(imported).total,'9007199254740993.125000000000000001');
    for(const name of ['ملخص الوجهات','ملخص الأيام','ملخص الأسابيع','ملخص الأشهر']){const sh=sheets.find(x=>x.n===name);assert(sh.g.some(r=>r&&r.includes('9007199254740993.125000000000000001')),name+' preserves exact numeric total');}
  });
  await test('10ج: إيقاف فك ضغط XLSX عند تجاوز الحجم المعلن أو حدود الأرشيف', async () => {
    const ctx=parserContext();
    ctx.compressedBomb=Uint8Array.from(deflateRawSync(Buffer.alloc(1024*1024,65)));
    ctx.bombExpected=1;ctx.budget={used:0};
    await assert.rejects(()=>vm.runInContext('inflate(compressedBomb,bombExpected,budget)',ctx),/تجاوز محتوى XLSX/);
    ctx.testFiles={'xl/workbook.xml':'<workbook/>'};
    const generated=vm.runInContext('zip(testFiles)',ctx);const archive=Buffer.from(await generated.arrayBuffer());
    const central=archive.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));assert(central>=0);
    archive.writeUInt32LE(32*1024*1024+1,central+24);
    ctx.tampered=archive.buffer.slice(archive.byteOffset,archive.byteOffset+archive.byteLength);
    assert.throws(()=>vm.runInContext('unzip(tampered)',ctx),/يتجاوز أحد أجزاء XLSX/);
    const eocd=archive.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));assert(eocd>=0);
    archive.writeUInt16LE(2049,eocd+10);
    ctx.manyEntries=archive.buffer.slice(archive.byteOffset,archive.byteOffset+archive.byteLength);
    assert.throws(()=>vm.runInContext('unzip(manyEntries)',ctx),/عدداً أكبر من الحد/);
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
  await test('دقة آمنة: القيمة الرقمية الثانوية لا تعرض رقماً مقرباً على أنه دقيق', () => {
    const exact='900719925474099312345.125';
    const total=engine.sumDecimal([exact]);
    assert.equal(total.exact,exact);
    assert.equal(total.value,null);
    assert.equal(engine.sumDecimal(['100.25']).value,100.25);
    assert.equal(engine.audit([valid('00001.001.01',exact)]).totalValue,null);
  });
})().catch(e=>{console.error(e);process.exit(1)});
