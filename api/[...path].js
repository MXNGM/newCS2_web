// Jedna funkcja Vercela obsługująca cały /api/* (limit liczby funkcji na darmowym planie).
// Handler = plik w lib/handlers/<nazwa>.js, wołany jako /api/<nazwa>. Wymienione jawnie, żeby Vercel dołączył pliki do funkcji.
const handlers = {
  'gc-inventory': require('../lib/handlers/gc-inventory'),
  'gc-match': require('../lib/handlers/gc-match'),
  'gc-login': require('../lib/handlers/gc-login'),
  'gc-mission': require('../lib/handlers/gc-mission'),
  'gc-profile': require('../lib/handlers/gc-profile'),
  'ingame-list': require('../lib/handlers/ingame-list'),
  inventory: require('../lib/handlers/inventory'),
  login: require('../lib/handlers/login'),
  logout: require('../lib/handlers/logout'),
  market: require('../lib/handlers/market'),
  me: require('../lib/handlers/me'),
  missions: require('../lib/handlers/missions'),
  profile: require('../lib/handlers/profile'),
  ranks: require('../lib/handlers/ranks'),
  register: require('../lib/handlers/register'),
  stats: require('../lib/handlers/stats'),
  shop: require('../lib/handlers/shop'),
  'user-action': require('../lib/handlers/user-action'),
  users: require('../lib/handlers/users'),
};

module.exports = async (req, res) => {
  const name = new URL(req.url, 'http://x').pathname.replace(/^\/api\//, '').replace(/\/+$/, '');
  const h = Object.prototype.hasOwnProperty.call(handlers, name) ? handlers[name] : null;
  if (!h) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'Nie ma takiego endpointu' }));
  }
  return h(req, res);
};
