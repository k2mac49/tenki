// 地図に埋め込む海岸線 coast.js を作る（全地域ぶん）。
// 入力：Natural Earth 10m land（パブリックドメイン）の GeoJSON
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_land.geojson
//   （50m は与那国・久米島・大東諸島などの小島が入っていないので使わない）
// 使い方：node tools/make-coast.js ne_10m_land.geojson > coast.js
// 範囲は common.js の REGIONS から取る。地図の表示範囲より広めに切り抜くことで、
// 切り口の直線が画面の外に出て描かれずに済む。
const fs = require('fs');
const { REGIONS, WIDE } = require('../common.js');

// Sutherland–Hodgman で多角形を矩形に切り抜く
function clip(ring, B) {
  const cut = (a, b, k, v) => { const t = (v - a[k]) / (b[k] - a[k]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  const edges = [
    [p => p[0] >= B.w, (a, b) => cut(a, b, 0, B.w)],
    [p => p[0] <= B.e, (a, b) => cut(a, b, 0, B.e)],
    [p => p[1] >= B.s, (a, b) => cut(a, b, 1, B.s)],
    [p => p[1] <= B.n, (a, b) => cut(a, b, 1, B.n)],
  ];
  let out = ring;
  for (const [inside, x] of edges) {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[(i + src.length - 1) % src.length], b = src[i];
      if (inside(b)) { if (!inside(a)) out.push(x(a, b)); out.push(b); }
      else if (inside(a)) out.push(x(a, b));
    }
    if (!out.length) break;
  }
  return out;
}

// Douglas–Peucker（再帰を使わずスタックで）
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [i, j] = st.pop(); let md = 0, mi = -1;
    const [ax, ay] = pts[i], [bx, by] = pts[j], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-12;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs(dy * (pts[k][0] - ax) - dx * (pts[k][1] - ay)) / L;
      if (d > md) { md = d; mi = k; }
    }
    if (md > tol) { keep[mi] = 1; st.push([i, mi], [mi, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}
function area(r) { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s / 2); }

// tol＝間引きの許容幅（度）、minA＝これより小さい島は落とす（度²）
function coast(gj, B, tol, minA) {
  const rings = [];
  for (const f of gj.features) {
    const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) {
      let r = poly[0].slice(0, -1); // 外周だけ使う（この範囲の陸地に意味のある穴はない）
      if (!r.some(p => p[0] > B.w - 5 && p[0] < B.e + 5 && p[1] > B.s - 5 && p[1] < B.n + 5)) continue;
      r = clip(r, B);
      if (r.length < 3) continue;
      // 閉じた輪のまま間引くと始点と終点が重なって距離が測れないので、始点から最も遠い点で2つに割って間引く
      let k = 0, md = 0;
      r.forEach((p, i) => { const d = Math.hypot(p[0] - r[0][0], p[1] - r[0][1]); if (d > md) { md = d; k = i; } });
      r = [...simplify(r.slice(0, k + 1), tol).slice(0, -1), ...simplify([...r.slice(k), r[0]], tol).slice(0, -1)];
      if (r.length < 3 || area(r) < minA) continue;
      const q = tol < 0.01 ? 1000 : 100; // 細かく間引いたときは座標も1桁多く残す
      rings.push(r.flatMap(p => [Math.round(p[0] * q) / q, Math.round(p[1] * q) / q]));
    }
  }
  return rings;
}

if (require.main === module) {
  const g10 = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const out = {};
  for (const [k, G] of [...Object.entries(REGIONS), ['as', WIDE]]) {
    const m = k === 'jp' ? 2 : 1, B = { w: G.w - m, e: G.e + m, s: G.s - m, n: G.n + m };
    // 全国は粗く間引き、与那国・波照間・大東諸島が残る大きさまで拾う。
    // 拡大は細かく間引く。沖縄は小さな島が主役なので、さらに小さい島まで残す
    // 広域（as）は大陸まで入るので、さらに粗く間引き、小さな島は落とす
    out[k] = k === 'as' ? coast(g10, B, 0.06, 0.02) : k === 'jp' ? coast(g10, B, 0.02, 0.0003) : coast(g10, B, 0.006, k === 'ok' ? 0.00005 : 0.0004);
    process.stderr.write(`${k}: rings=${out[k].length} points=${out[k].reduce((a, r) => a + r.length / 2, 0)}\n`);
  }
  process.stdout.write('// tools/make-coast.js の出力（手で直さない）。Natural Earth（パブリックドメイン）を切り抜き・間引いたもの\n');
  process.stdout.write(`var COASTS=${JSON.stringify(out)};\nif(typeof module!=='undefined'&&module.exports)module.exports=COASTS;\n`);
}
module.exports = { coast };
