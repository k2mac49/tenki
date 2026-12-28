# 夏油の「大雪（1日10cm以上）の見込み」を画面に出すだけの、自分用の計算。
#   例）python3 study/getou.py
# 結果はファイルに残さない・公開しない（独自の予報に当たるため。気象業務法）。
# 答えの基準は夏油に一番近い観測点「湯田」（麓・標高250m）。山の上の雪ではない。
import csv, glob, json, math, os, subprocess, tempfile, urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
# 7冬（2019-20〜2025-26、840日）の湯田で決めた式。√降水mm・平均気温・0℃を超えた分・√降水×気温÷10
# 当てる冬を外して試した当たり率は、1日先68%・3日先59%（ふだんは24%の日が大雪）
C1, C3, BASE = (-2.945, .832, -.191, -.478, -.581), (-2.274, .784, -.082, -.584, -1.119), .24
TOP1, TOP3 = .75, .65   # 上限。過去に高い確率が出た日も、実際に大雪だったのは1日先で73%、3日先で65%だった
def prob(c, P, T):
    r = math.sqrt(max(P, 0)); return 1 / (1 + math.exp(-(c[0] + c[1] * r + c[2] * T + c[3] * max(T, 0) + c[4] * r * T / 10)))
def chance(lead, P, T):
    if lead >= 3: P = P / 1.17                          # 3日先からはヨーロッパのモデル。式を作った日本のモデルより多めに出る分
    a, b = min(TOP1, prob(C1, P, T)), min(TOP3, prob(C3, P, T))
    if lead <= 1: return a
    if lead == 2: return (a + b) / 2
    k = {3: 1, 4: .85, 5: .7, 6: .6, 7: .5}[lead]       # 4日先からは確かめていないので、ふだんの割合へ寄せる（寄せ方は仮）
    return BASE + (b - BASE) * k
mark = lambda p: '◎' if p >= .55 else '○' if p >= .4 else '△' if p >= .25 else '×'

now = datetime.now(timezone(timedelta(hours=9))); today = now.date(); D = {}
try:
    u = ('https://previous-runs-api.open-meteo.com/v1/forecast?latitude=39.31&longitude=140.777&elevation=250&timezone=Asia%2FTokyo&forecast_days=9'
         '&wind_speed_unit=ms&hourly=precipitation,temperature_2m,temperature_850hPa,wind_gusts_10m')
    H = json.load(urllib.request.urlopen(u, timeout=60))['hourly']; g = defaultdict(list)
    for t, *v in zip(H['time'], *[H[k] for k in ('precipitation', 'temperature_2m', 'temperature_850hPa', 'wind_gusts_10m')]):
        if None not in v[:2]: g[t[:10]].append(v)
    for d, v in g.items():
        if len(v) == 24: D[d] = (sum(x[0] for x in v), sum(x[1] for x in v) / 24, min((x[2] for x in v if x[2] is not None), default=None))
    print(f'もと：{now:%m/%d %H:%M} に取った湯田の予報（Open-Meteo）')
except Exception as e:
    print('湯田の予報を取れないので、朝の夏油の記録で代用：', e)
G, rec = {}, ''
for f in sorted(glob.glob(ROOT + '/data/history/*.csv'))[-2:]:
    for r in csv.DictReader(open(f, encoding='utf-8-sig')):
        if r['地点'] == '夏油高原' and r['取得日'] >= rec:
            if r['取得日'] > rec: rec, G = r['取得日'], {}
            G[r['対象日']] = r
if not D:                                               # 標高差の分、気温を4℃足す（目分量）
    D = {d: (float(r['降水mm']), (float(r['最高気温']) + float(r['最低気温'])) / 2 + 4, float(r['850hPa最低'])) for d, r in G.items()}
print('日付 何日先 大雪の見込み 降水mm 平均気温 上空1500m最低 夏油の突風m/s（朝の記録）')
for n in range(1, 8):
    d = today + timedelta(n); k = d.isoformat()
    if k not in D: continue
    P, T, U = D[k]; p = round(chance(n, P, T) * 20) / 20; w = G.get(k, {}).get('最大突風m/s', '')
    print(f"{d.month}/{d.day}({'月火水木金土日'[d.weekday()]}) {n}日先 {mark(p)} {'約' if n <= 3 else '目安'}{round(p * 20) * 5}% {P:.0f}mm {T:.0f}℃ {'' if U is None else f'{U:.0f}℃'} {w}")
print('突風は朝の記録（', rec, '）')
# 気象庁の、明日の予報（そのまま）
with tempfile.TemporaryDirectory() as t:
    subprocess.run(['node', os.path.join(ROOT, 'tools/fetch-wdist.js'), t], capture_output=True)
    for f in glob.glob(t + '/2*.csv'):
        for r in csv.DictReader(open(f, encoding='utf-8-sig')):
            if r['名前'] in ('夏油高原', '33631'): print('気象庁', r['発表'], '発表', r['対象日'], '湯田' if r['名前'] == '33631' else r['名前'], f"{r['下限cm']}〜{r['上限cm']}cm", '3時間ごとの段階', r['3時間ごとの段階'])
# 最近の答え
for f in sorted(glob.glob(ROOT + '/data/amedas/*.csv'))[-1:]:
    print('湯田の実測', [(r['日付'][5:], r['降雪cm']) for r in csv.DictReader(open(f, encoding='utf-8-sig')) if r['観測所番号'] == '33631'][-3:])
for f in sorted(glob.glob(ROOT + '/data/wdist/actual-*.csv'))[-1:]:
    print('夏油高原の推定', [(r['対象日'][5:], r['降雪の下限cm'] + '〜' + r['降雪の上限cm(未満)']) for r in csv.DictReader(open(f, encoding='utf-8-sig')) if r['名前'] == '夏油高原'][-3:])
