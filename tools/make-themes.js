// map.html と ski-board.html から、見た目だけを替えた別のページを作る。
//   -eva … アニメの監視モニター風（黒地・橙の線・明朝の太字）      map-eva.html / ski-board-eva.html
//   -rpg … 昔の家庭用RPGのメニュー窓風（青い窓・白い縁・影付きの白文字） map-rpg.html / ski-board-rpg.html
// 中身（計算・データ・操作）は元のページと同じものを使う。地図の絵の配色は map.html の TH（<html data-theme>）で切り替える。
// ページを手で何枚も持つと片方だけ直し忘れるので、公開のたびにここで作り直す（リポジトリには入れない）。
// 使い方：node tools/make-themes.js 出力先フォルダ（元のページはリポジトリの一番上から読む）
const fs = require('fs'), path = require('path');
const dest = process.argv[2] || '.';
const ROOT = path.join(__dirname, '..');

// ===== Eva 風 =====
// 2ページで共通の見た目
const COMMON = `
:root{color-scheme:dark;--bg:#000;--card:#050505;--ink:#ffb54a;--sub:#c9772a;--line:#6a3200;--snow:255 106 0;--acc:#ff2a2a;--grn:#4dff6a;
  --mono:"DIN Condensed","Bahnschrift","Arial Narrow","Roboto Condensed",ui-monospace,monospace;--min:"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif}
body{background:#000;font-family:var(--min);font-weight:600;
  /* 六角形の格子をうっすら敷く */
  background-image:radial-gradient(circle at 50% 0,rgb(255 106 0/.10),transparent 60%),
    repeating-linear-gradient(60deg,rgb(255 106 0/.05) 0 1px,transparent 1px 28px),
    repeating-linear-gradient(-60deg,rgb(255 106 0/.05) 0 1px,transparent 1px 28px),
    repeating-linear-gradient(0deg,rgb(255 106 0/.05) 0 1px,transparent 1px 24.25px)}
/* 走査線（画面全体。操作の邪魔をしないよう pointer-events:none） */
body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:50;
  background:repeating-linear-gradient(0deg,rgb(0 0 0/.22) 0 1px,transparent 1px 3px);mix-blend-mode:multiply}
#head{border-bottom:0;padding-bottom:14px;position:relative}
#head::after{content:"";position:absolute;left:0;right:0;bottom:0;height:8px;
  background:repeating-linear-gradient(-45deg,#ff6a00 0 10px,#000 10px 20px)}
.ev-tag{font:700 11px/1 var(--mono);letter-spacing:.35em;color:#000;background:#ff6a00;display:inline-block;padding:4px 8px;margin-top:6px}
h1{margin:6px 0 0;line-height:.9;color:#fff;font-family:var(--min);font-weight:900;letter-spacing:-.04em;transform:scaleX(.86);transform-origin:left}
.ev-big{font-size:clamp(52px,9vw,96px);text-shadow:0 0 18px rgb(255 106 0/.55)}
.ev-mid{font-size:clamp(28px,4.5vw,48px);margin-left:.15em;color:#ff6a00}
.ev-en{font:700 12px/1.3 var(--mono);letter-spacing:.28em;color:var(--sub);margin:4px 0 2px}
#stamp{font-family:var(--mono);letter-spacing:.08em;color:var(--grn)}
button,a.btn,select{border-radius:0!important;border-color:#ff6a00!important;background:#000!important;color:#ff9b1a!important;font-family:var(--min);font-weight:800;letter-spacing:.05em}
option{background:#000;color:#ff9b1a;font-family:var(--min)}optgroup{background:#000;color:#c9772a}option:checked{background:#ff6a00;color:#000} /* 開いた選択肢の一覧も黒地に */
button:hover,a.btn:hover{background:#2a1200!important}
.seg,.chips{border-radius:0;border-color:#ff6a00}
.seg button[aria-pressed=true],.chips button[aria-pressed=true]{background:#ff6a00!important;color:#000!important;box-shadow:0 0 12px rgb(255 106 0/.6)}
.segl,.sl{font-family:var(--mono);letter-spacing:.2em;color:var(--sub)}
.card{border-radius:0;border:1px solid #ff6a00;background:#000;box-shadow:0 0 0 3px #000,0 0 0 4px rgb(255 106 0/.35),0 0 24px rgb(255 106 0/.18)}
#find{border:2px solid #ff2a2a;color:#ffd0c0;padding:8px 12px 8px 92px;position:relative;font-family:var(--min);font-weight:800;
  background:repeating-linear-gradient(-45deg,rgb(255 42 42/.10) 0 8px,transparent 8px 16px)}
#find:empty{display:none}
#find::before{content:"警告";position:absolute;left:0;top:0;bottom:0;width:78px;display:flex;align-items:center;justify-content:center;
  background:#ff2a2a;color:#000;font-weight:900;font-size:22px;letter-spacing:.1em}
#find b{color:#fff}
.legend,.num,#days,details,.sub{color:var(--sub)}
h2{font-family:var(--min);font-weight:900;color:#fff;border-left:6px solid #ff6a00;padding-left:8px;letter-spacing:.04em}
a{color:#ff9b1a}
#nav{background:#000;border-top-color:#ff6a00}#nav>*{border-radius:0;color:#ff9b1a;background:#000}#nav>[aria-current]{color:#000}
.seg button{white-space:nowrap;letter-spacing:0;padding-left:11px;padding-right:11px}
@media(max-width:600px){.ev-tag{letter-spacing:.12em;font-size:10px}.seg button{padding-left:8px;padding-right:8px}
  .ev-en{display:none}.ev-big{font-size:44px} /* スマホでは飾りの英字の行を省き、地図を上へ */
  #find{padding-left:64px}#find::before{width:52px;font-size:16px}}`;

