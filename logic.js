'use strict';
/* =====================================================================
   八字擇日曆 · 計算流程
   ---------------------------------------------------------------------
   規則與數字在 rules.js；這裡只放「怎麼算」，不碰畫面。
   主要流程：
     1. buildChart   出生資料 → 四柱八字
     2. analyze      身強身弱、格局、喜用神
     3. luckPillars  大運
     4. rateDay      逐日評分（流日）
        rateMonth    流月評分
        rateYear     流年評分
     5. computeMarks 主題標記（財旺、官旺、轉職、破財、保健、相刑、反吟）
   內部用數字代表干支五行：天干 0–9（甲…癸）、地支 0–11（子…亥）、五行 0–4（木火土金水）
   ===================================================================== */


/* ================= 把 rules.js 的中文表轉成計算用的索引 ================= */

const stemIdx   = s => STEMS.indexOf(s);
const branchIdx = b => BRANCHES.indexOf(b);
const elemIdx   = e => ELEM.indexOf(e);

const STEM_ELEM   = STEMS.map(s => elemIdx(天干五行[s]));
const BRANCH_ELEM = BRANCHES.map(b => elemIdx(地支五行[b]));

// HIDDEN[地支] = [[天干, 比重 0–1], ...]
const HIDDEN = BRANCHES.map(b => 藏干表[b].map(([s, pct]) => [stemIdx(s), pct / 100]));

// 墓庫：VAULT[地支] = 庫藏五行
const VAULT = {};
for (const [b, e] of Object.entries(墓庫)) VAULT[branchIdx(b)] = elemIdx(e);

// 十神：內部代號 ↔ 中文
const REL_LABEL = { peer: '比劫', res: '印星', out: '食傷', wealth: '財星', officer: '官殺' };
const REL_KEY   = { 比劫: 'peer', 印星: 'res', 食傷: 'out', 財星: 'wealth', 官殺: 'officer' };

// 吉凶等級：cls 是畫面配色編號（0＝大吉 … 4＝大凶）
const BAND = 評分級距.map((x, i) => ({ cn: x.名稱, cls: i }));


/* ================= 天文計算 ================= */

// 西曆日期 → 儒略日數（整數）
function jdnOf(y, m, d) {
  const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}

// 某時區的某日某時 → 儒略日
function jdAt(y, m, d, hours, tz) {
  return jdnOf(y, m, d) + (hours - 12 - tz) / 24;
}

// 太陽視黃經（Meeus 簡算法，誤差約 0.01°）
function sunLon(jd) {
  const T = (jd - 2451545) / 36525, R = Math.PI / 180;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * R;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M)
          + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const om = (125.04 - 1934.136 * T) * R;
  let lam = (L0 + C - 0.00569 - 0.00478 * Math.sin(om)) % 360;
  return lam < 0 ? lam + 360 : lam;
}

// 電腦本地時區的某日某時 → 儒略日
function jdLocal(y, m, d, hours) {
  const dt = new Date(y, m - 1, d, 0, 0, 0);
  return dt.getTime() / 86400000 + 2440587.5 + hours / 24;
}

// 找太陽黃經到達 targetLam 的儒略日（dir=+1 向後找、-1 向前找，範圍 40 天）
function crossJD(startJD, targetLam, dir) {
  let lo, hi;
  if (dir > 0) { lo = startJD; hi = startJD + 40; } else { lo = startJD - 40; hi = startJD; }
  const f = jd => {
    let x = (sunLon(jd) - targetLam) % 360;
    if (x > 180) x -= 360;
    if (x < -180) x += 360;
    return x;
  };
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}


/* ================= 干支 ================= */

const mod = (n, k) => ((n % k) + k) % k;

// 日柱：由儒略日數推算
function dayGZ(jdn) {
  const i = mod(jdn + 49, 60);
  return { stem: i % 10, branch: i % 12 };
}

// 干支年以立春（太陽黃經 315°）為界
function gzYearNum(y, civilMonth, lam) {
  return (civilMonth <= 2 && lam < 315) ? y - 1 : y;
}

function yearGZ(gy) {
  return { stem: mod(gy - 4, 10), branch: mod(gy - 4, 12) };
}

// 月柱：依太陽黃經定節氣月（立春起為寅月），月干依年干推（五虎遁）
function monthGZ(lam, yearStem) {
  const idx = Math.floor(mod(lam - 315, 360) / 30);   // 0 = 寅月
  return { stem: mod((yearStem % 5) * 2 + 2 + idx, 10), branch: (idx + 2) % 12 };
}

// 時柱：時支每 2 小時一個（23 點起為子時），時干依日干推（五鼠遁）
function hourGZ(dayStem, hour) {
  const b = Math.floor(((hour + 1) % 24) / 2);
  return { stem: mod((dayStem % 5) * 2 + b, 10), branch: b };
}


/* ================= 1. 排盤 ================= */

function buildChart(p) {
  const [y, m, d] = p.date.split('-').map(Number);
  let hh = 12, mm = 0;
  if (p.timeKnown && p.time) { [hh, mm] = p.time.split(':').map(Number); }
  const jd = jdAt(y, m, d, hh + mm / 60, p.tz);
  const lam = sunLon(jd);
  let dj = jdnOf(y, m, d);
  if (p.timeKnown && p.lateZi && hh >= 23) dj += 1;   // 晚子時 → 隔日日柱
  const day = dayGZ(dj);
  const gy = gzYearNum(y, m, lam);
  const year = yearGZ(gy);
  const month = monthGZ(lam, year.stem);
  const hour = p.timeKnown ? hourGZ(day.stem, hh) : null;
  return { year, month, day, hour, gy };
}


/* ================= 2. 分析：身強身弱、格局、喜用神 ================= */

// 五行 e 對日主五行 dmE 而言是哪種十神
//   （五行順序即相生順序：前一位生我＝印、同我＝比劫、我生＝食傷、我剋＝財、剋我＝官殺）
function relOf(dmE, e) {
  if (e === dmE) return 'peer';
  if (e === (dmE + 4) % 5) return 'res';
  if (e === (dmE + 1) % 5) return 'out';
  if (e === (dmE + 2) % 5) return 'wealth';
  return 'officer';
}

// 日主五行 dm 的各十神分別是哪個五行
function tenGodElems(dm) {
  return { peer: dm, out: (dm + 1) % 5, wealth: (dm + 2) % 5, officer: (dm + 3) % 5, res: (dm + 4) % 5 };
}

