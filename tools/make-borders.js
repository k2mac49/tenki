// 県境と地方の境目を作る：node tools/make-borders.js ne_10m_admin_1_states_provinces.geojson > borders.js
// 入力は Natural Earth の Admin 1（パブリックドメイン）。
// 都道府県の輪郭をそのまま引くと海岸線と二重になるので、「2つの県が共有している辺」だけを取り出して線にする。
// どちらの県がどの地方かで、地方の境目（太い線）と県境（細い線）に分ける。
'use strict';
const fs = require('fs');
const src = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

// 地方の区分は一般的な8地方（北海道／東北／関東／中部／近畿／中国／四国／九州・沖縄）
const REG = c => (c === 1 ? 0 : c <= 7 ? 1 : c <= 14 ? 2 : c <= 23 ? 3 : c <= 30 ? 4 : c <= 35 ? 5 : c <= 39 ? 6 : 7);

const feats = src.features.filter(f => f.properties.adm0_a3 === 'JPN');
if (feats.length !== 47) throw new Error('都道府県が47ではない：' + feats.length);

// 辺を「端点の座標（丸めたもの）」で識別し、どの県が持っているかを数える
const q = v => Math.round(v * 1e6);
const pk = p => q(p[0]) + ',' + q(p[1]);
const edges = new Map(); // key → {a,b,prefs:Set}
for (const f of feats) {
  const code = +f.properties.iso_3166_2.slice(3);
  const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const poly of polys) for (const ring of poly) for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i], b = ring[i + 1], ka = pk(a), kb = pk(b);
    if (ka === kb) continue;
    const k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    let e = edges.get(k);
    if (!e) edges.set(k, (e = { a, b, ka, kb, prefs: new Set() }));
    e.prefs.add(code);
  }
}

// 共有された辺だけ残し、県境／地方境に振り分けてから折れ線につなぐ
function chain(list) {
  const adj = new Map();
  const add = (k, e) => (adj.get(k) || adj.set(k, []).get(k)).push(e);
  for (const e of list) { add(e.ka, e); add(e.kb, e); }
  const used = new Set(), lines = [];
  const walk = (startKey, e0) => {
    const pts = [];
    let k = startKey, e = e0;
    pts.push(k === e.ka ? e.a : e.b);
    while (e && !used.has(e)) {
      used.add(e);
      const nk = k === e.ka ? e.kb : e.ka;
      pts.push(nk === e.ka ? e.a : e.b);
      k = nk;
      const nx = adj.get(k).filter(x => !used.has(x));
      e = adj.get(k).length === 2 ? nx[0] : null; // 3本以上集まる点（県境の三重点）で線を切る
    }
    lines.push(pts);
  };
  // 端（つながりが1本以外の点）から先に歩くと、線が途中で切れない
  for (const [k, es] of adj) if (es.length !== 2) for (const e of es) if (!used.has(e)) walk(k, e);
  for (const e of list) if (!used.has(e)) walk(e.ka, e);
  return lines;
}
// Douglas–Peucker で間引く
function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [s, e] = st.pop(); const [x1, y1] = pts[s], [x2, y2] = pts[e];
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-12;
    let m = -1, md = 0;
    for (let i = s + 1; i < e; i++) { const d = Math.abs(dy * (pts[i][0] - x1) - dx * (pts[i][1] - y1)) / L; if (d > md) { md = d; m = i; } }
    if (md > tol) { keep[m] = 1; st.push([s, m], [m, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const shared = [...edges.values()].filter(e => e.prefs.size === 2);
const isReg = e => { const [p, r] = [...e.prefs]; return REG(p) !== REG(r); };
const out = {};
for (const [name, list] of [['reg', shared.filter(isReg)], ['pref', shared.filter(e => !isReg(e))]]) {
  out[name] = chain(list).map(l => dp(l, 0.003)).filter(l => l.length >= 2)
    .map(l => l.flatMap(p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]));
}
process.stdout.write('// 県境（pref）と地方の境目（reg）。tools/make-borders.js で Natural Earth 10m Admin 1 から生成。手で直さない\n'
  + 'var BORDERS=' + JSON.stringify(out) + ';\n');
process.stderr.write(`県境 ${out.pref.length}本・地方境 ${out.reg.length}本（共有された辺 ${shared.length}／全辺 ${edges.size}）\n`);
