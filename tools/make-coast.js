// map.html に埋め込む海岸線データを作る。
// 入力：Natural Earth 50m land（パブリックドメイン）の GeoJSON
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson
//   東北の拡大用は 10m（ne_10m_land.geojson）を使う
// 使い方：node tools/make-coast.js 入力.geojson 西 東 南 北 間引き幅 最小面積 > coast.json
//   日本付近：node tools/make-coast.js ne_50m_land.geojson 126 150 28 48 0.02 0.003
//   東北　　：node tools/make-coast.js ne_10m_land.geojson 136 144.5 36 42.8 0.006 0.0004
// 地図の表示範囲より広めに切り抜くことで、切り口の直線が画面の外に出て描かれずに済む。
const fs = require('fs');
const [, , SRC, W = 126, E = 150, S = 28, N = 48, TOL0 = 0.02, MINA = 0.003] = process.argv;
const BOX = { w: +W, e: +E, s: +S, n: +N };
const TOL = +TOL0;   // 間引きの許容幅（度）。気象データの格子より十分細かければよい
const MIN_AREA = +MINA; // これより小さい島は落とす（格子より小さく、描いても意味がない）

// Sutherland–Hodgman で多角形を矩形に切り抜く
function clip(ring) {
  const edges = [
    [p => p[0] >= BOX.w, (a, b) => cut(a, b, 0, BOX.w)],
    [p => p[0] <= BOX.e, (a, b) => cut(a, b, 0, BOX.e)],
    [p => p[1] >= BOX.s, (a, b) => cut(a, b, 1, BOX.s)],
    [p => p[1] <= BOX.n, (a, b) => cut(a, b, 1, BOX.n)],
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
function cut(a, b, k, v) { const t = (v - a[k]) / (b[k] - a[k]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

// Douglas–Peucker（再帰を使わずスタックで）
function simplify(pts) {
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
    if (md > TOL) { keep[mi] = 1; st.push([i, mi], [mi, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}
function area(r) { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s / 2); }

const gj = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const rings = [];
for (const f of gj.features) {
  const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  for (const poly of polys) {
    // 外周だけ使う（この範囲の陸地に意味のある穴はない）
    let r = poly[0].slice(0, -1);
    if (!r.some(p => p[0] > BOX.w - 5 && p[0] < BOX.e + 5 && p[1] > BOX.s - 5 && p[1] < BOX.n + 5)) continue;
    r = clip(r);
    if (r.length < 3) continue;
    // 閉じた輪のまま間引くと始点と終点が重なって距離が測れないので、始点から最も遠い点で2つに割って間引く
    let k = 0, md = 0;
    r.forEach((p, i) => { const d = Math.hypot(p[0] - r[0][0], p[1] - r[0][1]); if (d > md) { md = d; k = i; } });
    r = [...simplify(r.slice(0, k + 1)).slice(0, -1), ...simplify([...r.slice(k), r[0]]).slice(0, -1)];
    if (r.length < 3 || area(r) < MIN_AREA) continue;
    const q = TOL < 0.01 ? 1000 : 100; // 細かく間引いたときは座標も1桁多く残す
    rings.push(r.flatMap(p => [Math.round(p[0] * q) / q, Math.round(p[1] * q) / q]));
  }
}
process.stdout.write(JSON.stringify(rings));
process.stderr.write(`rings=${rings.length} points=${rings.reduce((a, r) => a + r.length / 2, 0)}\n`);
