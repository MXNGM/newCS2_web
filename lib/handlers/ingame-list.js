const { sql, route } = require('../core');
const SKINS = require('../../assets/skin_images.json');
const CATALOG = require('../../assets/catalog.json');
const GAME = require('../../assets/game_images.json');
const KIT_IMG = { 900: 'malik_mix_01', 901: 'kali_california_01', 902: 'valve_cs2_orig', 903: 'donguralesko_demolki_01' };

// Publiczna, tylko do odczytu lista dla panelu w grze (Panorama nie ma ciasteczek sesji).
// GET /api/ingame-list?v=shop|market  ->  { items: [{id, name, rarity, wear, st, price, sub, img}] }
const WEAPONS = {};
(CATALOG.weapons || []).forEach((w) => { WEAPONS[w[0]] = w[1]; });
WEAPONS[1314] = 'Zestaw utworów'; WEAPONS[19001] = 'Moneta do Sklepu';
const MUSIC = {};
((CATALOG.lists && CATALOG.lists.music && CATALOG.lists.music.rows) || []).forEach((x) => { MUSIC[x[0]] = String(x[1]).replace(/ \(newCS2\)$/, ''); });
const WEARS = [[0.07, 'Prosto z fabryki'], [0.15, 'Niewiele znoszone'], [0.38, 'Po terenie'], [0.45, 'Znoszone'], [1.01, 'Zniszczone po wojnie']];

// sciezka ikony wzgledem panorama/images (bez rozszerzenia) - taka, jaka ma sama gra
function gameImage(it) {
  const g = it.paint_index != null ? GAME.s[it.def_index + '_' + it.paint_index] : null;
  if (g) {
    const w = it.paint_wear != null ? Number(it.paint_wear) : 0.1;
    const want = w < 0.15 ? 'L' : w < 0.38 ? 'M' : 'H';
    const t = g[2].includes(want) ? want : g[2][0];
    return 'econ/default_generated/' + g[0] + '_' + ({ L: 'light', M: 'medium', H: 'heavy' })[t];
  }
  if (it.music_id != null && KIT_IMG[it.music_id]) return 'econ/music_kits/' + KIT_IMG[it.music_id];
  if (it.def_index === 19001) return 'econ/status_icons/newcs2_coin';
  return GAME.w[it.def_index] ? 'econ/weapons/base_weapons/' + GAME.w[it.def_index] : '';
}

function describe(it) {
  const o = { rarity: it.rarity || 1, st: it.stat_trak != null, wear: '', img: '' };
  const skin = it.paint_index != null ? SKINS[it.def_index + '_' + it.paint_index] : null;
  const base = WEAPONS[it.def_index] || ('Przedmiot #' + it.def_index);
  if (it.name) o.name = it.name;
  else if (it.music_id != null && MUSIC[it.music_id]) o.name = 'Zestaw utworów | ' + MUSIC[it.music_id];
  else o.name = it.paint_index != null ? base + ' | ' + (skin ? skin[1] : 'skin #' + it.paint_index) : base;
  o.img = gameImage(it);
  if (it.paint_wear != null) {
    const w = Number(it.paint_wear);
    const n = (WEARS.find((x) => w < x[0]) || [0, ''])[1];
    o.wear = n + ' (' + w.toFixed(4) + ')';
  }
  return o;
}

module.exports = route('GET', async ({ req }) => {
  const v = new URL(req.url, 'http://x').searchParams.get('v') === 'market' ? 'market' : 'shop';
  const q = sql();
  if (v === 'market') {
    const rows = await q`SELECT l.id, l.item, l.price, s.username AS seller FROM listings l JOIN users s ON s.id = l.seller_id
                         WHERE l.status = 'active' ORDER BY l.created_at DESC LIMIT 100`;
    return { items: rows.map((r) => Object.assign(describe(r.item), { id: r.id, price: r.price, seller: r.seller, sub: 'sprzedaje: ' + r.seller })) };
  }
  const rows = await q`SELECT id, item, price, supply_limit, sold, once_per_account FROM shop_items
                       WHERE ends_at IS NULL OR ends_at > now() ORDER BY created_at DESC LIMIT 100`;
  return { items: rows.map((r) => {
    const left = r.supply_limit != null ? r.supply_limit - r.sold : null;
    return Object.assign(describe(r.item), { id: r.id, price: r.price, soldout: left != null && left <= 0,
      sub: left != null ? (left <= 0 ? 'wyprzedane' : 'zostało: ' + left) : (r.once_per_account ? 'raz na konto' : '') });
  }) };
});
