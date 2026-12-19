const { clearSession, route } = require('../lib/core');

module.exports = route('POST', async ({ res }) => {
  clearSession(res);
  return { ok: true };
});
