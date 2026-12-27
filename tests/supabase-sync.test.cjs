const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
assert(!html.includes('new WebSocket('), 'Realtime WebSocket must remain disabled on the low-usage sync path');
assert(html.includes('setInterval(requestAutoSync,300000)'), 'automatic sync must be limited to a five-minute foreground poll');
assert(html.includes('now-lastAutomaticSyncAt<60000'), 'focus and visibility events must be throttled');
const start = html.indexOf('const SUPABASE_URL=');
const end = html.indexOf('async function syncNow(', start);
assert(start >= 0 && end > start, 'Supabase auth and sync helpers must exist before the Firebase sync path');
const source = html.slice(start, end);
const calls = [];
let responseRows = [{record_id:'remote-1',record:{id:'remote-1',plate:'00001.001.01',date:'2026-12-07',dest:'الوادي',qty:'10'},updated_at:'2026-12-20T00:00:00Z',deleted_at:null}];
const ctx = vm.createContext({
  window: {POMPE_SUPABASE_URL: 'https://project.supabase.co', POMPE_SUPABASE_ANON_KEY: 'sb_publishable_test-key'},
  cfg: {provider: 'supabase', uid: 'owner-uuid', email: 'owner@example.test', idt: 'access-test', rt: 'refresh-test', exp: Date.now() + 3600000},
  fetch: async (url, options = {}) => {
    calls.push({url, options});
    if (url.endsWith('/auth/v1/signup')) return new Response(JSON.stringify({access_token:'signup-access',refresh_token:'signup-refresh',user:{id:'owner-uuid'}}), {status:200,headers:{'Content-Type':'application/json'}});
    if (url.includes('/auth/v1/token')) return new Response(JSON.stringify({access_token:'new-access',refresh_token:'new-refresh',expires_in:3600,user:{id:'owner-uuid',email:'owner@example.test'}}), {status:200,headers:{'Content-Type':'application/json'}});
    if (url.includes('/rest/v1/shipment_sync')) {
      if ((options.method || 'GET') === 'POST') return new Response('', {status:201});
      return new Response(JSON.stringify(responseRows), {status:200,headers:{'Content-Type':'application/json'}});
    }
    throw new Error('Unexpected request '+url);
  },
  URLSearchParams, JSON, Date, Number, String, Object, Array, Math, Error, Response,
  saveCfg: () => {}, norm0: r => ({...r,id:r.id,plate:String(r.plate??''),date:r.date||'',dest:r.dest||'',qty:r.qty??0,price:r.price||''}),
  remoteConflictHash: value => 'hash'+String(JSON.stringify(value).length),
  navigator:{onLine:true},syncing:0,syncErr:0,syncErrMsg:'',syncRevision:0,syncDirty:true,syncFlash:0,syncFlashTimer:0,lastSync:'',lastSyncCount:0,
  rec:[],del:{},prevIds:new Set(),paintSyncButton:()=>{},badge:()=>{},persist:()=>{},draw:()=>{},toast:()=>{},persistSyncState:()=>{},schedSync:()=>{},clearTimeout:()=>{},setTimeout:()=>0,
  localStorage:{setItem:()=>{},getItem:key=>key==='shpsb-owner-uid'?'owner-uuid':null},deletedKey:d=>Object.keys(d||{}).sort().join('|'),asDeletedMap:v=>v&&typeof v==='object'?v:{},
  merge:(a,b,preferLocal=false)=>{const m=new Map(),d={...a.del,...b.del};const ordered=preferLocal?[...a.rec,...b.rec]:[...b.rec,...a.rec];for(const r of ordered)if(r&&r.id&&!d[r.id]&&!m.has(r.id))m.set(r.id,r);return{rec:[...m.values()],del:d}}
});
vm.runInContext(source, ctx);

