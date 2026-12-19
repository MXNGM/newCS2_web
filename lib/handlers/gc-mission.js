const { route, HttpError, gcUser, completeMission } = require('../core');

// Serwer GC zgłasza wykonanie misji (np. rozegranie gry z botami). Nagroda przyznawana raz.
module.exports = route('POST', async ({ req, body }) => {
  const u = await gcUser(req);
  if (!u) throw new HttpError(401, 'Zaloguj się ponownie');
  const granted = await completeMission(u.id, String(body.key || ''));
  return { ok: true, granted };
});