// 地図だけ
const MAP = `
#wrap::before,#wrap::after{content:"";position:absolute;width:26px;height:26px;z-index:2;pointer-events:none;border:3px solid #ff6a00}
#wrap::before{left:6px;bottom:6px;border-right:0;border-top:0}
#wrap::after{right:6px;bottom:6px;border-left:0;border-top:0}
#zoom button{background:#000!important;color:#ff9b1a!important}
#now{font-family:var(--mono);color:var(--grn);letter-spacing:.04em;text-shadow:0 0 8px rgb(77 255 106/.5)}
#now .tm{font-size:1.5em;color:#fff}
#now .v{color:#ff9b1a;font-family:var(--min);font-weight:900;text-shadow:none}
#now .bd{border-radius:0;border-color:var(--grn);color:var(--grn)}
#now .bd.es{color:#ff2a2a;border:1px solid #ff2a2a;animation:ev-blink 1s steps(2) infinite}
@keyframes ev-blink{50%{opacity:.25}}
#nows{font-family:var(--mono);color:var(--sub);letter-spacing:.03em}
#nows b{color:var(--grn)}
@media(min-width:601px){#nows{grid-template-columns:repeat(auto-fill,minmax(13em,1fr))}} /* 字の幅が広いので、風の行が枠からはみ出さない幅を取る */
.strip{border-radius:0;border-color:#ff6a00;background:#000}
.strip i.sel{outline-color:#fff}
.bar{border-radius:0}
#card{border-radius:0;border-color:#ff6a00;background:#000;color:var(--ink)}
.chk input{accent-color:#ff6a00}`;

// 降雪ボードだけ。表の塗りは 降雪＝橙（--snow）、雨＝水色、積雪＝緑 に替える（黒地で区別できるよう）
const BOARD = `
:root{--rainc:0 190 255;--sdc:77 255 106;--rain:#35c8ff}
#find::before{content:"予報"}
#grid th,#grid td{border-color:#4a2400}
#grid th:first-child,#grid td:first-child{background:#000}
#grid thead th{font-family:var(--mono);letter-spacing:.05em;color:var(--sub)}
#grid .today{outline-color:#fff}
#grid .s{font-family:var(--mono);font-size:calc(16px*var(--fs,1))}
#grid tbody tr.sel td:first-child{color:#fff;text-shadow:0 0 8px rgb(255 106 0/.8)}
#grid tr.fc td:first-child{box-shadow:inset 3px 0 0 #ff2a2a}
#chart{background:#000}
#chart polyline{stroke:var(--grn);filter:drop-shadow(0 0 3px rgb(77 255 106/.7))}
#detail th,#detail td{border-color:#4a2400}
#detail td{font-family:var(--mono)}
#plist .r{border-color:#4a2400}
#plist input{accent-color:#ff6a00}
.sw{border-radius:0}
.dow6{color:#35c8ff}
`;

