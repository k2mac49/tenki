// map.html から別の見た目のページ map-eva.html を作る（アニメの監視モニター風。黒地・橙の線・明朝の太字）。
// 中身（計算・データ・操作）は map.html と同じものを使い、見た目だけを差し替える。
// ページを手で2つ持つと片方だけ直し忘れるので、公開のたびにここで作り直す（リポジトリには入れない）。
// 使い方：node tools/make-eva.js 出力先フォルダ（map.html はリポジトリの一番上から読む）
const fs = require('fs'), path = require('path');
const dest = process.argv[2] || '.';
let s = fs.readFileSync(path.join(__dirname, '..', 'map.html'), 'utf8');

// 置き換えは「必ず1か所」を確かめる。map.html の書き方が変わって外れたら、黙って古い見た目のまま出さずに止める
function rep(a, b) {
  const n = s.split(a).length - 1;
  if (n !== 1) throw new Error(`make-eva：「${a.slice(0, 40)}」が ${n} か所（1か所のはず）`);
  s = s.replace(a, b);
}

rep('<html lang="ja">', '<html lang="ja" data-theme="eva">');
rep('<title>上空の寒気と気圧配置</title>', '<title>寒気監視 ― 上空の寒気と気圧配置</title>');
rep('<h1>上空の寒気と気圧配置</h1>',
  '<div class="ev-tag">COLD AIR ADVECTION MONITOR　／　SYS-07</div><h1><span class="ev-big">寒気</span><span class="ev-mid">監視</span></h1><div class="ev-en">ATMOSPHERIC PRESSURE PATTERN / UPPER-AIR TEMPERATURE</div>');
rep('<a class="btn" href="ski-board.html">降雪ボードへ</a>\n    <button id="reload">', '<a class="btn" href="map.html">通常表示</a><a class="btn" href="ski-board.html">降雪ボードへ</a>\n    <button id="reload">');

const css = `
<style>
/* ---- ここから map-eva.html だけ ---- */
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
button:hover,a.btn:hover{background:#2a1200!important}
.seg,.chips{border-radius:0;border-color:#ff6a00}
.seg button[aria-pressed=true],.chips button[aria-pressed=true]{background:#ff6a00!important;color:#000!important;box-shadow:0 0 12px rgb(255 106 0/.6)}
.segl,.sl{font-family:var(--mono);letter-spacing:.2em;color:var(--sub)}
.card{border-radius:0;border:1px solid #ff6a00;background:#000;box-shadow:0 0 0 3px #000,0 0 0 4px rgb(255 106 0/.35),0 0 24px rgb(255 106 0/.18)}
#wrap::before,#wrap::after{content:"";position:absolute;width:26px;height:26px;z-index:2;pointer-events:none;border:3px solid #ff6a00}
#wrap::before{left:6px;bottom:6px;border-right:0;border-top:0}
#wrap::after{right:6px;bottom:6px;border-left:0;border-top:0}
#zoom button{background:#000!important;color:#ff9b1a!important}
#find{border:2px solid #ff2a2a;color:#ffd0c0;padding:8px 12px 8px 92px;position:relative;font-family:var(--min);font-weight:800;
  background:repeating-linear-gradient(-45deg,rgb(255 42 42/.10) 0 8px,transparent 8px 16px)}
#find:empty{display:none}
#find::before{content:"警告";position:absolute;left:0;top:0;bottom:0;width:78px;display:flex;align-items:center;justify-content:center;
  background:#ff2a2a;color:#000;font-weight:900;font-size:22px;letter-spacing:.1em}
#find b{color:#fff}
#now{font-family:var(--mono);color:var(--grn);letter-spacing:.04em;text-shadow:0 0 8px rgb(77 255 106/.5)}
#now .tm{font-size:1.5em;color:#fff}
#now .v{color:#ff9b1a;font-family:var(--min);font-weight:900;text-shadow:none}
#now .bd{border-radius:0;border-color:var(--grn);color:var(--grn)}
#now .bd.es{color:#ff2a2a;border:1px solid #ff2a2a;animation:ev-blink 1s steps(2) infinite}
@keyframes ev-blink{50%{opacity:.25}}
#nows{font-family:var(--mono);color:var(--sub);letter-spacing:.03em}
#nows b{color:var(--grn)}
.strip{border-radius:0;border-color:#ff6a00;background:#000}
.strip i.sel{outline-color:#fff}
.bar{border-radius:0}
.legend,.num,#days,details,.sub{color:var(--sub)}
h2{font-family:var(--min);font-weight:900;color:#fff;border-left:6px solid #ff6a00;padding-left:8px;letter-spacing:.04em}
#card{border-radius:0;border-color:#ff6a00;background:#000;color:var(--ink)}
a{color:#ff9b1a}
.chk input{accent-color:#ff6a00}
.seg button{white-space:nowrap;letter-spacing:0;padding-left:11px;padding-right:11px}
@media(max-width:600px){.ev-tag{letter-spacing:.12em;font-size:10px}.ev-en{letter-spacing:.12em;font-size:10px}.seg button{padding-left:8px;padding-right:8px}
  #find{padding-left:64px}#find::before{width:52px;font-size:16px}}
</style>
</head>`;
rep('</style>\n</head>', '</style>' + css);

fs.writeFileSync(path.join(dest, 'map-eva.html'), s);
console.log(`map-eva.html を作った（${s.length} 文字）`);
