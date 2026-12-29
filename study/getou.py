# 夏油・安比・下倉の雪の見込みを画面に出すだけの、自分用の計算。
#   例）python3 study/getou.py
#       python3 study/getou.py --html 出力先.html --say "結論の一文"   … 自分だけのページ用。出力先はリポジトリの外にする
# 結果はファイルに残さない・公開しない（独自の予報に当たるため。気象業務法）。
#
# やり方：周りの観測点17か所・7冬（2019-20〜2025-26）で「1日10cm以上（20cm以上）降るか」の式を、場所ごとに作った。
#   近い観測点ほど重く学ばせる（35kmの重み）。入れるのは、その場所・標高の降水量と気温。
#   観測点とその冬の両方を隠して当てさせた試験で、言った確率と実際がほぼ合った（10cm以上・1日先：55〜70%→64%、25〜40%→34%）。
#   観測点は標高60〜734m。夏油・安比の900mは、試した範囲より高い。
import csv, glob, html, json, math, os, subprocess, sys, tempfile, time, urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
# 式の係数：定数・√降水mm・平均気温・0℃を超えた分・√降水×気温÷10。a＝1日先用、b＝3日先用、c＝明日の本命。a の材料に、場所ごとに効いたもの（use）を足した式。
# 場所ごとに選んだ理由（2026-12-29。6つの材料の64通り×学ぶ範囲3通りを、観測点とその冬を隠して総当たり。10cm以上の外れの減り）
#   夏油：湿度・風向き・風上（秋田側6地点）の雪、近く20kmを重く学ぶ → 10.3%減。選ぶのに使わない冬でも 9.8%減
#   安比・下倉：風向き・気圧、35km → 1.9%・1.5%減。湿度と風上の雪は、足すと悪くなるので入れない
# top＝確率の上限（1日先, 3日先）。安比・下倉は90%と出た日でも実際は6割強だったので低くした。1: 5: 10: … ＝その cm 以上降る確率の式
SPOT = {
    '夏油': dict(rec='夏油高原', at=(39.2355, 140.897, 900), foot='湯田',
        use=('湿度', '東向き', '北向き', '風上の雪'), top={10: (0.8, 0.68), 20: (0.5, 0.3), 30: (0.15, 0.1)},
        a={1: (-.512, .842, -.052, -.157, -1.308), 5: (-2.352, 1.042, .051, -.535, -1.495), 10: (-3.296, .974, .024, -.753, -1.085), 20: (-4.746, .834, -.117, -.996, -.489), 30: (-6.116, .829, -.217, -.868, .018)},
        b={1: (-0.56232, 0.78351, -0.14787, -0.069112, -1.0457), 5: (-1.9669, 0.86946, -0.086053, -0.415, -1.0251), 10: (-2.7075, 0.82129, -0.08998, -0.59155, -0.76267), 20: (-4.0002, 0.73832, -0.14182, -0.86592, -0.51383), 30: (-5.0746, 0.63221, -0.16106, -0.63622, -0.31342)},
        c={1: (0.25274, 0.78039, -0.12492, -0.11118, -1.1841, -0.015884, 0.34535, 0.3577, 0.10091), 5: (-1.43, 0.73296, -0.03249, -0.52889, -1.1898, -0.026416, 0.49778, 0.33424, 0.48624), 10: (-0.57365, 0.65225, -0.048142, -0.68759, -0.84667, -0.054196, 0.3933, 0.27091, 0.66248), 20: (0.25427, 0.49334, -0.169, -0.83435, -0.29096, -0.088749, 0.21059, 0.044749, 0.8666), 30: (-0.57478, 0.39968, -0.26131, -0.65233, 0.28772, -0.10169, 0.21053, -0.20407, 1.0196)}),
    '安比': dict(rec='安比高原', at=(39.99, 140.97, 900), foot='岩手松尾',
        use=('東向き', '北向き', '気圧'), top={10: (0.65, 0.5), 20: (0.3, 0.25), 30: (0.15, 0.15)},
        a={1: (-.492, .778, -.038, -.206, -1.197), 5: (-2.722, 1.056, .052, -.619, -1.123), 10: (-4.048, 1.060, .114, -.764, -1.164), 20: (-6.432, 1.139, .014, -.643, -.662), 30: (-8.010, 1.139, .035, -.582, -.503)},
        b={1: (-0.62421, 0.79439, -0.044812, -0.18888, -1.0544), 5: (-2.6734, 1.0232, 0.004893, -0.58668, -0.68636), 10: (-3.8968, 1.0778, 0.02114, -0.88605, -0.49486), 20: (-6.0608, 1.1464, -0.03009, -0.88155, -0.31175), 30: (-7.8301, 1.1944, 0.038271, -0.62158, -0.46741)},
        c={1: (23.18, 0.71314, -0.043607, -0.26596, -1.1579, 0.069444, 0.33512, -0.023252), 5: (9.275, 1.0437, 0.051056, -0.66621, -1.0112, 0.16328, 0.20447, -0.012008), 10: (14.906, 1.0373, 0.10605, -0.7787, -1.0754, 0.12286, 0.18269, -0.018833), 20: (44.622, 1.086, -0.003258, -0.63061, -0.60429, 0.049496, 0.074461, -0.050426), 30: (69.063, 1.0945, -5.9e-05, -0.55351, -0.44833, 0.048991, -0.035505, -0.076306)}),
    '下倉': dict(rec='八幡平リゾート 下倉', at=(39.899, 140.957, 605), foot='岩手松尾',
        use=('東向き', '北向き', '気圧'), top={10: (0.65, 0.5), 20: (0.25, 0.25), 30: (0.15, 0.15)},
        a={1: (-.520, .788, -.033, -.226, -1.188), 5: (-2.705, 1.061, .059, -.642, -1.126), 10: (-4.019, 1.069, .107, -.785, -1.111), 20: (-6.245, 1.105, .008, -.662, -.644), 30: (-7.766, 1.106, -.007, -.641, -.384)},
        b={1: (-0.6697, 0.80127, -0.044053, -0.1995, -1.0363), 5: (-2.6725, 1.0236, 0.004432, -0.59667, -0.68207), 10: (-3.8764, 1.0753, 0.014919, -0.86158, -0.48752), 20: (-5.9425, 1.1217, -0.050115, -0.88623, -0.28258), 30: (-7.5015, 1.1296, 0.00487, -0.65902, -0.37354)},
        c={1: (23.228, 0.71948, -0.036727, -0.28465, -1.142, 0.08119, 0.33589, -0.023328), 5: (10.574, 1.0425, 0.059637, -0.68739, -1.0205, 0.16437, 0.19514, -0.013254), 10: (14.85, 1.0433, 0.10154, -0.79495, -1.0305, 0.12514, 0.17505, -0.018738), 20: (44.028, 1.0612, -0.027904, -0.65158, -0.52409, 0.064208, 0.039525, -0.049705), 30: (62.179, 1.0433, -0.036133, -0.5875, -0.33515, 0.082418, -0.048131, -0.069219)}),
}
# 4日先からは確かめていないので、上限をさらに控える（仮）
LATE = {4: .9, 5: .8, 6: .75, 7: .7}
US = .61    # アメリカは多めに出るので、日本の量にそろえる倍率（score.py の倍率の比 1.01÷1.65）

