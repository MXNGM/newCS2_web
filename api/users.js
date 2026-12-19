const { sql, route, requireAdmin } = require('../lib/core');

// Lista kont (tylko admin).
module.exports = route('GET', async ({ req }) => {
  await requireAdmin(req);
  const users = await sql()`SELECT id, username, is_admin, approved, created_at FROM users ORDER BY approved, created_at DESC`;
  return { users };
});
