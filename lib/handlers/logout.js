const { clearSession, route } = require('../core');

module.exports = route('POST', async ({ res }) => {
  clearSession(res);
  return { ok: true };
});
