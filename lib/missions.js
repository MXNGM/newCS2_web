// Silnik misji: definicje z folderu missions/*.json + z bazy (dodane przez admina), postęp per okres (misje odnawialne).
const fs = require('fs');
const path = require('path');
const { sql, HttpError } = require('./core');

const DIR = path.join(__dirname, '..', 'missions');
const EVENTS = ['gc_login', 'match', 'manual'];
const MODES = ['premier', 'competitive', 'wingman', 'casual', 'deathmatch', 'other'];
const SOURCES = ['bots', 'matchmaking'];
const RESULTS = ['win', 'loss', 'draw'];
const STATS = ['count', 'wins', 'kills', 'assists', 'mvps', 'score'];

function isoOrNull(v, name) {
  if (v === null || v === undefined || v === '') return null;
  const t = new Date(v);
  if (isNaN(t)) throw new HttpError(400, `Zła data w polu ${name}`);
  return t.toISOString();
}

function oneOf(v, list, name, def) {
  const x = v === undefined || v === '' ? def : v;
  if (x !== 'any' && !list.includes(x)) throw new HttpError(400, `Złe pole ${name}`);
  return x;
}

// Walidacja + uzupełnienie domyślnych. Rzuca HttpError(400) przy błędzie.
function normalize(raw) {
  if (!raw || typeof raw !== 'object') throw new HttpError(400, 'Zła misja');
  const key = String(raw.key || '');
  if (!/^[a-z0-9_]{2,40}$/.test(key)) throw new HttpError(400, 'Klucz misji: 2-40 znaków a-z 0-9 _');
  const title = String(raw.title || '').trim();
  if (!title || title.length > 80) throw new HttpError(400, 'Tytuł misji: 1-80 znaków');
  const desc = String(raw.desc || '').slice(0, 300);
  const reward = Number(raw.reward);
  if (!Number.isInteger(reward) || reward < 0 || reward > 100000) throw new HttpError(400, 'Nagroda: liczba całkowita 0-100000');
  const event = String(raw.event || 'match');
  if (!EVENTS.includes(event)) throw new HttpError(400, 'Zły event misji');
  const f = raw.filter || {};
  const filter = {
    source: oneOf(f.source, SOURCES, 'filter.source', 'any'),
    mode: oneOf(f.mode, MODES, 'filter.mode', 'any'),
    result: oneOf(f.result, RESULTS, 'filter.result', 'any'),
    map: f.map && f.map !== 'any' ? String(f.map).toLowerCase().slice(0, 40) : 'any',
  };
  const stat = raw.stat === undefined || raw.stat === '' ? 'count' : String(raw.stat);
  if (!STATS.includes(stat)) throw new HttpError(400, 'Zła statystyka misji');
  const target = raw.target === undefined || raw.target === '' ? 1 : Number(raw.target);
  if (!Number.isInteger(target) || target < 1 || target > 1000000) throw new HttpError(400, 'Cel: liczba całkowita >= 1');
  const repeat = String(raw.repeat || 'none');
  if (!/^(none|hourly|daily|weekly|monthly|every:\d{1,3})$/.test(repeat)) throw new HttpError(400, 'Zły tryb powtarzania');
  if (repeat.startsWith('every:') && (Number(repeat.slice(6)) < 1 || Number(repeat.slice(6)) > 720)) throw new HttpError(400, 'every:N - N od 1 do 720 godzin');
  const starts_at = isoOrNull(raw.starts_at, 'starts_at');
  const ends_at = isoOrNull(raw.ends_at, 'ends_at');
  if (starts_at && ends_at && new Date(ends_at) <= new Date(starts_at)) throw new HttpError(400, 'Koniec misji musi być po początku');
  return { key, title, desc, reward, event, filter, stat, target, starts_at, ends_at, repeat, enabled: raw.enabled !== false };
}

