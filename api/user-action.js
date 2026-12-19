const { sql, route, requireAdmin, HttpError } = require('../lib/core');

// Akcje admina na koncie: approve | delete | make_admin | remove_admin
module.exports = route('POST', async ({ req, body }) => {
  const me = await requireAdmin(req);
  const id = Number(body.id);
  const action = body.action;
  if (!Number.isSafeInteger(id)) throw new HttpError(400, 'Zły id');
  const rows = await sql()`SELECT id, username, is_admin FROM users WHERE id = ${id}`;
  const target = rows[0];
  if (!target) throw new HttpError(404, 'Nie ma takiego konta');
  if (target.id === me.id && action !== 'approve' && action !== 'clear_inventory') throw new HttpError(400, 'Nie możesz zrobić tego na własnym koncie');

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
  } else {
    throw new HttpError(400, 'Nieznana akcja');
  }
  return { ok: true };
});
