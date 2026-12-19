const { sql, route, requireUser } = require('../core');

module.exports = route('GET', async ({ req }) => {
  const u = await requireUser(req);
  const r = await sql()`SELECT inventory, coins FROM users WHERE id = ${u.id}`;
  return { inventory: r[0].inventory, coins: r[0].coins };
});
