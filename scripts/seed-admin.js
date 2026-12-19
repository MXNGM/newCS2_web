// Jednorazowe założenie konta admina. Hasło podaj w zmiennej środowiskowej, NIE w kodzie:
//   ADMIN_PASSWORD=... STORAGE_DATABASE_URL=... node scripts/seed-admin.js
// (login domyślnie "admin", zmienisz przez ADMIN_LOGIN). Nic nie nadpisuje, jeśli konto już istnieje.
const { ensureSchema, sql } = require('../lib/core');

(async () => {
  if (!process.env.ADMIN_PASSWORD) throw new Error('Ustaw ADMIN_PASSWORD');
  await ensureSchema();   // tworzy tabelę i (przy ustawionym ADMIN_PASSWORD) konto admina
  const login = process.env.ADMIN_LOGIN || 'admin';
  const r = await sql()`SELECT username, is_admin, approved FROM users WHERE lower(username) = lower(${login})`;
  console.log(r[0] ? `OK: konto '${r[0].username}' (admin=${r[0].is_admin}, zatwierdzone=${r[0].approved})` : 'Brak konta?');
})().catch((e) => { console.error(e.message); process.exit(1); });