function analyze(c) {
  const dmE = STEM_ELEM[c.day.stem];
  const isHelp = e => { const r = relOf(dmE, e); return r === 'peer' || r === 'res'; };

  // (1) 五行分布：天干各 1，地支依藏干比重（供長條圖與「最弱五行」判斷）
  const dist = [0, 0, 0, 0, 0];
  const addStem = s => { dist[STEM_ELEM[s]] += 1; };
  const addBranch = b => { for (const [s, f] of HIDDEN[b]) dist[STEM_ELEM[s]] += f; };
  addStem(c.day.stem); addStem(c.year.stem); addStem(c.month.stem); if (c.hour) addStem(c.hour.stem);
  addBranch(c.year.branch); addBranch(c.month.branch); addBranch(c.day.branch); if (c.hour) addBranch(c.hour.branch);

  // (2) 身強身弱：課程權重法（見 rules.js〈身強弱權重〉）
  const W = 身強弱權重;
  const comps = [
    { e: STEM_ELEM[c.year.stem],  w: W.年干, src: '年干' + STEMS[c.year.stem] },
    { e: STEM_ELEM[c.month.stem], w: W.月干, src: '月干' + STEMS[c.month.stem] },
  ];
  if (c.hour) comps.push({ e: STEM_ELEM[c.hour.stem], w: W.時干, src: '時干' + STEMS[c.hour.stem] });
  const brs = [[c.year.branch, W.年支, '年支'], [c.month.branch, W.月支, '月支'], [c.day.branch, W.日支, '日支']];
  if (c.hour) brs.push([c.hour.branch, W.時支, '時支']);
  const otherStems = [c.year.stem, c.month.stem].concat(c.hour ? [c.hour.stem] : []);   // 透干＝日主以外的天干
  const allBr = brs.map(x => x[0]);

  // 墓庫轉化：逢透干或與命中地支半合成局才成立；只在「能為日主加分」時轉計
  //（本來就是加分項不用再算；成局但不幫日主者不計——依課程案例練習）
  const vaultNotes = [];
  for (const [b, w, nm] of brs) {
    let e = BRANCH_ELEM[b];
    const V = VAULT[b];
    if (V !== undefined && !isHelp(e) && isHelp(V)) {
      const tg = otherStems.some(s => STEM_ELEM[s] === V);
      const half = allBr.some(x => x !== b && isTrine(x, b));
      if (tg || half) {
        vaultNotes.push(`${BRANCHES[b]}為${ELEM[V]}庫，${tg ? `${ELEM[V]}透干` : '與命中地支半合成局'}，此支轉計${ELEM[V]}（${w}%）`);
        e = V;
      }
    }
    comps.push({ e, w, src: nm + BRANCHES[b] });
  }
  let support = 0, total = 0;
  for (const k of comps) {
    total += k.w;
    k.help = isHelp(k.e);
    if (k.help) support += k.w;
  }
  const ratio = support / total;

  // (3) 格局：幫扶比例過門檻之外，從格還需日主「無根／無制」
  //   地支藏干（比重 ≥ 有根比重）見印比＝有根，不入從弱；見剋洩＝有制，不入從強
  const G = 格局門檻;
  const helpRoots = [], opposeRoots = [];
  for (const [b] of brs)
    for (const [s, f] of HIDDEN[b])
      if (f >= G.有根比重)
        (isHelp(STEM_ELEM[s]) ? helpRoots : opposeRoots).push(`${BRANCHES[b]}藏${STEMS[s]}（${Math.round(f * 100)}%）`);
  const helpStems = otherStems.filter(s => isHelp(STEM_ELEM[s])).map(s => STEMS[s]);
  const oppStems  = otherStems.filter(s => !isHelp(STEM_ELEM[s])).map(s => STEMS[s]);
  let mode, congBlock = '';
  if (ratio >= G.從強) {
    if (oppStems.length || opposeRoots.length) {
      mode = 'strong';
      congBlock = `幫扶高達 ${(ratio * 100).toFixed(0)}%，惟${oppStems.map(x => '天干' + x + '透出剋洩').concat(opposeRoots.map(x => x + '為剋洩之氣')).join('、')}——日主仍受制，不入從強格，以身強論。`;
    } else mode = 'congQiang';
  } else if (ratio <= G.從弱) {
    if (helpStems.length || helpRoots.length) {
      mode = 'weak';
      congBlock = `幫扶僅 ${(ratio * 100).toFixed(0)}%，惟${helpStems.map(x => '天干' + x + '透出幫身').concat(helpRoots.map(x => x + '為日主之根')).join('、')}——日主有根不入從格，以身弱論。`;
    } else mode = 'congRuo';
  } else mode = ratio >= G.身強 ? 'strong' : 'weak';

  // (4) 喜忌：身強、從弱格喜洩剋（食傷財官）；身弱、從強格喜幫扶（印比）
  const strongLike = (mode === 'strong' || mode === 'congRuo');
  const T = tenGodElems(dmE);
  const scores = {}, fav = [], unfav = [];
  for (const [ten, v] of Object.entries(strongLike ? 喜忌分數.身強 : 喜忌分數.身弱)) {
    const e = T[REL_KEY[ten]];
    scores[e] = v;
    (v > 0 ? fav : unfav).push(e);
  }
  const modeLabel = { strong: '身強', weak: '身弱', congQiang: '從強格', congRuo: '從弱格' }[mode];

  // (5) 最弱五行、命盤各柱
  let weakest = 0;
  for (let e = 1; e < 5; e++) if (dist[e] < dist[weakest]) weakest = e;
  const natal = [{ name: '年柱', p: c.year }, { name: '月柱', p: c.month }, { name: '日柱', p: c.day }];
  if (c.hour) natal.push({ name: '時柱', p: c.hour });

  return { dmE, mode, modeLabel, strongLike, ratio, scores, fav, unfav, dist, weakest, natal, vaultNotes,
    calcRows: comps, support, total, congBlock };
}


/* ================= 干支關係判定（依 rules.js 的配對表） ================= */

// 把配對表做成「不分先後」的查詢集合
function pairSet(pairs, toIdx) {
  const s = new Set();
  for (const [a, b] of pairs) { s.add(toIdx(a) + ',' + toIdx(b)); s.add(toIdx(b) + ',' + toIdx(a)); }
  return s;
}
const CLASH_SET   = pairSet(地支六沖, branchIdx);
const COMBINE_SET = pairSet(地支六合, branchIdx);
const HARM_SET    = pairSet(地支六害, branchIdx);
const PO_SET      = pairSet(地支六破, branchIdx);
const STEM_COMBINE_SET = pairSet(天干五合, stemIdx);
const STEM_CLASH_SET   = pairSet(天干相沖, stemIdx);

const isClash        = (a, b) => CLASH_SET.has(a + ',' + b);          // 六沖
const isCombine      = (a, b) => COMBINE_SET.has(a + ',' + b);        // 六合
const isHarm         = (a, b) => HARM_SET.has(a + ',' + b);           // 六害
const isPo           = (a, b) => PO_SET.has(a + ',' + b);             // 六破
const isStemCombine  = (a, b) => STEM_COMBINE_SET.has(a + ',' + b);   // 天干五合
const isStemClash    = (a, b) => STEM_CLASH_SET.has(a + ',' + b);     // 天干相沖
const controls       = (a, b) => (a + 2) % 5 === b;                   // 五行 a 剋 b

// 三合、三會：每個地支屬於哪一組
const TRINE_OF = [], MEET_OF = [];
for (const g of 地支三合) { const grp = { 地支: g.地支.map(branchIdx), e: elemIdx(g.五行) }; for (const b of grp.地支) TRINE_OF[b] = grp; }
for (const g of 地支三會) { const grp = { 地支: g.地支.map(branchIdx), e: elemIdx(g.五行) }; for (const b of grp.地支) MEET_OF[b] = grp; }
const isTrine = (a, b) => a !== b && TRINE_OF[a] === TRINE_OF[b];      // 三合（半合）
// 某地支所在三合局的另外兩支（順序：往後數 4、8 位）
const trineOthers = b => [(b + 4) % 12, (b + 8) % 12];

// 相刑：回傳相刑類型名稱，沒有刑則回傳 null
const XING_BY_NAME = {};
for (const x of 相刑) XING_BY_NAME[x.名稱] = x;
const SELF_XING = 相刑.find(x => x.名稱 === '自刑').地支.map(branchIdx);
function xingType(a, b) {
  if (a === b) return SELF_XING.includes(a) ? '自刑' : null;     // 同支只看自刑
  for (const x of 相刑) {
    if (x.名稱 === '自刑') continue;
    const g = x.地支.map(branchIdx);
    if (g.includes(a) && g.includes(b)) return x.名稱;
  }
  return null;
}
// 可三刑會齊的組（寅巳申、丑戌未）
const XING_FULL_GROUPS = 相刑.filter(x => x.三刑會齊).map(x => ({ 名稱: x.名稱, 地支: x.地支.map(branchIdx) }));

