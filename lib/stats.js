// Mecze zgłaszane przez serwer GC: zapis, statystyki wg trybu i źródła (boty / matchmaking), liczenie rang.
const { sql, HttpError } = require('./core');
const { MODES, SOURCES } = require('./missions');

// Tylko te źródła zmieniają rangi/rating (boty zasilają same statystyki). Żeby rangi liczyły się też z gier z botami: dopisz 'bots'.
const RANKED_SOURCES = ['matchmaking'];
const RESULTS = ['win', 'loss', 'draw'];
const MAX_PREMIER = 30000;
const MAX_RANK = 18;                    // The Global Elite

const int = (v, max = 1000000) => { const n = Math.floor(Number(v) || 0); return n < 0 ? 0 : Math.min(n, max); };

function validateMatch(b) {
  const mode = String(b.mode || '');
  const source = String(b.source || '');
  const result = String(b.result || '');
  if (!MODES.includes(mode)) throw new HttpError(400, 'Zły tryb');
  if (!SOURCES.includes(source)) throw new HttpError(400, 'Złe źródło meczu');
  if (!RESULTS.includes(result)) throw new HttpError(400, 'Zły wynik');
  const match_id = String(b.match_id || '').slice(0, 80);
  if (!match_id) throw new HttpError(400, 'Brak match_id');
  return {
    match_id, mode, source, result, map: String(b.map || '').toLowerCase().slice(0, 40),
    kills: int(b.kills, 500), deaths: int(b.deaths, 500), assists: int(b.assists, 500), mvps: int(b.mvps, 100),
    score: int(b.score, 10000), rounds_won: int(b.rounds_won, 100), rounds_lost: int(b.rounds_lost, 100),
  };
}

// Zmiana rang po meczu. cur = {premier_rating, comp_ranks, rank_points, wingman_wins}; zwraca nowe wartości.
function applyRanks(cur, m) {
  const out = {
    premier_rating: cur.premier_rating, wingman_wins: cur.wingman_wins,
    comp_ranks: Object.assign({}, cur.comp_ranks), rank_points: Object.assign({}, cur.rank_points),
  };
  if (!RANKED_SOURCES.includes(m.source)) return out;
  if (m.mode === 'premier') {
    const d = m.result === 'win' ? 200 + Math.min(m.kills * 5, 200) : m.result === 'loss' ? -150 : 0;
    out.premier_rating = Math.max(0, Math.min(MAX_PREMIER, out.premier_rating + d));
  } else if (m.mode === 'competitive' && m.map) {
    const d = m.result === 'win' ? 30 : m.result === 'loss' ? -20 : 5;
    const pts = Math.max(0, (Number(out.rank_points[m.map]) || 0) + d);
    out.rank_points[m.map] = pts;
    out.comp_ranks[m.map] = pts <= 0 ? 0 : Math.min(MAX_RANK, 1 + Math.floor(pts / 100));
  } else if (m.mode === 'wingman') {
    if (m.result === 'win') out.wingman_wins += 1;
    const d = m.result === 'win' ? 30 : m.result === 'loss' ? -20 : 5;
    const pts = Math.max(0, (Number(out.rank_points.wingman) || 0) + d);
    out.rank_points.wingman = pts;
    out.comp_ranks.wingman = pts <= 0 ? 0 : Math.min(MAX_RANK, 1 + Math.floor(pts / 100));
  }
  return out;
}

async function recordMatch(userId, body) {
  const m = validateMatch(body);
  const ins = await sql()`INSERT INTO matches (user_id, match_id, mode, source, map, result, kills, deaths, assists, mvps, score, rounds_won, rounds_lost)
    VALUES (${userId}, ${m.match_id}, ${m.mode}, ${m.source}, ${m.map}, ${m.result}, ${m.kills}, ${m.deaths}, ${m.assists}, ${m.mvps}, ${m.score}, ${m.rounds_won}, ${m.rounds_lost})
    ON CONFLICT (user_id, match_id) DO NOTHING RETURNING id`;
  if (!ins.length) return { match: m, duplicate: true };
  const cur = (await sql()`SELECT premier_rating, comp_ranks, rank_points, wingman_wins FROM users WHERE id = ${userId}`)[0];
  const next = applyRanks({
    premier_rating: cur.premier_rating, wingman_wins: cur.wingman_wins,
    comp_ranks: cur.comp_ranks || {}, rank_points: cur.rank_points || {},
  }, m);
  await sql()`UPDATE users SET kills = kills + ${m.kills}, premier_rating = ${next.premier_rating}, wingman_wins = ${next.wingman_wins},
    comp_ranks = ${JSON.stringify(next.comp_ranks)}::jsonb, rank_points = ${JSON.stringify(next.rank_points)}::jsonb WHERE id = ${userId}`;
  return { match: m, duplicate: false, ranks: { premier_rating: next.premier_rating, comp_ranks: next.comp_ranks, wingman_wins: next.wingman_wins } };
}

// Statystyki wg (tryb, źródło) + ostatnie mecze.
async function statsFor(userId) {
  const rows = await sql()`SELECT mode, source, count(*)::int AS matches,
      count(*) FILTER (WHERE result = 'win')::int AS wins, count(*) FILTER (WHERE result = 'loss')::int AS losses,
      count(*) FILTER (WHERE result = 'draw')::int AS draws,
      sum(kills)::int AS kills, sum(deaths)::int AS deaths, sum(assists)::int AS assists, sum(mvps)::int AS mvps
    FROM matches WHERE user_id = ${userId} GROUP BY mode, source`;
  const recent = await sql()`SELECT mode, source, map, result, kills, deaths, assists, mvps, rounds_won, rounds_lost, created_at
    FROM matches WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 10`;
  return { stats: rows, recent };
}

module.exports = { recordMatch, statsFor, applyRanks, validateMatch, RANKED_SOURCES, MODES, SOURCES };
