# Buduje assets/skin_images.json: {"<weapon_id>_<paint_index>": [sciezka_obrazka_steam, nazwa_wzoru]} dla ingame.html.
# Uzycie: python scripts/build_skin_images.py <skins.json z ByMykel/CSGO-API>
import json, sys
PREFIX = 'https://community.akamai.steamstatic.com/economy/image/'
out = {}
for x in json.load(open(sys.argv[1], encoding='utf-8')):
    if x.get('paint_index') is None or not x.get('image') or not x['image'].startswith(PREFIX): continue
    out.setdefault('%d_%d' % (int(x['weapon']['weapon_id']), int(x['paint_index'])), [x['image'][len(PREFIX):], x['pattern']['name']])
json.dump(out, open(__file__.replace('scripts', 'assets').replace('build_skin_images.py', 'skin_images.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out))
