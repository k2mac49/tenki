# 夏油・安比・下倉の雪の見込みを画面に出すだけの、自分用の計算。
#   例）python3 study/getou.py
# 結果はファイルに残さない・公開しない（独自の予報に当たるため。気象業務法）。
# 答えの基準は麓の観測点。夏油＝湯田（標高250m）で1日10cm以上、安比・下倉＝岩手松尾（272m）で1日5cm以上（10cm以上は5%の日しか無いため）。
# 山の上の雪ではない。安比と下倉は基準の観測点が同じなので、見込みも同じになる。違いは「元の予報cm」で見る。
import csv, glob, json, math, os, subprocess, tempfile, time, urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
# 7冬（2019-20〜2025-26、約850日）で決めた式。√降水mm・平均気温・0℃を超えた分・√降水×気温÷10。1日先用と3日先用
# 当てる冬を外して試した当たり率（1日先・3日先）：湯田68%・59%（ふだん24%）、岩手松尾52%・45%（ふだん14%）
# 岩手松尾は、元の予報の雪の量で選ぶ55%・49%を超えていない。確率の形に直しただけと見る
# top＝上限。過去に高い確率が出た日でも、実際に降ったのはこの割合だった
SPOT = {
    '夏油': dict(c1=(-2.945, .832, -.191, -.478, -.581), c3=(-2.274, .784, -.082, -.584, -1.119), base=.24, top=(.75, .65), lat=39.31, lon=140.777, el=250, note='湯田で10cm以上'),
    '安比・下倉': dict(c1=(-4.162, 1.347, -.122, -1.038, -.318), c3=(-3.949, 1.28, -.179, -1.151, .408), base=.14, top=(.65, .60), lat=39.95, lon=141.067, el=272, note='岩手松尾で5cm以上'),
}
def prob(c, P, T):
    r = math.sqrt(max(P, 0)); return 1 / (1 + math.exp(-(c[0] + c[1] * r + c[2] * T + c[3] * max(T, 0) + c[4] * r * T / 10)))
def chance(s, lead, P, T):
    a, b = min(s['top'][0], prob(s['c1'], P, T)), min(s['top'][1], prob(s['c3'], P, T))
    if lead <= 1: return a
    if lead == 2: return (a + b) / 2
    k = {3: 1, 4: .85, 5: .7, 6: .6, 7: .5}[lead]       # 4日先からは確かめていないので、ふだんの割合へ寄せる（寄せ方は仮）
    return s['base'] + (b - s['base']) * k
mark = lambda p: '◎' if p >= .55 else '○' if p >= .4 else '△' if p >= .25 else '×'

now = datetime.now(timezone(timedelta(hours=9))); today = now.date()
RES = {'夏油': ('夏油高原', 39.218, 140.865, 900), '安比': ('安比高原', 39.99, 140.97, 900), '下倉': ('八幡平リゾート 下倉', 39.899, 140.957, 605)}   # 下倉の標高は地形データの値（ゲレンデ下付近）
API = 'https://previous-runs-api.open-meteo.com/v1/forecast?timezone=Asia%2FTokyo&forecast_days=9&wind_speed_unit=ms'
API = os.environ.get('OM_TEST', API)                    # 取れない場合の試験用
def call(P, extra):
    for i in range(4):                                  # 回数制限（429）などは、待って取り直す
        try: return call1(P, extra)
        except Exception as e:
            print(f'取れない（{e}）'); time.sleep(0 if 'OM_TEST' in os.environ else 25)
def call1(P, extra):
    j = json.load(urllib.request.urlopen(API + ''.join(f'&{k}=' + ','.join(str(p[i]) for p in P) for i, k in enumerate(('latitude', 'longitude', 'elevation'))) + extra, timeout=90))
    return [x['hourly'] for x in (j if isinstance(j, list) else [j])]
def days(H, k, f):                                      # 24時間そろった日だけ
    g = defaultdict(list)
    for t, v in zip(H['time'], H[k]):
        if v is not None: g[t[:10]].append(v)
    return {d: f(v) for d, v in g.items() if len(v) == 24}
BM = call([(s['lat'], s['lon'], s['el']) for s in SPOT.values()], '&models=jma_seamless,gfs_seamless&hourly=precipitation,temperature_2m')
base = dict(zip(SPOT, BM)) if BM else {}
US = .61                                                # アメリカは多めに出るので、日本の量にそろえる倍率（score.py の倍率の比 1.01÷1.65）
RM = call([r[1:] for r in RES.values()], '&models=best_match,gfs_seamless&hourly=snowfall,wind_gusts_10m') if BM else None
res = dict(zip(RES, RM)) if RM else {}
rec, G = '', {}                                         # 朝の記録（取れなかったときの代わり）
for f in sorted(glob.glob(ROOT + '/data/history/*.csv'))[-2:]:
    for r in csv.DictReader(open(f, encoding='utf-8-sig')):
        if r['取得日'] > rec: rec, G = r['取得日'], {}
        G[r['地点'], r['対象日']] = r
