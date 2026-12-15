# 大きめの湖を地図に足すためのデータを作る：python3 tools/make-lakes.py > lakes.js
# 必要なもの：pip install pyarrow shapely（ネットにつながっていること）
#
# 出どころ：Overture Maps の base/water（OpenStreetMap などを元にした公開データ。ODbL）。
# Natural Earth の湖データには日本の湖が琵琶湖しか無く、霞ヶ浦・猪苗代湖などが出せなかったため。
# 自然の湖と潟（lake / lagoon）だけで、ダム湖（reservoir）は入れない。15km²以上。
import math, json, sys
import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc
from shapely import wkb

RELEASE = '2026-11-18.0'   # Overture の版。新しい版に変えるときはここだけ直す
MIN_KM2 = 15
s3 = fs.S3FileSystem(anonymous=True, region='us-west-2')
d = ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme=base/type=water/', filesystem=s3, format='parquet')
B = lambda k: pc.field(('bbox', k))
# 地図の全国の範囲（common.js の REGIONS.jp：東経122〜149°・北緯24〜46°）に入るものだけ
f = ((B('xmin') >= 122) & (B('xmax') <= 149) & (B('ymin') >= 24) & (B('ymax') <= 46)
     & ((B('xmax') - B('xmin')) * (B('ymax') - B('ymin')) > 0.0015)
     & pc.field('subtype').isin(['lake', 'lagoon']))
rows = d.to_table(columns=['names', 'geometry'], filter=f).to_pylist()

out = []
for r in rows:
    g = wkb.loads(r['geometry'])
    km2 = g.area * 111 * 111 * math.cos(math.radians(g.centroid.y))
    if km2 < MIN_KM2:
        continue
    name = (r['names'] or {}).get('primary') or ''
    polys = list(g.geoms) if g.geom_type == 'MultiPolygon' else [g]
    for p in polys:
        # 島（内側の穴）は省き、外周だけを約300mの精度に間引く
        ring = p.exterior.simplify(0.003)
        pts = [v for xy in ring.coords for v in (round(xy[0], 3), round(xy[1], 3))]
        if len(pts) >= 8:
            out.append({'n': name, 'r': pts})
    sys.stderr.write(f'{name or "（名前なし）"} {km2:.0f}km²\n')

out.sort(key=lambda x: x['n'])
print('// 大きめの湖（自然の湖・潟、15km²以上）。tools/make-lakes.py で Overture Maps（OpenStreetMap ほか、ODbL）から生成。手で直さない')
print('var LAKES=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';')
