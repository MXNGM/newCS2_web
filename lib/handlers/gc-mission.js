const { route, HttpError, gcUser } = require('../core');
const { triggerEvent } = require('../missions');

// Ręczne zdarzenie (event "manual") - dla misji, które zalicza się spoza meczu. Wołane przez GC z tokenem gracza.
module.exports = route('POST', async ({ req, body }) => {
  const u = await gcUser(req);
  if (!u) throw new HttpError(401, 'Zaloguj się ponownie');
  const completed = await triggerEvent(u.id, 'manual', { key: String(body.key || '') });
  return { ok: true, completed };
});