def prob(c, P, T, more=0):
    r = math.sqrt(max(P, 0)); return 1 / (1 + math.exp(-(c[0] + c[1] * r + c[2] * T + c[3] * max(T, 0) + c[4] * r * T / 10 + more)))
def limit(s, cm, n, P, T, x=None):
    ta, tb = s['top'].get(cm, (1, 1))
    if n <= 1 and x:                                    # 明日だけ。x＝use の順に並べた値
        c = s['c'][cm]; return min(ta, prob(c, P, T, sum(a * b for a, b in zip(c[5:], x))))
    a, b = min(ta, prob(s['a'][cm], P, T)), min(tb, prob(s['b'][cm], P, T))
    p = a if n <= 1 else (a + b) / 2 if n == 2 else b
    return min(p, tb * LATE.get(n, 9)) if cm >= 10 else p
chance = lambda *a: round(limit(*a) * 20) / 20
# 降る量の幅：10回に8回は入る見込みの範囲（下の1割と上の1割を除く）。1・5・10・20・30cm以上の確率をつないで読む
#   隠して当てた試験で実際に入った割合：1日先 79〜92%・3日先 78〜90%（元の予報3cm以上の日）
#   元の予報3〜12cmの日は、実際より平均で、夏油の周りは約7cm、安比・下倉の周りは約2〜3cm少なく出ていた（1日先）
def span(s, n, P, T, x=None):
    X = (0, 1, 5, 10, 20, 30, 60); Q = [1]
    for cm in X[1:-1]: Q.append(min(Q[-1], limit(s, cm, n, P, T, x)))
    Q.append(0)
    def at(p):
        for i in range(6):
            if Q[i + 1] <= p: return X[i] + (X[i + 1] - X[i]) * (Q[i] - p) / max(Q[i] - Q[i + 1], 1e-9)
    return math.floor(at(.9)), math.ceil(at(.1))
