const { sql, route, HttpError, gcUser, mergeInventory } = require('../core');

const MAX_ITEMS = 20000;

// Zapis ekwipunku przez serwer GC (tylko własnego konta, wg tokenu).
// Z polem base_ids: scalanie z bazą (zmiany z panelu w trakcie gry nie giną). Bez: stare zachowanie (nadpisanie).
// Zwraca aktualny (scalony) ekwipunek.
module.exports = route('POST', async ({ req, body }) => {
  const u = await gcUser(req);
  if (!u) throw new HttpError(401, 'Zaloguj się ponownie');
  const inv = body.inventory;
  if (!Array.isArray(inv) || inv.length > MAX_ITEMS) throw new HttpError(400, 'Zły ekwipunek');
  let result = inv;
  if (Array.isArray(body.base_ids)) {
    const cur = (await sql()`SELECT inventory FROM users WHERE id = ${u.id}`)[0];
    result = mergeInventory(Array.isArray(cur && cur.inventory) ? cur.inventory : [], inv, body.base_ids);
  }
  await sql()`UPDATE users SET inventory = ${JSON.stringify(result)}::jsonb WHERE id = ${u.id}`;
  return { ok: true, inventory: result };
});
