# 天気モデルと直し方の採点。過去の冬（winters.csv）と今冬（now.csv）を同じ方法で採点する。
#   例）python3 study/score.py          … 手元の分で採点
#       python3 study/score.py --fetch  … 過ぎた日の「何日前の予報」を取り直してから採点（月1回ほど。90日分で約250回ぶん）
# 取り直すのは昨日までの分だけ。これからの予報は取らない・残さない
# 公開ページには使わない。直した予報を出すためのものでもない（気象業務法の点から）。確かめた内容は README.md
import csv, glob, json, os, random, sys, time, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone
from collections import defaultdict
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
M = ['日本', 'ヨーロッパ', 'アメリカ']
# 昨冬（2025-26）で決めた倍率。あとから今冬に合わせて変えない（変えると採点にならない）
SCALE = {1: {'日本': 1.13, 'ヨーロッパ': 1.42, 'アメリカ': 1.00}, 3: {'日本': 1.65, 'ヨーロッパ': 1.41, 'アメリカ': 1.01}}
# 場所 → 観測所番号（verify.html で件数に数える12か所）
ST = dict(zip('ルスツ 富良野 八甲田 アルツ磐梯 石打丸山 野沢温泉 白馬八方尾根 白馬五竜 栂池高原 菅平高原 ハチ高原 大山'.split(),
              '16286 12626 31482 36276 54841 48031 48141 48141 48141 48216 63071 69152'.split()))
NOW, START = os.path.join(ROOT, 'study/now.csv'), date(2026, 12, 15)   # 実測の記録がある日から
API = {'日本': 'jma_seamless', 'ヨーロッパ': 'ecmwf_ifs', 'アメリカ': 'gfs_seamless'}   # ヨーロッパは今の予報と同じ細かい版
read = lambda p: csv.DictReader(open(p, encoding='utf-8-sig'))

def fetch():
    # 場所の座標と標高は common.js が元。Python から読むので、行の形が変わったら止める
    import re
    js = open(ROOT + '/common.js', encoding='utf-8').read(); P = {}
    for n in ST:
        m = re.search(r"\{ n: '" + n + r"', lat: ([\d.]+), lon: ([\d.]+), el: (\d+)", js)
        if not m: raise SystemExit('common.js から読めない：' + n)
        P[n] = m.groups()
    old = list(read(NOW)) if os.path.exists(NOW) else []
    a = max([date.fromisoformat(r['対象日']) + timedelta(1) for r in old] + [START])
    end = (datetime.now(timezone.utc) + timedelta(hours=9)).date() - timedelta(1)
    rows = [list(r.values()) for r in old]
    while a <= end:                                     # 14日ずつ（これを超えると回数が割り増しになる）
        b = min(a + timedelta(13), end)
        q = {'latitude': ','.join(v[0] for v in P.values()), 'longitude': ','.join(v[1] for v in P.values()), 'elevation': ','.join(v[2] for v in P.values()),
             'timezone': 'Asia/Tokyo', 'start_date': a, 'end_date': b, 'models': ','.join(API.values()),
             'hourly': ','.join(f'{v}_previous_day{l}' for l in SCALE for v in ('precipitation', 'temperature_2m'))}
        for t in range(5):
            try:
                J = json.load(urllib.request.urlopen('https://previous-runs-api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(q), timeout=280)); break
            except Exception as e:
                print('取り直しに失敗：', e)
                if t == 4: raise SystemExit(1)
                time.sleep(20)
        for n, j in zip(P, J):
            H = j['hourly']
            for l in SCALE:
                g = defaultdict(lambda: [0, 0])
                for m, k in API.items():
                    for h, p, c in zip(H['time'], H[f'precipitation_previous_day{l}_{k}'], H[f'temperature_2m_previous_day{l}_{k}']):
                        if p is not None and c is not None:
                            x = g[h[:10], m]; x[0] += p * 0.7 if c < 1 else 0; x[1] += 1
                for d in sorted({d for d, _ in g}):
                    if all(g[d, m][1] == 24 for m in M): rows.append([n, d, l] + [round(g[d, m][0], 1) for m in M])   # 1時間でも欠けた日は使わない
        print(f'取り直し：{a}〜{b}'); a = b + timedelta(1); time.sleep(2)
    with open(NOW, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f, lineterminator='\n'); w.writerow(['地点', '対象日', '何日前'] + M); w.writerows(rows)

def load():
    R = defaultdict(list)   # (冬, 何日前) → [(モデル別の予報, 実測, 日)]
    for r in read(os.path.join(ROOT, 'study/winters.csv')):
        R[r['冬'], int(r['何日前'])].append(({m: float(r[m]) for m in M}, float(r['実測cm']), r['対象日']))
    obs = {(r['観測所番号'], r['日付']): float(r['降雪cm']) for f in glob.glob(ROOT + '/data/amedas/*.csv') for r in read(f) if r['降雪cm'] != ''}
    if os.path.exists(NOW):
        for r in read(NOW):
            if (ST[r['地点']], r['対象日']) in obs:
                R['今冬', int(r['何日前'])].append(({m: float(r[m]) for m in M}, obs[ST[r['地点']], r['対象日']], r['対象日']))
    return R

def hit(R, f):              # 回数を揃えた当たり率：予報の多い順に、実際に10cm以上だった件数と同じだけ選ぶ
    k = sum(o >= 10 for _, o, _ in R)
    return sum(o >= 10 for _, o, _ in sorted(R, key=lambda r: -f(r[0]))[:k]) / k if k else float('nan')

if '--fetch' in sys.argv: fetch()
random.seed(1)
for (w, l), R in sorted(load().items()):
    s = SCALE[l]
    F = {m: (lambda v, m=m: v[m] * s[m]) for m in M}
    F['日本とアメリカの平均'] = lambda v: (v['日本'] * s['日本'] + v['アメリカ'] * s['アメリカ']) / 2
    n10 = sum(o >= 10 for _, o, _ in R)
    print(f'\n{w} {l}日前：{len(R)}件、10cm以上{n10}件' + ('（件数が少ない。まだ判断しない）' if n10 < 100 else ''))
    if not n10: continue
    by = defaultdict(list)
    for r in R: by[r[2]].append(r)
    ds = sorted(by); bl = [ds[i:i + 4] for i in range(0, len(ds), 4)]   # 同じ寒波をまとめて入れ替え、偶然の幅を見る
    B = [[r for b in random.choices(bl, k=len(bl)) for d in b for r in by[d]] for _ in range(300)]
    B = [b for b in B if any(o >= 10 for _, o, _ in b)]
    for n, f in F.items():
        x = sorted(hit(b, f) - hit(b, F['日本']) for b in B)
        h = sum(f(v) >= 10 and o >= 10 for v, o, _ in R); a = sum(f(v) >= 10 > o for v, o, _ in R)
        print(f'  {n}：当たり率{hit(R, f):.0%}（日本との差 {x[len(x)//40]*100:+.0f}〜{x[-len(x)//40-1]*100:+.0f}）／当たり{h}・空振り{a}・見逃し{n10-h}／平均のずれ{sum(abs(f(v)-o) for v, o, _ in R)/len(R):.1f}cm')