// 地支喜忌分數（含濕土燥土：金日主喜土時，燥土不生金）
function branchFavScore(b, ana) {
  const e = BRANCH_ELEM[b];
  let v = ana.scores[e], note = '';
  if (e === 2 && ana.dmE === 3 && v > 0) {
    const t = 濕燥土[BRANCHES[b]];
    if (t === '燥土') { v = 0; note = '（未戌為燥土，燥土不生金）'; }
    else if (t === '濕土') { note = '（辰丑為濕土，最能生金）'; }
  }
  return { e, v, note };
}


/* ================= 3. 大運 ================= */

function luckPillars(p, chart, ana) {
  if (!p.gender) return null;
  const [y, m, d] = p.date.split('-').map(Number);
  let hh = 12, mi = 0;
  if (p.timeKnown && p.time) { [hh, mi] = p.time.split(':').map(Number); }
  const bjd = jdAt(y, m, d, hh + mi / 60, p.tz);
  const lam = sunLon(bjd);
  const idx = Math.floor(mod(lam - 315, 360) / 30);
  // 陽年男、陰年女順排；反之逆排
  const male = p.gender === 'M', yang = chart.year.stem % 2 === 0;
  const fwd = (yang && male) || (!yang && !male);
  // 起運歲數：出生到下一個（順排）或上一個（逆排）節的天數 ÷ 3（3 日＝1 年）
  const target = fwd ? mod(315 + 30 * (idx + 1), 360) : mod(315 + 30 * idx, 360);
  const days = Math.abs(crossJD(bjd, target, fwd ? 1 : -1) - bjd);
  const start = days / 3;
  // 從月柱起，順排或逆排八步，每步十年
  const m60 = mod(6 * chart.month.stem - 5 * chart.month.branch, 60);
  const list = [];
  for (let k = 1; k <= 8; k++) {
    const g = mod(m60 + (fwd ? k : -k), 60);
    const stem = g % 10, branch = g % 12;
    const q = ana.scores[STEM_ELEM[stem]] + branchFavScore(branch, ana).v;
    list.push({ stem, branch, from: start + (k - 1) * 10, to: start + k * 10, good: q > 0 });
  }
  const born = new Date(y, m - 1, d);
  const age = (Date.now() - born.getTime()) / (365.2425 * 86400000);
  const cur = list.find(q => age >= q.from && age < q.to) || null;
  return { fwd, start, list, age, cur, born };
}

// 某日期落在哪一步大運（沒有大運資料則回傳 null）
function luckAt(luck, dt) {
  if (!luck) return null;
  const age = (dt.getTime() - luck.born.getTime()) / (365.2425 * 86400000);
  return luck.list.find(q => age >= q.from && age < q.to) || null;
}

// 補運方向（講義第六章、7.4：跟著大運走）
function remedyPlan(ana, luck) {
  const T = tenGodElems(ana.dmE);
  if (ana.strongLike) return { els: [T.wealth], why: `${ana.modeLabel}，喜洩剋 → 補「財」能量，順勢求發展` };
  if (luck && luck.cur) {
    if (luck.cur.good) return { els: [T.out, T.wealth, T.officer], why: '身弱但目前大運幫身（平衡大運）→ 補「財方向」（食傷、財、官殺），順勢求發展' };
    return { els: [T.res, T.peer], why: '身弱且目前大運不幫身（不平衡大運）→ 補「幫身」能量（印、比劫），先求穩固' };
  }
  return { els: [T.res, T.peer], why: `${ana.modeLabel}，補「幫身」能量（印、比劫）。（補上性別並起運後，會依大運好壞自動調整方向）` };
}


/* ================= 4. 評分 ================= */
// 每一條評分因素為 { t: 項目, v: 分數, basis: 依據（用到哪張規則表的哪一格）, explain: 說明（為什麼成立） }

const REL_DESC = { peer: '與日主同五行', res: '生日主', out: '為日主所生', wealth: '為日主所剋', officer: '剋日主' };
// 你用的是〈喜忌分數〉哪一組
const favGroup = ana => ana.strongLike ? '身強' : '身弱';
function favGroupNote(ana) {
  const g = favGroup(ana);
  return ana.modeLabel === g ? `你是${g}，用「${g}」這組喜忌分數` : `你是${ana.modeLabel}，比照「${g}」這組喜忌分數`;
}
// 五行 e 對你而言是什麼十神、為喜為忌
function elemWhy(ana, e, v) {
  const r = relOf(ana.dmE, e);
  return `${ELEM[e]}${REL_DESC[r]}，是你的${REL_LABEL[r]}；${favGroupNote(ana)}，${REL_LABEL[r]}${v > 0 ? '為喜' : v < 0 ? '為忌' : '不計分'}`;
}
const favBasis = (ana, e) => `喜忌分數：${favGroup(ana)} × ${REL_LABEL[relOf(ana.dmE, e)]} = ${ana.scores[e]}`;
const signed = (good, w) => good ? `喜 → +${w}` : `忌 → −${w}`;

// 總分 → 吉凶等級
function bandOf(s) {
  for (let i = 0; i < 評分級距.length; i++) {
    const x = 評分級距[i];
    if (x.含等於 ? s >= x.下限 : s > x.下限) return BAND[i];
  }
  return BAND[BAND.length - 1];
}