// ===== RPG のメニュー窓風 =====
// 窓は「四隅から色を寄せた青のグラデーション＋白い縁＋内側の濃紺の線」。字は白に黒の影（2px）。
// 見出しの水色・数値の黄色はゲームのメニューの決まった色づかいに寄せる。外部のフォントは読まない（外部依存なし）
// 指カーソルの絵（ここで描いたもの。白い手袋が右を指す）
const HAND = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 18"><g fill="#fff" stroke="#6a6c7a" stroke-width="1.2"><rect x="1" y="4" width="13" height="12" rx="3.5"/><rect x="11" y="4.5" width="18" height="5" rx="2.5"/><rect x="6" y="1" width="8" height="4.5" rx="2.2"/><path d="M12 10h5a2 2 0 0 1 0 3h-5M12 13h4a2 2 0 0 1 0 3h-4"/></g><rect x="0" y="6" width="3" height="8" fill="#c8cad6"/></svg>')}")`;
const WIN = `background:radial-gradient(ellipse 95% 95% at 0% 0%,#0000b0 0%,transparent 74%),radial-gradient(ellipse 95% 95% at 100% 0%,#000080 0%,transparent 74%),
    radial-gradient(ellipse 95% 95% at 0% 100%,#000050 0%,transparent 74%),radial-gradient(ellipse 95% 95% at 100% 100%,#000020 0%,transparent 74%),linear-gradient(135deg,#0000b0,#000020)!important;
  border:2px solid #eceef2!important;border-radius:6px!important;
  box-shadow:inset 0 0 0 1px #989aa8,inset 0 0 0 2px #44466c,inset 0 0 0 3px #181a48,0 0 0 1px #7e808a,0 0 0 2px #101016,0 3px 10px rgb(0 0 0/.75)!important`;
const R_COMMON = `
:root{color-scheme:dark;--bg:#000;--card:#000040;--ink:#f0f0f4;--sub:#38c8e8;--line:#44466c;--snow:96 136 244;--acc:#e83838;--yel:#f0e442;--cy:#7cf4ff}
body{background:#000;color:#f0f0f4;text-shadow:2px 2px 0 #000}
.card,#find,#card{${WIN}}
#find{padding:10px 16px;color:#f0f0f4}
#find b{color:var(--yel)}
h1{color:#f0f0f4;letter-spacing:.04em}
.rp-sub{font-size:12px;letter-spacing:.3em;color:var(--sub);margin-top:2px}
h2{color:var(--sub);letter-spacing:.06em}
.sub,.segl,.sl,.legend,.num,#days,details{color:var(--sub)}
#stamp{color:#f0f0f4;font-variant-numeric:tabular-nums}
button,a.btn,select{${WIN};color:#f0f0f4!important;text-shadow:2px 2px 0 #000;position:relative}
.seg,.chips{border:0;gap:6px;overflow:visible}
.seg{display:inline-flex}
.seg button+button{border-left:2px solid #eceef2!important}
/* 選んでいるもの：黄色い字と明るい窓。指をのせたもの（キーボードで選んだもの）：ボタンの左の外に白い手袋の指カーソル。
   カーソルは枠の外に出すので、ボタンの中の字の位置は動かない（中に置くと字が右へずれ、記号のボタンでは ◀ と重なった） */
.seg button[aria-pressed=true],.chips button[aria-pressed=true]{color:var(--yel)!important;font-weight:700;
  background:linear-gradient(135deg,#2a3cd8,#000060)!important}
button,a.btn,select{overflow:visible}
button:hover::before,a.btn:hover::before,button:focus-visible::before,a.btn:focus-visible::before{content:"";position:absolute;left:-21px;top:50%;
  width:24px;height:15px;margin-top:-7px;z-index:6;pointer-events:none;background:${HAND} no-repeat center/contain;filter:drop-shadow(2px 2px 0 #000);
  animation:rp-poke .5s steps(2) infinite}
@keyframes rp-poke{50%{transform:translateX(-3px)}}
button:focus-visible,a.btn:focus-visible{outline:1px solid var(--cy);outline-offset:3px}
button:active,a.btn:active{transform:translateY(1px)}
.chk input{accent-color:#6088f4}
/* 開いた選択肢の一覧。select の白い字がそのまま一覧に移り、白地に白で読めなかった */
option{background:#000040;color:#f0f0f4;text-shadow:none}
optgroup{background:#000020;color:#38c8e8;font-weight:700}
option:checked{background:#2a3cd8;color:#f0e442}
a{color:var(--cy)}
#nav{background:#000020;border-top-color:#eceef2}#nav>*{border-color:#989aa8;color:#f0f0f4;background:#000040}#nav>[aria-current]{border-color:#eceef2;color:var(--yel);background:#2a3cd8}
button,a.btn{white-space:nowrap;justify-content:center;text-align:center}
.seg,.chips{gap:12px}
.seg{flex-wrap:wrap}
#snd[aria-pressed=false]{color:#72748c!important}
@media(max-width:600px){.seg button{padding:6px 10px!important}.seg{gap:6px}}`;
const R_MAP = `
#wrap{padding:6px!important}
#map{border-radius:3px}
#zoom{right:14px;top:14px}
#zoom button{width:44px}
#now{color:#f0f0f4}
#now .v{color:var(--yel)}
#now .bd{border-color:#eceef2;border-radius:4px;color:#f0f0f4}
#now .bd.es{color:var(--sub);border-color:var(--sub)}
#nows{color:var(--sub)}
#nows b{color:#f0f0f4}
.strip{border:2px solid #eceef2;border-radius:4px;background:#000030}
.strip i.sel{outline-color:var(--yel)}
#card table th{color:var(--sub)}
#slider,#ctl input{accent-color:#6088f4}`;
const R_BOARD = `
:root{--rainc:240 228 66;--sdc:92 236 176;--rain:#f0e442}
#grid th,#grid td{border-color:#44466c}
#grid th:first-child,#grid td:first-child{background:#000040}
#grid thead th{color:var(--sub)}
#grid .today{outline-color:var(--yel)}
#grid tbody tr.sel td:first-child{color:var(--yel)}
#grid tr.fc td:first-child{box-shadow:inset 3px 0 0 #e83838}
#chart polyline{stroke:#f0f0f4}
#detail th{color:var(--sub)}
#detail th,#detail td{border-color:#44466c}
#plist .r{border-color:#44466c}
.dow6{color:var(--cy)}`;

