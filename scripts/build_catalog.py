# Buduje assets/catalog.json. Zrodlo "co istnieje w grze" = source/data/items_game.txt (+ wlasny music kit Malika z kit_texts.py);
# nazwy (items_game ma tylko tokeny) z publicznego ByMykel/CSGO-API.
# Uzycie: python scripts/build_catalog.py <katalog z jsonami: skins crates stickers patches music_kits agents keys collectibles keychains>
import json, sys, os, re
D = sys.argv[1]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
load = lambda n: json.load(open(os.path.join(D, n + '.json'), encoding='utf-8'))

t = open(os.path.join(ROOT, 'source', 'data', 'items_game.txt'), encoding='utf-8', errors='replace').read()
def ids(name):  # items_game ma powtorzone sekcje najwyzszego poziomu - bierzemy ich sume
    out = set()
    for m in re.finditer(r'\n\t"%s"\s*\n\t\{' % name, t):
        a = m.end(); e = re.search(r'\n\t\}\s*\n', t[a:]).start() + a
        out |= set(int(x) for x in re.findall(r'\n\t\t"(\d+)"\s*\n\t\t\{', t[a:e]))
    return out
G_ITEMS, G_STICK, G_MUSIC, G_KEYCH, G_PAINT = ids('items'), ids('sticker_kits'), ids('music_definitions'), ids('keychain_definitions'), ids('paint_kits')

kt = open(os.path.join(ROOT, 'source', 'code', 'launcher', 'kit_texts.py'), encoding='utf-8').read()
sys.path.insert(0, os.path.join(ROOT, 'source', 'code', 'launcher')); import kit_texts
MY_KITS = [(k['id'], k['title']) for k in kit_texts.KITS]   # wlasne music kity

def rar(s):
    s = re.sub(r'^rarity_|_(weapon|character)$', '', s or '')
    return {'default': 1, 'common': 1, 'uncommon': 2, 'rare': 3, 'mythical': 4, 'legendary': 5, 'ancient': 6, 'immortal': 6, 'contraband': 7}.get(s, 1)
def rr(x): return x.get('rarity', {}).get('id') if isinstance(x.get('rarity'), dict) else None

SHOT, HEAVY = {25, 27, 29, 35}, {14, 28}
def group(wid, cat):
    if cat == 'Knives': return 'noze'
    if cat == 'Gloves': return 'rekawice'
    if cat == 'Rifles': return 'karabiny'
    if cat == 'Pistols': return 'pistolety'
    if cat == 'SMGs': return 'smg'
    if cat == 'Heavy': return 'strzelby' if wid in SHOT else 'ciezkie'
    return 'wyposazenie'

weapons, skins, seen = {}, [], set()
for x in load('skins'):
    if x.get('paint_index') is None: continue
    wid, pid = int(x['weapon']['weapon_id']), int(x['paint_index'])
    if pid not in G_PAINT or (wid, pid) in seen: continue
    seen.add((wid, pid))
    weapons.setdefault(wid, [wid, x['weapon']['name'], group(wid, x['category']['name'])])
    skins.append([wid, pid, x['pattern']['name'], rar(rr(x)), x.get('min_float') or 0, x['max_float'] if x.get('max_float') is not None else 1, 1 if x.get('stattrak') else 0])
EXTRA = {1: 'Desert Eagle', 2: 'Dual Berettas', 3: 'Five-SeveN', 4: 'Glock-18', 7: 'AK-47', 8: 'AUG', 9: 'AWP', 10: 'FAMAS', 11: 'G3SG1', 13: 'Galil AR', 14: 'M249', 16: 'M4A4', 17: 'MAC-10', 19: 'P90', 23: 'MP5-SD', 24: 'UMP-45', 25: 'XM1014', 26: 'PP-Bizon', 27: 'MAG-7', 28: 'Negev', 29: 'Sawed-Off', 30: 'Tec-9', 31: 'Zeus x27', 32: 'P2000', 33: 'MP7', 34: 'MP9', 35: 'Nova', 36: 'P250', 38: 'SCAR-20', 39: 'SG 553', 40: 'SSG 08', 60: 'M4A1-S', 61: 'USP-S', 63: 'CZ75-Auto', 64: 'R8 Revolver',
         500: 'Bayonet', 503: 'Classic Knife', 505: 'Flip Knife', 506: 'Gut Knife', 507: 'Karambit', 508: 'M9 Bayonet', 509: 'Huntsman Knife', 512: 'Falchion Knife', 514: 'Bowie Knife', 515: 'Butterfly Knife', 516: 'Shadow Daggers', 517: 'Paracord Knife', 518: 'Survival Knife', 519: 'Ursus Knife', 520: 'Navaja Knife', 521: 'Nomad Knife', 522: 'Stiletto Knife', 523: 'Talon Knife', 525: 'Skeleton Knife', 526: 'Kukri Knife'}
