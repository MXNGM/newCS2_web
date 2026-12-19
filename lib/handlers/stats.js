const { route, requireUser } = require('../core');
const { statsFor } = require('../stats');

module.exports = route('GET', async ({ req }) => {
  const u = await requireUser(req);
  return statsFor(u.id);
});