(async () => {
  const signup = await ctx.supabaseAuth('signup', {email:'owner@example.test',password:'correct-horse'});
  assert.equal(signup.user.id, 'owner-uuid');
  assert.equal(calls.at(-1).url, 'https://project.supabase.co/auth/v1/signup');
  assert.equal(calls.at(-1).options.headers.apikey, 'sb_publishable_test-key');
  assert.equal(calls.at(-1).options.headers.Authorization, undefined, 'signup must not use an admin/service-role token');

  ctx.cfg.idt = '';
  ctx.cfg.exp = 0;
  assert.equal(await ctx.supabaseToken(), 'new-access');
  assert.equal(ctx.cfg.rt, 'new-refresh');
  assert.equal(calls.at(-1).url, 'https://project.supabase.co/auth/v1/token?grant_type=refresh_token');

  const rows = await ctx.supabaseReadAll();
  assert.equal(rows.length, 1);
  const read = calls.at(-1);
  assert(read.url.includes('/rest/v1/shipment_sync?'));
  assert(read.url.includes('owner_id=eq.owner-uuid'), 'reads are scoped to the authenticated owner');
  assert.equal(read.options.headers.Authorization, 'Bearer new-access');
  assert.equal(read.options.headers.apikey, 'sb_publishable_test-key');
  assert.equal(read.options.headers.Range, '0-999');

  await ctx.supabaseReadAll(false);
  assert(calls.at(-1).url.includes('deleted_at=is.null'), 'empty-device bootstrap must skip old tombstones');

  await ctx.supabaseWriteRows([
    {owner_id:'owner-uuid',record_id:'local-1',record:{id:'local-1',plate:'00002.001.01',date:'2026-12-07',dest:'الوادي',qty:'20'},updated_at:'2026-12-20T00:00:00.000Z',deleted_at:null},
    {owner_id:'owner-uuid',record_id:'deleted-1',record:null,updated_at:'2026-12-20T00:00:00.000Z',deleted_at:'2026-12-20T00:00:00.000Z'}
  ]);
  const write = calls.at(-1);
  assert.equal(write.options.method, 'POST');
  assert(write.url.includes('on_conflict=owner_id%2Crecord_id'));
  assert.match(write.options.headers.Prefer, /resolution=merge-duplicates/);
  const payload = JSON.parse(write.options.body);
  assert.equal(payload[0].owner_id, 'owner-uuid');
  assert.equal(payload[0].record_id, 'local-1');
  assert.equal(payload[1].record, null, 'deletions are represented as soft-delete tombstones');
  assert.equal(payload[1].deleted_at, payload[1].updated_at);
  assert.equal(write.options.headers.apikey, 'sb_publishable_test-key');
  assert(!JSON.stringify(write.options).includes('service'+'_role'));

  const tooMany = Array.from({length:101}, (_,i)=>({owner_id:'owner-uuid',record_id:'r'+i,record:{id:'r'+i},updated_at:'2026-12-20T00:00:00.000Z',deleted_at:null}));
  const before = calls.filter(x=>x.options.method==='POST').length;
  await ctx.supabaseWriteRows(tooMany);
  const posts = calls.filter(x=>x.options.method==='POST').slice(before);
  assert.deepEqual(posts.map(x=>JSON.parse(x.options.body).length), [100,1], 'large syncs are split into bounded upsert batches');

  responseRows = [{record_id:'shared-1',record:{id:'shared-1',plate:'00001.001.01',date:'2026-12-07',dest:'ورقلة',qty:'12'},updated_at:'2026-12-20T00:00:00Z',deleted_at:null}];
  ctx.rec = [{id:'shared-1',plate:'00001.001.01',date:'2026-12-07',dest:'الوادي',qty:'10',price:''}];
  ctx.del = {};
  const conflictPostStart = calls.filter(x=>x.options.method==='POST').length;
  await ctx.syncSupabaseNow(false);
  assert.equal(ctx.rec.length, 2, 'conflicting data with the same record ID is retained as a review copy');
  assert(ctx.rec.some(r=>r.id==='shared-1'));
  assert(ctx.rec.some(r=>r.id.startsWith('shared-1--cloud-conflict-')));
  const conflictWrites = calls.filter(x=>x.options.method==='POST').slice(conflictPostStart).flatMap(x=>JSON.parse(x.options.body));
  assert.equal(conflictWrites.length, 2, 'both conflicting versions are safely stored under distinct IDs');
  assert.equal(ctx.lastSyncCount, 2);
  const beforeWrongOwner = calls.length;
  ctx.cfg.uid = 'another-user-uuid';
  await ctx.syncSupabaseNow(false);
  assert.equal(calls.length, beforeWrongOwner, 'a device bound to another UID cannot read or upload data');
  assert.equal(ctx.syncErr, 1);
  assert(html.includes('قبل أول مزامنة') && html.includes('shpsb-owner-uid'), 'first sync requires explicit local-data upload approval and binds the device to one owner');
  console.log('PASS Supabase Auth: signup and refresh use the publishable key and user session');
  console.log('PASS Supabase REST: owner-scoped reads, authenticated upserts, soft tombstones, and bounded batches');
  console.log('PASS Supabase merge: same-ID conflicting record versions are both preserved for review');
  console.log('PASS Supabase ownership gate: first sync asks before local-data upload and rejects another account without network access');
})().catch(e => { console.error(e); process.exitCode = 1; });
