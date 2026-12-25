'use strict';
/* =====================================================================
   八字擇日曆 · 畫面
   ---------------------------------------------------------------------
   負責顯示命盤、月曆、詳情與出生資料表單；計算都交給 logic.js。
   ===================================================================== */

const DOW=['一','二','三','四','五','六','日'];

/* ================= 狀態與儲存 ================= */
const KEY='bazi-profiles';
let store={list:[],active:0};
let profile=null,chart=null,ana=null,luck=null,editing=-1;
let cal={y:0,m:0},selected=null;
let view='day',mcal={gy:0},selM=null;                    // view：'day' 流日／'month' 流月／'year' 流年
let ycal={start:0},selY=null;
let pcal={y:0,m:0};                                          // 擇工作日目前顯示的月份
const $=id=>document.getElementById(id);
const saveStore=()=>localStorage.setItem(KEY,JSON.stringify(store));
const profLabel=p=>`${p.date} 出生${p.time?`（${p.time}）`:''}${p.gender?p.gender==='M'?'・男':'・女':''}`;

/* ================= 顯示：命盤 ================= */
function stemCell(s){const e=STEM_ELEM[s];
  return`<span class="ch e${e}">${STEMS[s]}</span><div class="sub">屬${ELEM[e]}</div>`;}
function branchCell(b,zodiac){const e=BRANCH_ELEM[b];
  return`<span class="ch e${e}">${BRANCHES[b]}</span><div class="sub">屬${ELEM[e]}${zodiac?` · 生肖${ZODIAC[b]}`:''}</div>`;}
function renderChart(){
  const c=chart,a=ana;
  const pcols=[['年柱',c.year,true],['月柱',c.month,false],['日柱',c.day,false],['時柱',c.hour,false]]
    .map(([t,p,z])=>`<div class="pillar"><div class="pt">${t}</div>${
      p?stemCell(p.stem)+(t==='日柱'?'<div class="dm-tag">日主</div>':'')+
        '<div style="height:6px"></div>'+branchCell(p.branch,z)
       :'<span class="ch" style="color:var(--muted)">—</span><div class="sub">時辰不詳</div>'}</div>`).join('');
  const favTxt=a.fav.map(e=>`<span class="chip e${e}">喜 ${ELEM[e]}</span>`).join('');
  const unfTxt=a.unfav.map(e=>`<span class="chip" style="opacity:.75">忌 ${ELEM[e]}</span>`).join('');
  const wetNote=(a.dmE===3&&!a.strongLike)?'<div class="hint">你是金日主且喜土：只有辰、丑（濕土）能生金；未、戌為燥土不生金，評分已自動區分。</div>':'';
  const congNote=a.mode==='congQiang'?'<div class="note">你的命局幫扶極多，判為<b>從強格</b>：順其強勢，喜印、比劫（與一般身強相反）。從格判斷各派差異大，宜再請專業確認。</div>'
    :a.mode==='congRuo'?'<div class="note">你的命局幫扶極少，判為<b>從弱格</b>：順其弱勢，喜食傷、財、官殺（與一般身弱相反）。從格判斷各派差異大，宜再請專業確認。</div>':'';
  const maxd=Math.max(...a.dist);
  const bars=[0,1,2,3,4].map(e=>`<div class="bar-row"><span class="bl">${ELEM[e]}${e===a.weakest?'（最弱）':''}</span>
    <span class="bar-out"><i style="width:${Math.round(a.dist[e]/maxd*100)}%;background:var(--e${e})"></i></span>
    <span style="width:34px;text-align:right;color:var(--muted)">${a.dist[e].toFixed(1)}</span></div>`).join('');
  $('chartCard').innerHTML=`
    <h2>你的八字命盤 · ${STEMS[c.year.stem]}${BRANCHES[c.year.branch]}年（${ZODIAC[c.year.branch]}）</h2>
    <div class="pillars">${pcols}</div>
    <div style="font-size:14px">日主：<b class="e${a.dmE}">${STEMS[c.day.stem]}${ELEM[a.dmE]}</b>
      — <span class="chip mode">${a.modeLabel}</span>（幫扶 ${(a.ratio*100).toFixed(0)}%）</div>
    <div class="meter"><i style="width:${Math.min(100,a.ratio*100).toFixed(0)}%"></i><b></b></div>
    <div class="hint" style="margin-bottom:6px">幫扶依課程權重法：天干各5%（日主不計）、地支 年20%／月35%／日20%／時10%（以本氣計，庫成局時轉計庫藏五行）。超過中線代表身強；≥85% 或 ≤15% 判為從格。${a.ratio>=.45&&a.ratio<=.55?'你的命局接近平衡，評分依偏向的一側計算；專業論命可能另有判斷。':''}</div>
    ${a.vaultNotes.map(t=>`<div class="note">${t}</div>`).join('')}
    ${a.congBlock?`<div class="note">${a.congBlock}</div>`:''}
    ${congNote}
    <div class="chips">${favTxt}${unfTxt}</div>
    ${wetNote}
    <details class="calc"><summary>身強身弱計算明細（權重法）</summary>
      <table><tr><th>七字</th><th>五行</th><th>十神</th><th>權重</th><th>幫扶</th></tr>
      ${a.calcRows.map(k=>`<tr><td>${k.src}</td><td class="e${k.e}">${ELEM[k.e]}</td>
        <td>${REL_LABEL[relOf(a.dmE,k.e)]}</td><td class="r">${k.w}%</td>
        <td>${k.help?'<b class="pos">✓</b>':'<span class="zero">✗</span>'}</td></tr>`).join('')}
      <tr><td colspan="3"><b>幫扶合計</b></td><td class="r"><b>${a.support}%</b></td>
        <td>／${a.total}% ＝ ${(a.ratio*100).toFixed(0)}%</td></tr></table>
    </details>
    <div class="bars">${bars}</div>`;
}

/* ================= 顯示：大運 ================= */
function fmtAge(x){const y=Math.floor(x),m=Math.round((x-y)*12);return m?`${y}歲${m}個月`:`${y}歲`;}
function renderLuck(){
  if(!profile.gender){
    $('luckCard').innerHTML=`<h2>大運</h2><div class="hint">尚未輸入性別，無法排大運。請點「修改出生資料」補填性別（男逢陽年順排、陰年逆排，女相反）。</div>`;
    return;
  }
  const L=luck;
  const cells=L.list.map(q=>`<div class="luck${q===L.cur?' cur':''}">
    <b>${STEMS[q.stem]}${BRANCHES[q.branch]}</b>${Math.round(q.from)}–${Math.round(q.to)}歲
    <div class="q ${q.good?'good':'bad'}">${q.good?'有利':'辛苦'}</div></div>`).join('');
  let curTxt;
  if(!L.cur&&L.age<L.start)curTxt=`目前尚未起運（${fmtAge(L.start)} 起運）。`;
  else if(L.cur)curTxt=`目前大運：<b>${STEMS[L.cur.stem]}${BRANCHES[L.cur.branch]}</b>（${Math.round(L.cur.from)}–${Math.round(L.cur.to)}歲），屬${L.cur.good?'<b class="pos">對你有利的平衡大運</b>':'<b class="neg">較辛苦的不平衡大運</b>'}。`;
  else curTxt='已超出排出的八步大運範圍。';
  const warn=(!ana.strongLike&&L.cur&&!L.cur.good)?
    `<div class="note warn">身弱逢不平衡大運：講義提醒此段期間整體較易破財，不建議開店、創業、合夥、借貸；補運以幫身（印、比劫）為先，重大財務決定多加謹慎。</div>`:'';
  $('luckCard').innerHTML=`<h2>大運 <span style="font-size:12px;color:var(--muted)">${L.fwd?'順排':'逆排'} · ${fmtAge(L.start)}起運（依出生至節氣天數換算，3日＝1年）</span></h2>
    <div class="luckrow">${cells}</div>
    <div style="font-size:14px">${curTxt}</div>${warn}
    <div class="hint">「有利／辛苦」指該大運五行是否幫扶你的喜用神，補運方向會跟著目前大運調整（見下方開運建議）。大運不直接加減每日分數。</div>`;
}