// 單一干支（流日／流月／流年）對命盤的評分因素
//   P＝說明文字的前綴（「當日」「流月」「流年」）；三者共用同一套規則與權重
function pillarFactors(gz, chart, ana, P) {
  const R = [];
  const add = (t, v, basis, explain) => R.push({ t, v, basis, explain });
  const X = 其他評分;
  const S = STEMS[gz.stem], B = BRANCHES[gz.branch];

  // (1) 干支五行 對照 喜用神（地支含濕土燥土判斷）
  const se = STEM_ELEM[gz.stem];
  const bf = branchFavScore(gz.branch, ana);
  add(`${P}天干 ${S}（${ELEM[se]}）— 你的${REL_LABEL[relOf(ana.dmE, se)]}${ana.scores[se] > 0 ? '，為喜' : '，為忌'}`, ana.scores[se],
    favBasis(ana, se),
    `${P}天干${S}屬${ELEM[se]}。${elemWhy(ana, se, ana.scores[se])}。`);
  add(`${P}地支 ${B}（${ELEM[bf.e]}）— 你的${REL_LABEL[relOf(ana.dmE, bf.e)]}${bf.v > 0 ? '，為喜' : bf.v < 0 ? '，為忌' : ''}${bf.note}`, bf.v,
    favBasis(ana, bf.e) + (bf.v !== ana.scores[bf.e] ? `；濕燥土：${B}＝${濕燥土[B]} → 歸零` : ''),
    `${P}地支${B}以本氣${ELEM[bf.e]}計。${elemWhy(ana, bf.e, bf.v)}` +
    (bf.note ? `；你是金日主且喜土，${濕燥土[B]}${bf.v === 0 ? '不生金，喜分歸零' : '能生金，照常計分'}` : '') + '。');

  // (2) 與你各柱地支的沖、合、半三合、刑、破（權重見〈柱位互動權重〉）
  const natalBr = ana.natal.map(n => n.p.branch);
  for (const w of 柱位互動權重) {
    const nm = w.柱, p = chart[w.命盤];
    if (!p) continue;
    const NB = BRANCHES[p.branch];
    const wb = k => `柱位互動權重：${nm} × ${k} = ${w[k]}`;
    if (isClash(gz.branch, p.branch)) add(`六沖：${B} 沖你的${nm} ${NB}`, w.六沖,
      wb('六沖'), `${B}、${NB}列於〈地支六沖〉表。${w.說明}。`);
    if (isCombine(gz.branch, p.branch)) add(`六合：${B} 合你的${nm} ${NB}`, w.六合,
      wb('六合'), `${B}、${NB}列於〈地支六合〉表。${w.說明}。`);
    if (w.半三合 && isTrine(gz.branch, p.branch)) {
      const el = TRINE_OF[gz.branch].e, good = ana.scores[el] > 0;
      add(`半三合：${B} 與你的${nm} ${NB}（會${ELEM[el]}，${good ? '喜' : '忌'}）`, good ? w.半三合 : -w.半三合 * X.半三合為忌倍率,
        good ? wb('半三合') : `${wb('半三合')}；為忌時 × 其他評分.半三合為忌倍率 ${X.半三合為忌倍率} → −${w.半三合 * X.半三合為忌倍率}`,
        `${B}、${NB}同屬〈地支三合〉${TRINE_OF[gz.branch].地支.map(b => BRANCHES[b]).join('')}${ELEM[el]}局，兩支相見為半合，會出${ELEM[el]}；` +
        `${elemWhy(ana, el, ana.scores[el])}。${w.說明}。`);
    }
    const xt = xingType(gz.branch, p.branch);
    if (xt) add(`相刑：${B} 刑你的${nm} ${NB}（${xt}—${XING_BY_NAME[xt].簡述}）`, w.相刑,
      wb('相刑'), (xt === '自刑' ? `${B}與${NB}同支相見，屬〈相刑〉表的自刑（辰午酉亥）` : `${B}、${NB}同屬〈相刑〉表的${xt}`) + `。${w.說明}。`);
    if (isPo(gz.branch, p.branch)) add(`六破：${B} 破你的${nm} ${NB}`, w.六破,
      wb('六破'), `${B}、${NB}列於〈地支六破〉表。${w.說明}。`);
  }
  if (isHarm(gz.branch, chart.day.branch)) add(`六害：${B} 害你的日支 ${BRANCHES[chart.day.branch]}`, X.六害日支,
    `其他評分：六害日支 = ${X.六害日支}`, `${B}、${BRANCHES[chart.day.branch]}列於〈地支六害〉表；六害只看日支。`);

  // (3) 三合局／三會局會齊（當日支＋你命中另外兩支）
  const [t1, t2] = trineOthers(gz.branch);
  if (natalBr.includes(t1) && natalBr.includes(t2)) {
    const el = TRINE_OF[gz.branch].e, good = ana.scores[el] > 0;
    add(`三合會局：${B}＋你命中${BRANCHES[t1]}、${BRANCHES[t2]} 會成${ELEM[el]}局（${good ? '喜' : '忌'}）`, good ? X.三合會局 : -X.三合會局,
      `其他評分：三合會局 = ${X.三合會局}（${signed(good, X.三合會局)}）`,
      `${B}加上你命中的${BRANCHES[t1]}、${BRANCHES[t2]}，湊齊〈地支三合〉${ELEM[el]}局三支；${elemWhy(ana, el, ana.scores[el])}。`);
  }
  const mg = MEET_OF[gz.branch];
  const others = mg.地支.filter(b => b !== gz.branch);
  if (others.every(b => natalBr.includes(b))) {
    const el = mg.e, good = ana.scores[el] > 0;
    add(`三會會局：${B}＋你命中${others.map(b => BRANCHES[b]).join('、')} 三會${ELEM[el]}方（力量最強，${good ? '喜' : '忌'}）`, good ? X.三會會局 : -X.三會會局,
      `其他評分：三會會局 = ${X.三會會局}（${signed(good, X.三會會局)}）`,
      `${B}加上你命中的${others.map(b => BRANCHES[b]).join('、')}，湊齊〈地支三會〉${ELEM[el]}方三支；${elemWhy(ana, el, ana.scores[el])}。`);
  }

  // (4) 三刑會齊（寅巳申／丑戌未）
  for (const g of XING_FULL_GROUPS) {
    if (g.地支.includes(gz.branch)) {
      const rest = g.地支.filter(b => b !== gz.branch);
      if (rest.every(b => natalBr.includes(b)))
        add(`三刑會齊：${B}＋你命中${rest.map(b => BRANCHES[b]).join('、')}（${g.名稱.split('（')[0]}），諸事宜緩`, X.三刑會齊,
          `其他評分：三刑會齊 = ${X.三刑會齊}`,
          `${B}加上你命中的${rest.map(b => BRANCHES[b]).join('、')}，湊齊〈相刑〉表${g.名稱}三支；與各柱的相刑分數另外照計。`);
    }
  }

  // (5) 天干關係
  const DS = STEMS[chart.day.stem];
  if (isStemCombine(gz.stem, chart.day.stem)) add(`天干五合：${S} 合你的日主 ${DS}`, X.天干五合日主,
    `其他評分：天干五合日主 = ${X.天干五合日主}`, `${S}、${DS}列於〈天干五合〉表；只看與日主（日干）的五合。`);
  if (gz.stem === chart.day.stem && gz.branch === chart.day.branch) add('伏吟：與你的日柱相同，宜靜不宜動', X.伏吟日柱,
    `其他評分：伏吟日柱 = ${X.伏吟日柱}`, `${S}${B}與你的日柱${DS}${BRANCHES[chart.day.branch]}干支完全相同。`);
  if (controls(se, ana.dmE) && isClash(gz.branch, chart.day.branch))
    add('天剋地沖：天干剋日主、地支又沖日支，壓力沉重', X.天剋地沖日柱,
      `其他評分：天剋地沖日柱 = ${X.天剋地沖日柱}`,
      `${S}（${ELEM[se]}）剋你的日主${DS}（${ELEM[ana.dmE]}），同時${B}沖你的日支${BRANCHES[chart.day.branch]}；與上方「六沖」分數另外照計。`);
  return R;
}

// 流日模式下每天另加的流月因素（半值，讓不同月份的日子可以互相比較）
function monthFactors(gzm, chart, ana) {
  const F = [];
  const push = (t, v, basis, explain) => F.push({ t, v, basis, explain });
  const H = 流月半值;
  const MS = STEMS[gzm.stem], MB = BRANCHES[gzm.branch], DB = BRANCHES[chart.day.branch], YB = BRANCHES[chart.year.branch];
  const why = `這一天落在${MS}${MB}月；流日模式下每天都加上當月的影響，讓不同月份的日子可以互相比較`;
  const mse = STEM_ELEM[gzm.stem];
  const bf = branchFavScore(gzm.branch, ana);
  push(`流月天干 ${MS}（${ELEM[mse]}）— 你的${REL_LABEL[relOf(ana.dmE, mse)]}${ana.scores[mse] > 0 ? '，為喜' : '，為忌'}（半值）`, ana.scores[mse] * H.五行倍率,
    `${favBasis(ana, mse)}；× 流月半值.五行倍率 ${H.五行倍率} → ${ana.scores[mse] * H.五行倍率}`,
    `${why}，五行喜忌只算一半。流月天干${MS}屬${ELEM[mse]}，${elemWhy(ana, mse, ana.scores[mse])}。`);
  push(`流月地支 ${MB}（${ELEM[bf.e]}）— 你的${REL_LABEL[relOf(ana.dmE, bf.e)]}${bf.v > 0 ? '，為喜' : bf.v < 0 ? '，為忌' : ''}${bf.note}（半值）`, bf.v * H.五行倍率,
    `${favBasis(ana, bf.e)}${bf.v !== ana.scores[bf.e] ? `；濕燥土：${MB}＝${濕燥土[MB]} → 歸零` : ''}；× 流月半值.五行倍率 ${H.五行倍率} → ${bf.v * H.五行倍率}`,
    `${why}，五行喜忌只算一半。流月地支${MB}以本氣${ELEM[bf.e]}計，${elemWhy(ana, bf.e, bf.v)}。`);
  if (isClash(gzm.branch, chart.day.branch)) push(`流月六沖：${MB} 沖你的日柱 ${DB}`, H.沖日柱,
    `流月半值：沖日柱 = ${H.沖日柱}`, `${why}。月支${MB}與你的日支${DB}列於〈地支六沖〉表，整個月每天都計。`);
  if (isClash(gzm.branch, chart.year.branch)) push(`流月六沖：${MB} 沖你的年柱（生肖）${YB}`, H.沖年柱,
    `流月半值：沖年柱 = ${H.沖年柱}`, `${why}。月支${MB}與你的年支（生肖）${YB}列於〈地支六沖〉表，整個月每天都計。`);
  if (isCombine(gzm.branch, chart.day.branch)) push(`流月六合：${MB} 合你的日柱 ${DB}`, H.合日柱,
    `流月半值：合日柱 = ${H.合日柱}`, `${why}。月支${MB}與你的日支${DB}列於〈地支六合〉表，整個月每天都計。`);
  if (isCombine(gzm.branch, chart.year.branch)) push(`流月六合：${MB} 合你的年柱 ${YB}`, H.合年柱,
    `流月半值：合年柱 = ${H.合年柱}`, `${why}。月支${MB}與你的年支（生肖）${YB}列於〈地支六合〉表，整個月每天都計。`);
  return F;
}

