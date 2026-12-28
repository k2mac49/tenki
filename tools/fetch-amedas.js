// 気象庁アメダスの実測（日ごとの降雪量）を data/amedas/年-月.csv に貯める。予報の答え合わせ（verify.html）に使う。
//   例）node tools/fetch-amedas.js data/amedas
// もと：気象庁「最新の気象データ」の累積降雪量CSV（昨日までの累積。1日1ファイルに全国の観測点が入っている）
//   https://www.data.jma.go.jp/stats/data/mdrr/docs/csv_dl_readme.html
// ・日降雪量＝その日の累積−前日の累積。24時間降雪量CSVの「最大値」は日合計ではない（前日にまたがる）ので使わない。
// ・昨日の分は朝5時ごろに出る。記録済みなら何も取りに行かないので、1日に何度走らせても取り直しは1日1回で済む（出る前の回は1件見るだけ）。
// ・値は後日直されることがあるので、取りに行くときは直近7日も取り直して上書きする。
const fs = require('fs'), path = require('path');
const DIR = process.argv[2] || 'data/amedas';
const START = '2026-12-14';   // 予報の記録は12/15から。差を取るために前日の累積から持つ
const REDO = 7, BACK = 30;    // 取り直す日数／記録の抜けをさかのぼって埋める日数
const URL = d => `https://www.data.jma.go.jp/stats/data/mdrr/snc_rct/alltable/smsnd_sm${d.slice(5, 7)}${d.slice(8)}.csv`;
const HEAD = '日付,観測所番号,地点,降雪cm,累積cm,品質,起算日';
const COLS = ['観測所番号', '地点', '観測時刻(年)', '観測時刻(月)', '観測時刻(日)', '累積降雪量（cm）', '累積降雪量の品質情報', '起算年', '起算月', '起算日'];

const add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const p2 = v => String(v).padStart(2, '0');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(day) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(URL(day), { signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return new TextDecoder('shift_jis').decode(await r.arrayBuffer());
    } catch (e) { if (i >= 2) throw e; await sleep(5000 * (i + 1)); }
  }
}
function parse(text, day) {
  const L = text.split(/\r?\n/).filter(Boolean), H = L[0].split(','), c = COLS.map(h => H.indexOf(h));
  if (c.includes(-1)) throw new Error('気象庁CSVの列が変わっている：' + COLS[c.indexOf(-1)]);
  // ファイル名に年が無く、今年の分が出るまでは去年の同じ日のファイルが返る。中の日付が古ければ「まだ無い」とする
  const f = L[1].split(','), top = `${f[c[2]]}-${p2(f[c[3]])}-${p2(f[c[4]])}`;
  if (top < day) return null;
  return L.slice(1).map(l => {
    const v = l.split(','), g = i => v[c[i]];
    const d = `${g(2)}-${p2(g(3))}-${p2(g(4))}`;
    if (d !== day) throw new Error(`日付が違う：${day} のはずが ${d}`);
    return { id: g(0), name: g(1).replace(/（.*/, ''), cum: g(5), q: g(6), from: `${g(7)}-${p2(g(8))}-${p2(g(9))}` };
  });
}
// 品質情報 8＝正常、5＝準正常 だけを使う（4＝資料不足 など、それ以外は空にする）
// 累積が空で品質が正常なのは「この冬まだ雪が降っていない」。0cm と数える（日別の公式値と突き合わせて確認、2026-12-28）
const ok = r => r && (r.q === '8' || r.q === '5');
function daily(day, r, prev) {
  if (!ok(r)) return '';
  if (r.from === day) return +r.cum;                      // シーズンの数え始めの日
  if (!ok(prev) || prev.from !== r.from) return '';
  const v = r.cum - prev.cum;
  return v < 0 ? '' : v;                                  // 減るのは訂正の途中なので使わない
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const store = new Map();  // 日付 → Map(観測所番号 → 行)
  for (const f of fs.readdirSync(DIR).filter(f => /^\d{4}-\d\d\.csv$/.test(f)))
    for (const l of fs.readFileSync(path.join(DIR, f), 'utf8').split('\n').slice(1)) {
      if (!l) continue;
      const [d, id, name, , cum, q, from] = l.split(',');
      if (!store.has(d)) store.set(d, new Map());
      store.get(d).set(id, { id, name, cum, q, from });
    }
  const last = add(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), -1); // 昨日（日本時間）
  if (store.has(last)) { console.log(`実測：${last} は記録済み`); return; }

  let n = 0, bad = 0;
  for (let i = 0; i <= BACK; i++) {   // 新しい日から
    const d = add(last, -i);
    if (d < START || (store.has(d) && i >= REDO)) continue;
    try {
      const t = await get(d), rows = t && parse(t, d);
      if (!rows) {
        console.log(`実測：${d} はまだ出ていない`);
        if (i === 0) return;   // 昨日の分がまだ出ていない（朝5時より前など）。次の回に任せる
        continue;
      }
      store.set(d, new Map(rows.map(r => [r.id, r]))); n++;
    } catch (e) { bad++; console.log(`実測：${d} を取れず（${e.message}）`); }
    await sleep(500);
  }
  if (n) {
    const out = {};
    for (const d of [...store.keys()].sort())
      for (const r of store.get(d).values())
        (out[d.slice(0, 7)] ||= []).push([d, r.id, r.name, daily(d, r, store.get(add(d, -1))?.get(r.id)), r.cum, r.q, r.from].join(','));
    // BOM付き（Windows の Excel で地点名が文字化けしないように）
    for (const [m, rows] of Object.entries(out)) fs.writeFileSync(path.join(DIR, m + '.csv'), '\uFEFF' + HEAD + '\n' + rows.join('\n') + '\n', 'utf8');
  }
  console.log(`実測：${n}日分を記録`);
  if (bad) process.exitCode = 1;
})();