# 風の当たり方：国土地理院の標高データで、ゲレンデの上・中から風上を見上げた角度（北から時計回りに22.5度ごと、5kmまで。150mずつずらした9点の中央値）
#   大きいほど風上の山が高く、陰になる。5度以下を「当たる」とした（この境目は仮。上の点は尾根のすぐ脇で、少しずらすと10度以上変わる）
#   麓の16観測点・10冬で試すと、この角度では突風の強弱を説明できなかった。だから突風のm/sは作らず、向きと理由だけに使う
HILL = {
    '夏油': dict(上=(0, -5, -5, -4, -7, -6, -4, 0, 1, 1, 4, 4, 3, 2, -2, -2), 中=(6, -2, 0, -1, -5, -4, -1, 4, 8, 14, 20, 22, 19, 18, 16, 12)),
    '安比': dict(上=(-8, -9, -8, -9, -10, -9, -6, -2, 1, 7, 11, 6, 2, -3, -4, -5), 中=(-4, -4, -3, -4, -4, -4, 2, 8, 14, 19, 14, 10, 3, 1, 0, -1)),
    '下倉': dict(上=(-1, -2, -6, -7, -6, -3, 2, 3, 2, 10, 11, 8, 5, 2, 1, 3), 中=(3, -1, -4, -5, -3, 0, 5, 5, 6, 4, 12, 18, 18, 21, 15, 8)),
}
DIR = '北 北北東 北東 東北東 東 東南東 南東 南南東 南 南南西 南西 西南西 西 西北西 北西 北北西'.split()
def hits(name, az):
    i = round(az / 22.5) % 16; u, m = (HILL[name][k][i] <= 5 for k in '上中')
    return '上も中も' if u and m else '上だけ' if u else '中だけ' if m else '山の陰'
def wind(H, k):     # リフトの動く8〜17時で一番強い、上空1400mほど（850hPa）の風。強さと向き
    for m in ('best_match', 'gfs_seamless'):
        v = [(s, a) for t, s, a in zip(H['time'], H[f'wind_speed_850hPa_{m}'], H[f'wind_direction_850hPa_{m}']) if t[:10] == k and 8 <= int(t[11:13]) <= 17 and None not in (s, a)]
        if len(v) == 10: return max(v)
# 風上の雪：夏油の西80km以内の観測点（湯田・横手・駒ノ湯・湯沢・湯の岱・角館）の、明日の降水量の平均
UPWIND = ((39.310, 140.777, 250), (39.320, 140.555, 59), (38.913, 140.828, 532), (39.187, 140.463, 73), (38.960, 140.528, 334), (39.603, 140.557, 60))
def extra(H, k, s, up):     # 明日の式に足す値（日本の予報の1日平均。24時間そろったときだけ）
    v = [z for t, *z in zip(H['time'], *(H[f'{c}_jma_seamless'] for c in ('relative_humidity_2m', 'wind_speed_10m', 'wind_direction_10m', 'pressure_msl'))) if t[:10] == k and None not in z]
    if len(v) != 24 or ('風上の雪' in s['use'] and up is None): return
    D = {'湿度': mean([z[0] for z in v]), '東向き': mean([-z[1] * math.sin(math.radians(z[2])) for z in v]), '北向き': mean([-z[1] * math.cos(math.radians(z[2])) for z in v]), '気圧': mean([z[3] for z in v]), '風上の雪': math.sqrt(up or 0)}
    return [D[u] for u in s['use']]
