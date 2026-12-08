const fs = require('fs');
const vm = require('vm');
const assert = require('assert/strict');
const path = require('path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const engine = require('../audit-engine.js');

function parserContext() {
  const helpers = html.slice(html.indexOf("const AR='٠١٢٣٤٥٦٧٨٩'"), html.indexOf('/* ---------- قراءة xlsx ---------- */'))
    .split('\n').filter(x => !x.includes('(()=>') && !x.startsWith('const themeBtn') && !x.startsWith('const netBadge') && !x.startsWith('addEventListener')).join('\n');
  const parser = html.slice(html.indexOf('async function inflate'), html.indexOf('/* ---------- كتابة xlsx بنفس شكل ملف الحصيلة ---------- */'));
  const persistence = html.slice(html.indexOf('const norm0='), html.indexOf('async function boot()'));
  const duplicates = html.slice(html.indexOf('const plateDuplicateKey='), html.indexOf('const mapK='));
  const writer = html.slice(html.indexOf('/* ---------- كتابة xlsx بنفس شكل ملف الحصيلة ---------- */'), html.indexOf('/*UI*/'));
  const csv = html.slice(html.indexOf('const csvCell='), html.indexOf('const isoDate='));
  const ctx = {console, TextEncoder, TextDecoder, Date, Map, Set, Number, String, Array, Math, RegExp, JSON,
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
  await test('3: تكرار لوحة بعد إزالة المسافات الزائدة يُعرض دون حذف', () => {
    const a=engine.audit([valid('00001.001.01',10),valid(' 00001.001.01 ',20)]);
    assert.equal(a.eligible,2); assert.equal(a.sameDayDuplicates.length,1);
  });
  await test('4: اللوحة نفسها في يوم آخر تبقى ويظهر التكرار العابر للأيام', () => {
    const a=engine.audit([valid('00001.001.01',10,'2026-12-07'),valid('00001.001.01',20,'2026-12-08')]);
    assert.equal(a.eligible,2); assert.equal(a.crossDay.length,1);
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
    const ctx=vm.createContext({});
    const start=html.indexOf("const W='"); const end=html.indexOf('const normalizePlate',start);
    assert(start>=0&&end>start); vm.runInContext(html.slice(start,end),ctx);
    assert.equal(vm.runInContext("groupDest('ادرار')",ctx),'أدرار');
    assert.equal(vm.runInContext("groupDest('أدرار  ')",ctx),'أدرار');
    assert.equal(vm.runInContext("groupDest('وِلَايَة أدرار')",ctx),'أدرار');
    const states=vm.runInContext('W',ctx); assert.equal(states.length,69); assert.equal(states[15],'الجزائر العاصمة');
    for(const state of states) assert.equal(vm.runInContext(`groupDest(${JSON.stringify('ولاية '+state)})`,ctx),state);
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
