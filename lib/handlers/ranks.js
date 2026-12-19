const { sql, route, requireUser } = require('../core');

const MAPS = ['de_dust2', 'de_mirage', 'de_inferno', 'de_nuke', 'de_overpass', 'de_ancient', 'de_anubis', 'de_vertigo', 'de_train'];

// Rangi tylko do odczytu (zapisuje je serwer GC / admin). Świeże konto ma 0 wszędzie.
module.exports = route('GET', async ({ req }) => {
  const u = await requireUser(req);
  const r = await sql()`SELECT premier_rating, comp_ranks, wingman_wins FROM users WHERE id = ${u.id}`;
  const stored = r[0].comp_ranks || {};
  const comp = {};
  for (const m of MAPS) comp[m] = Number(stored[m]) || 0;
  return { premier_rating: r[0].premier_rating, competitive: comp, wingman_wins: r[0].wingman_wins };
});
