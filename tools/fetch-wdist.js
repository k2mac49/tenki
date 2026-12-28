// 気象庁「天気分布予報」の、明日1日の降雪量を1日1回 data/wdist/年-月.csv に貯める。今の予報と、どちらが当たるかを比べるため。
//   例）node tools/fetch-wdist.js data/wdist
// もと：気象庁ホームページ 天気分布予報（5km四方・3時間ごと。毎日5時・11時・17時発表、明日24時まで） https://www.jma.go.jp/bosai/wdist/
// ・公開されているのは地図の画像なので、その場所の色から量の段階を読む。0＝1cm未満、1＝1〜2cm、2＝3〜5cm、3＝6cm以上（気象庁の凡例と同じ）
// ・知らない色や形になっていたら、間違った値を貯めないよう、何も書かずに止まる
// ・スキー場と、実測のある観測点（tools/stations.csv）の両方を残す。観測点どうしなら標高の差が混ざらない
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { RESORTS } = require('../common.js');
const DIR = process.argv[2] || 'data/wdist', B = 'https://www.jma.go.jp/bosai/jmatile/data/wdist/', Z = 8;
const HEAD = '取得日,発表,対象日,種別,名前,3時間ごとの段階,下限cm,上限cm';
const LOW = [0, 1, 3, 6], HIGH = [0, 2, 5, null];   // 6cm以上は上限なし
const COLOR = { '160,210,255': 1, '33,140,255': 2, '0,65,255': 3 };
const p2 = v => String(v).padStart(2, '0'), sleep = ms => new Promise(r => setTimeout(r, ms));
const ut = s => Date.UTC(+s.slice(0, 4), s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10)), day = t => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);

async function get(url) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (i >= 2) throw e; await sleep(3000 * (i + 1)); }
  }
}
// PNG を読む（外部ライブラリなし）。気象庁の画像は、色の表つき4ビットと、RGBA 8ビットの2種類
function png(b) {
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error('PNGではない');
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), bits = b[24], type = b[25];
  if (b[28] || !((type === 3 && bits <= 8) || (type === 6 && bits === 8))) throw new Error(`知らないPNGの形：${type}/${bits}`);
  let pal, tr = Buffer.alloc(0); const dat = [];
  for (let o = 8; o < b.length;) {
    const n = b.readUInt32BE(o), k = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + n);
    if (k === 'PLTE') pal = d; else if (k === 'tRNS') tr = d; else if (k === 'IDAT') dat.push(d);
    o += n + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(dat)), px = type === 6 ? 4 : 1, row = Math.ceil(w * bits * px / 8), out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= px ? out[y * row + x - px] : 0, u = y ? out[(y - 1) * row + x] : 0, c = x >= px && y ? out[(y - 1) * row + x - px] : 0;
      let p = 0; if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1;
      else if (f === 4) { const q = a + u - c, A = Math.abs(q - a), U = Math.abs(q - u), C = Math.abs(q - c); p = A <= U && A <= C ? a : U <= C ? u : c; }
      out[y * row + x] = (raw[y * (row + 1) + 1 + x] + p) & 255;
    }
  }
  return (x, y) => {
    if (type === 6) return [...out.subarray(y * row + x * 4, y * row + x * 4 + 4)];
    const i = (out[y * row + (x * bits >> 3)] >> (8 - bits - (x * bits & 7))) & ((1 << bits) - 1);
    return [pal[i * 3], pal[i * 3 + 1], pal[i * 3 + 2], i < tr.length ? tr[i] : 255];
  };
}
function level([r, g, b, a]) {
  if (a === 0) return 0;
  const v = COLOR[`${r},${g},${b}`]; if (!v) throw new Error(`凡例に無い色：${r},${g},${b}`);
  return v;
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const now = Date.now(), today = day(now), tomorrow = day(now + 864e5);
  if (new Date(now + 9 * 3600e3).getUTCHours() < 5) { console.log('気象庁の予報：5時前なので見送り'); return; }
  const file = path.join(DIR, today.slice(0, 7) + '.csv'), old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (old.includes('\n' + today + ',')) { console.log('気象庁の予報：今日の分は記録済み'); return; }

  // validtime は「その時刻までの3時間」。明日の分は、明日3時〜24時の8枠
  const T = JSON.parse(await get(B + 'targetTimes.json')).filter(t => t.elements.includes('s3'));
  const base = T.map(t => t.basetime).sort().pop();
  if (!base || day(ut(base)) !== today) { console.log('気象庁の予報：今日の発表がまだ無い'); return; }
  const V = T.filter(t => t.basetime === base && day(ut(t.validtime) - 1) === tomorrow).map(t => t.validtime).sort();
  if (V.length !== 8) throw new Error(`明日の枠が8つ揃わない（${V.length}）`);

  const P = RESORTS.map(r => ['スキー場', r.n, r.lat, r.lon]).concat(
    fs.readFileSync(path.join(__dirname, 'stations.csv'), 'utf8').trim().split('\n').slice(1).map(l => l.split(',')).map(v => ['観測点', v[0], +v[2], +v[3]]));
  const n = 2 ** Z, at = P.map(([, , la, lo]) => { const x = (lo + 180) / 360 * n, y = (1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * n; return { k: `${x | 0}/${y | 0}`, x: (x % 1) * 256 | 0, y: (y % 1) * 256 | 0 }; });
  const jobs = V.flatMap(v => [...new Set(at.map(a => a.k))].map(k => [v, k])), img = new Map();
  await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) { img.set(j.join(), png(await get(`${B}${base}/none/${j[0]}/surf/s3/${Z}/${j[1]}.png`))); await sleep(100); } }));

  const t = new Date(ut(base) + 9 * 3600e3), pub = `${today} ${p2(t.getUTCHours())}時`;
  const rows = P.map(([kind, name], i) => {
    const L = V.map(v => level(img.get(v + ',' + at[i].k)(at[i].x, at[i].y)));
    return [today, pub, tomorrow, kind, name, 'd' + L.join(''), L.reduce((s, l) => s + LOW[l], 0), L.includes(3) ? '' : L.reduce((s, l) => s + HIGH[l], 0)].join(',');  // d＝Excel で数字に化けて先頭の0が消えないように
  });
  fs.writeFileSync(file, (old || '\uFEFF' + HEAD + '\n') + rows.join('\n') + '\n', 'utf8');
  console.log(`気象庁の予報：${pub}発表、${tomorrow} の ${rows.length} 地点（画像 ${img.size} 枚）`);
})().catch(e => { console.log('気象庁の予報：取れず（' + e.message + '）'); process.exitCode = 1; });