/* ================= 顯示：五行補運與開運建議 ================= */
function renderRemedy(){
  const plan=remedyPlan(ana,luck&&profile.gender?luck:null);
  const rows=plan.els.map(e=>`<div class="adv"><b class="el e${e}">補${ELEM[e]}</b>
    <div class="row">色彩：<b>${開運指南[ELEM[e]].色彩}</b></div>
    <div class="row">開運：<b>${開運指南[ELEM[e]].開運}</b></div>
    <div class="row">方位：<b>${開運指南[ELEM[e]].方位}</b>　貴人生肖：<b>${開運指南[ELEM[e]].貴人生肖}</b></div></div>`).join('');
  const w=ana.weakest,L=缺五行補運[ELEM[w]];
  $('remedyCard').innerHTML=`<h2>五行補運與開運建議</h2>
    <div class="note">補運方向：${plan.why}</div>
    ${rows}
    <div class="adv"><b class="el e${w}">日常補最弱的${ELEM[w]}</b>
      <div class="row">日常行動：<b>${L.日常行動}</b></div>
      <div class="row">補運方位：<b>${L.補運方位}</b></div>
      <div class="row">色彩搭配：<b>${L.色彩搭配}</b></div>
      <div class="row">開運小物：<b>${L.開運小物}</b></div>
      <div class="row">避免：<b>${L.避免}</b></div></div>
    <div class="hint">依講義第五章（缺五行補運）、第六章（補運跟大運走）與 7.5 開運指南整理。</div>`;
}

/* ================= 顯示：月曆 ================= */
function renderCalendar(){
  const{y,m}=cal;
  $('calTitle').textContent=`${y}年 ${m}月`;
  $('legend').textContent=legendText('日');
  $('calGrid').classList.remove('mgrid');
  const midLam=sunLon(jdLocal(y,m,15,12));
  const gy=gzYearNum(y,m,midLam),gzy=yearGZ(gy),gzm=monthGZ(midLam,gzy.stem);
  let tai='';
  if(chart){
    if(isClash(gzy.branch,chart.year.branch))tai=' · ⚠ 今年沖太歲（沖你的生肖）';
    else if(gzy.branch===chart.year.branch)tai=' · ⚠ 今年犯太歲（本命年）';
  }
  let mSum=0;
  if(chart)for(const f of monthFactors(gzm,chart,ana))mSum+=f.v;
  $('calGzy').textContent=`${STEMS[gzy.stem]}${BRANCHES[gzy.branch]}年 ${STEMS[gzm.stem]}${BRANCHES[gzm.branch]}月（本月對你 ${mSum>0?'+':''}${mSum.toFixed(1)}）${tai}`;
  const now=new Date(),ty=now.getFullYear(),tm=now.getMonth()+1,td=now.getDate();
  const days=new Date(y,m,0).getDate();
  const lead=(new Date(y,m-1,1).getDay()+6)%7;          // 週一開始
  let html=DOW.map(d=>`<div class="dow">${d}</div>`).join('');
  for(let i=0;i<lead;i++)html+='<div class="cell dim"></div>';
  const scored=[];
  for(let d=1;d<=days;d++){
    const r=rateDay(y,m,d,chart,ana);scored.push({d,r});
    const cls=[`cell b${r.band.cls}`];
    if(y===ty&&m===tm&&d===td)cls.push('today');
    if(selected&&selected.y===y&&selected.m===m&&selected.d===d)cls.push('sel');
    const mk=r.marks.map(x=>x.i).join('');
    html+=`<div class="${cls.join(' ')}" data-d="${d}">
      <span class="dn">${d}</span> <span class="gz">${STEMS[r.gz.stem]}${BRANCHES[r.gz.branch]}</span>
      ${r.term?`<div class="term">${r.term}</div>`:''}
      <div><span class="pill">${r.band.cn}</span></div>
      ${mk?`<div class="mk">${mk}</div>`:''}</div>`;
  }
  $('calGrid').innerHTML=html;
  $('calGrid').querySelectorAll('.cell[data-d]').forEach(el=>
    el.addEventListener('click',()=>selectDay(y,m,+el.dataset.d)));
  const best=scored.filter(s=>s.r.score>=2).sort((a,b)=>b.r.score-a.r.score).slice(0,3);
  const worst=scored.filter(s=>s.r.score<=-2).sort((a,b)=>a.r.score-b.r.score).slice(0,3);
  const fmt=list=>list.map(s=>`<b>${m}月${s.d}日</b>（${s.r.band.cn}）`).join('、')||'無';
  $('bestWorst').innerHTML=`✦ 本月吉日：${fmt(best)} &nbsp;·&nbsp; ✧ 宜謹慎：${fmt(worst)}`;
}

const legendText=U=>`標記：💰財旺${U}　💼官旺${U}　🔄轉職時機　💸破財警示　🩺／🌿保健${U}　⚠相刑　⚡反吟沖柱`;
// 太歲提示（流年地支 vs 你的生肖）
function taiSui(gzy){
  if(isClash(gzy.branch,chart.year.branch))return' · ⚠ 今年沖太歲（沖你的生肖）';
  if(gzy.branch===chart.year.branch)return' · ⚠ 今年犯太歲（本命年）';
  return'';
}

/* ================= 顯示：流月（一個干支年的十二節氣月） ================= */
function renderMonths(){
  const gy=mcal.gy,gzy=yearGZ(gy);
  $('calTitle').textContent=`${gy}年`;
  const yr=rateYear(gy,chart,ana,luck);                         // 所在流年：只當背景參考，不併入流月分數
  $('calGzy').textContent=`${STEMS[gzy.stem]}${BRANCHES[gzy.branch]}年（${ZODIAC[gzy.branch]}年，立春起算）`+
    ` · 流年對你：${yr.band.cn} ${yr.score>0?'+':''}${yr.score.toFixed(1)}${taiSui(gzy)}`;
  $('legend').textContent=legendText('月');
  const grid=$('calGrid');grid.classList.add('mgrid');
  const now=new Date(),cur=monthIndexOf(now.getFullYear(),now.getMonth()+1,now.getDate());
  const list=[];let html='';
  for(let k=0;k<12;k++){
    const r=rateMonth(gy,k,chart,ana);list.push(r);
    const cls=[`cell b${r.band.cls}`];
    if(cur.gy===gy&&cur.k===k)cls.push('today');
    if(selM&&selM.gy===gy&&selM.k===k)cls.push('sel');
    const mk=r.marks.map(x=>x.i).join('');
    html+=`<div class="${cls.join(' ')}" data-k="${k}">
      <span class="mz">${BRANCHES[r.gzm.branch]}月</span> <span class="rg">${STEMS[r.gzm.stem]}${BRANCHES[r.gzm.branch]}</span>
      <div class="rg">${JIE(k)} ${md(r.from)}–${md(r.to)}</div>
      <div><span class="pill">${r.band.cn} ${r.score>0?'+':''}${r.score.toFixed(1)}</span></div>
      ${mk?`<div class="mk">${mk}</div>`:''}</div>`;
  }
  grid.innerHTML=html;
  grid.querySelectorAll('.cell[data-k]').forEach(el=>
    el.addEventListener('click',()=>selectMonth(gy,+el.dataset.k)));
  const best=list.filter(r=>r.score>=2).sort((a,b)=>b.score-a.score).slice(0,3);
  const worst=list.filter(r=>r.score<=-2).sort((a,b)=>a.score-b.score).slice(0,3);
  const fmt=l=>l.map(r=>`<b>${BRANCHES[r.gzm.branch]}月</b>（${md(r.from)}–${md(r.to)}，${r.band.cn}）`).join('、')||'無';
  $('bestWorst').innerHTML=`✦ 今年有利月份：${fmt(best)} &nbsp;·&nbsp; ✧ 宜謹慎：${fmt(worst)}`;
}

