const { currentUser, route } = require('../lib/core');

module.exports = route('GET', async ({ req }) => {
  const u = await currentUser(req);
  return { user: u ? { username: u.username, is_admin: u.is_admin } : null };
});
