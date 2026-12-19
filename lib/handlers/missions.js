const { sql, route, requireUser, requireAdmin, HttpError } = require('../core');
const { missionsFor, normalize, fileMissions } = require('../missions');

// GET: misje gracza (aktywne, nadchodzące, niedawno zakończone) z postępem w bieżącym okresie.
// POST (admin): create (nowa/edycja misji z bazy), delete, toggle (włącz/wyłącz). Misje z folderu missions/ są tylko do odczytu.
module.exports = async (req, res) => {
  if (req.method === 'GET') {
    return route('GET', async ({ req }) => {
      const u = await requireUser(req);
      const list = await missionsFor(u.id, !!u.is_admin);
      return { missions: list };
    })(req, res);
  }
  return route('POST', async ({ req, body }) => {
    await requireAdmin(req);
    const action = body.action;
    if (action === 'create') {
      const m = normalize(body.mission);
      if (fileMissions().some((f) => f.key === m.key)) throw new HttpError(409, 'Ten klucz ma misja z pliku (folder missions/)');
      const def = Object.assign({}, m); delete def.key;
      await sql()`INSERT INTO missions_custom (key, def) VALUES (${m.key}, ${JSON.stringify(def)}::jsonb)
                  ON CONFLICT (key) DO UPDATE SET def = EXCLUDED.def`;
      return { ok: true };
    }
    const key = String(body.key || '');
    if (action === 'delete') {
      const r = await sql()`DELETE FROM missions_custom WHERE key = ${key} RETURNING key`;
      if (!r.length) throw new HttpError(404, 'Nie ma takiej misji w bazie (misji z pliku nie usuwa się z panelu)');
      await sql()`DELETE FROM mission_progress WHERE mission_key = ${key}`;
      return { ok: true };
    }
    if (action === 'toggle') {
      const r = (await sql()`SELECT def FROM missions_custom WHERE key = ${key}`)[0];
      if (!r) throw new HttpError(404, 'Nie ma takiej misji w bazie');
      const def = Object.assign({}, r.def, { enabled: r.def.enabled === false });
      await sql()`UPDATE missions_custom SET def = ${JSON.stringify(def)}::jsonb WHERE key = ${key}`;
      return { ok: true, enabled: def.enabled };
    }
    throw new HttpError(400, 'Nieznana akcja');
  })(req, res);
};