/* ================= 顯示：流月詳情 ================= */
function selectMonth(gy,k){
  selM={gy,k};
  const r=rateMonth(gy,k,chart,ana);
  const marks=r.marks.map(x=>`<div class="markline"><b>${x.i} ${x.t}</b>　${x.d}</div>`).join('');
  const rows=r.reasons.map(x=>`<li><span>${x.t}</span>
    <span class="val ${x.v>0?'pos':x.v<0?'neg':'zero'}">${x.v>0?'+':''}${x.v}</span></li>`).join('');
  const half=monthFactors(r.gzm,chart,ana).reduce((s,f)=>s+f.v,0);
  // 所在流年（背景參考，不計入本月分數）
  const yr=rateYear(gy,chart,ana,luck);
  const yrTxt=`<div class="note">所在流年：<b>${gy} ${STEMS[yr.gzy.stem]}${BRANCHES[yr.gzy.branch]}年</b>
    <span class="pill p${yr.band.cls}">${yr.band.cn} ${yr.score>0?'+':''}${yr.score.toFixed(1)}</span>
    ${yr.marks.length?`（${yr.marks.map(x=>x.i+x.t).join('、')}）`:''}
    —— ${yr.score>=2&&r.score<=-2?'吉年中的低點月，逆風但大方向仍順。'
        :yr.score<=-2&&r.score>=2?'凶年中的好月份，可把握做事，但仍以穩為先。'
        :yr.score<=-2?'流年本身偏辛苦，這個月宜更保守。'
        :yr.score>=2?'流年本身順利，這個月可順勢而為。':'流年平穩，主要看本月本身。'}
    <a href="#" id="toYear">看流年詳情</a><br><span class="hint">此為背景參考，不計入本月分數。</span></div>`;
  $('detail').innerHTML=`${whoTag()}
    <div class="d-head">
      <span class="date">${STEMS[r.gzy.stem]}${BRANCHES[r.gzy.branch]}年 ${STEMS[r.gzm.stem]}${BRANCHES[r.gzm.branch]}月（${BRANCHES[r.gzm.branch]}月）</span>
      <span class="badge p${r.band.cls}">${r.band.cn} · ${r.score>0?'+':''}${r.score.toFixed(1)}</span>
    </div>
    <div class="gzline">
      ${r.from.getFullYear()}/${md(r.from)} – ${r.to.getFullYear()}/${md(r.to)}
      · ${JIE(k)}交節 ${md(r.at)} ${hm(r.at)} · 沖${ZODIAC[r.chong]}
    </div>
    ${yrTxt}
    ${marks}
    <ul class="reasons">${rows}</ul>
    <div class="hint">流月評分：流月干支以與流日相同的規則與權重（全值）對照你的命盤，代表這整個節氣月的大環境。
      流日模式下每一天另加流月「半值」因素（此月為 ${half>0?'+':''}${half.toFixed(1)}）。</div>
    <button class="linkbtn" id="toDays">看這個月的流日 →</button>
    ${whyBox(r,'這一年 12 個月的流月')}`;
  wireWhy();
  $('toDays').addEventListener('click',()=>goTo('day',r.from));
  $('toYear').addEventListener('click',e=>{e.preventDefault();goTo('year',r.from);});
  renderMonths();
}

/* ================= 顯示：流年（十二年一輪，子年到亥年） ================= */
function renderYears(){
  const s=ycal.start,e=s+11;
  $('calTitle').textContent=`${s}–${e}年`;
  $('calGzy').textContent=`${STEMS[yearGZ(s).stem]}${BRANCHES[yearGZ(s).branch]}～${STEMS[yearGZ(e).stem]}${BRANCHES[yearGZ(e).branch]}（每年以立春為界）`;
  $('legend').textContent='標記：☯太歲　🧭宜轉職流年　💰財旺年　💼官旺年　🔄轉職時機　💸破財警示　⚠相刑　⚡反吟沖柱';
  const grid=$('calGrid');grid.classList.add('mgrid');
  const now=new Date(),cur=monthIndexOf(now.getFullYear(),now.getMonth()+1,now.getDate()).gy;
  const by=+profile.date.slice(0,4);
  const list=[];let html='';
  for(let gy=s;gy<=e;gy++){
    const r=rateYear(gy,chart,ana,luck);list.push(r);
    const cls=[`cell b${r.band.cls}`];
    if(gy===cur)cls.push('today');
    if(selY===gy)cls.push('sel');
    const mk=r.marks.map(x=>x.i).join('');
    html+=`<div class="${cls.join(' ')}" data-y="${gy}">
      <span class="mz">${gy}</span> <span class="rg">${STEMS[r.gzy.stem]}${BRANCHES[r.gzy.branch]}</span>
      <div class="rg">${ZODIAC[r.gzy.branch]}年${gy>=by?` · ${gy-by}歲`:''}</div>
      <div><span class="pill">${r.band.cn} ${r.score>0?'+':''}${r.score.toFixed(1)}</span></div>
      ${mk?`<div class="mk">${mk}</div>`:''}</div>`;
  }
  grid.innerHTML=html;
  grid.querySelectorAll('.cell[data-y]').forEach(el=>
    el.addEventListener('click',()=>selectYear(+el.dataset.y)));
  const best=list.filter(r=>r.score>=2).sort((a,b)=>b.score-a.score).slice(0,3);
  const worst=list.filter(r=>r.score<=-2).sort((a,b)=>a.score-b.score).slice(0,3);
  const fmt=l=>l.map(r=>`<b>${r.gy} ${STEMS[r.gzy.stem]}${BRANCHES[r.gzy.branch]}</b>（${r.band.cn}）`).join('、')||'無';
  $('bestWorst').innerHTML=`✦ 有利年份：${fmt(best)} &nbsp;·&nbsp; ✧ 宜謹慎：${fmt(worst)}`;
}

/* ================= 顯示：流年詳情 ================= */
function selectYear(gy){
  selY=gy;
  const r=rateYear(gy,chart,ana,luck);
  const marks=r.marks.map(x=>`<div class="markline"><b>${x.i} ${x.t}</b>　${x.d}</div>`).join('');
  const rows=r.reasons.map(x=>`<li><span>${x.t}</span>
    <span class="val ${x.v>0?'pos':x.v<0?'neg':'zero'}">${x.v>0?'+':''}${x.v}</span></li>`).join('');
  const lq=r.lq;
  const luckTxt=!profile.gender?'':lq
    ?`<div class="note">這一年走 <b>${STEMS[lq.stem]}${BRANCHES[lq.branch]}</b> 大運（${Math.round(lq.from)}–${Math.round(lq.to)}歲），屬${lq.good?'<b class="pos">有利</b>':'<b class="neg">辛苦</b>'}的大運。大運是十年的底色，流年是當年的變化，兩者合看。</div>`
    :'<div class="note">這一年不在排出的八步大運範圍內（尚未起運或已超出）。</div>';
  // 這一年的補運方向（講義第六章：補運跟「該年所走的大運」走，與流年本身無關）
  const plan=remedyPlan(ana,lq?{cur:lq}:null);
  plan.why=plan.why.replace('目前大運','此年大運');
  if(!lq&&!ana.strongLike)plan.why=profile.gender
    ?`${ana.modeLabel}，此年不在大運範圍內，先以補「幫身」能量（印、比劫）為主`
    :`${ana.modeLabel}，補「幫身」能量（印、比劫）。（補上性別後會依該年大運調整）`;
  const remedyTxt=`<div class="adv"><b>這一年的補運方向</b>
    <div class="row">${plan.why}</div>
    ${plan.els.map(e=>`<div class="row"><b class="e${e}">補${ELEM[e]}</b>　色彩：<b>${開運指南[ELEM[e]].色彩}</b>　方位：<b>${開運指南[ELEM[e]].方位}</b>
      　開運：<b>${開運指南[ELEM[e]].開運}</b>　貴人生肖：<b>${開運指南[ELEM[e]].貴人生肖}</b></div>`).join('')}
    ${!ana.strongLike&&lq&&!lq.good?'<div class="note warn">身弱逢不幫身的大運：講義 7.8 提醒此段大運整體易破財，不建議開店、創業、合夥、借貸。</div>':''}
  </div>`;
  $('detail').innerHTML=`${whoTag()}
    <div class="d-head">
      <span class="date">${gy} ${STEMS[r.gzy.stem]}${BRANCHES[r.gzy.branch]}年（${ZODIAC[r.gzy.branch]}年）</span>
      <span class="badge p${r.band.cls}">${r.band.cn} · ${r.score>0?'+':''}${r.score.toFixed(1)}</span>
    </div>
    <div class="gzline">
      ${r.from.getFullYear()}/${md(r.from)} – ${r.to.getFullYear()}/${md(r.to)}
      · 立春交節 ${md(r.at)} ${hm(r.at)} · 沖${ZODIAC[r.chong]}
    </div>
    ${luckTxt}
    ${remedyTxt}
    ${marks}
    <ul class="reasons">${rows}</ul>
    <div class="hint">流年評分：流年干支以與流日、流月相同的規則與權重（全值）對照你的命盤，再加上與該年大運的互動
      （歲運並臨、歲運相沖、歲運三合／三會），代表這一整年的大方向。流年分數不併入流月、流日的分數。</div>
    <button class="linkbtn" id="toMonths">看這一年的流月 →</button>
    ${whyBox(r,'這 12 年的流年')}`;
  wireWhy();
  $('toMonths').addEventListener('click',()=>goTo('month',r.from));
  renderYears();
}

