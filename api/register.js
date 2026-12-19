const { sql, hashPassword, route, HttpError, validCredentials } = require('../lib/core');

// Rejestracja: konto czeka na zatwierdzenie przez administratora.
module.exports = route('POST', async ({ body }) => {
  const { username, password } = body;
  validCredentials(username, password);
  const rows = await sql()`INSERT INTO users (username, password_hash, is_admin, approved)
                           VALUES (${username}, ${hashPassword(password)}, FALSE, FALSE)
                           ON CONFLICT DO NOTHING RETURNING id`;
  if (!rows.length) throw new HttpError(409, 'Ten login jest zajęty');
  return { ok: true, message: 'Konto utworzone. Poczekaj na zatwierdzenie przez administratora.' };
});
