# 広域の天気図（東アジア〜北西太平洋）のデータ wide.json を作る。
# 出どころは米国海洋大気庁（NOAA）の全球モデル GFS（1°格子・3時間ごと・パブリックドメイン）。
# AWS のオープンデータ（noaa-gfs-bdp-pds）から、要る項目（海面気圧・850hPa気温・地上2m気温・500hPa気温・850hPaと地上10mの風）だけを
# 索引（.idx）を見て範囲指定で取る。Open-Meteo を通さないので、1日1万回の枠を使わない。
#
# 使い方：python3 tools/fetch-wide.py 出力先フォルダ
#   公開中の wide.json（PREV_BASE）と同じ回の予報なら取り直さずに使い回す（GFS の更新は6時間ごと）。
# 要るもの：pip install eccodes numpy（GRIB2 を読むため）
import json, os, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import numpy as np
import eccodes

BASE = os.environ.get('GFS_BASE', 'https://noaa-gfs-bdp-pds.s3.amazonaws.com')
PREV = os.environ.get('PREV_BASE', 'https://k2mac49.github.io/tenki/data/')
# 範囲と格子は common.js の WIDE と同じにする（ページは key が合わないものを使わない）
W, E, S, N, ST = 96, 180, 10, 62, 2
KEY = f'{W},{E},{S},{N},{ST},gfs3'  # gfs3＝500hPa気温（T5）入り（gfs2＝地上気温）
STEPS = list(range(0, 243, 3))  # 0〜240時間、3時間ごと
JST = timezone(timedelta(hours=9))
# 取る項目（idx の「名前:高さ」）と、出力での名前
WANT = {'PRMSL:mean sea level': 'P', 'TMP:850 mb': 'T', 'TMP:2 m above ground': 'T2', 'TMP:500 mb': 'T5', 'UGRD:850 mb': 'U8', 'VGRD:850 mb': 'V8',
        'UGRD:10 m above ground': 'U10', 'VGRD:10 m above ground': 'V10'}


def log(*a):
    print(*a, flush=True)


def get(url, rng=None, tries=4):
    for t in range(tries):
        try:
            req = urllib.request.Request(url, headers={'Range': f'bytes={rng[0]}-{rng[1]}'} if rng else {})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            err = e
        except Exception as e:  # 通信の一時的な失敗は待って取り直す
            err = e
        time.sleep(5 * (t + 1))
    raise RuntimeError(f'{url} を取れない（{err}）')


def path(run, h):
    return f'{BASE}/gfs.{run:%Y%m%d}/{run:%H}/atmos/gfs.t{run:%H}z.pgrb2.1p00.f{h:03d}'


def latest():
    # 最後の時刻（240時間後）まで出そろった、いちばん新しい回を探す
    now = datetime.now(timezone.utc)
    t = now.replace(minute=0, second=0, microsecond=0, hour=now.hour // 6 * 6)
    for k in range(8):
        run = t - timedelta(hours=6 * k)
        if get(path(run, STEPS[-1]) + '.idx'):
            return run
    raise RuntimeError('出そろった GFS の回が見つからない')


def step(run, h):
    idx = get(path(run, h) + '.idx')
    if not idx:
        raise RuntimeError(f'f{h:03d} の索引が無い')
    lines = idx.decode().strip().split('\n')
    starts = [int(l.split(':')[1]) for l in lines]
    out = {}
    for i, l in enumerate(lines):
        f = l.split(':')
        name = WANT.get(f'{f[3]}:{f[4]}')
        if not name or name in out:
            continue
        end = starts[i + 1] - 1 if i + 1 < len(lines) else ''
        msg = get(path(run, h), (starts[i], end))
        g = eccodes.codes_new_from_message(msg)
        try:
            nx, ny = eccodes.codes_get(g, 'Ni'), eccodes.codes_get(g, 'Nj')
            la0, lo0 = eccodes.codes_get(g, 'latitudeOfFirstGridPointInDegrees'), eccodes.codes_get(g, 'longitudeOfFirstGridPointInDegrees')
            dla = eccodes.codes_get(g, 'jDirectionIncrementInDegrees')
            v = eccodes.codes_get_values(g).reshape(ny, nx)
        finally:
            eccodes.codes_release(g)
        # 北から南へ並んでいる（la0=90）。南から北・西から東の順（common.js の gridOf と同じ）に ST 度おきで抜く
        rows = [int(round((la0 - la) / dla)) for la in range(S, N + 1, ST)]
        cols = [int(round((lo - lo0) % 360)) for lo in range(W, E + 1, ST)]
        a = v[np.ix_(rows, cols)].ravel()
        if name == 'P':
            a = np.round(a / 100, 1)          # Pa → hPa
        elif name in ('T', 'T2', 'T5'):
            a = np.round(a - 273.15, 1)       # K → ℃
        else:
            a = np.round(a)                   # 風（m/s）は整数で足りる
        out[name] = [int(x) for x in a] if name not in ('P', 'T', 'T2', 'T5') else [float(x) for x in a]
    miss = [n for n in WANT.values() if n not in out]
    if miss:
        raise RuntimeError(f'f{h:03d} に {miss} が無い')
    return out


def main():
    dest = sys.argv[1]
    os.makedirs(dest, exist_ok=True)
    try:
        run = latest()
    except Exception as e:
        log(f'GFS の回を確かめられない（{e}）')
        run = None
    try:
        prev = json.loads(get(PREV + 'wide.json', tries=2) or b'null')
    except Exception:
        prev = None
    if run is None:
        if prev and prev.get('key') == KEY:
            log('  公開中の wide.json を引き継ぐ')
            json.dump(prev, open(os.path.join(dest, 'wide.json'), 'w'), separators=(',', ':'))
        return
    rid = f'{run:%Y%m%d%H}'
    if prev and prev.get('key') == KEY and prev.get('run') == rid:
        log(f'wide.json：公開中のもの（GFS {rid}Z）を使い回す')
        json.dump(prev, open(os.path.join(dest, 'wide.json'), 'w'), separators=(',', ':'))
        return
    log(f'wide.json を取得（GFS {rid}Z・{len(STEPS)}時刻）')
    try:
        with ThreadPoolExecutor(6) as ex:
            res = list(ex.map(lambda h: step(run, h), STEPS))
    except Exception as e:  # 取れなかったら公開中のものを引き継ぐ（30時間より古ければページが使わない）
        log(f'  失敗：{e}。公開中のファイルを引き継ぐ')
        if prev and prev.get('key') == KEY:
            json.dump(prev, open(os.path.join(dest, 'wide.json'), 'w'), separators=(',', ':'))
        return
    times = [(run + timedelta(hours=h)).astimezone(JST).strftime('%Y-%m-%dT%H:00') for h in STEPS]
    d = {'at': int(time.time() * 1000), 'key': KEY, 'run': rid, 'src': 'GFS', 'times': times}
    for n in WANT.values():
        d[n] = [r[n] for r in res]
    json.dump(d, open(os.path.join(dest, 'wide.json'), 'w'), separators=(',', ':'))
    log(f'  {len(times)}時刻・{len(d["P"][0])}点')


if __name__ == '__main__':
    main()
