// 全国（Open-Meteo・1°）と広域（GFS・2°）が、全国の枠の縁でどのくらい食い違うかを Actions のログに出す。
// ページは縁から2°かけてなじませているが、差が大きいと等圧線が縁で混み合って見えるので、実データで確かめる用。
// 使い方：node tools/check-seam.js _site/data
const fs = require('fs'), path = require('path');
const { REGIONS, WIDE, gridOf } = require('../common.js');
const dir = process.argv[2];
const jp = JSON.parse(fs.readFileSync(path.join(dir, 'map-jp.json'))), wd = JSON.parse(fs.readFileSync(path.join(dir, 'wide.json')));
const J = REGIONS.jp, { pts } = gridOf(J), nx = Math.round((WIDE.e - WIDE.w) / WIDE.st) + 1;
const at = (a, lat, lon) => { const x = (lon - WIDE.w) / WIDE.st, y = (lat - WIDE.s) / WIDE.st, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, g = (ii, jj) => a[jj * nx + ii];
  return g(i, j) * (1 - u) * (1 - v) + g(i + 1, j) * u * (1 - v) + g(i, j + 1) * (1 - u) * v + g(i + 1, j + 1) * u * v; };
const edge = pts.map((p, k) => [p, k]).filter(([[la, lo]]) => la === J.s || la === J.n || lo === J.w || lo === J.e);
for (const [name, key] of [['海面気圧 hPa', 'P'], ['850hPa気温 ℃', 'T']]) {
  const d = [];
  wd.times.forEach((t, w) => { const k = jp.times.indexOf(t); if (k < 0) return;
    for (const [[la, lo], i] of edge) { const a = jp[key][k][i]; if (a != null) d.push(Math.abs(a - at(wd[key][w], la, lo))); } });
  d.sort((a, b) => a - b);
  const q = f => d.length ? d[Math.min(d.length - 1, Math.floor(d.length * f))].toFixed(1) : '–';
  console.log(`全国の枠の縁（${edge.length}点×${new Set(wd.times.filter(t => jp.times.includes(t))).size}時刻）${name}の差：中央 ${q(0.5)}・9割 ${q(0.9)}・最大 ${q(1)}`);
}
