const { route, HttpError, gcUser, gcProfile } = require('../lib/core');

module.exports = route('GET', async ({ req }) => {
  const u = await gcUser(req);
  if (!u) throw new HttpError(401, 'Zaloguj się ponownie');
  return { profile: gcProfile(u) };
});