const sumOf = R => R.reduce((s, x) => s + x.v, 0);

// 逐日評分（流日）：當日干支因素 ＋ 流月半值因素
function rateDay(y, m, d, chart, ana) {
  const gz = dayGZ(jdnOf(y, m, d));
  const lam = sunLon(jdLocal(y, m, d, 12));
  const gy = gzYearNum(y, m, lam);
  const gzy = yearGZ(gy), gzm = monthGZ(lam, gzy.stem);
  // 當天是否交節氣（黃經跨過 15° 的倍數）
  const k0 = Math.floor(sunLon(jdLocal(y, m, d, 0)) / 15), k1 = Math.floor(sunLon(jdLocal(y, m, d, 24)) / 15);
  const term = k0 !== k1 ? TERMS[(k0 + 1) % 24] : null;

  const R = pillarFactors(gz, chart, ana, '當日');
  for (const f of monthFactors(gzm, chart, ana)) R.push(f);
  const score = sumOf(R);
  const band = bandOf(score);
  const marks = computeMarks(gz, ana, '日');
  return { score, band, gz, gzy, gzm, term, chong: (gz.branch + 6) % 12, reasons: R, marks };
}

/* ---------- 流月（節氣月：立春起為寅月） ---------- */

const JIE = k => TERMS[(21 + 2 * k) % 24];   // 第 k 個節：0 立春、1 驚蟄 … 11 小寒

