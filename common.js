// スキー場と地図の範囲の定義。ここが唯一の置き場所。
//   map.html・ski-board.html … <script src="common.js"> で読む（file:// で開いても動くように fetch は使わない）
//   tools/fetch-data.js     … require で読む
// 座標・標高はゲレンデ中腹付近の概略値（地図からの読み取り）。違っていたらここを直せば全部に効く。
// 名前は履歴CSVの「地点」にもなるので、変えると過去の行とつながらなくなる点に注意。
(function (g) {
  // ar＝拡大地図の地方（REGIONS のキー）。note は表の名前の下に出す補足
  const RESORTS = [
    // 北海道
    { n: 'ニセコ', lat: 42.86, lon: 140.70, el: 700, ar: 'hk', pref: '北海道' },
    { n: 'ルスツ', lat: 42.75, lon: 140.88, el: 600, ar: 'hk', pref: '北海道' },
    { n: 'キロロ', lat: 43.0622, lon: 141.0051, el: 800, ar: 'hk', pref: '北海道' },
    { n: '札幌国際', lat: 43.0718, lon: 141.0699, el: 900, ar: 'hk', pref: '北海道' },
    { n: 'テイネ', lat: 43.11, lon: 141.20, el: 700, ar: 'hk', pref: '北海道' },
    { n: '富良野', lat: 43.33, lon: 142.36, el: 600, ar: 'hk', pref: '北海道' },
    { n: 'トマム', lat: 43.07, lon: 142.63, el: 900, ar: 'hk', pref: '北海道' },
    { n: 'サホロ', lat: 43.1742, lon: 142.7950, el: 700, ar: 'hk', pref: '北海道' },
    // 東北（最初の9か所は名前を変えない：履歴CSVは名前でつなぐため。座標は変えてもつながるが、変えた日の前後で予報の地点が変わる。夏油高原は 2026-12-28 に変更）
    { n: '夏油高原', lat: 39.2355, lon: 140.897, el: 900, ar: 'th', pref: '岩手' },
    { n: '雫石', lat: 39.7837, lon: 140.9177, el: 800, ar: 'th', pref: '岩手' },
    { n: '網張温泉', lat: 39.8290, lon: 140.9364, el: 1000, ar: 'th', pref: '岩手' },
    { n: '八幡平', lat: 39.930, lon: 140.900, el: 800, ar: 'th', pref: '岩手' },
    { n: '安比高原', lat: 39.990, lon: 140.970, el: 900, ar: 'th', pref: '岩手' },
    { n: '田沢湖', lat: 39.7620, lon: 140.7700, el: 700, ar: 'th', pref: '秋田' },
    { n: '八甲田', lat: 40.660, lon: 140.850, el: 1000, ar: 'th', pref: '青森' },
    { n: '蔵王温泉', lat: 38.168, lon: 140.410, el: 1100, ar: 'th', pref: '山形' },
    { n: '天元台', lat: 37.7662, lon: 140.1393, el: 1300, ar: 'th', pref: '山形' },
    { n: 'アルツ磐梯', lat: 37.62, lon: 140.04, el: 900, ar: 'th', pref: '福島' },
    { n: '鳥海山', lat: 39.085, lon: 140.080, el: 1400, ar: 'th', pref: '秋田・山形', note: '山' },
    { n: '月山', lat: 38.540, lon: 140.010, el: 1400, ar: 'th', pref: '山形', note: '山（春〜夏営業）' },
    // 関東・甲信越・北陸・東海
    { n: '苗場', lat: 36.80, lon: 138.78, el: 1100, ar: 'kc', pref: '新潟' },
    { n: 'かぐら', lat: 36.8535, lon: 138.7332, el: 1400, ar: 'kc', pref: '新潟' },
    { n: 'GALA湯沢', lat: 36.93, lon: 138.81, el: 900, ar: 'kc', pref: '新潟' },
    { n: '石打丸山', lat: 36.9717, lon: 138.7913, el: 600, ar: 'kc', pref: '新潟' },
    { n: '妙高赤倉', lat: 36.89, lon: 138.17, el: 1000, ar: 'kc', pref: '新潟' },
    { n: '野沢温泉', lat: 36.92, lon: 138.46, el: 1000, ar: 'kc', pref: '長野' },
    { n: '志賀高原', lat: 36.71, lon: 138.50, el: 1700, ar: 'kc', pref: '長野' },
    { n: '竜王', lat: 36.79, lon: 138.45, el: 1300, ar: 'kc', pref: '長野' },
    { n: '白馬八方尾根', lat: 36.70, lon: 137.80, el: 1200, ar: 'kc', pref: '長野' },
    { n: '白馬五竜', lat: 36.67, lon: 137.81, el: 1100, ar: 'kc', pref: '長野' },
    { n: '栂池高原', lat: 36.77, lon: 137.82, el: 1200, ar: 'kc', pref: '長野' },
    { n: '戸隠', lat: 36.7496, lon: 138.1026, el: 1200, ar: 'kc', pref: '長野' },
    { n: '菅平高原', lat: 36.54, lon: 138.33, el: 1500, ar: 'kc', pref: '長野' },
    { n: '車山高原', lat: 36.10, lon: 138.19, el: 1700, ar: 'kc', pref: '長野' },
    { n: '富士見パノラマ', lat: 35.9084, lon: 138.1938, el: 1300, ar: 'kc', pref: '長野' },
    { n: '丸沼高原', lat: 36.82, lon: 139.32, el: 1600, ar: 'kc', pref: '群馬' },
    { n: '尾瀬岩鞍', lat: 36.81, lon: 139.20, el: 1300, ar: 'kc', pref: '群馬' },
    { n: 'ハンターマウンテン塩原', lat: 36.9305, lon: 139.7632, el: 1300, ar: 'kc', pref: '栃木' },
    { n: '立山山麓', lat: 36.5682, lon: 137.4245, el: 700, ar: 'kc', pref: '富山' },
    { n: 'スキージャム勝山', lat: 36.06, lon: 136.58, el: 900, ar: 'kc', pref: '福井' },
    { n: '高鷲スノーパーク', lat: 35.98, lon: 136.93, el: 1200, ar: 'kc', pref: '岐阜' },
    { n: 'ほおのき平', lat: 36.1715, lon: 137.4917, el: 1300, ar: 'kc', pref: '岐阜' },
    // 近畿・中国・四国
    { n: '奥伊吹', lat: 35.5189, lon: 136.3949, el: 900, ar: 'ks', pref: '滋賀' },
    { n: 'びわ湖バレイ', lat: 35.2132, lon: 135.8900, el: 1000, ar: 'ks', pref: '滋賀' },
    { n: 'ハチ高原', lat: 35.40, lon: 134.52, el: 900, ar: 'ks', pref: '兵庫' },
    { n: '大山', lat: 35.36, lon: 133.53, el: 900, ar: 'ks', pref: '鳥取' },
    { n: '恐羅漢', lat: 34.5974, lon: 132.1395, el: 1100, ar: 'ks', pref: '広島' },
    { n: '石鎚', lat: 33.7948, lon: 133.1294, el: 1300, ar: 'ks', pref: '愛媛' },
    // 九州
    { n: '九重森林公園', lat: 33.0978, lon: 131.1838, el: 1100, ar: 'ky', pref: '大分' },
    { n: '五ヶ瀬ハイランド', lat: 32.5850, lon: 131.1085, el: 1500, ar: 'ky', pref: '宮崎' },
    // ---- ローカルのスキー場（loc: 1）----
    // 地図で寄ったときに出す。全国の地図や記録の既定には出さない。
    // 位置は Overture Maps の施設データ（OpenStreetMap ほか）と突き合わせて、ゲレンデ下（麓）付近に合わせた概略値（2026-12-15）。
    // 標高は持たない（el なし）。Open-Meteo がその地点の地形データ（90m）の標高を使うので、山の上より暖かめ・少なめに出る。
    // 取得は約6時間ごと・過去7日分（主要50か所より回数を抑えるため。tools/fetch-data.js）
    { n: '旭岳', lat: 43.648, lon: 142.796, ar: 'hk', pref: '北海道', loc: 1 },
    { n: 'カムイスキーリンクス', lat: 43.705, lon: 142.187, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '黒岳', lat: 43.707, lon: 142.935, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '名寄ピヤシリ', lat: 44.4094, lon: 142.5135, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '朝里川温泉', lat: 43.143, lon: 141.039, ar: 'hk', pref: '北海道', loc: 1 },
    { n: 'オーンズ', lat: 43.146, lon: 141.132, ar: 'hk', pref: '北海道', loc: 1 },
    { n: 'さっぽろばんけい', lat: 43.032, lon: 141.278, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '札幌藻岩山', lat: 43.013, lon: 141.333, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '夕張マウントレースイ', lat: 43.051, lon: 141.970, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '函館七飯', lat: 41.984, lon: 140.749, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '中山峠', lat: 42.855, lon: 141.097, ar: 'hk', pref: '北海道', loc: 1 },
    { n: 'かもい岳', lat: 43.521, lon: 142.019, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '小樽天狗山', lat: 43.178, lon: 140.975, ar: 'hk', pref: '北海道', loc: 1 },
    { n: '青森スプリング', lat: 40.691, lon: 140.285, ar: 'th', pref: '青森', loc: 1 },
    { n: '大鰐温泉', lat: 40.508, lon: 140.565, ar: 'th', pref: '青森', loc: 1 },
    { n: 'モヤヒルズ', lat: 40.738, lon: 140.793, ar: 'th', pref: '青森', loc: 1 },
    { n: '奥中山高原', lat: 40.083, lon: 141.191, ar: 'th', pref: '岩手', loc: 1 },
    // 八幡平リゾートは2つのゲレンデ（パノラマ・下倉）。主要の「八幡平」（39.93, 140.90）は西に約5km離れた別の地点（2026-12-16 追加）
    { n: '八幡平リゾート パノラマ', lat: 39.894, lon: 140.975, ar: 'th', pref: '岩手', loc: 1 },
    { n: '八幡平リゾート 下倉', lat: 39.899, lon: 140.957, ar: 'th', pref: '岩手', loc: 1 },
    // 岩手山はスキー場ではなく山頂（2,038m）。地形データの標高で出るので、山頂付近の値になる
    { n: '岩手山', lat: 39.852, lon: 141.001, ar: 'th', pref: '岩手', loc: 1, note: '山頂' },
    { n: '森吉山阿仁', lat: 39.975, lon: 140.518, ar: 'th', pref: '秋田', loc: 1 },
    { n: 'ジュネス栗駒', lat: 39.159, lon: 140.726, ar: 'th', pref: '秋田', loc: 1 },
    { n: 'みやぎ蔵王えぼし', lat: 38.128, lon: 140.526, ar: 'th', pref: '宮城', loc: 1 },
    { n: 'みやぎ蔵王すみかわ', lat: 38.135, lon: 140.495, ar: 'th', pref: '宮城', loc: 1 },
    { n: 'スプリングバレー泉高原', lat: 38.419, lon: 140.723, ar: 'th', pref: '宮城', loc: 1 },
    { n: '湯殿山', lat: 38.572, lon: 139.942, ar: 'th', pref: '山形', loc: 1 },
    { n: '蔵王ライザ', lat: 38.124, lon: 140.411, ar: 'th', pref: '山形', loc: 1 },
    { n: 'グランデコ', lat: 37.7073, lon: 140.1271, ar: 'th', pref: '福島', loc: 1 },
    { n: 'あだたら高原', lat: 37.623, lon: 140.324, ar: 'th', pref: '福島', loc: 1 },
    { n: '会津高原たかつえ', lat: 37.109, lon: 139.616, ar: 'th', pref: '福島', loc: 1 },
    { n: '舞子', lat: 36.988, lon: 138.832, ar: 'kc', pref: '新潟', loc: 1 },
    { n: '岩原', lat: 36.938, lon: 138.842, ar: 'kc', pref: '新潟', loc: 1 },
    { n: '湯沢高原', lat: 36.940, lon: 138.804, ar: 'kc', pref: '新潟', loc: 1 },
    { n: '神立', lat: 36.906, lon: 138.810, ar: 'kc', pref: '新潟', loc: 1 },
    { n: '上越国際', lat: 37.030, lon: 138.822, ar: 'kc', pref: '新潟', loc: 1 },
    { n: '八海山', lat: 37.1160, lon: 138.9809, ar: 'kc', pref: '新潟', loc: 1 },
    { n: '妙高杉ノ原', lat: 36.857, lon: 138.155, ar: 'kc', pref: '新潟', loc: 1 },
    { n: '池の平温泉', lat: 36.873, lon: 138.172, ar: 'kc', pref: '新潟', loc: 1 },
    { n: 'ロッテアライ', lat: 36.991, lon: 138.181, ar: 'kc', pref: '新潟', loc: 1 },
    { n: 'シャルマン火打', lat: 37.001, lon: 138.070, ar: 'kc', pref: '新潟', loc: 1 },
    { n: '斑尾高原', lat: 36.852, lon: 138.290, ar: 'kc', pref: '長野', loc: 1 },
    { n: 'タングラム', lat: 36.853, lon: 138.263, ar: 'kc', pref: '長野', loc: 1 },
    { n: '戸狩温泉', lat: 36.931, lon: 138.388, ar: 'kc', pref: '長野', loc: 1 },
    { n: '木島平', lat: 36.819, lon: 138.403, ar: 'kc', pref: '長野', loc: 1 },
    { n: '白馬47', lat: 36.685, lon: 137.828, ar: 'kc', pref: '長野', loc: 1 },
    { n: '白馬岩岳', lat: 36.718, lon: 137.858, ar: 'kc', pref: '長野', loc: 1 },
    { n: '白馬コルチナ', lat: 36.775, lon: 137.887, ar: 'kc', pref: '長野', loc: 1 },
    { n: '鹿島槍', lat: 36.600, lon: 137.826, ar: 'kc', pref: '長野', loc: 1 },
    { n: '軽井沢プリンス', lat: 36.343, lon: 138.643, ar: 'kc', pref: '長野', loc: 1 },
    { n: '湯の丸', lat: 36.428, lon: 138.420, ar: 'kc', pref: '長野', loc: 1 },
    { n: 'エコーバレー', lat: 36.121, lon: 138.208, ar: 'kc', pref: '長野', loc: 1 },
    { n: 'Mt.乗鞍', lat: 36.119, lon: 137.616, ar: 'kc', pref: '長野', loc: 1 },
    { n: 'ダイナランド', lat: 35.990, lon: 136.870, ar: 'kc', pref: '岐阜', loc: 1 },
    { n: 'ひるがの高原', lat: 36.005, lon: 136.912, ar: 'kc', pref: '岐阜', loc: 1 },
    { n: '鷲ヶ岳', lat: 35.943, lon: 136.926, ar: 'kc', pref: '岐阜', loc: 1 },
    { n: 'めいほう', lat: 35.942, lon: 137.043, ar: 'kc', pref: '岐阜', loc: 1 },
    { n: '白山一里野', lat: 36.268, lon: 136.713, ar: 'kc', pref: '石川', loc: 1 },
    { n: '川場', lat: 36.7786, lon: 139.1175, ar: 'kc', pref: '群馬', loc: 1 },
    { n: '宝台樹', lat: 36.837, lon: 139.078, ar: 'kc', pref: '群馬', loc: 1 },
    { n: 'ノルン水上', lat: 36.743, lon: 138.942, ar: 'kc', pref: '群馬', loc: 1 },
    { n: 'たんばらスキーパーク', lat: 36.779, lon: 139.073, ar: 'kc', pref: '群馬', loc: 1 },
    { n: '草津温泉', lat: 36.628, lon: 138.596, ar: 'kc', pref: '群馬', loc: 1 },
    { n: '万座温泉', lat: 36.637, lon: 138.506, ar: 'kc', pref: '群馬', loc: 1 },
    { n: 'マウントジーンズ那須', lat: 37.128, lon: 140.015, ar: 'kc', pref: '栃木', loc: 1 },
    { n: 'ふじてん', lat: 35.443, lon: 138.689, ar: 'kc', pref: '山梨', loc: 1 },
    { n: 'スノータウンYeti', lat: 35.300, lon: 138.769, ar: 'kc', pref: '静岡', loc: 1 },
    { n: 'ハチ北', lat: 35.406, lon: 134.548, ar: 'ks', pref: '兵庫', loc: 1 },
    { n: '神鍋', lat: 35.505, lon: 134.678, ar: 'ks', pref: '兵庫', loc: 1 },
    { n: 'ちくさ高原', lat: 35.220, lon: 134.390, ar: 'ks', pref: '兵庫', loc: 1 },
    { n: '箱館山', lat: 35.428, lon: 135.996, ar: 'ks', pref: '滋賀', loc: 1 },
    { n: 'わかさ氷ノ山', lat: 35.353, lon: 134.489, ar: 'ks', pref: '鳥取', loc: 1 },
    { n: '津黒高原', lat: 35.258, lon: 133.796, ar: 'ks', pref: '岡山', loc: 1 },
    { n: '芸北国際', lat: 34.710, lon: 132.235, ar: 'ks', pref: '広島', loc: 1 },
    { n: '瑞穂ハイランド', lat: 34.816, lon: 132.401, ar: 'ks', pref: '島根', loc: 1 },
    { n: '三井野原', lat: 35.087, lon: 133.112, ar: 'ks', pref: '島根', loc: 1 },
  ];

  // 地図の範囲。st＝格子の間隔（度）、up＝描画前に何倍に補間するか、pst＝等圧線の間隔（hPa。2だと冬型で混みすぎて見づらいので4）、lab＝気圧の数字を付ける間隔、
  // names＝スキー場の名前を出すか。地点数（＝Open-Meteo の回数）は (東西/st+1)×(南北/st+1)。
  // 全国は沖縄（与那国〜大東諸島）まで入れる。拡大は0.4°（沖縄だけ海が広いので0.5°）
  const REGIONS = {
    jp: { name: '全国', w: 122, e: 149, s: 24, n: 46, st: 1, up: 4, pst: 4, lab: 4, names: false },
    hk: { name: '北海道', w: 139.4, e: 146.2, s: 41.2, n: 45.6, st: 0.4, up: 2, pst: 4, lab: 4, names: true },
    th: { name: '東北', w: 137, e: 143.4, s: 37, n: 41.8, st: 0.4, up: 2, pst: 4, lab: 4, names: true },
    kc: { name: '関東・中部', w: 135.6, e: 141.2, s: 34.6, n: 38.6, st: 0.4, up: 2, pst: 4, lab: 4, names: true },
    ks: { name: '近畿・中国・四国', w: 131.6, e: 137.2, s: 32.4, n: 36.4, st: 0.4, up: 2, pst: 4, lab: 4, names: true },
    ky: { name: '九州', w: 128.8, e: 132.4, s: 30.0, n: 34.8, st: 0.4, up: 2, pst: 4, lab: 4, names: true },
    ok: { name: '沖縄', w: 122.5, e: 131.5, s: 23.5, n: 28.5, st: 0.5, up: 2, pst: 4, lab: 4, names: true },
  };

  // 広域（東アジア〜北西太平洋）。Open-Meteo ではなく NOAA の GFS（1°）を2°おきに抜いて使う（tools/fetch-wide.py）。
  // REGIONS に入れない（fetch-data.js が Open-Meteo で取りに行ってしまうため）。範囲と格子は fetch-wide.py と同じにする
  const WIDE = { name: '東アジア', w: 96, e: 180, s: 10, n: 62, st: 2, up: 4, pst: 4, lab: 4, names: false };
  const wkey = G => `${G.w},${G.e},${G.s},${G.n},${G.st},gfs3`;

  // はじめて開いたときの表示（以前の9か所と、岩手の真ん中の雫石）
  const FAV0 = ['夏油高原', '雫石', '網張温泉', '八幡平', '安比高原', '蔵王温泉', '八甲田', '鳥海山', '月山'];
  const FOCUS0 = '雫石';
  const FAVK = 'tenki_fav', FOCK = 'tenki_focus';

  // 格子の点の並び（南から北へ、西から東へ）。0.4°刻みは小数の誤差が出るので丸める
  const rd = v => Math.round(v * 1000) / 1000;
  function gridOf(G) {
    const nx = Math.round((G.e - G.w) / G.st) + 1, ny = Math.round((G.n - G.s) / G.st) + 1, pts = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push([rd(G.s + j * G.st), rd(G.w + i * G.st)]);
    return { nx, ny, pts };
  }
  // データ形式の印。末尾の p5＝地上気温入り（p4＝風入り、p3＝1時間ごと、p2＝3時間ごと・降水と積雪入り）。ページと取得スクリプトで同じものを使い、違えば取り直す
  const gkey = G => `${G.w},${G.e},${G.s},${G.n},${G.st},p5`;

  // 1時間ごとにそのまま持つ（以前は3時間ごとに間引いていた。取得の回数は同じで、捨てていた分を残すだけ）。
  // 降水は「その時刻までの1時間」の量。雨＝降水−雪の水換算（水1mm≒雪0.7cm。Open-Meteo の換算に合わせる）
  // ページは3時間ぶんを足して「その時刻までの3時間」として塗る（色の目盛りを3時間量のまま保つため）
  const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
  // 風速と風向（吹いてくる方角・度）から東西／南北の成分へ。c=0 で U、1 で V
  const uv = (sp, dr, i, c) => { if (!sp || !dr || sp[i] == null || dr[i] == null) return null; const a = dr[i] * Math.PI / 180; return Math.round(-sp[i] * (c ? Math.cos(a) : Math.sin(a))); };
  function pack(locs, G) {
    const time = locs[0].hourly.time, idx = time.map((_, i) => i);
    const rs = locs.map(l => idx.map(i => { const pr = l.hourly.precipitation && l.hourly.precipitation[i], sn = l.hourly.snowfall && l.hourly.snowfall[i];
      return pr == null ? [null, null] : [r1(Math.max(0, pr - (sn || 0) / 0.7)), r1(sn || 0)]; }));
    return {
      at: Date.now(), key: gkey(G), times: idx.map(i => time[i]),
      P: idx.map(i => locs.map(l => r1(l.hourly.pressure_msl[i]))),
      T: idx.map(i => locs.map(l => r1(l.hourly.temperature_850hPa[i]))),
      // 地上2mの気温。格子の点のモデル上の標高での値なので、山の上のスキー場は実際より高めに出る
      T2: idx.map(i => locs.map(l => r1(l.hourly.temperature_2m && l.hourly.temperature_2m[i]))),
      R: idx.map((_, k) => rs.map(x => x[k][0])),
      S: idx.map((_, k) => rs.map(x => x[k][1])),
      // 積雪深（m→cm）。モデルによっては出さないので null のことがある（ページ側で「出ない」と表示する）
      SD: idx.map(i => locs.map(l => (l.hourly.snow_depth && l.hourly.snow_depth[i] != null ? Math.round(l.hourly.snow_depth[i] * 100) : null))),
      // 風（m/s）。向きのままだと 350°と10°の間を混ぜられないので、東西（U・東向きが正）と南北（V・北向きが正）に分けて持つ。
      // 矢印と読み上げには1m/s単位で足りるので整数にしてファイルを軽くする。W8＝上空1500m付近（850hPa）、W10＝地上10m
      U8: idx.map(i => locs.map(l => uv(l.hourly.wind_speed_850hPa, l.hourly.wind_direction_850hPa, i, 0))),
      V8: idx.map(i => locs.map(l => uv(l.hourly.wind_speed_850hPa, l.hourly.wind_direction_850hPa, i, 1))),
      U10: idx.map(i => locs.map(l => uv(l.hourly.wind_speed_10m, l.hourly.wind_direction_10m, i, 0))),
      V10: idx.map(i => locs.map(l => uv(l.hourly.wind_speed_10m, l.hourly.wind_direction_10m, i, 1))),
    };
  }
  // 10項目（これが上限）。11以上にすると1地点が2回以上に数えられ、1日の枠を超えるので足さない。風速は m/s で頼む（wind_speed_unit=ms）
  const GRID_HOURLY = 'pressure_msl,temperature_850hPa,precipitation,snowfall,snow_depth,wind_speed_10m,wind_direction_10m,wind_speed_850hPa,wind_direction_850hPa,temperature_2m';
  // weather_code＝その日の代表的な天気（WMOの天気コード）。項目が10を超えると回数が多く数えられるので、足すときは数を確かめる（いま8）
  const SKI_DAILY = 'snowfall_sum,precipitation_sum,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max,weather_code';
  // 積雪深は日別の項目が無いので1時間ごとで取り、1日の最大を積雪とする
  const SKI_HOURLY = 'temperature_850hPa,snow_depth';

  // WMOの天気コード → [絵文字, ことば]。Open-Meteo の weather_code はこの番号
  function WX(c) {
    if (c == null) return ['', ''];
    if (c === 0) return ['☀️', '晴れ'];
    if (c <= 2) return ['🌤️', '晴れ時々曇り'];
    if (c === 3) return ['☁️', '曇り'];
    if (c === 45 || c === 48) return ['🌫️', '霧'];
    if (c >= 51 && c <= 57) return ['🌦️', '霧雨'];
    if (c >= 61 && c <= 67) return ['🌧️', '雨'];
    if (c >= 71 && c <= 77) return ['❄️', '雪'];
    if (c >= 80 && c <= 82) return ['🌦️', 'にわか雨'];
    if (c === 85 || c === 86) return ['🌨️', 'にわか雪'];
    if (c >= 95) return ['⛈️', '雷'];
    return ['', ''];
  }

  // 端末に保存した ☆ と ◎。知らない名前（一覧から外したもの）は捨てる
  function loadPick() {
    const names = new Set(RESORTS.map(r => r.n));
    let fav = FAV0, focus = FOCUS0;
    try { const a = JSON.parse(localStorage.getItem(FAVK) || 'null'); if (Array.isArray(a)) fav = a.filter(n => names.has(n)); } catch (e) { }
    try { const f = localStorage.getItem(FOCK); if (f && names.has(f)) focus = f; } catch (e) { }
    return { fav, focus };
  }
  function savePick(p) { try { localStorage.setItem(FAVK, JSON.stringify(p.fav)); localStorage.setItem(FOCK, p.focus); } catch (e) { } }
  const AREAS = Object.entries(REGIONS).filter(([k]) => RESORTS.some(r => r.ar === k)).map(([k, v]) => [k, v.name]);

  const api = { WIDE, wkey, RESORTS, REGIONS, AREAS, FAV0, FOCUS0, gridOf, gkey, pack, GRID_HOURLY, SKI_DAILY, SKI_HOURLY, WX, loadPick, savePick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else Object.assign(g, api);
})(this);
