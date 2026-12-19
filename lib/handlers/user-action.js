const { sql, route, requireAdmin, HttpError, cleanItem, giveItem } = require('../core');

const SELF_OK = ['approve', 'clear_inventory', 'add_item', 'remove_item', 'adjust_coins', 'set_ranks'];

// Akcje admina na koncie: approve | delete | make_admin | remove_admin | clear_inventory |
// add_item {item} | remove_item {item_id} | adjust_coins {amount} | set_ranks {premier_rating, ranks:{mapa|wingman: 0-18}}
module.exports = route('POST', async ({ req, body }) => {
  const me = await requireAdmin(req);
  const id = Number(body.id);
  const action = body.action;
  if (!Number.isSafeInteger(id)) throw new HttpError(400, 'Zły id');
  const rows = await sql()`SELECT id, username, is_admin FROM users WHERE id = ${id}`;
  const target = rows[0];
  if (!target) throw new HttpError(404, 'Nie ma takiego konta');
  if (target.id === me.id && !SELF_OK.includes(action)) throw new HttpError(400, 'Nie możesz zrobić tego na własnym koncie');

  if (action === 'approve') {
    await sql()`UPDATE users SET approved = TRUE WHERE id = ${id}`;
  } else if (action === 'delete') {
    await sql()`DELETE FROM users WHERE id = ${id}`;
  } else if (action === 'make_admin') {
    await sql()`UPDATE users SET is_admin = TRUE, approved = TRUE WHERE id = ${id}`;
  } else if (action === 'clear_inventory') {
    await sql()`UPDATE users SET inventory = '[]'::jsonb WHERE id = ${id}`;
  } else if (action === 'remove_admin') {
    await sql()`UPDATE users SET is_admin = FALSE WHERE id = ${id}`;
  } else if (action === 'add_item') {
    return { ok: true, item: await giveItem(id, cleanItem(body.item)) };
  } else if (action === 'remove_item') {
    const iid = Number(body.item_id);
    if (!Number.isSafeInteger(iid)) throw new HttpError(400, 'Zły przedmiot');
    await sql()`UPDATE users SET inventory = (SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) FROM jsonb_array_elements(inventory) e
                                              WHERE (e->>'id')::bigint <> ${iid}) WHERE id = ${id}`;
  } else if (action === 'set_ranks') {
    // Ranga r (1-18) = (r-1)*100 punktów, więc kolejne mecze liczą się od ustawionej wartości (patrz lib/stats.js).
    const premier = Math.trunc(Number(body.premier_rating));
    if (!Number.isFinite(premier) || premier < 0 || premier > 30000) throw new HttpError(400, 'Rating Premier: 0-30000');
    const cur = (await sql()`SELECT comp_ranks, rank_points FROM users WHERE id = ${id}`)[0];
    const ranks = Object.assign({}, cur.comp_ranks), points = Object.assign({}, cur.rank_points);
    for (const [k, v] of Object.entries(body.ranks || {})) {
      if (!/^[a-z0-9_]{2,30}$/.test(k)) throw new HttpError(400, 'Zła mapa/tryb: ' + k);
      const r = Math.trunc(Number(v));
      if (!Number.isFinite(r) || r < 0 || r > 18) throw new HttpError(400, 'Ranga 0-18');
      ranks[k] = r; points[k] = r > 0 ? (r - 1) * 100 : 0;
    }
    await sql()`UPDATE users SET premier_rating = ${premier}, comp_ranks = ${JSON.stringify(ranks)}::jsonb, rank_points = ${JSON.stringify(points)}::jsonb WHERE id = ${id}`;
  } else if (action === 'adjust_coins') {
    const amount = Math.trunc(Number(body.amount));
    if (!Number.isFinite(amount) || Math.abs(amount) > 1000000) throw new HttpError(400, 'Zła kwota');
    await sql()`UPDATE users SET coins = GREATEST(coins + ${amount}, 0) WHERE id = ${id}`;
  } else {
    throw new HttpError(400, 'Nieznana akcja');
  }
  return { ok: true };
});