// 干支年 gy 第 k 個節的交節時刻（儒略日）
function termJD(gy, k) {
  const approx = jdLocal(gy, 2, 4, 0) + 30.44 * k;
  return crossJD(approx - 20, mod(315 + 30 * k, 360), 1);
}
const jdToDate = jd => new Date((jd - 2440587.5) * 86400000);
const md = dt => `${dt.getMonth() + 1}/${dt.getDate()}`;
const hm = dt => `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
// 交節當天的歸屬與流日一致：以當地正午判斷（中午前交節→當天算新月，中午後→隔天才算）
const firstDay = dt => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + (dt.getHours() >= 12 ? 1 : 0));

function rateMonth(gy, k, chart, ana) {
  const gzy = yearGZ(gy);
  const gzm = { stem: mod((gzy.stem % 5) * 2 + 2 + k, 10), branch: (k + 2) % 12 };
  const at = jdToDate(termJD(gy, k));
  const nextAt = jdToDate(termJD(k < 11 ? gy : gy + 1, k < 11 ? k + 1 : 0));
  const from = firstDay(at), nf = firstDay(nextAt);
  const to = new Date(nf.getFullYear(), nf.getMonth(), nf.getDate() - 1);
  const R = pillarFactors(gzm, chart, ana, '流月');
  const score = sumOf(R);
  return { gy, k, gzy, gzm, at, nextAt, from, to, score, band: bandOf(score), reasons: R,
    marks: computeMarks(gzm, ana, '月'), chong: (gzm.branch + 6) % 12 };
}

/* ---------- 流年（干支年：立春到下一個立春前） ---------- */

function rateYear(gy, chart, ana, luck) {
  const gzy = yearGZ(gy);
  const at = jdToDate(termJD(gy, 0)), nextAt = jdToDate(termJD(gy + 1, 0));
  const from = firstDay(at), nf = firstDay(nextAt);
  const to = new Date(nf.getFullYear(), nf.getMonth(), nf.getDate() - 1);
  const R = pillarFactors(gzy, chart, ana, '流年');
  // 這一年所走的大運（以年中判斷）
  const lq = luckAt(luck, new Date(from.getFullYear(), from.getMonth() + 6, 1));
  if (lq) for (const f of yearLuckFactors(gzy, lq, ana)) R.push(f);
  const score = sumOf(R);
  const marks = computeMarks(gzy, ana, '年');
  const jm = jobYearMark(gzy, lq, ana);
  if (jm) marks.push(jm);
  // 太歲（流年地支 vs 你的生肖）：只標示不另計分（六沖已計入上方分數）
  if (gzy.branch === chart.year.branch)
    marks.unshift({ i: '☯', t: '犯太歲（本命年）', d: `流年地支${BRANCHES[gzy.branch]}與你的生肖相同（值太歲），傳統上宜低調穩守，少做重大變動。` });
  else if (isClash(gzy.branch, chart.year.branch))
    marks.unshift({ i: '☯', t: '沖太歲', d: `流年地支${BRANCHES[gzy.branch]}沖你的生肖${BRANCHES[chart.year.branch]}，主變動、奔波；六沖已計入分數。` });
  return { gy, gzy, at, from, to, score, band: bandOf(score), reasons: R, marks, lq, chong: (gzy.branch + 6) % 12 };
}

// 歲運互動（流年 × 大運）：權重見〈歲運互動〉
function yearLuckFactors(gzy, lq, ana) {
  const F = [];
  const push = (t, v, basis, explain) => F.push({ t, v, basis, explain });
  const S = 歲運互動;
  const L = `${STEMS[lq.stem]}${BRANCHES[lq.branch]}`;
  const Y = `${STEMS[gzy.stem]}${BRANCHES[gzy.branch]}`;
  const why = `這一年（以年中判斷）走 ${L} 大運`;
  // (1) 歲運並臨：流年干支與大運相同，流年五行力量加重
  if (gzy.stem === lq.stem && gzy.branch === lq.branch) {
    const a = ana.scores[STEM_ELEM[gzy.stem]], b = branchFavScore(gzy.branch, ana).v;
    const v = (a + b) * S.並臨倍率;
    push(`歲運並臨：流年與大運同為 ${L}，吉凶加重（流年五行再計半值）`, v,
      `（天干喜忌 ${a} ＋ 地支喜忌 ${b}）× 歲運互動.並臨倍率 ${S.並臨倍率} → ${v}`,
      `${why}，與流年 ${Y} 干支完全相同，同一組五行力量疊加，所以流年天干、地支的喜忌再加算一半。`);
  }
  // (2) 歲運相沖
  if (isClash(gzy.branch, lq.branch)) {
    if (isStemClash(gzy.stem, lq.stem)) push(`歲運天剋地沖：流年 ${Y} 與大運 ${L} 天干相沖、地支六沖，變動劇烈`, S.天剋地沖,
      `歲運互動：天剋地沖 = ${S.天剋地沖}`, `${why}。${STEMS[gzy.stem]}、${STEMS[lq.stem]}列於〈天干相沖〉表，${BRANCHES[gzy.branch]}、${BRANCHES[lq.branch]}列於〈地支六沖〉表，兩者同時成立。`);
    else push(`歲運相沖：流年 ${BRANCHES[gzy.branch]} 沖大運 ${BRANCHES[lq.branch]}，大環境不穩`, S.地支相沖,
      `歲運互動：地支相沖 = ${S.地支相沖}`, `${why}。${BRANCHES[gzy.branch]}、${BRANCHES[lq.branch]}列於〈地支六沖〉表（天干不相沖）。`);
  }
  // (3) 流年＋大運＋命中地支湊成三合／三會（命中自己已湊齊兩支者，已在 pillarFactors 計分，不重複）
  const natalBr = ana.natal.map(n => n.p.branch);
  const pool = natalBr.concat([lq.branch]);
  const check = (grp, el, full, name, w) => {
    const others = grp.filter(b => b !== gzy.branch);
    if (lq.branch === gzy.branch || !others.includes(lq.branch)) return;
    if (others.every(b => natalBr.includes(b))) return;
    if (!others.every(b => pool.includes(b))) return;
    const good = ana.scores[el] > 0;
    const natalPart = others.filter(b => b !== lq.branch).map(b => BRANCHES[b]).join('、');
    push(`歲運${name}：流年 ${BRANCHES[gzy.branch]}＋大運 ${BRANCHES[lq.branch]}＋你命中${natalPart} ${full}${ELEM[el]}（${good ? '喜' : '忌'}）`, good ? w : -w,
      `歲運互動：${name} = ${w}（${signed(good, w)}）`,
      `${why}。流年${BRANCHES[gzy.branch]}、大運${BRANCHES[lq.branch]}加上你命中的${natalPart}，湊齊〈地支${name}〉${ELEM[el]}三支；${elemWhy(ana, el, ana.scores[el])}。` +
      '（只靠命中地支就能湊齊的，已在上方計分，這裡不重複。）');
  };
  check([gzy.branch].concat(trineOthers(gzy.branch)), TRINE_OF[gzy.branch].e, '會成', '三合', S.三合);
  const mg = MEET_OF[gzy.branch];
  check(mg.地支, mg.e, '三會', '三會', S.三會);
  return F;
}

// 宜轉職流年（講義 8.4）：身強→財＋官殺流年；身弱看大運：幫身→財＋官殺，不幫身→比劫＋印
function jobYearMark(gzy, lq, ana) {
  const T = tenGodElems(ana.dmE);
  let set, why;
  if (ana.strongLike) { set = [T.wealth, T.officer]; why = `${ana.modeLabel}，宜財＋官殺流年`; }
  else {
    if (!lq) return null;   // 身弱須看大運；無大運資料則不判斷
    if (lq.good) { set = [T.wealth, T.officer]; why = `${ana.modeLabel}但此年走幫身的 ${STEMS[lq.stem]}${BRANCHES[lq.branch]} 大運（五行平衡），與身強同論，宜財＋官殺流年`; }
    else { set = [T.peer, T.res]; why = `${ana.modeLabel}且此年走不幫身的 ${STEMS[lq.stem]}${BRANCHES[lq.branch]} 大運，宜比劫＋印流年`; }
  }
  const sE = STEM_ELEM[gzy.stem], bE = BRANCH_ELEM[gzy.branch];
  if (!set.includes(sE) || !set.includes(bE)) return null;   // 天干、地支本氣皆屬該組五行才標
  return { i: '🧭', t: '宜轉職流年', d: `${why}（${set.map(e => ELEM[e]).join('、')}）；今年 ${STEMS[gzy.stem]}${BRANCHES[gzy.branch]} 干支為${ELEM[sE]}、${ELEM[bE]}，適合規劃轉職、換跑道（講義 8.4）。` };
}

// 某日所在的干支年與節氣月序
function monthIndexOf(y, m, d) {
  const lam = sunLon(jdLocal(y, m, d, 12));
  return { gy: gzYearNum(y, m, lam), k: Math.floor(mod(lam - 315, 360) / 30) };
}


/* ================= 5. 主題標記 ================= */

// U＝'日'（流日）、'月'（流月）或 '年'（流年）
function computeMarks(gz, ana, U = '日') {
  const M = [];
  const dm = ana.dmE, T = tenGodElems(dm);
  const sE = STEM_ELEM[gz.stem], bMain = BRANCH_ELEM[gz.branch];
  const hid = HIDDEN[gz.branch].map(([s]) => STEM_ELEM[s]);
  const hasW = hid.includes(T.wealth), hasO = hid.includes(T.out), hasOf = hid.includes(T.officer);

  // 財旺：干支同帶食傷＋財（或雙財），食傷生財
  if ((sE === T.out || sE === T.wealth) && (hasO || hasW) && (sE === T.wealth || hasW))
    M.push({ i: '💰', t: `財旺流${U}`, d: `干支同帶食傷＋財，得財機會${U}。催財動作：財位水缸換水、清潔財位擺件、修剪整理植栽。` });

  // 官旺：天干官殺＋地支藏官殺（木日主：辰為濕土生金亦計）
  if (sE === T.officer && (hasOf || (T.officer === 3 && gz.branch === 4)))
    M.push({ i: '💼', t: `官旺流${U}`, d: '官殺能量旺，適合求職、面試、提案、開會。可整理事業位擺件、坐事業方位辦公。' + (T.officer === 3 && gz.branch === 4 ? '（辰為濕土可生金）' : '') });

  // 轉職好時機：天干官殺 × 地支本氣財
  if (sE === T.officer && bMain === T.wealth)
    M.push({ i: '🔄', t: '轉職好時機', d: `天干官殺 × 地支財，求職、轉職、談薪的${U === '日' ? '好日子' : '好時段'}。` });

  // 破財警示：命中財星被沖、被合絆（講義 7.8）
  const pr = [];
  for (const { name, p } of ana.natal) {
    if (BRANCH_ELEM[p.branch] === T.wealth) {
      if (isClash(gz.branch, p.branch)) pr.push(`${BRANCHES[gz.branch]}沖你${name}的財星${BRANCHES[p.branch]}`);
      if (isCombine(gz.branch, p.branch)) pr.push(`${BRANCHES[gz.branch]}合絆你${name}的財星${BRANCHES[p.branch]}`);
    }
    if (STEM_ELEM[p.stem] === T.wealth) {
      if (isStemCombine(gz.stem, p.stem)) pr.push(`${STEMS[gz.stem]}合絆你${name}天干的財星${STEMS[p.stem]}`);
      if (isClash(gz.branch, p.branch)) pr.push(`${BRANCHES[gz.branch]}沖你${name}財星${STEMS[p.stem]}的根基`);
    }
  }
  if (pr.length) M.push({ i: '💸', t: `破財警示${U}`, d: pr.join('；') + '。宜避免重大財務決定；可「主動破財」花在刀口上：保本投資、提前還貸、汰舊換新、捐款行善、進修學習。' });

  // 保健標記只用於流日、流月（講義第九章為流日規則；套到整年太籠統，流年不標）
  if (U === '年') return xingAndFanyin(M, gz, ana);

  // 保健日一：當日干支皆為日主本氣（日主過旺）
  if (sE === dm && bMain === dm)
    M.push({ i: '🩺', t: `保健${U}（日主過旺）`, d: `${ELEM[dm]}氣過旺，過度剋${ELEM[T.wealth]}。${保健_日主過旺[ELEM[dm]]}。` });

  // 保健日二：剋命盤最弱五行的旺日（含特例干支）
  const w = ana.weakest, H = 保健_最弱五行受剋[ELEM[w]];
  if (ELEM[sE] === H.剋者 && (H.地支.includes(BRANCHES[gz.branch]) || H.特例.includes(STEMS[gz.stem] + BRANCHES[gz.branch])))
    M.push({ i: '🌿', t: `保健${U}（最弱的${ELEM[w]}受剋）`, d: H.建議 });
  return xingAndFanyin(M, gz, ana);
}

// 相刑、反吟沖柱標記（流日／流月／流年共用）
function xingAndFanyin(M, gz, ana) {
  // 相刑：依類型歸併，分行說明（類型性質 × 受刑宮位 × 該柱十神）
  const xg = new Map();
  for (const { name, p } of ana.natal) {
    const t = xingType(gz.branch, p.branch);
    if (!t) continue;
    if (!xg.has(t)) xg.set(t, []);
    xg.get(t).push({ name, b: p.branch });
  }
  for (const [t, hits] of xg) {
    hits.sort((a, b) => (a.name === '日柱' ? 0 : 1) - (b.name === '日柱' ? 0 : 1));   // 日柱最切身，排最前
    const info = XING_BY_NAME[t], self = t === '自刑';
    // 巳申同時成立六合（會另出一條加分理由），須註明刑合並見，否則兩條看似矛盾
    const combo = h => (gz.branch === 5 && h.b === 8) || (gz.branch === 8 && h.b === 5) ? '（刑合並見，先合後刑）' : '';
    const head = self
      ? `${BRANCHES[gz.branch]} 與你的${hits.map(h => h.name).join('、')} ${BRANCHES[gz.branch]} 同支自刑`
      : `${BRANCHES[gz.branch]} 刑你的` + hits.map(h => `${h.name} ${BRANCHES[h.b]}${combo(h)}`).join('、');
    // 三刑會齊（分數已在 pillarFactors 另計，這裡只補說明）
    const grp = info.三刑會齊 ? info.地支.map(branchIdx) : null;
    const full = grp && grp.filter(b => b !== gz.branch).every(b => ana.natal.some(n => n.p.branch === b));
    const nature = (full ? '三刑會齊，刑力最重；' : '') + info.性質 + (self ? 自刑事象[BRANCHES[gz.branch]] : '');
    const lines = hits.map(h => {
      const r = relOf(ana.dmE, BRANCH_ELEM[h.b]);
      return `<span class="xl">${h.name}：${受刑宮位[h.name]} —— ${BRANCHES[h.b]}為你的${REL_LABEL[r]}，${受刑十神[REL_LABEL[r]]}。</span>`;
    }).join('');
    M.push({ i: '⚠', t: self ? `自刑（${BRANCHES[gz.branch]}${BRANCHES[gz.branch]}）` : t,
      d: `<span class="xl">${head}</span><span class="xl">性質：${nature}</span>${lines}<span class="xl">宜忌：${info.宜忌}</span>` });
  }

  // 反吟沖柱（天剋地沖）：天干相沖 且 地支六沖，逐柱檢查
  const fy = [];
  for (const { name, p } of ana.natal)
    if (isStemClash(gz.stem, p.stem) && isClash(gz.branch, p.branch))
      fy.push(`${STEMS[gz.stem]}${BRANCHES[gz.branch]} 天剋地沖你的${name} ${STEMS[p.stem]}${BRANCHES[p.branch]}`);
  if (fy.length) M.push({ i: '⚡', t: `反吟沖柱（天剋地沖）${fy.length > 1 ? `×${fy.length}` : ''}`,
    d: fy.join('；') + '。天干相沖＋地支六沖，主動盪、意外、爭執、關係破裂，重大事宜（簽約、開刀、遠行）宜避開；沖多柱者尤重。' });
  return M;
}


/* ================= 6. 擇工作日（討論整理，非講義原文；規則見 rules.js 第六節） ================= */

const stemTen   = (ana, s) => REL_LABEL[relOf(ana.dmE, STEM_ELEM[s])];
const branchTen = (ana, b) => REL_LABEL[relOf(ana.dmE, BRANCH_ELEM[b])];
const bandIdx   = cn => BAND.findIndex(x => x.cn === cn);

// 某天是不是上班日（mode 見〈上班制度〉）
//   週休：週一到週五且不在〈國定假日〉，或列在〈補班日〉；排班：每一天都是
function workdayInfo(y, m, d, mode = '週休') {
  const key = `${m}/${d}`;
  const hol = 國定假日[y] && 國定假日[y][key];
  if (mode === '排班') return { work: true, why: hol || '' };
  if (hol) return { work: false, why: hol };
  if (補班日[y] && 補班日[y][key]) return { work: true, why: 補班日[y][key] };
  const wd = new Date(y, m - 1, d).getDay();
  return { work: wd >= 1 && wd <= 5, why: wd === 0 || wd === 6 ? '週末' : '' };
}

// 第 0 步：大運定方向（講義第六章、7.4、8.4）
function pickDirection(ana, lq) {
  const L = lq ? `${STEMS[lq.stem]}${BRANCHES[lq.branch]}` : '';
  if (ana.strongLike) return { key: '發展', why: `你是${ana.modeLabel}，喜洩剋` };
  if (lq && lq.good) return { key: '發展', why: `你是${ana.modeLabel}，但這個月走幫身的 ${L} 大運（五行平衡），與身強同論` };
  if (lq) return { key: '幫身', why: `你是${ana.modeLabel}，且這個月走不幫身的 ${L} 大運` };
  return { key: '幫身', why: `你是${ana.modeLabel}${ana.mode === 'congQiang' ? '（喜幫扶）' : '，這個月沒有大運資料，先求穩'}` };
}

// 第 3 步：這一天有哪些事象（只標事情的類別，不再扣分）
function dayEvents(r, chart, ana) {
  const E = [];
  const S = STEMS[r.gz.stem], B = BRANCHES[r.gz.branch];
  const fy = r.marks.find(x => x.i === '⚡');
  if (fy) E.push({ 事象: '反吟沖柱', 否決: true, 內容: fy.t });
  if (isClash(r.gz.branch, chart.day.branch)) E.push({ 事象: '沖日柱', 否決: true, 內容: `${B}沖日柱${BRANCHES[chart.day.branch]}` });
  // 相刑：依類型歸併；刑到日柱、年柱、月柱為否決，只刑到時柱降為提醒
  const xg = new Map();
  for (const { name, p } of ana.natal) {
    const t = xingType(r.gz.branch, p.branch);
    if (!t) continue;
    const k = t === '自刑' ? '自刑' : t.split('（')[0];
    if (!xg.has(k)) xg.set(k, []);
    xg.get(k).push(name);
  }
  for (const [k, names] of xg) {
    const strong = names.some(n => n !== '時柱');
    E.push({ 事象: k, 否決: strong, 內容: `${B}刑${names.join('、')}${strong ? '' : '（只刑到時柱，降為提醒）'}` });
  }
  // 〔通則〕傷官見官：天干官殺、地支本氣食傷
  if (stemTen(ana, r.gz.stem) === '官殺' && branchTen(ana, r.gz.branch) === '食傷')
    E.push({ 事象: '傷官見官', 否決: true, 內容: `${S}是官殺、${B}是食傷〔通則〕` });
  return E;
}

// 某天落在名次條件的第幾名（都不符合＝最後）
function tierOf(tiers, day) {
  const ok = (list, ten) => !list || list.includes(ten);
  const i = tiers.findIndex(t => ok(t.天干, day.sT) && ok(t.地支, day.bT) &&
    (!t.干或支 || t.干或支.includes(day.sT) || t.干或支.includes(day.bT)));
  return i < 0 ? tiers.length : i;
}

// 一個月的擇工作日結果；today（可省略）之前的日子不列入；mode 見〈上班制度〉
function pickWorkDays(y, m, chart, ana, luck, today, mode = '週休') {
  const lq = luckAt(luck, new Date(y, m - 1, 15));
  const dir = pickDirection(ana, lq);
  const n = new Date(y, m, 0).getDate();
  const days = [], off = [];
  let past = 0;
  for (let d = 1; d <= n; d++) {
    const wi = workdayInfo(y, m, d, mode);
    if (!wi.work) { if (wi.why !== '週末') off.push({ d, why: wi.why }); continue; }
    if (today && new Date(y, m - 1, d) < today) { past++; continue; }
    const r = rateDay(y, m, d, chart, ana);
    days.push({ y, m, d, r, ev: dayEvents(r, chart, ana), sT: stemTen(ana, r.gz.stem), bT: branchTen(ana, r.gz.branch) });
  }
  const byRank = tiers => (a, b) => tierOf(tiers, a) - tierOf(tiers, b) || b.r.score - a.r.score || a.d - b.d;
  const tasks = 要做的事.map(task => {
    const lv = 事件等級[task.等級];
    const minCls = bandIdx(lv.最低等級), recCls = bandIdx(lv.建議等級);
    const tiers = task.排名[dir.key];
    const rec = [], backup = [], vetoed = [];
    for (const day of days) {
      if (day.r.band.cls > minCls) continue;                                    // 第 2 步：總分沒達門檻
      const by = day.ev.filter(e => e.否決 && task.否決.includes(e.事象));
      if (by.length) { vetoed.push({ day, by }); continue; }                    // 第 3 步：事象否決
      (day.r.band.cls <= recCls ? rec : backup).push(day);
    }
    rec.sort(byRank(tiers)); backup.sort(byRank(tiers));
    return { task, lv, tiers, rec, backup, vetoed, tierOf: day => tierOf(tiers, day) };
  });
  const byLow = (a, b) => a.r.score - b.r.score || a.d - b.d;
  const bad = days.filter(x => x.r.band.cls >= bandIdx('凶')).sort(byLow);
  // 請假避事（見 rules.js〈請假避事〉）：週休看全年額度；排班只排優先順序，休哪幾天由本人依自己的安排決定
  let leave, yl = null;
  if (mode === '排班') leave = bad;
  else { yl = yearLeave(y, chart, ana); leave = bad.filter(x => yl.pick.has(`${m}/${x.d}`)); }
  const rest = bad.filter(x => !leave.includes(x));                         // 其餘凶日（沒進額度）
  const selfClash = days.filter(x => x.ev.some(e => e.事象 === '沖日柱') && !leave.includes(x));
  const hasHoliday = mode === '排班' || !!國定假日[y];   // 排班制不看假日表
  return { y, m, mode, lq, dir, days, off, past, tasks, bad, leave, rest, year: yl, selfClash, hasHoliday };
}

// 週休：y 年所有上班日中總分最差（凶以下）的 請假避事.週休每年天數 天；同一張命盤同一年只算一次
const yearLeaveCache = new WeakMap();
function yearLeave(y, chart, ana) {
  let c = yearLeaveCache.get(chart);
  if (!c) yearLeaveCache.set(chart, c = {});
  if (c[y]) return c[y];
  const all = [];
  for (let dt = new Date(y, 0, 1); dt.getFullYear() === y; dt.setDate(dt.getDate() + 1)) {
    const m = dt.getMonth() + 1, d = dt.getDate();
    if (!workdayInfo(y, m, d, '週休').work) continue;
    const r = rateDay(y, m, d, chart, ana);
    if (r.band.cls >= bandIdx('凶')) all.push({ m, d, score: r.score });
  }
  all.sort((a, b) => a.score - b.score || a.m - b.m || a.d - b.d);
  const top = all.slice(0, 請假避事.週休每年天數), byMonth = Array(13).fill(0);   // byMonth[1..12]：各月分到幾天
  for (const x of top) byMonth[x.m]++;
  return c[y] = { pick: new Set(top.map(x => `${x.m}/${x.d}`)), bad: all.length, byMonth };
}

// 請假候選：從 start 起 請假候選.期間月數 個月（規則見 rules.js〈請假候選〉）
function leaveCandidates(chart, ana, luck, start, mode = '週休') {
  const C = 請假候選;
  const end = new Date(start.getFullYear(), start.getMonth() + C.期間月數, start.getDate());
  const all = [];
  for (let dt = new Date(start.getFullYear(), start.getMonth(), start.getDate()); dt < end; dt.setDate(dt.getDate() + 1)) {
    const y = dt.getFullYear(), m = dt.getMonth() + 1, d = dt.getDate();
    const wi = workdayInfo(y, m, d, mode);
    const r = rateDay(y, m, d, chart, ana);
    all.push({ y, m, d, r, work: wi.work, off: wi.why, fy: r.marks.find(x => x.i === '⚡') || null });
  }
  const worst = bandIdx('大凶');
  const work = all.filter(x => x.work);
  const byLow = (a, b) => a.r.score - b.r.score || a.y - b.y || a.m - b.m || a.d - b.d;
  const fanyin = work.filter(x => x.fy && x.r.band.cls === worst);
  const lowest = work.filter(x => !x.fy && x.r.band.cls === worst).sort(byLow).slice(0, C.最低分列出天數);

  // 補運旅行：每天都落在補運五行的流月；出發、回程達最低等級且沒有反吟
  const okEnd = x => x.r.band.cls <= bandIdx(C.出發回程最低等級) && !x.fy;
  const targetOf = x => remedyPlan(ana, (q => q ? { cur: q } : null)(luckAt(luck, new Date(x.y, x.m - 1, x.d)))).els;
  // 每個流月留兩個方案：請假最少（同樣少則旅程長、出發回程分數高）、最划算（不用請假的天數最多）
  const better = {
    少請假: (t, c) => t.leave.length - c.leave.length || c.len - t.len || c.minEnd - t.minEnd,
    最划算: (t, c) => (c.len - c.leave.length) - (t.len - t.leave.length) || t.leave.length - c.leave.length || c.minEnd - t.minEnd,
  };
  const trips = new Map();
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    if (!okEnd(a)) continue;
    const els = targetOf(a);
    for (let len = C.旅行最短天數; len <= C.旅行最長天數 && i + len - 1 < all.length; len++) {
      const span = all.slice(i, i + len);
      if (!span.every(x => els.includes(BRANCH_ELEM[x.r.gzm.branch]))) break;   // 超出補運五行的流月就停
      const b = span[span.length - 1];
      if (!okEnd(b)) continue;
      const leave = span.filter(x => x.work);
      const t = { from: a, to: b, len, leave, els, monthE: BRANCH_ELEM[a.r.gzm.branch],
        fyIn: span.filter(x => x.fy), minEnd: Math.min(a.r.score, b.r.score) };
      const key = `${monthIndexOf(a.y, a.m, a.d).gy}-${a.r.gzm.branch}`;
      if (!trips.has(key)) trips.set(key, {});
      const slot = trips.get(key);
      for (const k in better) if (!slot[k] || better[k](t, slot[k]) < 0) slot[k] = t;
    }
  }
  const years = [...new Set(all.map(x => x.y))];
  return { start, end, mode, fanyin, lowest, trips: [...trips.values()], noHoliday: mode === '排班' ? [] : years.filter(y => !國定假日[y]) };
}
