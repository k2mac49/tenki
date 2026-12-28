// GitHub Actions から定期的に呼ばれ、Open-Meteo の予報を取って Pages で配る JSON を作る。
// ページを開いた端末が毎回 Open-Meteo に問い合わせるのをやめ、取得は Actions の1か所にまとめる
// （1分600回・1時間5,000回・1日1万回の回数制限の心配をなくすため）。
//
// 使い方：node tools/fetch-data.js 出力先 履歴の置き場
//   例）node tools/fetch-data.js _site/data data/history
// 出力：ski.json（降雪ボード・50か所）、map-<地域>.json（地図・7枚）、sst.json（海水温・全国の格子・1日1回）
// 履歴：履歴の置き場/YYYY-MM.csv に、1日1回（日本時間5時以降の最初の実行）50か所の予報の要約を足す
//
// 回数の配分（1回の実行）：スキー場 主要50か所 約150回（40日分は3回ぶんに数えられる）＋地図 1,750回。
// ローカル75か所（17日分＝2回ぶん、約150回）は地図と同じく約6時間ごと。
// 3時間ごとに全部取ると1日1万回を超えるので、地図は公開中のものが5.5時間より新しければ使い回す
// （＝地図は約6時間ごと、主要スキー場は3時間ごと。1日あわせて約8,800回、海水温を足して約9,450回）。
// 海水温は別の窓口（Marine API）で、全国の格子644点を1日1回（約20時間ごと）。ゆっくりしか変わらないため。
//
// 環境変数 OM_BASE で問い合わせ先を、PREV_BASE で公開中のファイルの置き場を差し替えられる（試験用）
const fs = require('fs');
const path = require('path');
const { RESORTS, REGIONS, gridOf, gkey, pack, GRID_HOURLY, SKI_DAILY, SKI_HOURLY, WX } = require('../common.js');

const OM = process.env.OM_BASE || 'https://api.open-meteo.com/v1/forecast';
const MARINE = process.env.MARINE_BASE || 'https://marine-api.open-meteo.com/v1/marine';
const SST_REUSE = 20 * 3600e3;
const PREV = process.env.PREV_BASE || 'https://k2mac49.github.io/tenki/data/';
const [, , OUT = '_site/data', HIST = 'data/history'] = process.argv;
const MAP_REUSE = 5.5 * 3600e3;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const log = (...a) => console.log(...a);

// 1分あたりの回数を自分で数え、500回（上限600回より手前）を超えないよう待つ（OM_PER_MIN は試験用）
const PER_MIN = +process.env.OM_PER_MIN || 500;
const sent = [];
async function budget(n) {
  for (;;) {
    const now = Date.now();
    while (sent.length && now - sent[0][0] >= 60e3) sent.shift();
    const used = sent.reduce((a, x) => a + x[1], 0);
    if (used + n <= PER_MIN || !sent.length) { sent.push([now, n]); return; }
    await sleep(sent[0][0] + 60e3 - now + 200);
  }
}

// 1回の問い合わせ。429（回数制限）なら65秒待って2回まで取り直す。
// Actions の実行機は他の利用者と IP を共有していることがあり、こちらに覚えがなくても制限にかかりうるため
async function om(params, weight, base = OM) {
  const url = base + '?' + new URLSearchParams(params);
  for (let t = 0; ; t++) {
    await budget(weight);
    let r;
    // 通信そのものの失敗（接続が切れた等）は、理由を記録して2回まで取り直す。
    // 「fetch failed」だけでは原因が分からず、海水温の初回（2026-12-15）が何で落ちたのか追えなかったため
    try { r = await fetch(url, { signal: AbortSignal.timeout(60000) }); }
    catch (e) {
      const why = [e.name, e.message, e.cause && (e.cause.code || e.cause.message)].filter(Boolean).join(' / ');
      if (t < 2) { log(`  通信の失敗（${why}）。${(t + 1) * 10}秒待って取り直す`); await sleep((t + 1) * 10000); continue; }
      throw new Error(why);
    }
    let j = null;
    try { j = await r.json(); } catch (e) { /* 本文がJSONでないときは下で扱う */ }
    if (r.ok && j) return Array.isArray(j) ? j : [j];
    // 成功の返事なのに本文が壊れている（途中で切れた等）。空のまま先へ進めず、取り直す（2026-12-28 に ski.json で起きたとみられる）
    if (r.ok) {
      if (t < 2) { log(`  返事の中身が読めない。${(t + 1) * 10}秒待って取り直す`); await sleep((t + 1) * 10000); continue; }
      throw new Error('返事の中身が読めない');
    }
    const why = (j && j.reason) || 'HTTP ' + r.status;
    if (r.status === 429 && t < 2) { log(`  回数制限（${why}）。65秒待って取り直す`); await sleep(65000); continue; }
    throw new Error(why);
  }
}

