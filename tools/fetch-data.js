// GitHub Actions から定期的に呼ばれ、Open-Meteo の予報を取って Pages で配る JSON を作る。
// ページを開いた端末が毎回 Open-Meteo に数百回ぶん問い合わせるのをやめ、
// 取得は Actions の1回だけにする（1分600回などの回数制限の心配をなくすため）。
//
// 使い方：node tools/fetch-data.js 出力先 履歴の置き場
//   例）node tools/fetch-data.js _site/data data/history
// 出力：map-jp.json / map-th.json（地図）、ski.json（降雪ボード）
// 履歴：履歴の置き場/YYYY-MM.csv に、1日1回（日本時間5時以降の最初の実行）9か所の予報の要約を足す
//
// 環境変数 OM_BASE で問い合わせ先を差し替えられる（試験用。普段は不要）
// 取れなかったデータは、いま公開中のファイル（PREV_BASE）を引き継ぐ。それも無ければ書かない
// （ページ側は、ファイルが無いか古ければ自分で Open-Meteo に取りに行く）
const fs = require('fs');
const path = require('path');

const OM = process.env.OM_BASE || 'https://api.open-meteo.com/v1/forecast';
const PREV = process.env.PREV_BASE || 'https://k2mac49.github.io/tenki/data/';
const [, , OUT = '_site/data', HIST = 'data/history'] = process.argv;

// ここの値は map.html の REGS と ski-board.html の SPOTS に合わせる。
// ずれた場合、ページは key／座標の食い違いを見て、このファイルを使わず自分で取りに行く（壊れはしない）
const REGS = {
  jp: { w: 129, e: 147, s: 31, n: 46, st: 1 },
  th: { w: 137, e: 143.4, s: 37, n: 41.8, st: 0.4 },
};
const SPOTS = [
  { n: '夏油高原', lat: 39.218, lon: 140.865, el: 900 },
  { n: '雫石', lat: 39.699, lon: 140.935, el: 800 },
  { n: '網張温泉', lat: 39.797, lon: 140.948, el: 1000 },
  { n: '八幡平', lat: 39.930, lon: 140.900, el: 800 },
  { n: '安比高原', lat: 39.990, lon: 140.970, el: 900 },
  { n: '蔵王温泉', lat: 38.168, lon: 140.410, el: 1100 },
  { n: '八甲田', lat: 40.660, lon: 140.850, el: 1000 },
  { n: '鳥海山', lat: 39.085, lon: 140.080, el: 1400 },
  { n: '月山', lat: 38.540, lon: 140.010, el: 1400 },
];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rd = v => Math.round(v * 1000) / 1000;
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const log = (...a) => console.log(...a);

// 1回の問い合わせ。429（回数制限）なら65秒待って2回まで取り直す。
// Actions の実行機は他の利用者と IP を共有していることがあり、こちらに覚えがなくても制限にかかりうるため
async function om(params) {
  const url = OM + '?' + new URLSearchParams(params);
  for (let t = 0; ; t++) {
    const r = await fetch(url);
    let j = null;
    try { j = await r.json(); } catch (e) { /* 本文がJSONでないときは下で扱う */ }
    if (r.ok) return Array.isArray(j) ? j : [j];
    const why = (j && j.reason) || 'HTTP ' + r.status;
    if (r.status === 429 && t < 2) { log(`  回数制限（${why}）。65秒待って取り直す`); await sleep(65000); continue; }
    throw new Error(why);
  }
}

async function grid(key) {
  const G = REGS[key];
  const nx = Math.round((G.e - G.w) / G.st) + 1, ny = Math.round((G.n - G.s) / G.st) + 1;
  const pts = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push([rd(G.s + j * G.st), rd(G.w + i * G.st)]);
  const locs = [];
  // URLが長くなりすぎないよう90地点ずつ。続けて送らず1秒あけ、1分あたりの集中を和らげる
  for (let k = 0; k < pts.length; k += 90) {
    const c = pts.slice(k, k + 90);
    locs.push(...await om({
      latitude: c.map(p => p[0]).join(','), longitude: c.map(p => p[1]).join(','),
      hourly: 'pressure_msl,temperature_850hPa,precipitation,snowfall', timezone: 'Asia/Tokyo', forecast_days: '10', cell_selection: 'nearest',
    }));
    await sleep(1000);
  }
  const time = locs[0].hourly.time, idx = [];
  time.forEach((t, i) => { if (+t.slice(11, 13) % 3 === 0) idx.push(i); });
  // 降水は「その時刻までの1時間」の量なので、3時間ぶん（i-2〜i）を足して3時間量にする。
  // 雨＝降水−雪の水換算（雪1cm≒水0.7mm。Open-Meteo の換算に合わせる）
  const sum3 = (a, i) => { let v = 0, n = 0; for (let k = Math.max(0, i - 2); k <= i; k++) if (a[k] != null) { v += a[k]; n++; } return n ? v : null; };
  const RS = l => idx.map(i => { const pr = sum3(l.hourly.precipitation, i), sn = sum3(l.hourly.snowfall, i);
    return pr == null ? [null, null] : [r1(Math.max(0, pr - (sn || 0) / 0.7)), r1(sn || 0)]; });
  const rs = locs.map(RS);
  // key はページ側の gkey() と同じ形（末尾の p1＝降水入りの形式）。ページはこれが一致するときだけ使う
  return {
    at: Date.now(), key: `${G.w},${G.e},${G.s},${G.n},${G.st},p1`, times: idx.map(i => time[i]),
    P: idx.map(i => locs.map(l => r1(l.hourly.pressure_msl[i]))),
    T: idx.map(i => locs.map(l => r1(l.hourly.temperature_850hPa[i]))),
    R: idx.map((_, k) => rs.map(x => x[k][0])),
    S: idx.map((_, k) => rs.map(x => x[k][1])),
  };
}