/* ================= 流日／流月／流年 切換 ================= */
// 目前畫面所選的日期（切換模式時以它為焦點）
function focusDate(){
  const now=new Date();
  if(view==='month'&&selM){
    const r=rateMonth(selM.gy,selM.k,chart,ana);
    return now>=r.from&&now<=new Date(r.to.getFullYear(),r.to.getMonth(),r.to.getDate()+1)?now:r.from;
  }
  if(view==='year'&&selY!==null){
    const r=rateYear(selY,chart,ana,luck);
    return now>=r.from&&now<=new Date(r.to.getFullYear(),r.to.getMonth(),r.to.getDate()+1)?now:r.from;
  }
  if(view==='day'&&selected)return new Date(selected.y,selected.m-1,selected.d);
  if(view==='pick')return now.getFullYear()===pcal.y&&now.getMonth()+1===pcal.m?now:new Date(pcal.y,pcal.m-1,1);
  return now;
}
function goTo(v,dt){
  view=v;
  $('vDay').classList.toggle('on',v==='day');
  $('vMonth').classList.toggle('on',v==='month');
  $('vYear').classList.toggle('on',v==='year');
  $('vPick').classList.toggle('on',v==='pick');
  $('calGrid').classList.toggle('mgrid',v!=='day');
  // 擇工作日：月曆格子與詳情卡片收起，改顯示擇日結果
  const pick=v==='pick';
  for(const id of['calGrid','legend','bestWorst','detail'])$(id).classList.toggle('hidden',pick);
  $('pickArea').classList.toggle('hidden',!pick);
  const y=dt.getFullYear(),m=dt.getMonth()+1,d=dt.getDate();
  const i=monthIndexOf(y,m,d);
  if(pick){pcal={y,m};renderPick();}
  else if(v==='day'){cal={y,m};selectDay(y,m,d);}
  else if(v==='month'){mcal={gy:i.gy};selectMonth(i.gy,i.k);}
  else{ycal={start:i.gy-mod(i.gy-4,12)};selectYear(i.gy);}
}
const setView=v=>goTo(v,focusDate());