// 効果音（Web Audio で鳴らす。音のファイルは持たない。どれもここで作った音で、元の作品の音ではない）。
// カーソル＝指をのせたとき・キーボードで移ったとき、決定＝押したとき。
// ブラウザは一度どこかを押すまで音を出させないので、最初に押したときから鳴る。右上の「♪」で消せる（見た目ごとに端末に覚える）
// snd は音の決め方：blip(高さHz, 始まり秒, 長さ秒, 音量, 波形) を並べる。first は最初に音が出せるようになったとき1回だけ
const SFX = (key, snd) => `<script>
(()=>{
  const K='${key}';let on=localStorage.getItem(K)!=='0',ac=null,last=null,kb=false,booted=false;
  const wake=()=>{if(!ac){const A=window.AudioContext||window.webkitAudioContext;if(!A)return;ac=new A()}if(ac.state==='suspended')ac.resume()};
  // 波を短く切り、終わりだけ素早く絞る（プツッと鳴らないように）。f2 を付けると高さを滑らせる
  const blip=(f,t,d,v=.06,w='square',f2)=>{const o=ac.createOscillator(),g=ac.createGain(),s=ac.currentTime+t;o.type=w;o.frequency.setValueAtTime(f,s);
    if(f2)o.frequency.exponentialRampToValueAtTime(f2,s+d);
    g.gain.setValueAtTime(v,s);g.gain.setValueAtTime(v,s+d*.7);g.gain.linearRampToValueAtTime(0,s+d);o.connect(g).connect(ac.destination);o.start(s);o.stop(s+d+.01)};
  const ok=()=>on&&ac&&ac.state==='running';
  const cursor=()=>{if(ok()){${snd.cursor}}};
  const decide=()=>{if(!ok())return;if(!booted){booted=true;${snd.first || ''}}${snd.decide}};
  const pick=e=>e.target.closest&&e.target.closest('button,a.btn,select,summary,label');
  document.addEventListener('pointerdown',wake,true);document.addEventListener('keydown',e=>{kb=true;wake()},true);
  document.addEventListener('pointermove',()=>{kb=false},{passive:true});
  document.addEventListener('pointerover',e=>{if(e.pointerType!=='mouse')return;const b=pick(e);if(b&&b!==last)cursor();last=b},true);
  document.addEventListener('focusin',e=>{if(kb&&pick(e))cursor()},true);
  document.addEventListener('click',e=>{const b=pick(e);if(b&&b.id!=='snd')decide()},true);
  // 音の入り切り。再取得の前に置く
  const r=document.getElementById('reload');if(!r)return;
  const b=document.createElement('button');b.id='snd';b.title='効果音';
  const ui=()=>{b.textContent=on?'♪ 音あり':'♪ 音なし';b.setAttribute('aria-pressed',on)};ui();
  b.addEventListener('click',()=>{on=!on;localStorage.setItem(K,on?'1':'0');ui();wake();setTimeout(decide,30)});
  r.before(b);
})();
</script>
`;
// RPG：矩形波の短い「ピッ」と、2音上がる「ピロッ」
const RPG_JS = SFX('tenki_rpg_sound', { cursor: "blip(1760,0,.035,.045)", decide: "blip(1046,0,.045);blip(1568,.05,.07)" });
// Eva：計器の電子音。カーソル＝高く細い正弦波の「チッ」、決定＝同じ高さの2連「ピピッ」、
// 最初の1回だけ低い音から上がる起動音（端末に電源が入る感じ）
const EVA_JS = SFX('tenki_eva_sound', { cursor: "blip(2600,0,.022,.05,'sine')",
  decide: "blip(1480,0,.05,.07,'sine');blip(1480,.075,.05,.07,'sine')",
  first: "blip(110,0,.35,.05,'sawtooth',880);blip(880,.36,.12,.04,'sine')" });

