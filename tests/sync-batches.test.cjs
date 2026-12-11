const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert/strict');
const {TextEncoder} = require('util');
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
    assert(Buffer.byteLength(bodyText, 'utf8') <= 160 * 1024, 'each UTF-8 batch must stay within the 160 KiB safety budget');
    for (const key of Object.keys(req.body)) {
      if (key.startsWith('records/')) seenRecords++;
      if (key.startsWith('deleted/')) seenDeleted++;
    }
  }
  assert.equal(seenRecords, 1200);
  assert.equal(seenDeleted, 75);
  assert.equal(vm.runInContext("firebaseKeySafe('a/b')!==firebaseKeySafe('a_b')", ctx), true, 'encoded Firebase keys must not collapse distinct IDs');
  const beforeOversize = requests.length;
  await assert.rejects(ctx.writeFirebaseBatches({oversized:{payload:'x'.repeat(170*1024)}}, {}), /سجل واحد يتجاوز/);
  assert.equal(requests.length, beforeOversize, 'oversized single records must fail before sending');
  console.log('PASS Firebase sync batches: 1,200 records + 75 tombstones split into safe PATCH requests');
})().catch(e => { console.error(e); process.exitCode = 1; });
