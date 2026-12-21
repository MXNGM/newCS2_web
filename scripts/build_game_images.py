# Buduje assets/game_images.json - mapa ikon przedmiotow, ktore ma SAMA GRA (panorama/images/econ/...), dla panelu sklepu w grze.
# Uzycie: python scripts/build_game_images.py <skins.json z ByMykel> <lista nazw z pak01 (jedna sciezka na linie)>
import json, sys
names = set(open(sys.argv[2], encoding='utf-8').read().split('\n'))
PRE, SUF = 'panorama/images/', '_png.vtex_c'
have = lambda rel: (PRE + rel + SUF) in names
s, w = {}, {}
for x in json.load(open(sys.argv[1], encoding='utf-8')):
    wid = int(x['weapon']['weapon_id']); cls = x['weapon']['id']
    if have('econ/weapons/base_weapons/' + cls): w[str(wid)] = cls
    if x.get('paint_index') is None: continue
    base = cls + '_' + x['pattern']['id']
    tiers = ''.join(c for c, n in (('L', 'light'), ('M', 'medium'), ('H', 'heavy')) if have('econ/default_generated/%s_%s' % (base, n)))
    if tiers: s.setdefault('%d_%s' % (wid, x['paint_index']), [base, x['pattern']['name'], tiers])
json.dump({'s': s, 'w': w}, open(__file__.replace('scripts', 'assets').replace('build_game_images.py', 'game_images.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(s), len(w))