/* ================= 顯示：擇工作日（討論整理，非講義原文） ================= */
const dLabel=x=>`<a href="#" data-goto="${x.y}-${x.m}-${x.d}">${x.m}/${x.d}（${DOW[(new Date(x.y,x.m-1,x.d).getDay()+6)%7]}）</a>`;
const scoreTxt=x=>`${x.r.band.cn} ${x.r.score>0?'+':''}${x.r.score.toFixed(1)}`;
// 日期按鈕（點了跳到那一天的流日詳情）；分數放在滑鼠提示
const dChip=(x,cls='')=>`<a href="#" class="dchip ${cls}" data-goto="${x.y}-${x.m}-${x.d}" title="${x.m}/${x.d} ${scoreTxt(x)}"><span class="dm">${x.m}/</span>${x.d}<small>（${DOW[(new Date(x.y,x.m-1,x.d).getDay()+6)%7]}）</small></a>`;
// 依名次與總分排好的日子 → 分組（同名次且同分為一組）的日期按鈕；建議日標「首選／次選／第 N」，備案只用箭頭
function rankChips(list,tierOf,plain){
  if(!list.length)return'<span class="zero">無</span>';
  const g=[];
  for(const x of list){
    const last=g[g.length-1];
    if(last&&tierOf(last[0])===tierOf(x)&&last[0].r.score===x.r.score)last.push(x);else g.push([x]);
  }
  const lab=i=>i===0?'首選':i===1?'次選':`第 ${i+1}`;
  return`<span class="chips-in">${g.map((grp,i)=>`<span class="rgrp">${plain?'':`<span class="rk${i===0?' top':''}">${lab(i)}</span>`}${
    grp.map(x=>dChip(x,!plain&&i===0?'top':'')).join('')}</span>`).join(plain?'<span class="arr">→</span>':'')}</span>`;
}
function renderPick(){
  const{y,m}=pcal;
  $('calTitle').textContent=`${y}年 ${m}月`;
  const midLam=sunLon(jdLocal(y,m,15,12));
  const gzy=yearGZ(gzYearNum(y,m,midLam)),gzm=monthGZ(midLam,gzy.stem);
  $('calGzy').textContent=`${STEMS[gzy.stem]}${BRANCHES[gzy.branch]}年 ${STEMS[gzm.stem]}${BRANCHES[gzm.branch]}月${taiSui(gzy)}`;
  // 以整個月來看：當月也不略過今天以前的日子
  const mode=workMode();
  const P=pickWorkDays(y,m,chart,ana,luck,null,mode);
  const D=挑日方向[P.dir.key];
  const offTxt=mode==='排班'
    ?'排班制：每一天都算'
    :'已排除'+['週末'].concat(P.off.map(o=>`${m}/${o.d} ${o.why}`)).join('、');

  // 依要做的事挑日：每件事一張卡片
  const keyOf=x=>`${x.m}-${x.d}`;
  const taskCards=P.tasks.map(t=>{
    const rule=t.tiers.length?t.tiers.map(x=>x.名次).join(' → ')+' → 其他':'依總分';
    // 被否決：預設收起，標題列出天數
    const veto=t.vetoed.length?`<details class="t-veto"><summary>被否決（${t.vetoed.length} 天）</summary><div class="t-vlist">${t.vetoed.map(v=>`<div>${dChip(v.day)} ${v.by.map(e=>e.事象).join('、')}</div>`).join('')}</div></details>`
      :'<div class="t-veto none">被否決：無</div>';
    let body,hl=t.rec;
    if(t.task.等級==='L1'){                                   // 例行：分成可以／避開兩排（依日期）
      const ok=P.days.filter(x=>t.rec.includes(x)),skip=P.days.filter(x=>!t.rec.includes(x));
      body=!P.days.length?'<div class="t-row"><span class="t-k">建議</span><span class="zero">無</span></div>'
        :!skip.length?'<div class="t-row"><span class="t-k">建議</span>每個上班日都可以</div>'
        :`<div class="t-row"><span class="t-k">可以</span><span class="chips-in">${ok.map(x=>dChip(x)).join('')||'<span class="zero">無</span>'}</span></div>
          <div class="t-row"><span class="t-k neg">避開</span><span class="chips-in">${skip.map(x=>dChip(x,'bad')).join('')}</span></div>`;
      hl=ok;
    }else{
      body=`<div class="t-row"><span class="t-k">建議</span>${rankChips(t.rec,t.tierOf)}</div>
        <div class="t-row"><span class="t-k">備案（平）</span>${rankChips(t.backup,t.tierOf,true)}</div>`;
    }
    return`<div class="tcard" data-hl="${hl.map(keyOf).join(' ')}" data-veto="${t.vetoed.map(v=>keyOf(v.day)).join(' ')}">
      <div class="t-head"><b class="t-name">${t.task.名稱}</b><span class="lv lv-${t.task.等級}">${t.task.等級} ${t.lv.名稱}</span></div>
      ${body}
      ${veto}
      <div class="hint t-foot">${t.task.說明}　·　門檻：${t.lv.門檻}<br>排名：${P.dir.key}方向 ${rule}</div></div>`;
  }).join('');

  // 請假額度：週休＝全年 N 天中落在本月的日子（標「假」）；排班＝優先順序前 8 名（標「休」），其餘當遞補
  const Q=請假避事,shift=mode==='排班';
  const lvMain=shift?P.leave.slice(0,Q.排班每月天數):P.leave,lvMore=shift?P.leave.slice(Q.排班每月天數):P.rest;
  const lvSet=new Set(lvMain),lvTag=shift?'休':'假';

  // 本月上班日一覽：整個月，只有上班日上色；有事象的日子列出事象
  const lead=(new Date(y,m-1,1).getDay()+6)%7,nd=new Date(y,m,0).getDate();
  const offMap=new Map(P.off.map(o=>[o.d,o.why])),dayMap=new Map(P.days.map(x=>[x.d,x]));
  let mini=DOW.map(d=>`<div class="dow">${d}</div>`).join('')+'<div class="pc dim"></div>'.repeat(lead);
  for(let d=1;d<=nd;d++){
    const x=dayMap.get(d);
    if(x)mini+=`<a href="#" class="pc b${x.r.band.cls}" data-k="${keyOf(x)}" data-goto="${x.y}-${x.m}-${x.d}" title="${scoreTxt(x)}${x.ev.length?'・'+x.ev.map(e=>e.事象).join('、'):''}">
      <span class="dn">${d}</span><span class="pill">${x.r.band.cn}</span>${lvSet.has(x)?`<span class="ptag">${lvTag}</span>`:''}${x.ev.length?`<span class="pev">${x.ev.map(e=>e.事象).join('<br>')}</span>`:''}</a>`;
    else{
      mini+=`<div class="pc off"><span class="dn">${d}</span><span class="pev">${offMap.get(d)||''}</span></div>`;
    }
  }

  // 本月事象
  const evRows=P.days.filter(x=>x.ev.length).map(x=>`<tr><td>${dLabel(x)}</td><td><span class="pill p${x.r.band.cls}">${scoreTxt(x)}</span></td>
    <td>${x.ev.map(e=>`<b>${e.事象}</b>：${e.內容}`).join('<br>')}</td>
    <td>${x.ev.map(e=>{const rule=事象否決.find(r=>r.事象===e.事象);return e.否決?rule.擋:`不擋，只提醒：${rule.擋}`;}).join('<br>')}</td></tr>`).join('');

  // 請假避事：週休看全年 N 天額度；排班只排優先順序。依分數由差到好編號（from＝起始編號）
  const lchips=(list,from=1)=>`<span class="chips-in">${list.map((x,i)=>`<span class="lchip"><span class="rk">${from+i}</span>${dChip(x)}<span class="pill p${x.r.band.cls}">${scoreTxt(x)}</span></span>`).join('')}</span>`;
  const range=`${y} 年（1/1～12/31）`;
  let leaveHead,leaveTxt;
  if(shift){
    leaveHead=`排休優先順序　<span class="hint">每月休 ${Q.排班每月天數} 天：前 ${Q.排班每月天數} 名在月曆上標「休」；自己已安排休假的話，往下遞補</span>`;
    leaveTxt=(lvMain.length?lchips(lvMain):'<span class="zero">這個月沒有凶以下的日子</span>')+
      (P.leave.length<Q.排班每月天數?`<div class="hint">凶以下只有 ${P.leave.length} 天，其餘 ${Q.排班每月天數-P.leave.length} 天休假可自由安排。</div>`:'')+
      (lvMore.length?`<details class="calc"><summary>更多候選（${lvMore.length} 天）</summary>${lchips(lvMore,Q.排班每月天數+1)}</details>`:'');
  }else{
    const Y=P.year;
    leaveHead=`請假避事　<span class="hint">一年 ${Q.週休每年天數} 天：${range}上班日中總分最差（凶以下）的 ${Q.週休每年天數} 天，月曆上標「假」</span>`;
    const bar=`<div class="ybar"><button class="ynav" data-y="${y-1}">‹ ${y-1}</button>${
      Array.from({length:12},(_,i)=>`<a href="#" class="ym${i+1===m?' cur':''}${Y.byMonth[i+1]?'':' none'}" data-ym="${i+1}"><span>${i+1}月</span><b>${Y.byMonth[i+1]}</b></a>`).join('')
      }<button class="ynav" data-y="${y+1}">${y+1} ›</button></div>`;
    leaveTxt=`<div class="t-k">這 ${Math.min(Q.週休每年天數,Y.bad)} 天在各月的分布（點月份切換）</div>${bar}`+
      (Y.bad<Q.週休每年天數?`<div class="hint">${y} 年凶以下的上班日只有 ${Y.bad} 天，全部列入。</div>`:'')+
      `<div class="t-row"><span class="t-k">本月建議請假 ${P.leave.length} 天</span>${P.leave.length?lchips(P.leave):`<span class="zero">這個月沒有落在 ${range}最差 ${Q.週休每年天數} 天的上班日</span>`}</div>`+
      (P.rest.length?`<details class="calc"><summary>其餘凶日（${P.rest.length} 天，沒進全年 ${Q.週休每年天數} 天）</summary>${lchips(P.rest,P.leave.length+1)}</details>`:'');
  }
  const selfTxt=P.selfClash.length?`<div class="hint">沖日柱（自身易起伏），也可考慮請假：${P.selfClash.map(x=>dChip(x)).join('')}</div>`:'';

  // 上班日逐日分數
  const dayRows=P.days.map(x=>`<tr><td>${dLabel(x)}</td><td>${STEMS[x.r.gz.stem]}${BRANCHES[x.r.gz.branch]}</td>
    <td><span class="pill p${x.r.band.cls}">${scoreTxt(x)}</span></td><td>${x.sT}／${x.bT}</td><td>${x.r.marks.map(k=>k.i+k.t).join('、')}</td></tr>`).join('');

  // 你的十神速查
  const T=tenGodElems(ana.dmE);
  const tenRows=['印星','比劫','食傷','財星','官殺'].map(n=>{
    const e=T[REL_KEY[n]],v=ana.scores[e];
    return`<tr><td><b>${n}</b></td><td class="e${e}">${ELEM[e]}</td>
      <td>${STEMS.filter((_,i)=>STEM_ELEM[i]===e).join('、')}</td><td>${BRANCHES.filter((_,i)=>BRANCH_ELEM[i]===e).join('、')}</td>
      <td>${十神工作意涵[n]}</td><td class="${v>0?'pos':'neg'}">${v>0?'喜':'忌'} ${v>0?'+':''}${v}</td></tr>`;
  }).join('');

  $('pickArea').innerHTML=`
    <div class="seg modeseg">${Object.entries(上班制度).map(([k,v])=>`<button data-mode="${k}" class="${k===mode?'on':''}" title="${v.說明}">${v.名稱}</button>`).join('')}</div>
    <h3>依要做的事挑日　<span class="h-month">${m} 月</span></h3>
    <div class="taskgrid">${taskCards}</div>
    <h3>${leaveHead}</h3>
    <div class="pickline">${leaveTxt}</div>${selfTxt}
    <details class="calc" id="leaveBox"${leaveOpen?' open':''}><summary>請假候選（${range}）</summary><div id="leaveBody"></div></details>
    <h3>本月上班日一覽 <span class="hint">（滑過上方卡片，會標出那件事的建議日〔框線〕與被否決日〔斜線〕）</span></h3>
    <div class="hint" style="margin:-2px 0 8px">上班日 ${P.days.length} 天（${offTxt}）。${P.hasHoliday?'':`<b class="neg">尚無 ${y} 年國定假日資料，只排除週末，請自行留意假日。</b>`}點日期可跳到那一天的流日詳情。</div>
    <div class="pgrid">${mini}</div>
    <h3>判斷依據</h3>
    <div class="note">第 0 步　挑日方向：<b>${P.dir.key}</b>——${P.dir.why}。${D.偏好}。<span class="hint">（講義第六章、7.4、8.4）</span></div>
    <h3>本月事象</h3>
    ${evRows?`<div class="tblwrap"><table class="picktbl"><tr><th>日期</th><th>總分</th><th>事象</th><th>擋什麼</th></tr>${evRows}</table></div>`:'<div class="pickline zero">這個月的上班日沒有事象。</div>'}
    <details class="calc"><summary>上班日逐日分數</summary>
      <div class="tblwrap"><table class="picktbl"><tr><th>日期</th><th>干支</th><th>總分</th><th>天干／地支十神</th><th>標記</th></tr>${dayRows}</table></div></details>
    <details class="calc"><summary>你的十神速查</summary>
      <div class="tblwrap"><table class="picktbl"><tr><th>十神</th><th>五行</th><th>天干</th><th>地支（本氣）</th><th>在工作上代表</th><th>喜忌</th></tr>${tenRows}</table></div></details>
    <div class="hint" style="margin-top:12px">流程：大運定方向 → 依事情等級用總分篩選 → 事象否決（只擋對應的事，不再扣分）→ 依十神排名。
      只有第 0 步是講義規則；其餘是討論整理，標〔通則〕的是一般命理說法。
      規則可在 rules.js 第六節調整。國定假日依人事行政總處辦公日曆表。</div>`;
  const box=$('leaveBox');
  box.addEventListener('toggle',()=>{leaveOpen=box.open;if(box.open)renderLeave();});
  if(leaveOpen)renderLeave();
  // 全年分布：點月份或年份 → 切到那個月
  $('pickArea').querySelectorAll('.ybar [data-ym],.ybar [data-y]').forEach(b=>b.addEventListener('click',e=>{
    e.preventDefault();pcal=b.dataset.ym?{y,m:+b.dataset.ym}:{y:+b.dataset.y,m};renderPick();}));
  wireGoto($('pickArea'));
  // 滑過卡片 → 迷你月曆標出建議日／被否決日
  const cells=[...$('pickArea').querySelectorAll('.pgrid .pc[data-k]')];
  $('pickArea').querySelectorAll('.tcard').forEach(c=>{
    const hl=c.dataset.hl.split(' '),veto=c.dataset.veto.split(' ');
    c.addEventListener('mouseenter',()=>cells.forEach(e=>{
      e.classList.toggle('hl',hl.includes(e.dataset.k));e.classList.toggle('vt',veto.includes(e.dataset.k));}));
    c.addEventListener('mouseleave',()=>cells.forEach(e=>e.classList.remove('hl','vt')));
  });
  $('pickArea').querySelectorAll('.modeseg button').forEach(b=>b.addEventListener('click',()=>{
    if(b.dataset.mode===workMode())return;
    profile.workMode=b.dataset.mode;saveStore();renderPick();}));
}
// 目前這個人的上班制度（見 rules.js〈上班制度〉；舊資料沒有這欄時為週休）
const workMode=()=>profile&&上班制度[profile.workMode]?profile.workMode:'週休';
// 日期連結 → 跳到那一天的流日詳情
function wireGoto(root){
  root.querySelectorAll('a[data-goto]:not([data-wired])').forEach(a=>{a.dataset.wired=1;a.addEventListener('click',e=>{
    e.preventDefault();const[yy,mm,dd]=a.dataset.goto.split('-').map(Number);goTo('day',new Date(yy,mm-1,dd));});});
}