SUB = {'夏油': ('夏油高原', 4), '安比・下倉': ('八幡平リゾート 下倉', 2)}   # 代わりに使う場所と、麓との標高差の分の気温（目分量）
if BM: print(f'もと：{now:%m/%d %H:%M} に取った予報（Open-Meteo）')
if not (BM and RM): print(f'取れなかった分は、{rec} 朝の記録で代用（精度は落ちる）')
print('突風は2つのモデル（ヨーロッパ・アメリカ）の幅で、稜線など吹きさらしの最大の目安')
for n in range(1, 8):
    d = today + timedelta(n); k = d.isoformat(); o = [f"{d.month}/{d.day}({'月火水木金土日'[d.weekday()]}) {n}日先"]
    for name, s in SPOT.items():
        if BM: P, Q, T = [days(base[name], v, f).get(k) for v, f in (('precipitation_jma_seamless', sum), ('precipitation_gfs_seamless', sum), ('temperature_2m_jma_seamless', lambda v: sum(v) / 24))]
        else:
            r = G.get((SUB[name][0], k)); P, Q, T = (float(r['降水mm']) / (1.17 if n >= 3 else 1), None, (float(r['最高気温']) + float(r['最低気温'])) / 2 + SUB[name][1]) if r else (None,) * 3
        # 2日先からは「日本とアメリカの平均」。過去2冬の3日前の採点で一番良かった。1日先は日本だけで差が無い（2日先・4日先からは未確認）
        if n >= 2 and P is not None and Q is not None: P = (P + Q * US) / 2
        if P is None or T is None: o.append(f'{name} 取れず'); continue
        p = round(chance(s, n, P, T) * 20) / 20; o.append(f"{name} {mark(p)} {'約' if n <= 3 else '目安'}{p * 100:.0f}%（{s['note']}。降水{P:.0f}mm・麓の平均{T:.0f}℃）")
    if not RM:
        for name, v in RES.items():
            r = G.get((v[0], k))
            if r: o.append(f"{name}：元の予報{float(r['降雪cm']):.0f}cm 突風{float(r['最大突風m/s']):.0f}m以下")
    for name, H in res.items():
        sn, g = days(H, 'snowfall_best_match', sum).get(k), [x for x in (days(H, f'wind_gusts_10m_{m}', max).get(k) for m in ('best_match', 'gfs_seamless')) if x is not None]
        o.append(f"{name}：元の予報{'—' if sn is None else f'{sn:.0f}'}cm 突風{min(g):.0f}〜{max(g):.0f}m" if g else f'{name}：突風 取れず')
    print(' ／ '.join(o))
# 気象庁の、明日の予報（そのまま）
with tempfile.TemporaryDirectory() as t:
    subprocess.run(['node', os.path.join(ROOT, 'tools/fetch-wdist.js'), t], capture_output=True)
    for f in glob.glob(t + '/2*.csv'):
        for r in csv.DictReader(open(f, encoding='utf-8-sig')):
            if r['名前'] in [v[0] for v in RES.values()] + ['33631', '33226']: print('気象庁', r['発表'], '発表', r['対象日'], {'33631': '湯田', '33226': '岩手松尾'}.get(r['名前'], r['名前']), f"{r['下限cm']}〜{r['上限cm']}cm", '3時間ごとの段階', r['3時間ごとの段階'])
# 最近の答え
for f in sorted(glob.glob(ROOT + '/data/amedas/*.csv'))[-1:]:
    A = list(csv.DictReader(open(f, encoding='utf-8-sig')))
    for i, m in (('33631', '湯田'), ('33226', '岩手松尾')): print(m + 'の実測', [(r['日付'][5:], r['降雪cm']) for r in A if r['観測所番号'] == i][-3:])
for f in sorted(glob.glob(ROOT + '/data/wdist/actual-*.csv'))[-1:]:
    A = list(csv.DictReader(open(f, encoding='utf-8-sig')))
    for v in RES.values(): print(v[0] + 'の推定', [(r['対象日'][5:], r['降雪の下限cm'] + '〜' + r['降雪の上限cm(未満)']) for r in A if r['名前'] == v[0]][-3:])
