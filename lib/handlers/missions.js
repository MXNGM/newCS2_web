const { sql, route, requireUser, MISSIONS } = require('../core');

module.exports = route('GET', async ({ req }) => {
  const u = await requireUser(req);
  const done = await sql()`SELECT mission_key, completed_at FROM missions_done WHERE user_id = ${u.id}`;
  const map = new Map(done.map((d) => [d.mission_key, d.completed_at]));
  return { missions: MISSIONS.map((m) => Object.assign({}, m, { done: map.has(m.key), completed_at: map.get(m.key) || null })) };
});
