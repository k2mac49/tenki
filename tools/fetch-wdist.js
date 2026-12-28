// 気象庁の雪の地図から、1日1回 data/wdist に貯める。
//   年-月.csv …… 「天気分布予報」の、明日1日の降雪量。今の予報と、どちらが当たるかを比べるため
//   actual-年-月.csv …… 「解析降雪量・解析積雪深」の、昨日1日の実況。観測点が無い山のスキー場でも答え合わせをするため
//     https://www.jma.go.jp/bosai/snow/ （5km四方の平均の推定値。実測ではなく、少なめに出ることがある。公開は直近24時間分だけなので毎日取る）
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

// 実況の色 → 段階（予報の地図より細かい）。段階ごとの下限cmは要素で違う（どちらも気象庁の凡例のとおり）
const COLOR2 = { '242,242,255': 1, '160,210,255': 2, '33,140,255': 3, '0,65,255': 4, '250,245,0': 5, '255,153,0': 6, '255,40,0': 7, '180,0,104': 8 };
const EDGE = { snowf24h: [0, 0, 10, 20, 30, 40, 50, 60, 70], snowf12h: [0, 0, 7, 15, 20, 25, 30, 40, 50], snowd: [0, 0, 0, 5, 20, 50, 100, 150, 200] };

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
function level([r, g, b, a], table = COLOR) {
  if (a === 0) return 0;
  const v = table[`${r},${g},${b}`]; if (!v) throw new Error(`凡例に無い色：${r},${g},${b}`);
  return v;
}

const P = RESORTS.map(r => ['スキー場', r.n, r.lat, r.lon]).concat(
  fs.readFileSync(path.join(__dirname, 'stations.csv'), 'utf8').trim().split('\n').slice(1).map(l => l.split(',')).map(v => ['観測点', v[0], +v[2], +v[3]]));
const n = 2 ** Z, at = P.map(([, , la, lo]) => { const x = (lo + 180) / 360 * n, y = (1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * n; return { k: `${x | 0}/${y | 0}`, x: (x % 1) * 256 | 0, y: (y % 1) * 256 | 0 }; });
// 地図の画像をまとめて取り、「P の i 番目の場所の色」を返す関数にする。urls＝{名前: 画像の場所（/z/x/y の手前まで）}
async function tiles(urls) {
  const jobs = Object.keys(urls).flatMap(v => [...new Set(at.map(a => a.k))].map(k => [v, k])), img = new Map(), all = jobs.length;
  await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) { img.set(j.join(), png(await get(`${urls[j[0]]}/${Z}/${j[1]}.png`))); await sleep(100); } }));
  return Object.assign((v, i) => img.get(v + ',' + at[i].k)(at[i].x, at[i].y), { all });
}
const now = Date.now(), today = day(now), hour = new Date(now + 9 * 3600e3).getUTCHours();
const read = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');

async function forecast() {
  const tomorrow = day(now + 864e5), file = path.join(DIR, today.slice(0, 7) + '.csv'), old = read(file);
  if (old.includes('\n' + today + ',')) { console.log('気象庁の予報：今日の分は記録済み'); return; }

  // validtime は「その時刻までの3時間」。明日の分は、明日3時〜24時の8枠
  const T = JSON.parse(await get(B + 'targetTimes.json')).filter(t => t.elements.includes('s3'));
  const base = T.map(t => t.basetime).sort().pop();
  if (!base || day(ut(base)) !== today) { console.log('気象庁の予報：今日の発表がまだ無い'); return; }
  const V = T.filter(t => t.basetime === base && day(ut(t.validtime) - 1) === tomorrow).map(t => t.validtime).sort();
  if (V.length !== 8) throw new Error(`明日の枠が8つ揃わない（${V.length}）`);
  const px = await tiles(Object.fromEntries(V.map(v => [v, `${B}${base}/none/${v}/surf/s3`])));

  const pub = `${today} ${p2(new Date(ut(base) + 9 * 3600e3).getUTCHours())}時`;
  const rows = P.map(([kind, name], i) => {
    const L = V.map(v => level(px(v, i)));
    return [today, pub, tomorrow, kind, name, 'd' + L.join(''), L.reduce((s, l) => s + LOW[l], 0), L.includes(3) ? '' : L.reduce((s, l) => s + HIGH[l], 0)].join(',');  // d＝Excel で数字に化けて先頭の0が消えないように
  });
  fs.writeFileSync(file, (old || '\uFEFF' + HEAD + '\n') + rows.join('\n') + '\n', 'utf8');
  console.log(`気象庁の予報：${pub}発表、${tomorrow} の ${rows.length} 地点（画像 ${px.all} 枚）`);
}

