# 天気モデルと直し方の採点。過去の冬（winters.csv）と、今冬の記録（data/models・data/amedas）を同じ方法で採点する。
#   例）python3 study/score.py
# 公開ページには使わない。直した予報を出すためのものでもない（気象業務法の点から）。確かめた内容は README.md
import csv, glob, os, random
from collections import defaultdict
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
M = ['日本', 'ヨーロッパ', 'アメリカ']
# 昨冬（2025-26）で決めた倍率。あとから今冬に合わせて変えない（変えると採点にならない）
SCALE = {1: {'日本': 1.13, 'ヨーロッパ': 1.42, 'アメリカ': 1.00}, 3: {'日本': 1.65, 'ヨーロッパ': 1.41, 'アメリカ': 1.01}}
# 場所 → 観測所番号（verify.html で件数に数える12か所）
ST = dict(zip('ルスツ 富良野 八甲田 アルツ磐梯 石打丸山 野沢温泉 白馬八方尾根 白馬五竜 栂池高原 菅平高原 ハチ高原 大山'.split(),
              '16286 12626 31482 36276 54841 48031 48141 48141 48141 48216 63071 69152'.split()))
read = lambda p: csv.DictReader(open(p, encoding='utf-8-sig'))

def load():
    R = defaultdict(list)   # (冬, 何日前) → [(モデル別の予報, 実測, 日)]
    for r in read(os.path.join(ROOT, 'study/winters.csv')):
        R[r['冬'], int(r['何日前'])].append(({m: float(r[m]) for m in M}, float(r['実測cm']), r['対象日']))
    obs = {(r['観測所番号'], r['日付']): float(r['降雪cm']) for f in glob.glob(ROOT + '/data/amedas/*.csv') for r in read(f) if r['降雪cm'] != ''}
    now = defaultdict(dict)
    for f in glob.glob(ROOT + '/data/models/*.csv'):
        for r in read(f):
            if int(r['何日先']) in SCALE and r['モデル'] in M: now[r['地点'], r['対象日'], int(r['何日先'])][r['モデル']] = float(r['降雪cm(計算)'])
    for (n, d, l), v in now.items():
        if len(v) == len(M) and (ST[n], d) in obs: R['今冬', l].append((v, obs[ST[n], d], d))
    return R

def hit(R, f):              # 回数を揃えた当たり率：予報の多い順に、実際に10cm以上だった件数と同じだけ選ぶ
    k = sum(o >= 10 for _, o, _ in R)
    return sum(o >= 10 for _, o, _ in sorted(R, key=lambda r: -f(r[0]))[:k]) / k if k else float('nan')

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