async function grid(G) {
  const { pts } = gridOf(G), locs = [];
  for (let k = 0; k < pts.length; k += 90) { // URLが長くなりすぎないよう90地点ずつ
    const c = pts.slice(k, k + 90);
    locs.push(...await om({
      latitude: c.map(p => p[0]).join(','), longitude: c.map(p => p[1]).join(','),
      hourly: GRID_HOURLY, timezone: 'Asia/Tokyo', forecast_days: '10', cell_selection: 'nearest', wind_speed_unit: 'ms',
    }, c.length));
  }
  return pack(locs, G);
}

// 海水温：全国の格子で、今日（日本時間）の平均。陸の点は null で返ってくる（ページは海だけ塗る）
async function sst() {
  const G = REGIONS.jp, { pts } = gridOf(G), v = [];
  for (let k = 0; k < pts.length; k += 90) {
    const c = pts.slice(k, k + 90);
    log(`  海水温 ${k + c.length}/${pts.length}点`);
    const res = await om({
      latitude: c.map(p => p[0]).join(','), longitude: c.map(p => p[1]).join(','),
      hourly: 'sea_surface_temperature', timezone: 'Asia/Tokyo', forecast_days: '1',
    }, c.length, MARINE);
    for (const l of res) {
      const a = ((l.hourly && l.hourly.sea_surface_temperature) || []).filter(x => x != null);
      v.push(a.length ? r1(a.reduce((s, x) => s + x, 0) / a.length) : null);
    }
  }
  const n = v.filter(x => x != null).length;
  if (!n) throw new Error('海水温がどの点にも無い');
  return { at: Date.now(), key: gkey(G), day: ymd(jstNow()), v, n };
}

// ---------- 日本時間の日付 ----------
const jstNow = () => new Date(Date.now() + 9 * 3600e3); // getUTC* で日本時間として読む
const ymd = d => d.toISOString().slice(0, 10);

// 積雪深を出すモデルを順に試す。自動選択（best_match）で日本付近に優先される気象庁モデルは
// 積雪深を出さないはずで、空になるかもしれないため。どれも空なら null のまま配り、ページは「出ない」と表示する
const SD_MODELS = ['ecmwf_ifs025', 'gfs_seamless', 'icon_seamless'];
const filled = locs => { let n = 0, all = 0; for (const l of locs) for (const v of l.hourly.snow_depth || []) { all++; if (v != null) n++; } return all ? n / all : 0; };

// last＝公開中の ski.json（前回うまくいったモデルを先に試し、全部だめだったなら24時間は試さない）
// 主要50か所（毎回・過去30日）とローカル（loc: 1。約6時間ごと・過去7日）に分けて取る。
// ローカルまで主要と同じ取り方にすると1日の回数が1万回を超えるため（過去30日は1地点3回ぶん、7日なら2回ぶん）
const MAJ = RESORTS.filter(s => !s.loc), LOC = RESORTS.filter(s => s.loc);
const LOC_REUSE = 5.5 * 3600e3;

// 1地点ぶんを配る形に軽くする：
//   日別に「850hPaの1日の最低」と「積雪の1日の最大（cm）」を足し、1時間ごとはグラフに使う過去7日以降を3時間ごとに間引く
//   （そのままだと1MBを超える）。elev＝Open-Meteo が使った標高（ローカルは地形データの値）
function compact(d, from) {
  const H = d.hourly, mn = {}, sd = {};
  H.time.forEach((t, k) => { const v = H.temperature_850hPa[k], day = t.slice(0, 10); if (v != null && (mn[day] == null || v < mn[day])) mn[day] = v; });
  // 積雪：別モデルで頼み直した場合は時刻の並びも別に持つ（sdtime）。値の無いモデルなら null のまま
  const st = H.sdtime || H.time;
  if (H.snow_depth) st.forEach((t, k) => { const v = H.snow_depth[k], day = t.slice(0, 10); if (v != null && (sd[day] == null || v > sd[day])) sd[day] = v; });
  const keep = H.time.map((t, k) => k).filter(k => H.time[k] >= from && +H.time[k].slice(11, 13) % 3 === 0);
  const daily = {};
  for (const k of Object.keys(d.daily)) daily[k] = k === 'time' ? d.daily.time : d.daily[k].map(r1);
  daily.t850min = d.daily.time.map(day => r1(mn[day]));
  daily.sdmax = d.daily.time.map(day => (sd[day] == null ? null : Math.round(sd[day] * 100)));
  return { elev: d.elevation == null ? null : Math.round(d.elevation), daily, hourly: { time: keep.map(k => H.time[k]), temperature_850hPa: keep.map(k => r1(H.temperature_850hPa[k])) } };
}

