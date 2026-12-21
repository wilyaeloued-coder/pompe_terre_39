const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert/strict');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf("const SUPABASE_URL=");
const end = html.indexOf('async function syncNow(', start);
assert(start >= 0 && end > start, 'Supabase sync helpers must exist');
const source = html.slice(start, end);
const requests = [];
const ctx = vm.createContext({
  cfg: {uid: 'test-user', refreshToken: 'refresh', accessToken: 'token', expiresAt: Date.now() + 3600000},
  norm0: r => ({id:r.id||'',plate:String(r.plate||''),date:r.date||'',dest:r.dest||'',qty:r.qty??0,price:r.price||''}),
  SUPABASE_URL: 'https://example.supabase.co',
  fetch: async (url, options) => {
    requests.push({url, options, body: JSON.parse(options.body)});
    return new Response('{}', {status: 200, headers: {'Content-Type':'application/json'}});
  },
  getSupabaseToken: async () => 'token',
  withTimeout: p => p,
  sbHeaders: (token, extra={}) => ({Authorization:'Bearer '+token,...extra}),
  sbJson: async r => ({}),
  JSON, Object, String, Array, Math, Error, Response, TextEncoder, Date, encodeURIComponent, URLSearchParams, clearTimeout, setTimeout
});
vm.runInContext(source, ctx);
(async () => {
  const entries = [];
  for (let i = 0; i < 1200; i++) entries.push({owner_id:'test-user',record_id:'record-' + i,record:{id:'record-' + i,plate:'0000' + i,dest:'الوادي',qty:'123.45'},deleted_at:null});
  for (let i = 0; i < 75; i++) entries.push({owner_id:'test-user',record_id:'deleted-' + i,record:null,deleted_at:new Date(1765300000000+i).toISOString()});
  const count = await ctx.writeSupabaseBatch(entries);
  assert.equal(count, 1275);
  assert.equal(requests.length, 13, '1,275 rows must be split into 100-row upserts');
  assert(requests.every(r => r.options.method === 'POST' && r.url.includes('/rest/v1/shipment_sync?on_conflict=')));
  assert(requests.every(r => r.options.headers.Prefer.includes('merge-duplicates')));
  assert.equal(requests.reduce((n,r)=>n+r.body.length,0),1275);
  const state=ctx.remoteSupabaseState([
    {record_id:'a',record:{id:'a',plate:'1',qty:'10'},updated_at:'2026-12-20T00:00:00Z',deleted_at:null},
    {record_id:'b',record:null,updated_at:'2026-12-20T00:00:01Z',deleted_at:'2026-12-20T00:00:01Z'}
  ]);
  assert.equal(state.rec.length,1); assert.equal(state.del.b,Date.parse('2026-12-20T00:00:01Z'));
  console.log('PASS Supabase sync batches: 1,200 records + 75 tombstones split into 100-row upserts');
  console.log('PASS Supabase remote rows: live records and tombstones are separated safely');
})().catch(e => { console.error(e); process.exitCode = 1; });