async function ski() {
  // 降雪ボードの url() と同じ問い合わせ。応答はそのまま渡し、加工はページ側に任せる
  const raw = await om({
    latitude: SPOTS.map(s => s.lat).join(','), longitude: SPOTS.map(s => s.lon).join(','), elevation: SPOTS.map(s => s.el).join(','),
    daily: 'snowfall_sum,precipitation_sum,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max',
    hourly: 'temperature_850hPa', timezone: 'Asia/Tokyo', past_days: '30', forecast_days: '10', wind_speed_unit: 'ms',
  });
  return { at: Date.now(), spots: SPOTS.map(s => [s.lat, s.lon, s.el]), raw };
}

// 取れなかったら公開中のファイルを引き継ぐ。古すぎるかどうかはページ側が判断する
async function prev(name) {
  try { const r = await fetch(PREV + name); if (r.ok) return await r.json(); } catch (e) { /* 初回など */ }
  return null;
}

// ---------- 履歴CSV ----------
const jstNow = () => new Date(Date.now() + 9 * 3600e3); // getUTC* で日本時間として読む
const ymd = d => d.toISOString().slice(0, 10);
const csvCell = v => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const HEAD = ['取得日', '地点', '対象日', '何日先', '降雪cm', '降水mm', '最高気温', '最低気温', '850hPa最低', '最大突風m/s'];

function history(sk) {
  const now = jstNow(), today = ymd(now);
  // 1日1回だけ記録する。日本時間5時より前の実行は前日扱いにせず見送る（朝の予報で揃えるため）
  if (now.getUTCHours() < 5) { log('履歴：5時前なので見送り'); return; }
  fs.mkdirSync(HIST, { recursive: true });
  const file = path.join(HIST, today.slice(0, 7) + '.csv');
  const exists = fs.existsSync(file);
  if (exists && fs.readFileSync(file, 'utf8').split('\n').some(l => l.startsWith(today + ','))) { log('履歴：今日の分は記録済み'); return; }
  const rows = [];
  sk.raw.forEach((d, i) => {
    const D = d.daily, H = d.hourly, t850 = {};
    H.time.forEach((t, k) => { const v = H.temperature_850hPa[k]; const day = t.slice(0, 10); if (v != null && (t850[day] == null || v < t850[day])) t850[day] = v; });
    D.time.forEach((day, k) => {
      const lead = Math.round((Date.parse(day) - Date.parse(today)) / 864e5);
      // 昨日（−1日：答え合わせ用のモデルの再計算値）から9日先まで
      if (lead < -1) return;
      rows.push([today, SPOTS[i].n, day, lead, r1(D.snowfall_sum[k]), r1(D.precipitation_sum[k]), r1(D.temperature_2m_max[k]),
        r1(D.temperature_2m_min[k]), r1(t850[day]), r1(D.wind_gusts_10m_max[k])]);
    });
  });
  // 新しいファイルは BOM 付きで始める。Windows の Excel で開いたとき地点名が文字化けしないように
  let s = exists ? '' : '﻿' + HEAD.join(',') + '\n';
  s += rows.map(r => r.map(csvCell).join(',')).join('\n') + '\n';
  fs.appendFileSync(file, s, 'utf8');
  log(`履歴：${file} に ${rows.length} 行`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let failed = 0;
  const jobs = [['map-jp.json', () => grid('jp')], ['map-th.json', () => grid('th')], ['ski.json', ski]];
  for (const [name, fn] of jobs) {
    let d = null;
    try { log(`${name} を取得`); d = await fn(); }
    catch (e) {
      failed++; log(`  失敗：${e.message}。公開中のファイルを引き継ぐ`);
      d = await prev(name);
      if (!d) { log('  公開中のファイルも無いので書かない'); continue; }
    }
    fs.writeFileSync(path.join(OUT, name), JSON.stringify(d));
    if (name === 'ski.json' && Date.now() - d.at < 3600e3) {
      try { history(d); } catch (e) { log('履歴の記録に失敗：' + e.message); }
    }
  }
  log(failed ? `${failed} 件取れなかった` : 'すべて取得');
})().catch(e => { console.error(e); process.exit(1); });