async function ski(last) {
  const base = {
    latitude: MAJ.map(s => s.lat).join(','), longitude: MAJ.map(s => s.lon).join(','), elevation: MAJ.map(s => s.el).join(','),
    timezone: 'Asia/Tokyo', past_days: '30', forecast_days: '10', wind_speed_unit: 'ms',
  };
  // 降雪ボードと同じ問い合わせ（直近30日合計のため past_days=30）
  const raw = await om({ ...base, daily: SKI_DAILY, hourly: SKI_HOURLY }, MAJ.length * 3);
  let sdModel = 'best_match';
  const f0 = filled(raw);
  log(`  積雪深（自動選択）：値のある割合 ${Math.round(f0 * 100)}%`);
  if (f0 < 0.5) {
    sdModel = null;
    // 頼み直しは過去3日＋10日（2週間以内なので1地点1回に数えられる。過去30日だと3回ぶん）
    const tried = last && last.sdTried && Date.now() - last.sdTried < 24 * 3600e3;
    const order = last && last.sdModel && SD_MODELS.includes(last.sdModel) ? [last.sdModel, ...SD_MODELS.filter(m => m !== last.sdModel)] : SD_MODELS;
    if (last && last.sdModel === null && tried) log('  積雪深：前回どのモデルも空だったので、24時間は頼み直さない');
    else for (const m of order) {
      try {
        const alt = await om({ ...base, past_days: '3', hourly: 'snow_depth', models: m }, MAJ.length);
        const f = filled(alt);
        log(`  積雪深（${m}）：値のある割合 ${Math.round(f * 100)}%`);
        if (f >= 0.5) { alt.forEach((a, i) => { raw[i].hourly.snow_depth = a.hourly.snow_depth; raw[i].hourly.sdtime = a.hourly.time; }); sdModel = m; break; }
      } catch (e) { log(`  積雪深（${m}）：取れなかった（${e.message}）`); }
    }
    if (!sdModel) raw.forEach(d => { delete d.hourly.snow_depth; });
  }
  const d7 = new Date(jstNow()); d7.setUTCDate(d7.getUTCDate() - 7);
  const from = ymd(d7);
  const byName = new Map(MAJ.map((s, i) => [s.n, compact(raw[i], from)]));

  // ローカル：公開中のものが新しければ使い回す。取れなかったら公開中のものを引き継ぐ（それも無ければ空＝ページは「データなし」）
  let locAt = null;
  const lastOf = n => { if (!last || !Array.isArray(last.names)) return null; const i = last.names.indexOf(n); return i >= 0 ? last.raw[i] : null; };
  // 位置を直したときは、時間内でも取り直す（名前だけで使い回すと、前の位置の予報が残る）
  const moved = s => { const p = last.spots && last.spots[last.names.indexOf(s.n)]; return !p || p[0] !== s.lat || p[1] !== s.lon; };
  const fresh = last && last.locAt && Date.now() - last.locAt < LOC_REUSE && LOC.every(s => lastOf(s.n) && !moved(s));
  if (fresh) { locAt = last.locAt; LOC.forEach(s => byName.set(s.n, lastOf(s.n))); log(`  ローカル${LOC.length}か所：公開中のもの（${Math.round((Date.now() - last.locAt) / 60e3)}分前）を使い回す`); }
  else {
    try {
      // 標高は渡さない（Open-Meteo がその地点の地形データの標高を使う）。積雪深は自動選択のまま
      const lr = [];
      for (let k = 0; k < LOC.length; k += 90) {
        const c = LOC.slice(k, k + 90);
        lr.push(...await om({ latitude: c.map(s => s.lat).join(','), longitude: c.map(s => s.lon).join(','),
          timezone: 'Asia/Tokyo', past_days: '7', forecast_days: '10', wind_speed_unit: 'ms', daily: SKI_DAILY, hourly: SKI_HOURLY }, c.length * 2));
      }
      LOC.forEach((s, i) => byName.set(s.n, compact(lr[i], from)));
      locAt = Date.now();
      log(`  ローカル${LOC.length}か所を取得`);
    } catch (e) {
      log(`  ローカルが取れなかった（${e.message}）。公開中のものを引き継ぐ`);
      locAt = last && last.locAt || null;
      LOC.forEach(s => byName.set(s.n, lastOf(s.n)));
    }
  }
  // names と spots はページ側で一覧（common.js）と同じか確かめるため
  // sdTried：どのモデルも空だった時刻（次回以降の頼み直しを控えるため）
  const sdTried = sdModel ? null : (last && last.sdModel === null && last.sdTried && Date.now() - last.sdTried < 24 * 3600e3 ? last.sdTried : Date.now());
  return { at: Date.now(), locAt, sdModel, sdTried, names: RESORTS.map(s => s.n), spots: RESORTS.map(s => [s.lat, s.lon, s.el ?? null]), raw: RESORTS.map(s => byName.get(s.n) || null) };
}

