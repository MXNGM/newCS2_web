// Wspólny kod API: połączenie z Neon, hasła (scrypt), sesje (podpisane cookie), obsługa żądań.
// Żadnych sekretów w repo - wszystko z process.env (Vercel -> Storage / Environment Variables).
const crypto = require('crypto');
const { neon } = require('@neondatabase/serverless');

const SESSION_DAYS = 7;
const COOKIE = 'ncs2_session';

function dbUrl() {
  return process.env.STORAGE_DATABASE_URL || process.env.STORAGE_POSTGRES_URL || process.env.DATABASE_URL;
}

let _sql = null;
function sql() {
  if (!_sql) {
    const url = dbUrl();
    if (!url) throw new Error('Brak connection stringa bazy (STORAGE_DATABASE_URL)');
    _sql = neon(url);
  }
  return _sql;
}

// ---------- hasła ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  try {
    const [alg, saltHex, hashHex] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

// ---------- schemat + konto admina ----------
let _ready = null;
function ensureSchema() {
  if (!_ready) {
    _ready = (async () => {
      const q = sql();
      await q`CREATE TABLE IF NOT EXISTS users (
        id            BIGSERIAL PRIMARY KEY,
        username      TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
        approved      BOOLEAN NOT NULL DEFAULT FALSE,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
      await q`CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (lower(username))`;
      // dane gracza dla serwera GC (ekwipunek itd.)
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS steam_id BIGINT`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS persona_name TEXT`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT ''`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS inventory JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS player_level INT NOT NULL DEFAULT 1`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS player_xp INT NOT NULL DEFAULT 0`;
      await q`UPDATE users SET steam_id = 76561198000000000 + id WHERE steam_id IS NULL`;
      // jedno konto admina - tylko jeśli ustawiono ADMIN_PASSWORD i admin jeszcze nie istnieje
      if (process.env.ADMIN_PASSWORD) {
        const login = process.env.ADMIN_LOGIN || 'admin';
        await q`INSERT INTO users (username, password_hash, is_admin, approved)
                VALUES (${login}, ${hashPassword(process.env.ADMIN_PASSWORD)}, TRUE, TRUE)
                ON CONFLICT DO NOTHING`;
      }
    })().catch((e) => { _ready = null; throw e; });
  }
  return _ready;
}

// ---------- sesje (podpisane HMAC cookie) ----------
function secret() {
  return process.env.SESSION_SECRET ||
    crypto.createHash('sha256').update('newcs2-session|' + (process.env.STORAGE_PGPASSWORD || dbUrl() || '')).digest();
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return body + '.' + mac;
}

function verifyToken(token) {
  if (!token) return null;
  const [body, mac] = String(token).split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function setSession(res, userId) {
  const token = sign({ id: userId, exp: Date.now() + SESSION_DAYS * 86400000 });
  res.setHeader('Set-Cookie',
    `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}`);
}

function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
}

async function currentUser(req) {
  const p = verifyToken(readCookie(req, COOKIE));
  if (!p) return null;
  const rows = await sql()`SELECT id, username, is_admin, approved, created_at FROM users WHERE id = ${p.id}`;
  return rows[0] && rows[0].approved ? rows[0] : null;
}

// ---------- token dla serwera GC (Bearer, osobny od cookie strony) ----------
function gcToken(userId) {
  return sign({ id: userId, gc: true, exp: Date.now() + SESSION_DAYS * 86400000 });
}

async function gcUser(req) {
  const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ''));
  const p = verifyToken(m && m[1]);
  if (!p || p.gc !== true) return null;
  const rows = await sql()`SELECT id, username, approved, steam_id, persona_name, avatar_url, inventory, player_level, player_xp
                           FROM users WHERE id = ${p.id}`;
  return rows[0] && rows[0].approved ? rows[0] : null;
}

// profil w formacie, którego oczekuje skrypt GC (steam_id jako tekst - liczba przekracza 2^53)
function gcProfile(u) {
  return {
    username: u.username,
    persona_name: u.persona_name || u.username,
    steam_id: String(u.steam_id),
    avatar_url: u.avatar_url || '',
    player_level: u.player_level,
    player_xp: u.player_xp,
    inventory: u.inventory,
  };
}

// ---------- obsługa żądań ----------
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  return b && typeof b === 'object' ? b : {};
}

// route('POST', async ({ req, res, body }) => data)
function route(method, fn) {
  return async (req, res) => {
    try {
      if (req.method !== method) { res.setHeader('Allow', method); throw new HttpError(405, 'Metoda niedozwolona'); }
      if (method !== 'GET' && !String(req.headers['content-type'] || '').includes('application/json')) {
        throw new HttpError(415, 'Wymagany JSON');
      }
      await ensureSchema();
      const data = await fn({ req, res, body: parseBody(req) });
      if (!res.writableEnded) send(res, 200, data === undefined ? { ok: true } : data);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      console.error(e);
      send(res, 500, { error: 'Błąd serwera' });
    }
  };
}

async function requireAdmin(req) {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, 'Zaloguj się');
  if (!u.is_admin) throw new HttpError(403, 'Brak uprawnień');
  return u;
}

function validCredentials(username, password) {
  if (typeof username !== 'string' || !/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
    throw new HttpError(400, 'Login: 3-32 znaki (litery, cyfry, _ . -)');
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'Hasło: 8-128 znaków');
  }
}

module.exports = {
  sql, ensureSchema, hashPassword, verifyPassword, setSession, clearSession, currentUser,
  HttpError, route, requireAdmin, validCredentials, gcToken, gcUser, gcProfile,
};
