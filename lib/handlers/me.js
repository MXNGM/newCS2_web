const { currentUser, route } = require('../core');

module.exports = route('GET', async ({ req }) => {
  const u = await currentUser(req);
  return { user: u ? { id: Number(u.id), username: u.username, is_admin: u.is_admin, coins: u.coins } : null };
});
