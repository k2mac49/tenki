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
# 式の係数：定数・√降水mm・平均気温・0℃を超えた分・√降水×気温÷10。a＝1日先用、b＝3日先用、c＝1日先用に湿度%と地上の風（東向き・北向きの成分m/s）を足したもの。1: 5: 10: … ＝その cm 以上降る確率の式
SPOT = {
    '夏油': dict(rec='夏油高原', at=(39.2355, 140.897, 900), foot='湯田',
        a={1: (-.512, .842, -.052, -.157, -1.308), 5: (-2.352, 1.042, .051, -.535, -1.495), 10: (-3.296, .974, .024, -.753, -1.085), 20: (-4.746, .834, -.117, -.996, -.489), 30: (-6.116, .829, -.217, -.868, .018)},
        b={1: (-.543, .794, -.095, -.142, -1.022), 5: (-2.096, .918, -.041, -.498, -.932), 10: (-2.901, .872, -.059, -.671, -.642), 20: (-4.275, .797, -.123, -.993, -.353), 30: (-5.423, .737, -.150, -.806, -.054)},
        c={1: (-0.1084, 0.8269, -0.0568, -0.1924, -1.2109, -0.0083, 0.2818, 0.2673), 5: (-1.2716, 1.0982, 0.0435, -0.5826, -1.289, -0.0212, 0.3711, 0.1787), 10: (-0.0973, 1.1241, 0.015, -0.7784, -0.8868, -0.05, 0.2891, 0.112), 20: (1.3297, 1.1117, -0.1293, -1.0101, -0.2639, -0.0895, 0.1686, -0.0269), 30: (1.1847, 1.1779, -0.233, -0.8898, 0.3281, -0.1096, 0.1844, -0.1789)}),
    '安比': dict(rec='安比高原', at=(39.99, 140.97, 900), foot='岩手松尾',
        a={1: (-.492, .778, -.038, -.206, -1.197), 5: (-2.722, 1.056, .052, -.619, -1.123), 10: (-4.048, 1.060, .114, -.764, -1.164), 20: (-6.432, 1.139, .014, -.643, -.662), 30: (-8.010, 1.139, .035, -.582, -.503)},
        b={1: (-.624, .795, -.045, -.188, -1.057), 5: (-2.669, 1.022, .005, -.586, -.686), 10: (-3.888, 1.075, .021, -.884, -.494), 20: (-6.048, 1.145, -.031, -.887, -.306), 30: (-7.783, 1.186, .040, -.618, -.470)},
        c={1: (-1.7285, 0.7312, -0.0402, -0.2534, -1.1741, 0.015, 0.1151, 0.3193), 5: (-3.3702, 1.065, 0.0523, -0.6639, -1.016, 0.0047, 0.1884, 0.2041), 10: (-3.4843, 1.1182, 0.1063, -0.7914, -1.0619, -0.0113, 0.1359, 0.2032), 20: (-7.8068, 1.158, -0.0057, -0.6522, -0.5291, 0.0129, 0.1619, 0.1466), 30: (-6.9597, 1.2347, 0.0442, -0.6112, -0.4111, -0.0192, 0.1545, 0.0848)}),
    '下倉': dict(rec='八幡平リゾート 下倉', at=(39.899, 140.957, 605), foot='岩手松尾',
        a={1: (-.520, .788, -.033, -.226, -1.188), 5: (-2.705, 1.061, .059, -.642, -1.126), 10: (-4.019, 1.069, .107, -.785, -1.111), 20: (-6.245, 1.105, .008, -.662, -.644), 30: (-7.766, 1.106, -.007, -.641, -.384)},
        b={1: (-.669, .801, -.044, -.199, -1.037), 5: (-2.670, 1.023, .004, -.596, -.681), 10: (-3.873, 1.074, .014, -.859, -.487), 20: (-5.858, 1.103, -.025, -.899, -.351), 30: (-7.378, 1.106, .039, -.677, -.455)},
        c={1: (-1.7084, 0.7389, -0.0335, -0.2733, -1.1563, 0.0144, 0.1256, 0.3205), 5: (-3.2915, 1.0694, 0.0606, -0.6861, -1.0253, 0.004, 0.1897, 0.1971), 10: (-3.3767, 1.1262, 0.0993, -0.8039, -1.0087, -0.0122, 0.1354, 0.1989), 20: (-6.5309, 1.1637, -0.0283, -0.6701, -0.4603, -0.0016, 0.1465, 0.1259), 30: (-5.2793, 1.2329, -0.0016, -0.6376, -0.2993, -0.0381, 0.1416, 0.0925)}),
}
# 上限：試験で高い確率が出た日でも、実際に降ったのはこの割合まで。4日先からは確かめていないので、さらに控える（仮）
TOP = {1: (1, 1), 5: (1, 1), 10: (.75, .68), 20: (.40, .30), 30: (.15, .10)}
LATE = {4: .9, 5: .8, 6: .75, 7: .7}
US = .61    # アメリカは多めに出るので、日本の量にそろえる倍率（score.py の倍率の比 1.01÷1.65）

def prob(c, P, T):
    r = math.sqrt(max(P, 0)); return 1 / (1 + math.exp(-(c[0] + c[1] * r + c[2] * T + c[3] * max(T, 0) + c[4] * r * T / 10)))