/* ---------- 請假候選（點開才計算） ---------- */
let leaveOpen=false;
const yLabel=x=>`<a href="#" data-goto="${x.y}-${x.m}-${x.d}">${x.y}/${x.m}/${x.d}（${DOW[(new Date(x.y,x.m-1,x.d).getDay()+6)%7]}）</a>`;
const gzOf=x=>`${STEMS[x.r.gz.stem]}${BRANCHES[x.r.gz.branch]}`;
function renderLeave(){
  const y=pcal.y;                                         // 跟請假避事同一個範圍：該年 1/1～12/31
  const L=leaveCandidates(chart,ana,luck,new Date(y,0,1),workMode());
  const C=請假候選;
  const dayRow=x=>`<tr><td>${yLabel(x)}</td><td>${gzOf(x)}</td><td><span class="pill p${x.r.band.cls}">${scoreTxt(x)}</span></td>
    <td>${x.fy?x.fy.t:[...x.r.reasons].sort((a,b)=>a.v-b.v).slice(0,3).map(k=>`${k.t.replace(/（.*$/,'').replace(/ — .*$/,'')} ${num(k.v)}`).join('<br>')}</td></tr>`;
  const fyTbl=L.fanyin.length?`<div class="tblwrap"><table class="picktbl"><tr><th>日期</th><th>干支</th><th>總分</th><th>反吟</th></tr>${L.fanyin.map(dayRow).join('')}</table></div>`
    :'<div class="pickline zero">這段期間沒有反吟又大凶的上班日。</div>';
  const lowTbl=L.lowest.length?`<div class="tblwrap"><table class="picktbl"><tr><th>日期</th><th>干支</th><th>總分</th><th>主要扣分</th></tr>${L.lowest.map(dayRow).join('')}</table></div>`
    :'<div class="pickline zero">這段期間沒有其他大凶的上班日。</div>';
  const tripRow=(t,kind)=>`<tr><td>${kind}</td>
    <td class="e${t.monthE}">${ELEM[t.monthE]}（${STEMS[t.from.r.gzm.stem]}${BRANCHES[t.from.r.gzm.branch]}月）<div class="hint">往${開運指南[ELEM[t.monthE]].方位}</div></td>
    <td>${yLabel(t.from)}<div class="hint">${gzOf(t.from)} ${scoreTxt(t.from)}${t.from.work?'':'・'+(t.from.off)}</div></td>
    <td>${yLabel(t.to)}<div class="hint">${gzOf(t.to)} ${scoreTxt(t.to)}${t.to.work?'':'・'+(t.to.off)}</div></td>
    <td>${t.len} 天</td><td><b>${t.leave.length} 天</b><div class="hint">${t.leave.map(x=>`${x.m}/${x.d}`).join('、')||'不用請假'}</div></td>
    <td>${t.fyIn.length?t.fyIn.map(x=>`${x.m}/${x.d} ${gzOf(x)} 反吟，這天不宜搭機`).join('<br>'):'—'}</td></tr>`;
  const tripRows=L.trips.map(s=>s.少請假===s.最划算?tripRow(s.少請假,'—'):tripRow(s.少請假,'請假最少')+tripRow(s.最划算,'最划算')).join('');
  const plan=remedyPlan(ana,luck&&profile.gender?luck:null);
  $('leaveBody').innerHTML=`
    <div class="hint">期間 ${y} 年 1/1～12/31，${L.mode==='排班'?'排班制：每一天都算上班日':'只列上班日（已排除週末、國定假日）'}。
      ${L.noHoliday.length?`<b class="neg">${L.noHoliday.join('、')} 年尚無國定假日資料，這些年份只排除週末。</b>`:''}
      這裡只列候選日；用哪一種假、請幾小時，請依自己的假別餘額決定。</div>
    <h3>⚡ 反吟又大凶的上班日</h3>${fyTbl}
    <h3>⛔ 其餘分數最低的上班日（前 ${C.最低分列出天數} 名）</h3>${lowTbl}
    <h3>🧳 補運旅行時段</h3>
    <div class="hint">補運方向：${plan.why}。旅程每天都落在補運五行的流月，${C.旅行最短天數}～${C.旅行最長天數} 天（含週末連假），出發、回程日要${C.出發回程最低等級}以上且沒有反吟（講義第五章、第六章；遠行屬 L3）。
      「請假最少」＝要請的天數最少；「最划算」＝搭配週末連假，不用請假的天數最多。</div>
    ${tripRows?`<div class="tblwrap"><table class="picktbl"><tr><th>方案</th><th>流月五行</th><th>出發</th><th>回程</th><th>天數</th><th>${L.mode==='排班'?'要排休／請假':'要請假'}</th><th>注意</th></tr>${tripRows}</table></div>`
      :'<div class="pickline zero">這段期間找不到符合條件的旅行時段。</div>'}`;
  wireGoto($('leaveBody'));
}

