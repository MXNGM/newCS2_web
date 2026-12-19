const { sql, verifyPassword, setSession, route, HttpError } = require('../lib/core');

const DUMMY = 'scrypt$00000000000000000000000000000000$' + '00'.repeat(64);

module.exports = route('POST', async ({ res, body }) => {
  const { username, password } = body;
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 128) {
    throw new HttpError(400, 'Podaj login i hasło');
  }
  const rows = await sql()`SELECT id, username, password_hash, is_admin, approved
                           FROM users WHERE lower(username) = lower(${username})`;
  const u = rows[0];
  const ok = verifyPassword(password, u ? u.password_hash : DUMMY);   // stały czas także dla nieistniejącego loginu
  if (!u || !ok) throw new HttpError(401, 'Zły login lub hasło');
  if (!u.approved) throw new HttpError(403, 'Konto czeka na zatwierdzenie przez administratora');
  setSession(res, u.id);
  return { ok: true, user: { username: u.username, is_admin: u.is_admin } };
});
