const { sql, route, requireUser } = require('../core');
const { RANKED_SOURCES } = require('../stats');

const MAPS = ['de_dust2', 'de_mirage', 'de_inferno', 'de_nuke', 'de_overpass', 'de_ancient', 'de_anubis', 'de_vertigo', 'de_train'];

// Rangi tylko do odczytu - liczy je panel z meczów zgłaszanych przez serwer GC (lib/stats.js). Świeże konto ma 0 wszędzie.
module.exports = route('GET', async ({ req }) => {
  const u = await requireUser(req);
  const r = await sql()`SELECT premier_rating, comp_ranks, rank_points, wingman_wins FROM users WHERE id = ${u.id}`;
  const stored = r[0].comp_ranks || {};
  const comp = {};
  for (const m of MAPS) comp[m] = Number(stored[m]) || 0;
  const w = await sql()`SELECT mode, map, count(*)::int AS wins FROM matches WHERE user_id = ${u.id} AND result = 'win' GROUP BY mode, map`;
  const mapWins = {};
  let premierWins = 0, wingmanWins = 0;
  for (const x of w) {
    if (x.mode === 'premier') premierWins += x.wins;
    else if (x.mode === 'wingman') wingmanWins += x.wins;
    else if (x.mode === 'competitive') mapWins[x.map] = (mapWins[x.map] || 0) + x.wins;
  }
  const pts = r[0].rank_points || {};
  const points = {};
  for (const m of MAPS) points[m] = Number(pts[m]) || 0;
  return { premier_rating: r[0].premier_rating, competitive: comp, competitive_points: points, wingman_wins: wingmanWins, wingman_rank: Number(stored.wingman) || 0, wingman_points: Number(pts.wingman) || 0, premier_wins: premierWins, competitive_wins: mapWins, ranked_sources: RANKED_SOURCES };
});