/* ================= 顯示：當日詳情 ================= */
function selectDay(y,m,d){
  selected={y,m,d};
  const r=rateDay(y,m,d,chart,ana);
  const wd=new Date(y,m-1,d).toLocaleDateString('zh-TW',{weekday:'long'});
  const marks=r.marks.map(x=>`<div class="markline"><b>${x.i} ${x.t}</b>　${x.d}</div>`).join('');
  const rows=r.reasons.map(x=>`<li><span>${x.t}</span>
    <span class="val ${x.v>0?'pos':x.v<0?'neg':'zero'}">${x.v>0?'+':''}${x.v}</span></li>`).join('')
    ||'<li><span>今日與你的命盤沒有明顯的沖合關係。</span><span class="val zero">0</span></li>';
  $('detail').innerHTML=`${whoTag()}
    <div class="d-head">
      <span class="date">${y}年${m}月${d}日 · ${wd}</span>
      <span class="badge p${r.band.cls}">${r.band.cn} · ${r.score>0?'+':''}${r.score.toFixed(1)}</span>
    </div>
    <div class="gzline">
      ${STEMS[r.gzy.stem]}${BRANCHES[r.gzy.branch]}年 ${STEMS[r.gzm.stem]}${BRANCHES[r.gzm.branch]}月
      <b>${STEMS[r.gz.stem]}${BRANCHES[r.gz.branch]}日</b>
      · 沖${ZODIAC[r.chong]}${r.term?` · 節氣 ${r.term}`:''}
    </div>
    ${marks}
    <ul class="reasons">${rows}</ul>
    ${whyBox(r,'這個月每一天的流日')}`;
  wireWhy();
  renderCalendar();
}

/* ================= 出生資料表單 ================= */
function buildTz(){
  const sel=$('f-tz');let opts='';
  for(let t=-12;t<=14;t+=0.5){
    const h=Math.trunc(t),mm=Math.abs(t%1)?'30':'00';
    const lbl=`UTC${t>=0?'+':'-'}${String(Math.abs(h)).padStart(2,'0')}:${mm}`;
    opts+=`<option value="${t}"${t===8?' selected':''}>${lbl}${t===8?'（台灣 台北時間）':''}</option>`;
  }
  sel.innerHTML=opts;
}
function setGender(g){document.querySelectorAll('input[name="f-g"]').forEach(r=>r.checked=(r.value===g));}
function clearForm(){
  $('f-date').value='';$('f-time').value='';
  $('f-notime').checked=false;$('f-tz').value='8';$('f-latezi').checked=true;
  setGender(null);
}
function showSetup(fresh){
  $('setup').classList.remove('hidden');
  $('f-cancel').classList.toggle('hidden',store.list.length===0);
  if(fresh||!store.list.length){clearForm();editing=-1;}
  else{
    $('f-date').value=profile.date;
    $('f-time').value=profile.time||'';$('f-notime').checked=!profile.timeKnown;
    $('f-tz').value=String(profile.tz);$('f-latezi').checked=profile.lateZi;
    setGender(profile.gender||null);
    editing=store.active;
  }
}
function saveProfile(){
  const date=$('f-date').value;
  if(!date){alert('請輸入出生日期');return;}
  const notime=$('f-notime').checked,time=$('f-time').value;
  if(!notime&&!time){alert('請輸入出生時間，或勾選「我不知道出生時間」');return;}
  const g=document.querySelector('input[name="f-g"]:checked');
  if(!g){alert('請選擇性別（排大運需要）');return;}
  const p={date,time:notime?null:time,timeKnown:!notime,gender:g.value,
    tz:parseFloat($('f-tz').value),lateZi:$('f-latezi').checked};
  if(editing>=0){
    if(store.list[editing].workMode)p.workMode=store.list[editing].workMode;   // 修改出生資料時保留上班制度
    store.list[editing]=p;store.active=editing;}
  else{store.list.push(p);store.active=store.list.length-1;}
  saveStore();
  start();
}
function deleteProfile(){
  if(!store.list.length)return;
  if(!confirm(`確定要刪除「${profLabel(store.list[store.active])}」的資料嗎？`))return;
  store.list.splice(store.active,1);
  store.active=Math.max(0,store.active-1);
  saveStore();
  if(store.list.length)start();
  else{$('app').classList.add('hidden');showSetup(true);}
}
function renderProfBar(){
  const opts=store.list.map((p,i)=>
    `<option value="${i}"${i===store.active?' selected':''}>${profLabel(p)}</option>`).join('');
  $('profSel').innerHTML=opts;$('calProf').innerHTML=opts;
  $('calDm').innerHTML=dmText();
}
// 日主與身強弱，例如「壬水日主・身弱」：月曆與詳情上標示正在看誰
const dmText=()=>`<b class="e${ana.dmE}">${STEMS[chart.day.stem]}${ELEM[ana.dmE]}</b>日主・${ana.modeLabel}`;
const whoTag=()=>`<div class="who-tag">${profLabel(profile)}　${dmText()}</div>`;

