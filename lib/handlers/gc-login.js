const { sql, verifyPassword, route, HttpError, gcToken, gcProfile } = require('../core');
const { triggerEvent } = require('../missions');

const DUMMY = 'scrypt$00000000000000000000000000000000$' + '00'.repeat(64);

// Logowanie serwera GC (skrypt na komputerze gracza): login + hasło -> token Bearer + profil.
// Pierwsze udane logowanie zalicza misję "Uruchom newCS2".
module.exports = route('POST', async ({ body }) => {
  const { username, password } = body;
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 128) {
    throw new HttpError(400, 'Podaj login i hasło');
  }
  const rows = await sql()`SELECT * FROM users WHERE lower(username) = lower(${username})`;
  const u = rows[0];
  const ok = verifyPassword(password, u ? u.password_hash : DUMMY);
  if (!u || !ok) throw new HttpError(401, 'Zły login lub hasło');
  if (!u.approved) throw new HttpError(403, 'Konto czeka na zatwierdzenie przez administratora');
  await triggerEvent(u.id, 'gc_login', {});
  return { token: gcToken(u.id), profile: gcProfile(u) };
});