// 公開中のファイル。取れなかったときの引き継ぎと、地図の使い回しに使う
async function prev(name) {
  try { const r = await fetch(PREV + name, { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) { /* 初回など */ }
  return null;
}

// ---------- 履歴CSV ----------
const csvCell = v => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
// 積雪cm・天気 は後から足した列（2026-12-15）。それより前の行は空になる。天気はことば（晴れ・雪など）
const HEAD = ['取得日', '地点', '対象日', '何日先', '降雪cm', '降水mm', '最高気温', '最低気温', '850hPa最低', '最大突風m/s', '積雪cm', '天気'];

function history(sk) {
  const now = jstNow(), today = ymd(now);
  // 1日1回だけ記録する。日本時間5時より前の実行は見送る（朝の予報で揃えるため）
  if (now.getUTCHours() < 5) { log('履歴：5時前なので見送り'); return; }
  fs.mkdirSync(HIST, { recursive: true });
  const file = path.join(HIST, today.slice(0, 7) + '.csv');
  const exists = fs.existsSync(file);
  if (exists) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    if (lines.some(l => l.startsWith(today + ','))) { log('履歴：今日の分は記録済み'); return; }
    // 列を足したときは見出しの行だけ書き換える（BOMは残す）
    const h = '\uFEFF' + HEAD.join(',');
    if (lines[0] !== h) { lines[0] = h; fs.writeFileSync(file, lines.join('\n'), 'utf8'); log('履歴：見出しを新しい列に合わせた'); }
  }
  const rows = [];
  sk.raw.forEach((d, i) => {
    if (!d) return; // 取れなかったローカル
    const D = d.daily;
    D.time.forEach((day, k) => {
      const lead = Math.round((Date.parse(day) - Date.parse(today)) / 864e5);
      if (lead < -1) return; // 昨日（−1日：答え合わせ用のモデルの再計算値）から9日先まで
      rows.push([today, sk.names[i], day, lead, D.snowfall_sum[k], D.precipitation_sum[k], D.temperature_2m_max[k],
        D.temperature_2m_min[k], D.t850min[k], D.wind_gusts_10m_max[k], D.sdmax[k], D.weather_code ? WX(D.weather_code[k])[1] || null : null]);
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
  const write = (name, d) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(d));

  // スキー場（毎回取る）
  try {
    log('ski.json を取得'); const d = await ski(await prev('ski.json')); write('ski.json', d); log(`  積雪の出どころ：${d.sdModel || '出ない（どのモデルも空）'}`);
    try { history(d); } catch (e) { log('履歴の記録に失敗：' + e.message); }
  } catch (e) {
    failed++; log(`  失敗：${e.message}。公開中のファイルを引き継ぐ`);
    const p = await prev('ski.json'); if (p) write('ski.json', p); else log('  公開中のファイルも無いので書かない');
  }

  // 地図（公開中のものが新しく、形式も同じなら使い回す）
  for (const [k, G] of Object.entries(REGIONS)) {
    const name = `map-${k}.json`, p = await prev(name);
    if (p && p.key === gkey(G) && Date.now() - p.at < MAP_REUSE) {
      write(name, p); log(`${name}：公開中のもの（${Math.round((Date.now() - p.at) / 60e3)}分前）を使い回す`); continue;
    }
    try { log(`${name} を取得（${gridOf(G).pts.length}点）`); write(name, await grid(G)); }
    catch (e) {
      failed++; log(`  失敗：${e.message}。公開中のファイルを引き継ぐ`);
      if (p) write(name, p); else log('  公開中のファイルも無いので書かない');
    }
  }
  // 海水温（約20時間ごと）
  {
    const p = await prev('sst.json');
    if (p && p.key === gkey(REGIONS.jp) && Date.now() - p.at < SST_REUSE) { write('sst.json', p); log(`sst.json：公開中のもの（${Math.round((Date.now() - p.at) / 3600e3)}時間前）を使い回す`); }
    else {
      try { log('sst.json を取得'); const d = await sst(); write('sst.json', d); log(`  海水温：値のある点 ${d.n}/${d.v.length}`); }
      catch (e) { failed++; log(`  失敗：${e.message}。公開中のファイルを引き継ぐ`); if (p) write('sst.json', p); }
    }
  }
  log(failed ? `${failed} 件取れなかった` : 'すべて済み');
})().catch(e => { console.error(e); process.exit(1); });
