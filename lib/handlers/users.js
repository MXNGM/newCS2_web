const { sql, route, requireAdmin, HttpError } = require('../core');

// Baza Danych (tylko admin): lista kont z danymi gracza albo (z ?id=) ekwipunek jednego konta.
module.exports = route('GET', async ({ req }) => {
  await requireAdmin(req);
  const id = new URL(req.url, 'http://x').searchParams.get('id');
  if (id !== null) {
    const n = Number(id);
    if (!Number.isSafeInteger(n)) throw new HttpError(400, 'Zły id');
    const r = await sql()`SELECT username, inventory, premier_rating, comp_ranks FROM users WHERE id = ${n}`;
    if (!r[0]) throw new HttpError(404, 'Nie ma takiego konta');
    return { username: r[0].username, inventory: r[0].inventory, premier_rating: r[0].premier_rating, ranks: r[0].comp_ranks || {} };
  }
  const users = await sql()`SELECT id, username, is_admin, approved, created_at,
                                   steam_id::text AS steam_id, persona_name, player_level, player_xp, coins,
                                   jsonb_array_length(inventory) AS items
                            FROM users ORDER BY approved, created_at DESC`;
  return { users };
});