# 明日だけは、湿度と風向きも入れた式 c を使う（x があるとき）。隠して当てた試験で、10cm以上の外れが3.8%減。湯田+7.0・岩手松尾+1.9・奥中山+2.6・雫石-1.4%
#   湿度と風の値は、12月の降る日で、ゲレンデと麓がほぼ同じ範囲だった（2026-12-29 に確認）
TOPC = {1: 1, 5: 1, 10: .80, 20: .45, 30: .15}
def limit(s, cm, n, P, T, x=None):
    if n <= 1 and x: return min(TOPC[cm], 1 / (1 + math.exp(-(-math.log(1 / prob(s['c'][cm][:5], P, T) - 1) + sum(a * b for a, b in zip(s['c'][cm][5:], x))))))
    a, b = min(TOP[cm][0], prob(s['a'][cm], P, T)), min(TOP[cm][1], prob(s['b'][cm], P, T))
    p = a if n <= 1 else (a + b) / 2 if n == 2 else b
    return min(p, TOP[cm][1] * LATE.get(n, 9)) if cm >= 10 else p
chance = lambda *a: round(limit(*a) * 20) / 20
# 降る量の幅：10回に8回は入る見込みの範囲（下の1割と上の1割を除く）。1・5・10・20・30cm以上の確率をつないで読む
#   隠して当てた試験で実際に入った割合：1日先 76〜88%・3日先 72〜86%（元の予報3cm以上の日）。元の予報が12cm以上の日は、幅からはみ出しやすい
#   元の予報3〜12cmの日は、実際より平均で約5cm少なく出ていた（1日先、1241件）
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
def moist(H, k):    # 明日の式に足す3つ：湿度・風の東向き成分・北向き成分の1日平均（日本の予報。24時間そろったときだけ）
    v = [z for t, *z in zip(H['time'], *(H[f'{c}_jma_seamless'] for c in ('relative_humidity_2m', 'wind_speed_10m', 'wind_direction_10m'))) if t[:10] == k and None not in z]
    if len(v) == 24: return [sum(f(*z) for z in v) / 24 for f in (lambda h, w, a: h, lambda h, w, a: -w * math.sin(math.radians(a)), lambda h, w, a: -w * math.cos(math.radians(a)))]
mark = lambda p: '◎' if p >= .55 else '○' if p >= .4 else '△' if p >= .25 else '×'

now = datetime.now(timezone(timedelta(hours=9))); today = now.date()
API = os.environ.get('OM_TEST', 'https://previous-runs-api.open-meteo.com/v1/forecast?timezone=Asia%2FTokyo&forecast_days=9&wind_speed_unit=ms')   # OM_TEST＝取れない場合の試験用
def call():
    q = ''.join(f'&{k}=' + ','.join(str(s['at'][i]) for s in SPOT.values()) for i, k in enumerate(('latitude', 'longitude', 'elevation')))
    for i in range(4):                                  # 回数制限（429）などは、待って取り直す
        try: return [x['hourly'] for x in json.load(urllib.request.urlopen(API + q + '&models=jma_seamless,gfs_seamless,best_match&hourly=precipitation,temperature_2m,snowfall,wind_speed_850hPa,wind_direction_850hPa,relative_humidity_2m,wind_speed_10m,wind_direction_10m', timeout=90))]
        except Exception as e:
            print(f'取れない（{e}）'); time.sleep(0 if 'OM_TEST' in os.environ else 25)
def days(H, k, f):                                      # 24時間そろった日だけ
    g = defaultdict(list)
    for t, v in zip(H['time'], H[k]):
        if v is not None: g[t[:10]].append(v)
    return {d: f(v) for d, v in g.items() if len(v) == 24}
mean = lambda v: sum(v) / len(v)

J = call(); rec, G = '', {}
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
            g, x = wind(J[i], k), moist(J[i], k)
        else:
            r = G.get((s['rec'], k)); P, T, S = (float(r['降水mm']) / (1.17 if n >= 3 else 1), (float(r['最高気温']) + float(r['最低気温'])) / 2, float(r['降雪cm'])) if r else (None,) * 3; g = x = None
        if None in (P, T, S): print(f'{d.month}/{d.day} 取れず'); continue
        p, q, (lo, hi) = chance(s, 10, n, P, T, x), chance(s, 20, n, P, T, x), span(s, n, P, T, x)
        v, h = (f'{DIR[round(g[1] / 22.5) % 16]} {g[0]:.0f}m', hits(name, g[1])) if g else ('－', '－')
        print(f"{d.month}/{d.day}({'月火水木金土日'[d.weekday()]}) | {mark(p)} {'目安' if n > 3 else ''}{p * 100:.0f}% | {q * 100:.0f}% | {lo}〜{hi} | {S:.0f} | {P:.0f} | {T:.0f}℃ | {v} | {h}")
        if n == 1: print(f"   明日の式：{'湿度%.0f%%・東向き%.1fm・北向き%.1fm を入れた' % tuple(x) if x else '湿度と風が取れず、前の式を使った'}（前の式は {chance(s, 10, n, P, T) * 100:.0f}%・{'〜'.join(map(str, span(s, n, P, T)))}cm）")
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
