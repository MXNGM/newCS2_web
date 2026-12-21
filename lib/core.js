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
      // waluta, statystyki, rangi
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS coins INT NOT NULL DEFAULT 100`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS crates_opened INT NOT NULL DEFAULT 0`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS kills INT NOT NULL DEFAULT 0`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS coins_spent INT NOT NULL DEFAULT 0`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS premier_rating INT NOT NULL DEFAULT 0`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS comp_ranks JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS wingman_wins INT NOT NULL DEFAULT 0`;
      await q`CREATE SEQUENCE IF NOT EXISTS item_id_seq START 5000000000001`;
      await q`CREATE TABLE IF NOT EXISTS shop_items (
        id BIGSERIAL PRIMARY KEY, item JSONB NOT NULL, price INT NOT NULL CHECK (price >= 0),
        supply_limit INT, sold INT NOT NULL DEFAULT 0, ends_at TIMESTAMPTZ,
        once_per_account BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await q`CREATE TABLE IF NOT EXISTS purchases (
        id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        shop_item_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await q`CREATE TABLE IF NOT EXISTS listings (
        id BIGSERIAL PRIMARY KEY, seller_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        item JSONB NOT NULL, price INT NOT NULL CHECK (price >= 0),
        status TEXT NOT NULL DEFAULT 'active', buyer_id BIGINT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await q`CREATE TABLE IF NOT EXISTS missions_done (
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, mission_key TEXT NOT NULL,
        completed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, mission_key))`;
      // misje (definicje z folderu missions/ + dodane przez admina), postęp per okres (misje odnawialne)
      await q`CREATE TABLE IF NOT EXISTS missions_custom (
        key TEXT PRIMARY KEY, def JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await q`CREATE TABLE IF NOT EXISTS mission_progress (
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, mission_key TEXT NOT NULL,
        period TEXT NOT NULL DEFAULT '', progress INT NOT NULL DEFAULT 0, done BOOLEAN NOT NULL DEFAULT FALSE,
        completed_at TIMESTAMPTZ, PRIMARY KEY (user_id, mission_key, period))`;
      await q`INSERT INTO mission_progress (user_id, mission_key, period, progress, done, completed_at)
              SELECT user_id, mission_key, '', 1, TRUE, completed_at FROM missions_done ON CONFLICT DO NOTHING`;
      // mecze zgłaszane przez GC (statystyki wg trybu i źródła) + punkty rang
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS rank_points JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await q`CREATE TABLE IF NOT EXISTS matches (
        id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        match_id TEXT NOT NULL, mode TEXT NOT NULL, source TEXT NOT NULL, map TEXT NOT NULL DEFAULT '',
        result TEXT NOT NULL, kills INT NOT NULL DEFAULT 0, deaths INT NOT NULL DEFAULT 0, assists INT NOT NULL DEFAULT 0,
        mvps INT NOT NULL DEFAULT 0, score INT NOT NULL DEFAULT 0, rounds_won INT NOT NULL DEFAULT 0, rounds_lost INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (user_id, match_id))`;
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
  const rows = await sql()`SELECT id, username, is_admin, approved, created_at, coins FROM users WHERE id = ${p.id}`;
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
  const rows = await sql()`SELECT id, username, approved, steam_id, persona_name, avatar_url, inventory, player_level, player_xp, coins, is_admin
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
    coins: u.coins,
    is_admin: !!u.is_admin,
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

// jak requireUser, ale przyjmuje tez token Bearer serwera GC (kupowanie z gry w imieniu zalogowanego gracza)
async function requireUserOrGc(req) {
  const u = await currentUser(req);
  if (u) return u;
  const g = await gcUser(req);
  if (!g) throw new HttpError(401, 'Zaloguj się');
  return { id: g.id, username: g.username, is_admin: g.is_admin, coins: g.coins };
}

async function requireUser(req) {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, 'Zaloguj się');
  return u;
}

async function nextItemId() {
  const r = await sql()`SELECT nextval('item_id_seq') AS n`;
  return Number(r[0].n);
}

// Przedmiot w formacie skryptu GC (klucze jak w draw_cs2_skin_for_crate) + nazwa do wyświetlania.
function cleanItem(raw) {
  const num = (v, lo, hi, def) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : def;
  };
  if (!raw || typeof raw !== 'object') throw new HttpError(400, 'Zły przedmiot');
  const def_index = Math.trunc(num(raw.def_index, 1, 99999, 0));
  if (!def_index) throw new HttpError(400, 'Podaj def_index przedmiotu');
  const item = { def_index, level: 1, quality: Math.trunc(num(raw.quality, 0, 15, 4)),
                 rarity: Math.trunc(num(raw.rarity, 1, 7, 1)), origin: 8 };
  if (raw.paint_index !== undefined && raw.paint_index !== '' && raw.paint_index !== null) {
    item.paint_index = Math.trunc(num(raw.paint_index, 0, 99999, 0));
    item.paint_seed = Math.trunc(num(raw.paint_seed, 0, 1000, 1));
    item.paint_wear = num(raw.paint_wear, 0, 1, 0.1);
  }
  for (const k of ['sticker_id', 'music_id', 'keychain_id']) {
    if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') item[k] = Math.trunc(num(raw[k], 0, 999999, 0));
  }
  if (raw.stat_trak === true || raw.stat_trak === 0) item.stat_trak = 0;
  if (typeof raw.name === 'string' && raw.name.trim()) item.name = raw.name.trim().slice(0, 80);
  return item;
}

// Scalenie ekwipunku z GC z tym, co jest w bazie. base = id przedmiotów, które GC znał przy ostatniej synchronizacji.
// Dzięki temu przedmiot dodany z panelu w trakcie gry nie ginie, a przedmiot zabrany z panelu (rynek, admin) nie wraca.
function mergeInventory(db, gc, base) {
  const baseSet = new Set(base.map(String));
  const gcById = new Map(gc.map((i) => [String(i.id), i]));
  const seen = new Set();
  const out = [];
  for (const it of db) {
    const id = String(it.id);
    seen.add(id);
    if (baseSet.has(id) && !gcById.has(id)) continue;          // GC go zużyło (np. otwarta skrzynka)
    out.push(baseSet.has(id) ? gcById.get(id) : it);          // GC zna ten przedmiot - bierzemy jego wersję (wyposażenie itp.)
  }
  for (const it of gc) {
    const id = String(it.id);
    if (!seen.has(id) && !baseSet.has(id)) out.push(it);       // nowy z GC (drop ze skrzynki)
  }
  return out;
}

async function giveItem(userId, item) {
  const id = await nextItemId();
  const withId = Object.assign({}, item, { id, unacknowledged: true });
  await sql()`UPDATE users SET inventory = inventory || ${JSON.stringify([withId])}::jsonb WHERE id = ${userId}`;
  return withId;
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
  HttpError, route, requireAdmin, requireUser, requireUserOrGc, validCredentials, gcToken, gcUser, gcProfile,
  nextItemId, cleanItem, giveItem, mergeInventory,
};