/* ================= 匯出規則表（CSV，可用 Excel 開啟） ================= */
// 依 rules.js 的〈規則表清單〉輸出；內容直接取自網頁正在使用的規則，不會跟程式不一致
const HIDE_KEYS=['命盤'];                                 // 程式內部用的欄位，不輸出
// 一格的文字：[['甲',50],['丙',40]] → 甲50、丙40；['寅','巳','申'] → 寅、巳、申
function cellText(v){
  if(Array.isArray(v))return v.map(x=>Array.isArray(x)?x.join(''):cellText(x)).join('、');
  if(v===true)return'是';
  if(v===false)return'否';
  if(v===-Infinity||v===undefined||v===null)return'';
  return String(v);
}
// 一張表 → 多列（每列是一個陣列）
function tableRows(t){
  const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
  if(Array.isArray(t)){
    if(t.every(Array.isArray))return t.map(r=>r.map(cellText));          // 配對表：甲己、乙庚……
    const keys=[...new Set(t.flatMap(Object.keys))].filter(k=>!HIDE_KEYS.includes(k));
    return[keys].concat(t.map(r=>keys.map(k=>cellText(r[k]))));          // 物件列表：第一列為欄名
  }
  const vals=Object.values(t);
  if(vals.every(isObj)){                                                 // 巢狀表：列＝項目，欄＝屬性
    const keys=[...new Set(vals.flatMap(Object.keys))];
    return[['項目'].concat(keys)].concat(Object.entries(t).map(([k,v])=>[k].concat(keys.map(x=>cellText(v[x])))));
  }
  return Object.entries(t).map(([k,v])=>[k,cellText(v)]);               // 對照表：項目、值
}
const csvCell=v=>{const s=String(v);return/[",\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};
// 下載 CSV（開頭 BOM 讓 Excel 正確讀中文）
function downloadCsv(name,rows){
  const csv='﻿'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function exportRules(){
  const rows=[];
  for(const[title,table,note]of 規則表清單){
    rows.push([`【${title}】`].concat(note?[note]:[]));
    for(const r of tableRows(table))rows.push(r);
    rows.push([]);
  }
  downloadCsv('八字擇日曆_規則表.csv',rows);
}

/* ================= 計算依據與說明（詳情底部，預設收合） ================= */
let whyOpen=false;                                        // 記住使用者是否展開，換日期時維持
const num=v=>String(Math.round(v*100)/100);
function whyBox(r,range){
  const rows=r.reasons.map(x=>`<tr><td>${x.t}<div class="hint">依據：${x.basis}<br>${x.explain}</div></td>
    <td class="r"><b class="${x.v>0?'pos':x.v<0?'neg':'zero'}">${x.v>0?'+':''}${num(x.v)}</b></td></tr>`).join('');
  const formula=r.reasons.map(x=>x.v<0?`(${num(x.v)})`:num(x.v)).join(' + ');
  const lv=評分級距[r.band.cls];
  return`<details class="calc whybox"${whyOpen?' open':''}><summary>計算依據與說明</summary>
    <table>${rows}
      <tr><td><b>合計</b>　${formula}</td><td class="r"><b>${num(r.score)}</b></td></tr></table>
    <div class="hint">等級：${num(r.score)} ${lv.條件} → <b>${r.band.cn}</b>（依〈評分級距〉）。各表內容見 rules.js，或網頁底部「匯出規則表」。</div>
    <button class="linkbtn" id="exportView">匯出${range}明細（Excel）</button></details>`;
}
function wireWhy(){
  const box=$('detail').querySelector('.whybox');
  box.addEventListener('toggle',()=>{whyOpen=box.open;});
  $('exportView').addEventListener('click',exportView);
}
// 匯出目前畫面（流日：這個月每一天；流月：這一年 12 個月；流年：這 12 年），一條因素一列
function exportView(){
  const rows=[
    ['命盤',profLabel(profile)],
    ['日主',`${STEMS[chart.day.stem]}${ELEM[ana.dmE]}・${ana.modeLabel}（幫扶 ${(ana.ratio*100).toFixed(0)}%）`],
    ['喜',ana.fav.map(e=>ELEM[e]).join('、')],
    ['忌',ana.unfav.map(e=>ELEM[e]).join('、')],
    []];
  const items=[];let keyCols,unit,name;
  if(view==='day'){
    const{y,m}=cal,n=new Date(y,m,0).getDate();
    keyCols=['日期','星期','干支'];unit='當日';name=`八字流日明細_${y}年${m}月.csv`;
    for(let d=1;d<=n;d++){
      const r=rateDay(y,m,d,chart,ana);
      items.push({key:[`${y}/${m}/${d}`,'週'+DOW[(new Date(y,m-1,d).getDay()+6)%7],`${STEMS[r.gz.stem]}${BRANCHES[r.gz.branch]}`],r});
    }
  }else if(view==='month'){
    const gy=mcal.gy;
    keyCols=['月份','期間','干支'];unit='當月';name=`八字流月明細_${gy}年.csv`;
    for(let k=0;k<12;k++){
      const r=rateMonth(gy,k,chart,ana);
      items.push({key:[`${BRANCHES[r.gzm.branch]}月`,`${r.from.getFullYear()}/${md(r.from)}–${r.to.getFullYear()}/${md(r.to)}`,`${STEMS[r.gzm.stem]}${BRANCHES[r.gzm.branch]}`],r});
    }
  }else{
    const s=ycal.start;
    keyCols=['年份','生肖','干支'];unit='當年';name=`八字流年明細_${s}-${s+11}年.csv`;
    for(let gy=s;gy<=s+11;gy++){
      const r=rateYear(gy,chart,ana,luck);
      items.push({key:[gy,`${ZODIAC[r.gzy.branch]}年`,`${STEMS[r.gzy.stem]}${BRANCHES[r.gzy.branch]}`],r});
    }
  }
  rows.push(keyCols.concat(['項目','分數','依據','說明',`${unit}總分`,'等級','標記']));
  for(const{key,r}of items){
    const mk=r.marks.map(x=>x.i+x.t).join('、');
    for(const x of r.reasons)rows.push(key.concat([x.t,num(x.v),x.basis,x.explain,num(r.score),r.band.cn,mk]));
  }
  downloadCsv(name,rows);
}

/* ================= 啟動 ================= */
function loadProfile(){
  profile=store.list[store.active];
  chart=buildChart(profile);ana=analyze(chart);
  luck=luckPillars(profile,chart,ana);
  renderProfBar();
  renderChart();renderLuck();renderRemedy();
}
function start(){
  $('setup').classList.add('hidden');$('app').classList.remove('hidden');
  const now=new Date();cal={y:now.getFullYear(),m:now.getMonth()+1};
  loadProfile();
  selM=null;selY=null;selected=null;
  goTo(view,now);
}
// 換人：保留目前的模式、月份與選取的日期，只換成另一個人的命盤重算
function switchProfile(i){
  store.active=i;saveStore();
  loadProfile();
  if(view==='day')selected?selectDay(selected.y,selected.m,selected.d):renderCalendar();
  else if(view==='month')selM?selectMonth(selM.gy,selM.k):renderMonths();
  else if(view==='year')selY!==null?selectYear(selY):renderYears();
  else renderPick();
}
$('f-save').addEventListener('click',saveProfile);
$('f-clear').addEventListener('click',clearForm);
$('f-cancel').addEventListener('click',()=>{$('setup').classList.add('hidden');$('app').classList.remove('hidden');});
for(const id of['profSel','calProf'])$(id).addEventListener('change',e=>switchProfile(+e.target.value));
$('addProf').addEventListener('click',()=>{showSetup(true);window.scrollTo({top:0,behavior:'smooth'});});
$('delProf').addEventListener('click',deleteProfile);
$('prevM').addEventListener('click',()=>{
  if(view==='year'){ycal.start-=12;renderYears();return;}
  if(view==='month'){mcal.gy--;renderMonths();return;}
  if(view==='pick'){pcal.m--;if(pcal.m<1){pcal.m=12;pcal.y--;}renderPick();return;}
  cal.m--;if(cal.m<1){cal.m=12;cal.y--;}renderCalendar();});
$('nextM').addEventListener('click',()=>{
  if(view==='year'){ycal.start+=12;renderYears();return;}
  if(view==='month'){mcal.gy++;renderMonths();return;}
  if(view==='pick'){pcal.m++;if(pcal.m>12){pcal.m=1;pcal.y++;}renderPick();return;}
  cal.m++;if(cal.m>12){cal.m=1;cal.y++;}renderCalendar();});
$('todayBtn').addEventListener('click',()=>goTo(view,new Date()));
$('vDay').addEventListener('click',()=>{if(view!=='day')setView('day');});
$('vMonth').addEventListener('click',()=>{if(view!=='month')setView('month');});
$('vYear').addEventListener('click',()=>{if(view!=='year')setView('year');});
$('vPick').addEventListener('click',()=>{if(view!=='pick')setView('pick');});
$('editBtn').addEventListener('click',e=>{e.preventDefault();showSetup(false);window.scrollTo({top:0,behavior:'smooth'});});
$('exportBtn').addEventListener('click',e=>{e.preventDefault();exportRules();});
buildTz();
try{store=JSON.parse(localStorage.getItem(KEY)||'null')||{list:[],active:0};}catch(e){store={list:[],active:0};}
try{  // 匯入舊版（單人）資料
  const old=JSON.parse(localStorage.getItem('bazi-profile')||'null');
  if(old&&!store.list.length){store.list=[old];store.active=0;saveStore();}
  localStorage.removeItem('bazi-profile');
}catch(e){}
if(!Array.isArray(store.list))store={list:[],active:0};
if(store.active>=store.list.length)store.active=0;
if(store.list.length)start();else showSetup(true);
