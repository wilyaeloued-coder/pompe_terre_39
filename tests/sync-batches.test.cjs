const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert/strict');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf('const firebasePath=');
const end = html.indexOf('async function syncNow(', start);
assert(start >= 0 && end > start, 'Firebase batch sync helpers must exist');
const source = html.slice(start, end);
const requests = [];
const ctx = vm.createContext({
  cfg: {url: 'https://example-default-rtdb.firebaseio.com', uid: 'test-user'},
  getTok: async () => 'test-token',
  firebaseResponseError: async r => new Error('HTTP ' + r.status),
  fetch: async (url, options) => {
    requests.push({url, options, body: JSON.parse(options.body)});
    return new Response('null', {status: 200, headers: {'Content-Type':'application/json'}});
  },
  JSON, Object, String, Array, Math, Error, Response, TextEncoder, encodeURIComponent
});
vm.runInContext(source, ctx);
(async () => {
  const records = {};
  for (let i = 0; i < 1200; i++) records['record-' + i] = {id:'record-' + i, plate:'0000' + i, dest:'ولاية الوادي', qty:'123.45', note:'بيانات تجريبية '.repeat(12)};
  const deleted = Object.fromEntries(Array.from({length:75}, (_,i)=>['deleted-'+i, Date.now()]));
  const count = await ctx.writeFirebaseBatches(records, deleted);
  assert.equal(count, 1275);
  assert(requests.length > 1, 'large datasets must be split into multiple requests');
  let seenRecords = 0, seenDeleted = 0;
  for (const req of requests) {
    assert.equal(req.options.method, 'PATCH');
    assert(req.url.includes('/users/test-user/shp2.json?auth='));
    assert(!req.url.includes('/shp.json'), 'legacy whole-document endpoint must never be written');
    const bodyText = JSON.stringify(req.body);
    assert(new TextEncoder().encode(bodyText).byteLength <= 160 * 1024, 'each batch must remain below the configured UTF-8 byte limit');
    for (const key of Object.keys(req.body)) {
      if (key.startsWith('records/')) seenRecords++;
      if (key.startsWith('deleted/')) seenDeleted++;
    }
  }
  assert.equal(seenRecords, 1200);
  assert.equal(seenDeleted, 75);
  const beforeCollision=requests.length;
  assert.throws(()=>vm.runInContext('firebaseSafeEntries([["a.b",{id:"a.b"}],["a#b",{id:"a#b"}]],"السجلات")',ctx),/تصادم/);
  await assert.rejects(()=>ctx.writeFirebaseBatches({'a.b':{id:'a.b'},'a#b':{id:'a#b'}},{}),/تصادم/);
  await assert.rejects(()=>ctx.writeFirebaseBatches({'a.b':{id:'a.b'}},{}),/محارف غير آمنة/);
  assert.equal(requests.length,beforeCollision,'colliding or unsafe IDs must be rejected before any Firebase request is sent');
  await assert.rejects(()=>ctx.writeFirebaseBatches({'huge-id':{id:'huge-id',note:'بيانات'.repeat(40000)}},{}),/يتجاوز الحد الآمن/);
  assert.equal(requests.length,beforeCollision,'an oversized single record must be rejected before writing');
  const remoteConflict=ctx.remoteRecordEntries([
    {id:'same-remote-id',plate:'00001.111.01',date:'2026-12-01',dest:'ولاية الوادي',qty:'10'},
    {id:'same-remote-id',plate:'00001.111.01',date:'2026-12-01',dest:'ولاية الوادي',qty:'12'},
    {id:'same-remote-id',plate:'00001.111.01',date:'2026-12-01',dest:'ولاية الوادي',qty:'12'}
  ]);
  assert.equal(remoteConflict.size,2,'identical remote duplicates should collapse without losing the distinct record');
  const remoteIds=[...remoteConflict.values()].map(x=>x.id);
  assert(remoteIds.some(id=>id==='same-remote-id'),'the original remote identifier must be retained');
  assert(remoteIds.some(id=>id.startsWith('same-remote-id--remote-conflict-')),'the conflicting remote record must receive a stable shadow identifier');
  console.log('PASS Firebase sync batches: 1,200 records + 75 tombstones split into safe PATCH requests');
  console.log('PASS Firebase key collisions: a.b and a#b rejected before writing');
  console.log('PASS Firebase remote duplicate IDs: conflicting payloads preserved under stable shadow ID');
})().catch(e => { console.error(e); process.exitCode = 1; });
