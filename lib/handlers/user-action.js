const { sql, route, requireAdmin, HttpError, cleanItem, giveItem } = require('../core');

const SELF_OK = ['approve', 'clear_inventory', 'add_item', 'remove_item', 'adjust_coins'];

// Akcje admina na koncie: approve | delete | make_admin | remove_admin | clear_inventory |
// add_item {item} | remove_item {item_id} | adjust_coins {amount}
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
  } else if (action === 'adjust_coins') {
    const amount = Math.trunc(Number(body.amount));
    if (!Number.isFinite(amount) || Math.abs(amount) > 1000000) throw new HttpError(400, 'Zła kwota');
    await sql()`UPDATE users SET coins = GREATEST(coins + ${amount}, 0) WHERE id = ${id}`;
  } else {
    throw new HttpError(400, 'Nieznana akcja');
  }
  return { ok: true };
});
