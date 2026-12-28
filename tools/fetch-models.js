// 天気モデル別の予報を1日1回、data/models/年-月.csv に貯める。どのモデルが当たるかの答え合わせに使う（予報の表示には使わない）。
//   例）node tools/fetch-models.js data/models
// ・きっかけ：昨冬121日の比較で、3日前はアメリカ（GFS）が一番当たった。今冬も同じかを確かめる（2026-12-28）。
// ・Open-Meteo の回数は「項目数×モデル数÷10（1未満は1）」×地点数。2項目×4モデル＝8 なので12地点で12回。
//   モデルか項目を足して10を超えると増えるので注意。
// ・降雪量は「降水量×0.7（気温1℃未満の時間だけ）」で4モデルとも計算する。モデルの降雪量の項目は、
//   ヨーロッパが空、ドイツが0のままのことがあり、比べられないため。
const fs = require('fs'), path = require('path');
const { RESORTS } = require('../common.js');
const DIR = process.argv[2] || 'data/models';
const OM = process.env.OM_BASE || 'https://api.open-meteo.com/v1/forecast';
const MODELS = [['jma_seamless', '日本'], ['ecmwf_ifs', 'ヨーロッパ'], ['gfs_seamless', 'アメリカ'], ['icon_seamless', 'ドイツ']];
// アメダスの実測と比べられる場所（verify.html の STATIONS と同じ12か所）
const NAMES = ['ルスツ', '富良野', '八甲田', 'アルツ磐梯', '石打丸山', '野沢温泉', '白馬八方尾根', '白馬五竜', '栂池高原', '菅平高原', 'ハチ高原', '大山'];
const LAST = 7;  // 何日先まで残すか
const HEAD = '取得日,地点,対象日,何日先,モデル,降雪cm(計算),降水mm';
const r1 = v => Math.round(v * 10) / 10;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url) {
  for (let t = 0; ; t++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) }), j = await r.json();
      if (r.ok) return Array.isArray(j) ? j : [j];
      throw new Error(j.reason || 'HTTP ' + r.status);
    } catch (e) { if (t >= 1) throw e; console.log(`モデル別：${e.message}。65秒待って取り直す`); await sleep(65000); }
  }
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const now = new Date(Date.now() + 9 * 3600e3), today = now.toISOString().slice(0, 10);
  // 予報の記録（data/history）と同じく、朝5時以降の最初の回で1日1回だけ
  if (now.getUTCHours() < 5) { console.log('モデル別：5時前なので見送り'); return; }
  const file = path.join(DIR, today.slice(0, 7) + '.csv');
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (old.includes('\n' + today + ',')) { console.log('モデル別：今日の分は記録済み'); return; }

  const P = NAMES.map(n => { const r = RESORTS.find(r => r.n === n); if (!r) throw new Error('common.js に無い：' + n); return r; });
  const d = await get(OM + '?' + new URLSearchParams({
    latitude: P.map(r => r.lat).join(','), longitude: P.map(r => r.lon).join(','), elevation: P.map(r => r.el).join(','),
    timezone: 'Asia/Tokyo', forecast_days: String(LAST + 1), hourly: 'precipitation,temperature_2m', models: MODELS.map(m => m[0]).join(','),
  }));
  if (d.length !== P.length) throw new Error(`地点数が違う：${d.length}`);
  const rows = [], got = {};
  P.forEach((r, i) => {
    const H = d[i].hourly;
    for (let k = 1; k <= LAST; k++) {
      const day = new Date(Date.parse(today) + k * 864e5).toISOString().slice(0, 10);
      const ix = H.time.map((t, j) => (t.startsWith(day) ? j : -1)).filter(j => j >= 0);
      for (const [m, name] of MODELS) {
        const pr = H['precipitation_' + m], te = H['temperature_2m_' + m];
        // 1時間でも欠けた日は残さない（少ない合計を予報と取り違えないように）
        if (!pr || !te || ix.length !== 24 || ix.some(j => pr[j] == null || te[j] == null)) continue;
        rows.push([today, r.n, day, k, name, r1(ix.reduce((a, j) => a + (te[j] < 1 ? pr[j] * 0.7 : 0), 0)), r1(ix.reduce((a, j) => a + pr[j], 0))].join(','));
        got[name] = (got[name] || 0) + 1;
      }
    }
  });
  if (!rows.length) throw new Error('値が1つも無い');
  fs.writeFileSync(file, (old || '\uFEFF' + HEAD + '\n') + rows.join('\n') + '\n', 'utf8');
  console.log(`モデル別：${rows.length}行（${MODELS.map(m => `${m[1]}${got[m[1]] || 0}`).join('・')}）`);
})().catch(e => { console.log('モデル別：取れず（' + e.message + '）'); process.exitCode = 1; });
