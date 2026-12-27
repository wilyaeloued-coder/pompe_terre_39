const ALLOWED_ORIGINS = new Set(["https://wilyaeloued-coder.github.io", "http://localhost:4173", "http://127.0.0.1:4173"]);
const ITERATIONS = 100000;
const SESSION_SECONDS = 2592000;
const enc = new TextEncoder();

function headers(origin) {
  const h = { "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Range,Range-Unit,Prefer,apikey,X-Setup-Token", "Access-Control-Max-Age": "86400", Vary: "Origin" };
  if (ALLOWED_ORIGINS.has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
function reply(data, status, origin, extra = {}) {
  const h = { ...headers(origin), ...extra };
  if (data !== null) h["Content-Type"] = "application/json; charset=utf-8";
  return new Response(data === null ? null : JSON.stringify(data), { status, headers: h });
}
function error(message, status, origin) { return reply({ error: message }, status, origin); }
function token() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function sha(value) {
  const bytes = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function passwordHash(password, salt, iterations = ITERATIONS) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations }, key, 256);
  return [...new Uint8Array(bits)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function constantEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const now = () => new Date().toISOString();
async function jsonBody(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 1000000) throw new Error("payload_too_large");
  try { return JSON.parse(raw); } catch { throw new Error("invalid_json"); }
}
async function newSession(env, user, origin) {
  const raw = token(), stamp = now(), expires = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
  await env.DB.prepare("INSERT INTO app_sessions(token_hash,user_id,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?)")
    .bind(await sha(raw), user.id, stamp, expires, stamp).run();
  return reply({ access_token: raw, refresh_token: raw, token_type: "bearer", expires_in: SESSION_SECONDS, user: { id: user.id, email: user.email } }, 200, origin);
}
async function sessionFor(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const raw = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!raw) return null;
  const hash = await sha(raw);
  const user = await env.DB.prepare("SELECT u.id,u.email,u.is_active,s.expires_at FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?")
    .bind(hash, now()).first();
  return user && user.is_active === 1 ? { ...user, tokenHash: hash } : null;
}
async function authHandler(request, env, url, origin) {
  if (url.pathname === "/auth/v1/token" && request.method === "POST") {
    const body = await jsonBody(request), grant = url.searchParams.get("grant_type");
    if (grant === "password") {
      const email = String(body.email || "").trim().toLowerCase(), password = String(body.password || "");
      const user = await env.DB.prepare("SELECT id,email,password_salt,password_hash,password_iterations,is_active FROM app_users WHERE email=? COLLATE NOCASE").bind(email).first();
      if (!user || user.is_active !== 1 || !user.password_hash || !user.password_salt) return error("invalid_credentials", 401, origin);
      if (!constantEqual(await passwordHash(password, user.password_salt, user.password_iterations || ITERATIONS), user.password_hash)) return error("invalid_credentials", 401, origin);
      return newSession(env, user, origin);
    }
    if (grant === "refresh_token") {
      const raw = String(body.refresh_token || ""), hash = await sha(raw);
      const user = await env.DB.prepare("SELECT u.id,u.email,u.is_active FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?")
        .bind(hash, now()).first();
      if (!user || user.is_active !== 1) return error("invalid_refresh_token", 401, origin);
      await env.DB.prepare("DELETE FROM app_sessions WHERE token_hash=?").bind(hash).run();
      return newSession(env, user, origin);
    }
    return error("unsupported_grant_type", 400, origin);
  }
  if (url.pathname === "/auth/v1/logout" && request.method === "POST") {
    const session = await sessionFor(request, env);
    if (session) await env.DB.prepare("DELETE FROM app_sessions WHERE token_hash=?").bind(session.tokenHash).run();
    return reply(null, 204, origin);
  }
  return null;
}
async function activate(request, env, origin) {
  console.info("activation_stage", "started");
  if (!env.BOOTSTRAP_TOKEN) return error("setup_not_configured", 503, origin);
  if (!constantEqual(request.headers.get("X-Setup-Token") || "", env.BOOTSTRAP_TOKEN)) return error("invalid_setup_token", 401, origin);
  const body = await jsonBody(request), email = String(body.email || "").trim().toLowerCase(), password = String(body.password || "");
  console.info("activation_stage", "payload_validated");
  if (email !== "admin@admin.com") return error("admin_email_mismatch", 400, origin);
  if (password.length < 12 || password.length > 256) return error("password_must_be_12_to_256_characters", 400, origin);
  const user = await env.DB.prepare("SELECT id,email,is_active,password_hash FROM app_users WHERE email=? COLLATE NOCASE").bind(email).first();
  console.info("activation_stage", "admin_lookup_complete", { found: !!user, active: user?.is_active === 1, hasPasswordHash: !!user?.password_hash });
  if (!user || user.password_hash || user.is_active !== 0) return error("activation_unavailable", 409, origin);
  const salt = token();
  console.info("activation_stage", "password_hash_started");
  const hash = await passwordHash(password, salt);
  console.info("activation_stage", "password_hash_complete");
  const result = await env.DB.prepare("UPDATE app_users SET password_salt=?,password_hash=?,password_iterations=?,is_active=1,updated_at=? WHERE id=? AND password_hash IS NULL AND is_active=0")
    .bind(salt, hash, ITERATIONS, now(), user.id).run();
  console.info("activation_stage", "database_update_complete", { changes: result.meta?.changes ?? null });
  if (!result.meta || result.meta.changes !== 1) return error("activation_conflict", 409, origin);
  return reply({ status: "activated", email: user.email }, 200, origin);
}
async function shipmentHandler(request, env, url, user, origin) {
  if (url.pathname !== "/rest/v1/shipment_sync") return null;
  if (request.method === "GET") {
    if (url.searchParams.get("owner_id") !== "eq." + user.id) return error("owner_scope_forbidden", 403, origin);
    const where = ["owner_id=?"], args = [user.id], updated = url.searchParams.get("updated_at") || "";
    if (updated.startsWith("gt.")) { where.push("updated_at>?"); args.push(updated.slice(3)); }
    const deleted = url.searchParams.get("deleted_at") || "", orFilter = url.searchParams.get("or") || "";
    if (deleted === "is.null") where.push("deleted_at IS NULL");
    else if (orFilter.includes("deleted_at.gt.")) {
      const mark = "deleted_at.gt.", start = orFilter.indexOf(mark) + mark.length, cutoff = orFilter.slice(start).replace(/[)]/g, "");
      if (cutoff) { where.push("(deleted_at IS NULL OR deleted_at>?)"); args.push(cutoff); }
    }
    const order = url.searchParams.get("order") || "";
    const orderSql = order.startsWith("updated_at.asc") ? "updated_at ASC,record_id ASC" : "record_id ASC";
    const range = /^(\d+)-(\d+)$/.exec(request.headers.get("Range") || "0-999");
    const offset = range ? Number(range[1]) : 0, end = range ? Number(range[2]) : offset + 999;
    const limit = Math.min(1000, Math.max(1, end - offset + 1));
    const result = await env.DB.prepare("SELECT record_id,record_json,updated_at,deleted_at FROM shipment_sync WHERE " + where.join(" AND ") + " ORDER BY " + orderSql + " LIMIT ? OFFSET ?")
      .bind(...args, limit, offset).all();
    const rows = (result.results || []).map(row => ({ record_id: row.record_id, record: row.record_json === null ? null : JSON.parse(row.record_json), updated_at: row.updated_at, deleted_at: row.deleted_at }));
    return reply(rows, 200, origin, { "Content-Range": offset + "-" + (offset + rows.length - 1) + "/*" });
  }
  if (request.method === "POST") {
    if (url.searchParams.get("on_conflict") !== "owner_id,record_id") return error("upsert_conflict_key_required", 400, origin);
    const rows = await jsonBody(request);
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) return error("batch_must_contain_1_to_100_rows", 400, origin);
    const statements = [];
    for (const row of rows) {
      if (!row || row.owner_id !== user.id || typeof row.record_id !== "string" || row.record_id.length < 1 || row.record_id.length > 200 ||
          (row.record !== null && (typeof row.record !== "object" || Array.isArray(row.record))) || typeof row.updated_at !== "string") return error("invalid_shipment_row", 400, origin);
      const record = row.record === null ? null : JSON.stringify(row.record);
      if (record && record.length > 20000) return error("record_too_large", 413, origin);
      statements.push(env.DB.prepare(
        "INSERT INTO shipment_sync(owner_id,record_id,record_json,updated_at,deleted_at,device_id) VALUES(?,?,?,?,?,?) " +
        "ON CONFLICT(owner_id,record_id) DO UPDATE SET record_json=excluded.record_json,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at,device_id=excluded.device_id " +
        "WHERE julianday(excluded.updated_at)>=julianday(shipment_sync.updated_at)"
      ).bind(user.id, row.record_id, record, row.updated_at, row.deleted_at || null, row.device_id || null));
    }
    await env.DB.batch(statements);
    return reply(null, 204, origin);
  }
  return error("method_not_allowed", 405, origin);
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return origin && !ALLOWED_ORIGINS.has(origin) ? new Response(null, { status: 403 }) : new Response(null, { status: 204, headers: headers(origin) });
    if (origin && !ALLOWED_ORIGINS.has(origin)) return error("origin_not_allowed", 403, origin);
    const url = new URL(request.url);
    try {
      if (url.pathname === "/health") {
        const check = await env.DB.prepare("SELECT 1 AS connected").first();
        return reply({ status: check && check.connected === 1 ? "ok" : "degraded", database: check && check.connected === 1 ? "connected" : "unavailable" }, check && check.connected === 1 ? 200 : 503, origin);
      }
      if (url.pathname === "/admin/activate" && request.method === "POST") return activate(request, env, origin);
      const auth = await authHandler(request, env, url, origin);
      if (auth) return auth;
      if (url.pathname.startsWith("/auth/v1/")) return error("not_found", 404, origin);
      const user = await sessionFor(request, env);
      if (!user) return error("unauthorized", 401, origin);
      const shipment = await shipmentHandler(request, env, url, user, origin);
      return shipment || error("not_found", 404, origin);
    } catch (e) {
      console.error("worker_request_failed", { path: new URL(request.url).pathname, name: String(e?.name || "Error"), message: String(e?.message || "internal_error") });
      const msg = String(e && e.message || "internal_error");
      return error(msg === "payload_too_large" ? msg : "internal_error", msg === "payload_too_large" ? 413 : 500, origin);
    }
  }
};
