import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const publicDir = normalize(join(root, process.env.STATIC_DIR || 'public'));
const port = Number(process.env.PORT || 3000);
const supabaseUrl = String(process.env.SUPABASE_URL || 'https://cwbenhuiextfoiyfboxo.supabase.co').replace(/\/$/, '');
const supabaseKey = process.env.SUPABASE_ANON_KEY || '';
const allowedRpc = new Set(['shipment_activate_device', 'shipment_require_device', 'shipment_summary']);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const rootFrontendFiles = new Set(['index.html', 'audit-engine.js', 'wilayas.js', 'sw.js', 'manifest.webmanifest', 'manus-routes.json', 'logo.svg', 'algeria-map-69-wilayas.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'icon-maskable.svg']);

function send(res, status, body, type = 'application/json; charset=utf-8') { res.writeHead(status, { 'content-type': type, 'cache-control': type.startsWith('application/json') ? 'no-store' : 'no-cache' }); res.end(Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body)); }
async function body(req) { let data = ''; for await (const chunk of req) data += chunk; return data ? JSON.parse(data) : {}; }
async function rpc(name, payload) {
  if (!supabaseUrl || !supabaseKey) throw new Error('server_not_configured');
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: supabaseKey, authorization: `Bearer ${supabaseKey}`, 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  const text = await response.text();
  if (!response.ok) throw new Error(`supabase_${response.status}:${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
async function serve(req, res) {
  if (req.url === '/api/health') return send(res, 200, { ok: true, configured: Boolean(supabaseUrl && supabaseKey), service: 'pompe-terre-39' });
  if (req.method === 'POST' && req.url.startsWith('/api/rpc/')) {
    const name = req.url.slice('/api/rpc/'.length);
    if (!allowedRpc.has(name)) return send(res, 404, { error: 'rpc_not_allowed' });
    try { return send(res, 200, await rpc(name, await body(req))); } catch (error) { return send(res, 502, { error: error.message }); }
  }
  if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
  const rawPath = req.url.split('?')[0];
  let relative;
  try { relative = decodeURIComponent(rawPath === '/' ? '/index.html' : rawPath); } catch { return send(res, 400, { error: 'invalid_path' }); }
  const fileName = relative.replace(/^\/+/, '');
  if (publicDir === root && (!rootFrontendFiles.has(fileName) || fileName.includes('/'))) return send(res, 404, { error: 'not_found' });
  const file = normalize(join(publicDir, relative));
  if (!file.startsWith(publicDir)) return send(res, 403, { error: 'forbidden' });
  try { const data = await readFile(file); return send(res, 200, data, types[extname(file)] || 'application/octet-stream'); } catch { return send(res, 404, { error: 'not_found' }); }
}
http.createServer((req, res) => serve(req, res).catch(error => send(res, 500, { error: error.message }))).listen(port, '0.0.0.0', () => console.log(`Pompe Terre 39 listening on ${port}`));
