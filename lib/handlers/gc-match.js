const { route, HttpError, gcUser } = require('../core');
const { recordMatch } = require('../stats');
const { triggerEvent } = require('../missions');

// Serwer GC zgłasza zakończony mecz: {match_id, mode, source, map, result, kills, deaths, assists, mvps, score, rounds_won, rounds_lost}.
// Panel zapisuje statystyki, liczy rangi i zalicza misje. Ponowne zgłoszenie tego samego match_id jest ignorowane.
module.exports = route('POST', async ({ req, body }) => {
  const u = await gcUser(req);
  if (!u) throw new HttpError(401, 'Zaloguj się ponownie');
  const r = await recordMatch(u.id, body || {});
  if (r.duplicate) return { ok: true, duplicate: true };
  const missions = await triggerEvent(u.id, 'match', r.match);
  return { ok: true, duplicate: false, ranks: r.ranks, missions };
});