mark = lambda p: '◎' if p >= .55 else '○' if p >= .4 else '△' if p >= .25 else '×'

now = datetime.now(timezone(timedelta(hours=9))); today = now.date()
API = os.environ.get('OM_TEST', 'https://previous-runs-api.open-meteo.com/v1/forecast?timezone=Asia%2FTokyo&forecast_days=9&wind_speed_unit=ms')   # OM_TEST＝取れない場合の試験用
def call(at, v):
    q = ''.join(f'&{k}=' + ','.join(str(a[i]) for a in at) for i, k in enumerate(('latitude', 'longitude', 'elevation')))
    for i in range(4):                                  # 回数制限（429）などは、待って取り直す
        try: return [x['hourly'] for x in json.load(urllib.request.urlopen(API + q + v, timeout=90))]
        except Exception as e:
            print(f'取れない（{e}）'); time.sleep(0 if 'OM_TEST' in os.environ else 25)
def days(H, k, f):                                      # 24時間そろった日だけ
    g = defaultdict(list)
    for t, v in zip(H['time'], H[k]):
        if v is not None: g[t[:10]].append(v)
    return {d: f(v) for d, v in g.items() if len(v) == 24}
mean = lambda v: sum(v) / len(v)

J = call([s['at'] for s in SPOT.values()], '&models=jma_seamless,gfs_seamless,best_match&hourly=precipitation,temperature_2m,snowfall,wind_speed_850hPa,wind_direction_850hPa,relative_humidity_2m,wind_speed_10m,wind_direction_10m,pressure_msl'); rec, G = '', {}
UP = call(UPWIND, '&models=jma_seamless&hourly=precipitation') if J else None
if UP:
    UP = [days(h, 'precipitation', sum).get((today + timedelta(1)).isoformat()) for h in UP]; UP = None if None in UP else mean(UP)
if J: print(f'もと：{now:%m/%d %H:%M} に取った予報（Open-Meteo）')
else:
    for f in sorted(glob.glob(ROOT + '/data/history/*.csv'))[-2:]:
        for r in csv.DictReader(open(f, encoding='utf-8-sig')):
            if r['取得日'] > rec: rec, G = r['取得日'], {}
            G[r['地点'], r['対象日']] = r
    print(f'予報を取れないので、{rec} 朝の記録で代用（精度は落ちる）')
print('上空の風＝高さ1400mほど、8〜17時で一番強い時。ゲレンデの風速ではない。元の予報＝サイトに出ている計算の雪')
ROWS = {k: [] for k in SPOT}
for i, (name, s) in enumerate(SPOT.items()):
    print(f"\n【{name}】標高{s['at'][2]}m\n日付 | 10cm以上 | 20cm以上 | 降る量の幅cm | 元の予報cm | 降水mm | 平均気温 | 上空の風 | ゲレンデの当たる所")
    if J: D = {(v, m): days(J[i], f'{v}_{m}', f) for v, f in (('precipitation', sum), ('temperature_2m', mean), ('snowfall', sum)) for m in ('jma_seamless', 'gfs_seamless', 'best_match')}
    for n in range(1, 8):
        d = today + timedelta(n); k = d.isoformat()
        if J:
            P, Q, T, S = [D[x].get(k) for x in (('precipitation', 'jma_seamless'), ('precipitation', 'gfs_seamless'), ('temperature_2m', 'jma_seamless'), ('snowfall', 'best_match'))]
            # 2日先からは「日本とアメリカの平均」。過去2冬の3日前の採点で一番良かった（2日先・4日先からは未確認）
            if n >= 2 and P is not None and Q is not None: P = (P + Q * US) / 2
            g, x = wind(J[i], k), extra(J[i], k, s, UP) if n == 1 else None
        else:
            r = G.get((s['rec'], k)); P, T, S = (float(r['降水mm']) / (1.17 if n >= 3 else 1), (float(r['最高気温']) + float(r['最低気温'])) / 2, float(r['降雪cm'])) if r else (None,) * 3; g = x = None
        if None in (P, T, S): print(f'{d.month}/{d.day} 取れず'); continue
        p, q, (lo, hi) = chance(s, 10, n, P, T, x), chance(s, 20, n, P, T, x), span(s, n, P, T, x)
        v, h = (f'{DIR[round(g[1] / 22.5) % 16]} {g[0]:.0f}m', hits(name, g[1])) if g else ('－', '－')
        print(f"{d.month}/{d.day}({'月火水木金土日'[d.weekday()]}) | {mark(p)} {'目安' if n > 3 else ''}{p * 100:.0f}% | {q * 100:.0f}% | {lo}〜{hi} | {S:.0f} | {P:.0f} | {T:.0f}℃ | {v} | {h}")
        if n == 1: print(f"   明日の式：{'・'.join(f'{u} {y:.1f}' for u, y in zip(s['use'], x)) + ' を入れた' if x else '材料がそろわず、降水量と気温だけの式を使った'}（降水量と気温だけなら {chance(s, 10, n, P, T) * 100:.0f}%・{'〜'.join(map(str, span(s, n, P, T)))}cm）")
        ROWS[name].append(dict(d=f'{d.month}/{d.day}', w='月火水木金土日'[d.weekday()], n=n, p=round(p * 100), q=round(q * 100), s=round(S), lo=lo, hi=hi, t=round(T), v=v, h=h))
