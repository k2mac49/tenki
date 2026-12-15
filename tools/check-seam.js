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
const side = (la, lo) => lo === J.w ? '西' : lo === J.e ? '東' : la === J.n ? '北' : '南';
for (const [name, key] of [['海面気圧 hPa', 'P'], ['850hPa気温 ℃', 'T']]) {
  const d = [], bySide = {}, byPt = {};
  wd.times.forEach((t, w) => { const k = jp.times.indexOf(t); if (k < 0) return;
    for (const [[la, lo], i] of edge) { const a = jp[key][k][i]; if (a == null) continue; const x = Math.abs(a - at(wd[key][w], la, lo));
      d.push(x); (bySide[side(la, lo)] ||= []).push(x); const p = `${la}N ${lo}E`; byPt[p] = Math.max(byPt[p] || 0, x); } });
  const st = a => { a = a.slice().sort((x, y) => x - y); const q = f => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(1) : '–'; return `中央 ${q(0.5)}・9割 ${q(0.9)}・最大 ${q(1)}`; };
  console.log(`全国の枠の縁（${edge.length}点）${name}の差：${st(d)}`);
  for (const s of ['北', '東', '南', '西']) if (bySide[s]) console.log(`  ${s}の辺：${st(bySide[s])}`);
  console.log('  差の大きい点：' + Object.entries(byPt).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p, x]) => `${p} ${x.toFixed(1)}`).join('、'));
}
