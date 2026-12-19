# Buduje assets/catalog.json (bronie, skiny, noze, rekawice, skrzynki) z publicznego ByMykel/CSGO-API.
# Uzycie: python scripts/build_catalog.py <skins.json> <crates.json>
import json, sys, os
R = {'rarity_common_weapon': 1, 'rarity_uncommon_weapon': 2, 'rarity_rare_weapon': 3, 'rarity_mythical_weapon': 4,
     'rarity_legendary_weapon': 5, 'rarity_ancient_weapon': 6, 'rarity_ancient': 6, 'rarity_contraband_weapon': 7}
CAT = {'Knives': 'noze', 'Gloves': 'rekawice', 'Rifles': 'karabiny', 'Pistols': 'pistolety', 'SMGs': 'pistolety maszynowe', 'Heavy': 'ciezkie', 'Equipment': 'wyposazenie'}
skins = json.load(open(sys.argv[1], encoding='utf-8'))
crates = json.load(open(sys.argv[2], encoding='utf-8'))
weapons, out, seen = {}, [], set()
for x in skins:
    if x.get('paint_index') is None: continue
    w = x['weapon']; wid = int(w['weapon_id']); pid = int(x['paint_index'])
    if (wid, pid) in seen: continue
    seen.add((wid, pid))
    weapons.setdefault(wid, [wid, w['name'], CAT.get(x['category']['name'], 'inne')])
    out.append([wid, pid, x['pattern']['name'], R.get(x['rarity']['id'], 1), x.get('min_float') or 0, x.get('max_float') if x.get('max_float') is not None else 1, 1 if x.get('stattrak') else 0])
# gole bronie / noze bez skina (nie wszystkie sa w skins.json)
EXTRA = {1: 'Desert Eagle', 2: 'Dual Berettas', 3: 'Five-SeveN', 4: 'Glock-18', 7: 'AK-47', 8: 'AUG', 9: 'AWP', 10: 'FAMAS', 11: 'G3SG1', 13: 'Galil AR', 14: 'M249', 16: 'M4A4', 17: 'MAC-10', 19: 'P90', 23: 'MP5-SD', 24: 'UMP-45', 25: 'XM1014', 26: 'PP-Bizon', 27: 'MAG-7', 28: 'Negev', 29: 'Sawed-Off', 30: 'Tec-9', 32: 'P2000', 33: 'MP7', 34: 'MP9', 35: 'Nova', 36: 'P250', 38: 'SCAR-20', 39: 'SG 553', 40: 'SSG 08', 60: 'M4A1-S', 61: 'USP-S', 63: 'CZ75-Auto', 64: 'R8 Revolver',
         500: 'Bayonet', 503: 'Classic Knife', 505: 'Flip Knife', 506: 'Gut Knife', 507: 'Karambit', 508: 'M9 Bayonet', 509: 'Huntsman Knife', 512: 'Falchion Knife', 514: 'Bowie Knife', 515: 'Butterfly Knife', 516: 'Shadow Daggers', 517: 'Paracord Knife', 518: 'Survival Knife', 519: 'Ursus Knife', 520: 'Navaja Knife', 521: 'Nomad Knife', 522: 'Stiletto Knife', 523: 'Talon Knife', 525: 'Skeleton Knife', 526: 'Kukri Knife'}
for k, v in EXTRA.items():
    weapons.setdefault(k, [k, v, 'noze' if k >= 500 else 'bronie'])
cr = [[int(c['def_index']), c['name'], 'skrzynia' if c['type'] == 'Case' else 'paczka pamiatkowa'] for c in crates if c['type'] in ('Case', 'Souvenir') and c.get('def_index')]
cat = {'weapons': sorted(weapons.values(), key=lambda a: (a[2], a[1])), 'skins': sorted(out, key=lambda a: (a[0], a[2])), 'crates': sorted(cr, key=lambda a: a[1])}
dst = os.path.join(os.path.dirname(__file__), '..', 'assets', 'catalog.json')
json.dump(cat, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(cat['weapons']), len(cat['skins']), len(cat['crates']), os.path.getsize(dst))