print()
with tempfile.TemporaryDirectory() as t:                # 気象庁の、明日の予報（そのまま）
    JMA = []
    subprocess.run(['node', os.path.join(ROOT, 'tools/fetch-wdist.js'), t], capture_output=True)
    N = {s['rec']: k for k, s in SPOT.items()}
    for f in glob.glob(t + '/2*.csv'):
        for r in csv.DictReader(open(f, encoding='utf-8-sig')):
            if r['名前'] in N:
                JMA.append((N[r['名前']], r['下限cm'], r['上限cm'], r['発表'], r['3時間ごとの段階'][1:]))
                print('気象庁', r['発表'], '発表', r['対象日'], N[r['名前']], f"{r['下限cm']}〜{r['上限cm']}cm", '3時間ごとの段階', r['3時間ごとの段階'])
for f in sorted(glob.glob(ROOT + '/data/amedas/*.csv'))[-1:]:   # 最近の答え
    A = list(csv.DictReader(open(f, encoding='utf-8-sig')))
    for i, m in (('33631', '湯田'), ('33226', '岩手松尾')): print('麓の実測', m, [(r['日付'][5:], r['降雪cm']) for r in A if r['観測所番号'] == i][-3:])
for f in sorted(glob.glob(ROOT + '/data/wdist/actual-*.csv'))[-1:]:
    A = list(csv.DictReader(open(f, encoding='utf-8-sig')))
    for k, s in SPOT.items(): print('その場所の推定', k, [(r['対象日'][5:], r['降雪の下限cm'] + '〜' + r['降雪の上限cm(未満)']) for r in A if r['名前'] == s['rec']][-3:])

if '--html' in sys.argv:
    arg = lambda k, z='': sys.argv[sys.argv.index(k) + 1] if k in sys.argv else z
    # 気象庁の明日の予報は、言い回しだけそろえてそのまま出す
    jma = '／'.join(f"{n} {a}cm" + ('以上' if b == '' else '' if a == b else f'〜{b}cm') for n, a, b, *_ in JMA)
    data = dict(made=f'{now.month}/{now.day} {now:%H:%M}', src='新しい予報' if J else f'{rec} 朝の記録（予報を取れなかったため）', say=arg('--say'), rows=ROWS, el={k: s['at'][2] for k, s in SPOT.items()}, jma=jma, pub=JMA[0][3] if JMA else '')
    out = os.path.abspath(arg('--html'))
    if out.startswith(os.path.abspath(ROOT) + os.sep): raise SystemExit('リポジトリの中には書き出さない（公開の場所のため）')
    page = open(os.path.join(ROOT, 'study/page.html'), encoding='utf-8').read().replace('/*DATA*/null', json.dumps(data, ensure_ascii=False).replace('<', '\\u003c'))
    open(out, 'w', encoding='utf-8').write(page); print('ページ：', out)