// 置き換えは「必ず1か所」を確かめる。元のページの書き方が変わって外れたら、黙って古い見た目のまま出さずに止める。
// all=true は「1か所以上」をすべて置き換える（リンクなど）
function build(src, out, reps, css, js = '') {
  let s = fs.readFileSync(path.join(ROOT, src), 'utf8');
  for (const [a, b, all] of reps) {
    const n = s.split(a).length - 1;
    if (all ? n < 1 : n !== 1) throw new Error(`make-themes（${src}→${out}）：「${a.slice(0, 40)}」が ${n} か所`);
    s = s.split(a).join(b);
  }
  if (js) s = s.replace('</body>', js + '</body>');
  fs.writeFileSync(path.join(dest, out), s.replace('</style>\n</head>', `</style>\n<style>\n/* ---- ここから ${out} だけ ---- */${css}\n</style>\n</head>`));
  console.log(`${out} を作った`);
}
const head = (tag, big, mid, en) => `<div class="ev-tag">${tag}</div><h1><span class="ev-big">${big}</span><span class="ev-mid">${mid}</span></h1><div class="ev-en">${en}</div>`;

// 見た目ごとに：<html data-theme>・題・見出し・CSS。切り替えボタンは「自分の見た目」を「通常表示」に替え、ページ間のリンクは同じ見た目へ向ける
const THEMES = {
  eva: { label: 'Eva表示',
    map: { title: '寒気監視 ― 上空の寒気と気圧配置', h1: head('COLD AIR ADVECTION MONITOR　／　SYS-07', '寒気', '監視', 'ATMOSPHERIC PRESSURE PATTERN / UPPER-AIR TEMPERATURE'), css: COMMON + MAP, js: EVA_JS },
    board: { title: '降雪予報 ― スキー降雪・寒気ボード', h1: head('SNOWFALL FORECAST BOARD　／　SYS-08', '降雪', '予報', 'SKI RESORT SNOWFALL / 850hPa COLD AIR'), css: COMMON + BOARD, js: EVA_JS } },
  rpg: { label: 'RPG表示',
    map: { title: '上空の寒気と気圧配置', h1: '<h1>上空の寒気と気圧配置</h1><div class="rp-sub">WEATHER MAP</div>', css: R_COMMON + R_MAP, js: RPG_JS },
    board: { title: 'スキー降雪・寒気ボード', h1: '<h1>スキー降雪・寒気ボード</h1><div class="rp-sub">SNOW REPORT</div>', css: R_COMMON + R_BOARD, js: RPG_JS } },
};
// 見た目の切り替えボタン（元のページに並んでいるもの）。そのページでは「通常表示」を先頭にし、残りの見た目を続ける
const sw = (base, k) => Object.entries(THEMES).filter(([j]) => !k || j !== k).map(([j, t]) => `<a class="btn" href="${base}-${j}.html">${t.label}</a>`).join('');
for (const [k, t] of Object.entries(THEMES)) {
  build('map.html', `map-${k}.html`, [
    ['<html lang="ja">', `<html lang="ja" data-theme="${k}">`],
    ['<title>上空の寒気と気圧配置</title>', `<title>${t.map.title}</title>`],
    ['<h1>上空の寒気と気圧配置</h1>', t.map.h1],
    [sw('map'), '<a class="btn" href="map.html">通常表示</a>' + sw('map', k)],
    ['href="ski-board.html"', `href="ski-board-${k}.html"`, true],
  ], t.map.css, t.map.js);
  build('ski-board.html', `ski-board-${k}.html`, [
    ['<html lang="ja">', `<html lang="ja" data-theme="${k}">`],
    ['<title>スキー降雪・寒気ボード</title>', `<title>${t.board.title}</title>`],
    ['<h1>スキー降雪・寒気ボード</h1>', t.board.h1],
    [sw('ski-board'), '<a class="btn" href="ski-board.html">通常表示</a>' + sw('ski-board', k)],
    ['<a href="map.html"><i>🗾</i>地図</a>', `<a href="map-${k}.html"><i>🗾</i>地図</a>`],
  ], t.board.css, t.board.js);
}