PIST, SMG, RIF = {1, 2, 3, 4, 30, 32, 36, 61, 63, 64}, {17, 19, 23, 24, 26, 33, 34}, {7, 8, 9, 10, 11, 13, 16, 38, 39, 40, 60}
for k, v in EXTRA.items():
    if k in G_ITEMS:
        g = 'noze' if k >= 500 else 'pistolety' if k in PIST else 'smg' if k in SMG else 'karabiny' if k in RIF else 'strzelby' if k in SHOT else 'ciezkie' if k in HEAVY else 'wyposazenie'
        weapons.setdefault(k, [k, v, g])
skins = [s for s in skins if s[0] in weapons]

MAPS = ['Dust II', 'Inferno', 'Mirage', 'Nuke', 'Cache', 'Cobblestone', 'Overpass', 'Train', 'Vertigo', 'Ancient', 'Anubis', 'Office', 'Italy', 'Agency', 'Assault', 'Dust', 'Militia', 'Aztec', 'Season']
def crate_map(name):
    for m in MAPS:
        if re.search(r'\b' + re.escape(m) + r'\b', name): return m
    return 'Inne'

crates = load('crates')
lists = {k: {'def': None, 'field': None, 'rows': []} for k in ['cases', 'caps_sticker', 'caps_auto', 'caps_patch', 'caps_pins', 'boxes', 'other_crates', 'music', 'stickers', 'patches', 'agents', 'keys', 'keychains', 'collect']}
souv = {}
for c in crates:
    if not c.get('def_index') or int(c['def_index']) not in G_ITEMS: continue
    nm = c['name'].replace('\ufffd', '\u2122'); row = [int(c['def_index']), nm, 1]; ty = c['type']
    if ty == 'Case': lists['cases']['rows'].append(row)
    elif ty in ('Souvenir', 'Souvenir Highlight') or re.search(r'Souvenir|Collection Package', nm): souv.setdefault(crate_map(nm), []).append(row)
    elif ty == 'Sticker Capsule': lists['caps_sticker']['rows'].append(row)
    elif ty == 'Autograph Capsule': lists['caps_auto']['rows'].append(row)
    elif ty == 'Patch Capsule': lists['caps_patch']['rows'].append(row)
    elif 'Pins Capsule' in nm: lists['caps_pins']['rows'].append(row)
    elif 'Music Kit Box' in nm: lists['boxes']['rows'].append(row)
    else: lists['other_crates']['rows'].append(row)
def fill(key, name, deff, field, valid, defkey='def_index', prefix=None):
    L = lists[key]; L['def'] = deff; L['field'] = field
    for x in load(name):
        if x.get(defkey) is None: continue
        i = int(x[defkey])
        if valid is not None and i not in valid: continue
        L['rows'].append([i, x['name'], rar(rr(x))])
fill('stickers', 'stickers', 1209, 'sticker_id', G_STICK)
fill('patches', 'patches', 4609, 'sticker_id', G_STICK)
fill('music', 'music_kits', 1314, 'music_id', G_MUSIC)
for _i, _t in MY_KITS: lists['music']['rows'].insert(0, [_i, _t + ' (newCS2)', 5])
fill('keychains', 'keychains', 1355, 'keychain_id', G_KEYCH)
fill('agents', 'agents', None, None, G_ITEMS)
fill('keys', 'keys', None, None, G_ITEMS)
fill('collect', 'collectibles', None, None, G_ITEMS)
for L in lists.values():
    seen_i = set(); L['rows'] = [r for r in L['rows'] if not (r[0] in seen_i or seen_i.add(r[0]))]
    L['rows'].sort(key=lambda r: r[1].lower())
for k in souv: souv[k].sort(key=lambda r: r[1].lower())
cat = {'weapons': sorted(weapons.values(), key=lambda a: a[1]), 'skins': sorted(skins, key=lambda a: (a[0], a[2])),
       'lists': lists, 'souvenirs': dict(sorted(souv.items()))}
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'catalog.json')
json.dump(cat, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(cat['weapons']), 'bron', len(cat['skins']), 'skinow', {k: len(v['rows']) for k, v in lists.items()}, {k: len(v) for k, v in souv.items()}, os.path.getsize(dst))