// 昨日1日の実況。24時の「24時間降雪量」は10cm刻みと粗いので、12時と24時の「12時間降雪量」も残す（足して範囲を狭める）
async function actual() {
  const yday = day(now - 864e5), file = path.join(DIR, `actual-${yday.slice(0, 7)}.csv`), old = read(file);
  if (old.includes('\n' + yday + ',')) { console.log('気象庁の実況：昨日の分は記録済み'); return; }
  const S = B.replace('wdist', 'snow'), T = JSON.parse(await get(S + 'targetTimes.json')).filter(t => t.basetime === t.validtime).map(t => t.validtime);
  const key = h => yday.replace(/-/g, '') + p2(h - 9) + '0000', noon = key(12), night = key(24);   // 日本時間の12時・24時（UTCでは同じ日の3時・15時）
  if (!T.includes(night)) { console.log('気象庁の実況：昨日の分がそろっていない（公開は直近24時間だけ）'); return; }
  const at_ = (t, e) => `${S}${t}/none/${t}/surf/${e}`, am = T.includes(noon);   // 実行が午後に遅れると、正午の分は消えている
  const px = await tiles({ f24: at_(night, 'snowf24h'), ...(am && { a12: at_(noon, 'snowf12h') }), p12: at_(night, 'snowf12h'), sd: at_(night, 'snowd') });
  const lo = (e, l) => EDGE[e][l], hi = (e, l) => (l === 0 ? 0 : EDGE[e][l + 1] ?? Infinity);
  const rows = P.map(([kind, name], i) => {
    const [d, a, b, s] = ['f24', 'a12', 'p12', 'sd'].map(k => (k === 'a12' && !am ? null : level(px(k, i), COLOR2)));
    // 1日の量の範囲＝「24時間の段階」と「12時間の段階2つの和」の、両方に合う範囲
    const L = Math.max(lo('snowf24h', d), (am ? lo('snowf12h', a) : 0) + lo('snowf12h', b)), H = am ? Math.min(hi('snowf24h', d), hi('snowf12h', a) + hi('snowf12h', b)) : hi('snowf24h', d);
    return [yday, kind, name, L, H < L || H === Infinity ? '' : H, `d${d}${am ? a : '-'}${b}`, lo('snowd', s), hi('snowd', s) === Infinity ? '' : hi('snowd', s)].join(',');
  });
  fs.writeFileSync(file, (old || '\uFEFF対象日,種別,名前,降雪の下限cm,降雪の上限cm(未満),段階(24時間・午前・午後),積雪の下限cm,積雪の上限cm(未満)\n') + rows.join('\n') + '\n', 'utf8');
  console.log(`気象庁の実況：${yday} の ${rows.length} 地点（画像 ${px.all} 枚）`);
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  if (hour < 5) { console.log('気象庁の雪の地図：5時前なので見送り'); return; }
  // 片方が取れなくても、もう片方は残す
  for (const [n, f] of [['予報', forecast], ['実況', actual]]) await f().catch(e => { console.log(`気象庁の${n}：取れず（${e.message}）`); process.exitCode = 1; });
})();