let _fileCache = null;
function fileMissions() {
  if (_fileCache) return _fileCache;
  const out = [];
  let names = [];
  try { names = fs.readdirSync(DIR); } catch (e) { console.error('Brak folderu missions:', e.message); }
  for (const n of names.sort()) {
    if (!n.endsWith('.json') || n.startsWith('_')) continue;
    try {
      const m = normalize(JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8')));
      out.push(Object.assign(m, { source: 'file' }));
    } catch (e) {
      console.error('Zła misja', n, e.message);
    }
  }
  return (_fileCache = out);
}

async function allMissions() {
  const rows = await sql()`SELECT key, def FROM missions_custom ORDER BY created_at`;
  const files = fileMissions();
  const taken = new Set(files.map((m) => m.key));
  const out = files.slice();
  for (const r of rows) {
    if (taken.has(r.key)) continue;
    try { out.push(Object.assign(normalize(Object.assign({}, r.def, { key: r.key })), { source: 'admin' })); } catch { /* uszkodzony wpis */ }
  }
  return out;
}

// ---------- okresy (misje odnawialne), czas polski ----------
function warsaw(ms) {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const p = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return p;
}

function periodKey(m, ms) {
  const r = m.repeat;
  if (r === 'none') return '';
  if (r.startsWith('every:')) return 'e' + Math.floor(ms / (Number(r.slice(6)) * 3600000));
  const p = warsaw(ms);
  if (r === 'hourly') return `${p.year}-${p.month}-${p.day}T${p.hour}`;
  if (r === 'daily') return `${p.year}-${p.month}-${p.day}`;
  if (r === 'monthly') return `${p.year}-${p.month}`;
  // weekly: tydzień ISO (poniedziałek = początek)
  const d = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)));
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow + 3);                 // czwartek tego tygodnia wyznacza rok ISO
  const y = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const week = 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(week).padStart(2, '0')}`;
}

// Kiedy zaczyna się następny okres (ms) albo null dla misji jednorazowych.
function nextReset(m, ms) {
  if (m.repeat === 'none') return null;
  const k = periodKey(m, ms);
  let t = ms;
  for (let i = 0; i < 24 * 32; i++) {
    t += 3600000;
    if (periodKey(m, t) !== k) {
      let lo = t - 3600000, hi = t;
      while (hi - lo > 1000) { const mid = Math.floor((lo + hi) / 2); if (periodKey(m, mid) !== k) hi = mid; else lo = mid; }
      return hi;
    }
  }
  return null;
}

function isActive(m, ms) {
  if (!m.enabled) return false;
  if (m.starts_at && ms < new Date(m.starts_at).getTime()) return false;
  if (m.ends_at && ms >= new Date(m.ends_at).getTime()) return false;
  return true;
}

function filterMatches(m, ctx) {
  const f = m.filter || {};
  for (const k of ['source', 'mode', 'result']) if (f[k] && f[k] !== 'any' && f[k] !== ctx[k]) return false;
  if (f.map && f.map !== 'any' && String(ctx.map || '').toLowerCase() !== f.map) return false;
  return true;
}

function amount(m, ctx) {
  switch (m.stat) {
    case 'wins': return ctx.result === 'win' ? 1 : 0;
    case 'kills': return ctx.kills | 0;
    case 'assists': return ctx.assists | 0;
    case 'mvps': return ctx.mvps | 0;
    case 'score': return ctx.score | 0;
    default: return 1;
  }
}

// Zdarzenie dla gracza -> postęp misji. Zwraca listę ukończonych teraz misji (nagroda w monetach przyznana).
async function triggerEvent(userId, event, ctx) {
  const ms = Date.now();
  const completed = [];
  for (const m of await allMissions()) {
    if (m.event !== event || !isActive(m, ms) || !filterMatches(m, ctx || {})) continue;
    if (event === 'manual' && m.key !== (ctx || {}).key) continue;
    const inc = amount(m, ctx || {});
    if (inc <= 0) continue;
    const period = periodKey(m, ms);
    const r = await sql()`INSERT INTO mission_progress (user_id, mission_key, period, progress)
      VALUES (${userId}, ${m.key}, ${period}, ${Math.min(inc, m.target)})
      ON CONFLICT (user_id, mission_key, period)
      DO UPDATE SET progress = LEAST(mission_progress.progress + ${inc}, ${m.target}) WHERE NOT mission_progress.done
      RETURNING progress`;
    if (r.length && r[0].progress >= m.target) {
      const c = await sql()`UPDATE mission_progress SET done = TRUE, completed_at = now()
        WHERE user_id = ${userId} AND mission_key = ${m.key} AND period = ${period} AND NOT done RETURNING 1`;
      if (c.length) {
        if (m.reward > 0) await sql()`UPDATE users SET coins = coins + ${m.reward} WHERE id = ${userId}`;
        completed.push({ key: m.key, title: m.title, reward: m.reward });
      }
    }
  }
  return completed;
}

// Lista dla gracza: aktywne + niedawno zakończone, z postępem w bieżącym okresie.
async function missionsFor(userId, isAdmin) {
  const ms = Date.now();
  const prog = await sql()`SELECT mission_key, period, progress, done, completed_at FROM mission_progress WHERE user_id = ${userId}`;
  const by = new Map(prog.map((p) => [p.mission_key + '|' + p.period, p]));
  const out = [];
  for (const m of await allMissions()) {
    const active = isActive(m, ms);
    const upcoming = m.enabled && m.starts_at && ms < new Date(m.starts_at).getTime();
    if (!isAdmin && !m.enabled) continue;
    const p = by.get(m.key + '|' + periodKey(m, ms));
    const last = prog.filter((x) => x.mission_key === m.key && x.done).sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at))[0];
    if (!active && !upcoming && !p && !last && !isAdmin) continue;      // zakończone i nigdy nie ruszone - ukrywamy
    out.push(Object.assign({}, m, {
      status: !m.enabled ? 'disabled' : active ? 'active' : upcoming ? 'upcoming' : 'ended',
      progress: p ? p.progress : 0,
      done: !!(p && p.done),
      completed_at: p && p.done ? p.completed_at : (last ? last.completed_at : null),
      resets_at: active && m.repeat !== 'none' ? nextReset(m, ms) : null,
    }));
  }
  return out;
}

module.exports = { normalize, allMissions, fileMissions, triggerEvent, missionsFor, periodKey, nextReset, isActive, EVENTS, MODES, SOURCES, STATS };
