const { sql, route, HttpError, gcUser } = require('../lib/core');

const MAX_ITEMS = 20000;

// Zapis ekwipunku przez serwer GC (tylko własnego konta, wg tokenu).
module.exports = route('POST', async ({ req, body }) => {
  const u = await gcUser(req);
  if (!u) throw new HttpError(401, 'Zaloguj się ponownie');
  const inv = body.inventory;
  if (!Array.isArray(inv) || inv.length > MAX_ITEMS) throw new HttpError(400, 'Zły ekwipunek');
  await sql()`UPDATE users SET inventory = ${JSON.stringify(inv)}::jsonb WHERE id = ${u.id}`;
  return { ok: true };
});
