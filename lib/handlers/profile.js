const { sql, route, requireUser, HttpError, hashPassword, verifyPassword, validCredentials } = require('../core');

// GET: statystyki profilu. POST: change_login | change_password.
module.exports = async (req, res) => {
  if (req.method === 'GET') {
    return route('GET', async ({ req }) => {
      const u = await requireUser(req);
      const r = await sql()`SELECT username, steam_id::text AS steam_id, created_at, coins, crates_opened, kills, coins_spent, player_level,
        (SELECT count(DISTINCT (e->>'def_index') || ':' || (e->>'paint_index'))
           FROM jsonb_array_elements(inventory) e WHERE e->>'paint_index' IS NOT NULL) AS skins
        FROM users WHERE id = ${u.id}`;
      return { profile: r[0] };
    })(req, res);
  }
  return route('POST', async ({ req, res, body }) => {
    const u = await requireUser(req);
    const row = (await sql()`SELECT username, password_hash FROM users WHERE id = ${u.id}`)[0];
    if (body.action === 'change_login') {
      const nu = body.new_username;
      validCredentials(nu, 'x'.repeat(8));
      if (!verifyPassword(String(body.password || ''), row.password_hash)) throw new HttpError(403, 'Złe hasło');
      try {
        await sql()`UPDATE users SET username = ${nu} WHERE id = ${u.id}`;
      } catch (e) {
        if (e && e.code === '23505') throw new HttpError(409, 'Ten login jest zajęty');
        throw e;
      }
      return { ok: true, username: nu };
    }
    if (body.action === 'change_password') {
      validCredentials('placeholder', body.new_password);
      if (!verifyPassword(String(body.old_password || ''), row.password_hash)) throw new HttpError(403, 'Złe obecne hasło');
      await sql()`UPDATE users SET password_hash = ${hashPassword(body.new_password)} WHERE id = ${u.id}`;
      return { ok: true };
    }
    throw new HttpError(400, 'Nieznana akcja');
  })(req, res);
};
