import {
  buildPeriodDrawSummary,
  canShareSinglePool,
  DEFAULT_SHARE_THEME,
  listActivityPeriods,
  isActivityPool,
  periodShareChoices,
  normalizeShareName,
  rateSinglePool,
  selectPoolsForPeriod,
  SHARE_THEMES,
  TITLE_PACKS,
} from "../draw-ledger/luck-rating.mjs";

import { badgeLetter, createDrawArt, depthReference, depthTone, drawDepth, poolArtId } from "./draw-art.mjs";
import { RANK_CATEGORIES, signedScore } from "../rank-ledger/periods.mjs";

const SHARE_CSS = `.share-picks{min-width:0;margin:0;padding:6px 9px;border:1px solid var(--line);border-radius:6px;color:var(--ink);font-size:12px}
.share-picks legend{color:var(--accent);font-weight:700}
.share-picks [data-share-list]{max-height:185px;overflow:auto;padding-right:9px;scrollbar-gutter:stable;overscroll-behavior:contain}
.share-picks label{display:grid;align-items:center;grid-template-columns:auto minmax(0,1fr) auto;gap:6px;padding:6px 0;cursor:pointer;overflow-wrap:anywhere}
.share-picks label+label{border-top:1px solid var(--line)}
.share-picks small{white-space:nowrap}
.share-picks input{width:15px;height:15px;margin:0}
.draw-share-modal .draw-share-preview canvas[hidden],.share-picks[hidden]{display:none!important}
.draw-share-modal .draw-share-field select{box-sizing:border-box;max-width:100%}
.draw-share-modal .draw-share-field[hidden]{display:none!important}
.draw-share-modal .draw-share-controls [data-share-picks]{flex-shrink:0}
.draw-share-modal .draw-share-preview{overflow-wrap:anywhere}
.draw-share-modal .draw-share-controls .draw-share-actions button{min-width:0}
.draw-share-modal .draw-share-controls [data-share-list] small{white-space:nowrap;color:var(--muted)}
.draw-share-modal .draw-share-controls [data-share-list] input{accent-color:var(--seal);cursor:pointer}
.draw-share-modal .draw-share-controls [data-share-list] label:has(:checked) span{font-weight:600}
.draw-share-modal .draw-share-controls [data-share-list] label:hover{color:var(--accent)}
.draw-share-overlay{position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;background:#100c08bb;padding:12px}.draw-share-overlay[hidden]{display:none}.draw-share-modal{width:min(1080px,100%);max-height:calc(100vh - 24px);overflow:auto;border:1px solid var(--gold);border-radius:12px;background:var(--paper);box-shadow:0 16px 60px #0005,inset 0 0 0 3px var(--base),inset 0 0 0 4px var(--line);padding:12px;box-sizing:border-box}.draw-share-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 5px 13px;border-bottom:1px solid var(--line)}.draw-share-head h3{display:flex;align-items:center;gap:8px;margin:0;font:700 19px var(--serif)}.draw-share-body{display:grid;grid-template-columns:minmax(240px,31%) minmax(0,1fr);gap:12px;padding:12px 0;align-items:start}.draw-share-controls,.draw-share-preview{min-width:0;background:var(--wash);border:1px solid var(--line);border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:10px}.draw-share-field{display:flex;flex-direction:column;align-items:stretch;gap:5px;font-size:12px;color:var(--muted);font-weight:600}.draw-share-field input,.draw-share-field select{padding:8px;width:100%;border-radius:6px;border:1px solid var(--line);font:inherit}.draw-share-field[hidden],.draw-share-field [hidden],.draw-share-mode[hidden]{display:none}.draw-share-options{display:grid;gap:6px}.draw-share-options label{display:flex;justify-content:space-between;align-items:center;flex-direction:row-reverse;padding:7px;background:var(--paper);border:1px solid var(--line);border-radius:5px;font-size:12px}.draw-share-mode,.draw-share-choices,.draw-share-actions{display:grid;grid-template-columns:1fr 1fr;gap:5px}.draw-share-mode button,.draw-share-choices button{text-align:left;min-width:0;overflow-wrap:anywhere}.draw-share-mode button[aria-pressed=true],.draw-share-choices button[aria-pressed=true]{border-color:var(--seal)!important;box-shadow:inset 0 0 0 1px var(--seal);color:var(--accent)!important;background:var(--paper)!important}.draw-share-choices small{display:block;margin-top:4px;font-size:10px;line-height:1.5}.draw-color-dots{display:flex;gap:5px;margin-bottom:3px}.draw-color-dots i{width:13px;height:13px;border-radius:50%;border:1px solid var(--gold)}.draw-share-preview{align-items:center}.draw-share-preview canvas{display:block;width:100%;max-width:520px;height:auto;background:var(--paper);border-radius:8px;box-shadow:0 12px 32px #0003}.draw-share-status{margin:0;font-size:11px;color:var(--muted)}.draw-share-status.error{color:var(--late)}.draw-share-preview .draw-meta{width:100%}.draw-share-controls [data-share-pack],.draw-share-controls [data-share-theme]{display:none}@media(max-width:700px){.draw-share-overlay{padding:5px}.draw-share-modal{max-height:calc(100vh - 10px);padding:8px}.draw-share-body{grid-template-columns:1fr}.draw-share-head h3{font-size:15px}}`;

const LIGHT = { bg:"#f3eadb",card:"#fffcf5",panel:"#f8f1e4",ink:"#2a2118",muted:"#766654",line:"#dfd1b8",gold:"#b08846",accent:"#b43b2b",seal:"#b43b2b",early:"#2e6476",mid:"#a67c37",late:"#b43b2b" };
const DARK = { bg:"#110e0b",card:"#1a1510",panel:"#221b14",ink:"#f3e8d4",muted:"#b8a68e",line:"#493a28",gold:"#9c793b",accent:"#dfb665",seal:"#bf4130",early:"#5694a4",mid:"#d9a44a",late:"#cb5947" };
const FONT = '"Microsoft YaHei","PingFang SC",sans-serif';
const SERIF = '"Noto Serif SC","Songti SC",SimSun,serif';
const PAD = 54, WIDTH = 760, INNER = WIDTH - 2 * PAD;
const chinaDate = (ms) => {
  const d = new Date(Number(ms) + 8 * 3600000);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : "—";
};
const shownHits = (data, keyOnly) => [...(data.hits || []), ...(data.extraHits || [])]
  .sort((a,b) => Number(!a.kind)-Number(!b.kind) || a.lastDraw-b.lastDraw).slice(0,keyOnly ? 4 : 12);

function poster(ctx, data, kind, art, showArt, poolByKey, artwork, height) {
  const t = data.theme === "dark" ? DARK : LIGHT;
  const box = (x,y,w,h,fill,stroke=t.line) => {
    ctx.fillStyle=fill; ctx.fillRect(x,y,w,h);
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.strokeRect(x,y,w,h);}
  };
  function text(value,x,y,size=14,color=t.ink,max=INNER,weight=400,family=FONT) {
    ctx.font=weight+" "+size+"px "+family;
    const str=String(value ?? "");
    while(size>12 && ctx.measureText(str).width>max) {
      ctx.font=weight+" "+(--size)+"px "+family;
    }
    ctx.fillStyle=color;
    ctx.fillText(str,x,y,max);
  }
  function wrap(value,x,y,max=INNER,size=13,color=t.muted) {
    ctx.font="400 "+size+"px "+FONT;
    let line="";
    for(const char of String(value || "")) {
      if(line && ctx.measureText(line+char).width>max) {
        text(line,x,y,size,color,max); y+=size+7; line="";
      }
      line+=char;
    }
    if(line){text(line,x,y,size,color,max);y+=size+7;}
    return y;
  }
  const center=(value,x,y,size,color,max=90,family=FONT)=>{
    ctx.textAlign="center";text(value,x,y,size,color,max,700,family);ctx.textAlign="left";
  };
  const thumb=(id,name,x,y,size,qty)=>{
    box(x,y,size,size,t.panel,t.gold);
    const img=art.get(artwork[id]?.icon);
    if(img && img.naturalWidth!==1) ctx.drawImage(img,x+1,y+1,size-2,size-2);
    else center(badgeLetter(name),x+size/2,y+size*.64,size*.43,t.accent,size-4,SERIF);
    if(qty!=null){box(x+3,y+size-16,size-6,13,"#211b14",null);center("×"+qty,x+size/2,y+size-5,10,"#fff9f0",size-8);}
  };
  const poolId=item=>poolArtId(poolByKey.get(item.poolKey),artwork)||item.hits?.find(hit=>artwork[hit.id]?.preview)?.id;
  const splashId=item=>artwork[poolId(item)]?.preview ? poolId(item) :
    (poolByKey.get(item.poolKey)?.keyRules?.prizes || []).find(id=>artwork[id]?.preview);
  function masthead(label,name,period,id,bigId=id) {
    const h=data.playerHeading?174:148;
    box(PAD,48,INNER,h,t.panel,t.gold);
    if(showArt){
      const splash=art.get(artwork[bigId]?.preview);
      if(splash){
        ctx.save();ctx.beginPath();ctx.rect(PAD,48,INNER,h);ctx.clip();
        const scale=Math.max(290/splash.naturalWidth,h/splash.naturalHeight);
        ctx.globalAlpha=.17;
        const x=PAD+INNER-290;
        ctx.drawImage(splash,x,48,splash.naturalWidth*scale,splash.naturalHeight*scale);
        ctx.restore();
        const fade=ctx.createLinearGradient(x,0,x+160,0);
        if(fade?.addColorStop){
          fade.addColorStop(0,t.panel);fade.addColorStop(1,t.panel+"00");
          box(x,48,160,h,fade,null);
        }
      }
      if(kind==="single") thumb(id,name,PAD+INNER-100,69,78);
    }
    const max=INNER-(showArt&&kind==="single"?146:40);
    box(PAD+18,64,190,26,t.card,t.gold);
    text(label,PAD+26,82,13,t.accent,174,700);
    let yy=117;
    if(data.playerHeading){text(data.playerHeading,PAD+20,yy,17,t.ink,max,600);yy+=35;}
    text(name,PAD+20,yy+10,32,t.ink,max,700,SERIF);
    text(period,PAD+20,yy+35,13,t.muted,max);
    return 48+h+18;
  }
  function kpis(rows,y,cols=2){
    const w=(INNER-(cols-1)*12)/cols;
    rows.forEach((row,i)=>{
      const x=PAD+(i%cols)*(w+12), top=y+Math.floor(i/cols)*73;
      box(x,top,w,64,t.panel);
      text(row.label,x+12,top+21,13,t.muted,w-24);
      text(row.value,x+12,top+49,24,t.accent,w-24,700,SERIF);
    });
    return y+Math.ceil(rows.length/cols)*73+8;
  }
  if(height){
    ctx.clearRect(0,0,WIDTH,height);box(0,0,WIDTH,height,t.bg,null);
    box(20,20,720,height-40,t.card,t.line);ctx.strokeStyle=t.gold;ctx.strokeRect(30,30,700,height-60);
    for(const [x,y,dx,dy] of [[34,34,1,1],[726,34,-1,1],[34,height-34,1,-1],[726,height-34,-1,-1]]){
      ctx.beginPath();ctx.moveTo(x,y+dy*18);ctx.lineTo(x,y);ctx.lineTo(x+dx*18,y);ctx.stroke();
    }
  }
  let y;
  if(kind==="single"){
    y=masthead("观星问计 · 单池抽卡战绩",data.poolName,data.periodLabel+(data.category==="recruit" ? " · "+(data.pityThreshold ? data.pityThreshold+" 抽保底" : "保底待核实") : ""),poolId(data),splashId(data));
    const ratingY=y, titleW=INNER-140;
    text(data.title,PAD+18,y+47,42,t.ink,titleW,700,SERIF);
    let q=wrap(data.quote,PAD+18,y+74,titleW,14);
    box(PAD+INNER-100,y+16,80,80,t.seal,null);
    ctx.strokeStyle="#fff9f099";ctx.strokeRect(PAD+INNER-95,y+21,70,70);
    center(data.seal,PAD+INNER-60,y+65,28,"#fff9f0",72,SERIF);
    center(data.meterIndex==null?"待定级":data.tier+" 阶",PAD+INNER-60,y+117,13,t.accent);
    y=Math.max(y+136,q+10);
    [..."SABCDE"].forEach((tier,i)=>{
      const w=(INNER-40-5*7)/6,x=PAD+20+i*(w+7), active=i===data.meterIndex;
      box(x,y,w,28,active?t.seal:t.card,t.gold);
      center(tier,x+w/2,y+19,13,active?"#fff9f0":t.muted,w-6);
    });
    y+=40;
    let bx=PAD+20;
    for(const badge of data.badges||[]){
      const str=badge.text||String(badge);ctx.font="600 13px "+FONT;
      const w=Math.min(INNER-40,ctx.measureText(str).width+20);
      if(bx+w>PAD+INNER-20){bx=PAD+20;y+=30;}
      box(bx,y,w,24,t.card,t.gold);
      text(str,bx+8,y+16,13,t.early,w-16,600);bx+=w+6;
    }
    if((data.badges||[]).length)y+=32;
    ctx.strokeStyle=t.gold;ctx.strokeRect(PAD,ratingY,INNER,y-ratingY+8);
    y+=22;
    const stats=[{label:"共记录",value:data.totalDraws+" "+data.unit},
      {label:"关键出货",value:data.keyCount+" 次"},...(data.stats||[]).filter(s=>!/累计抽数|累计开盒|累计寻觅/.test(s.label))];
    y=kpis(stats.slice(0,4),y);
    for(const stat of stats.slice(4)) y=wrap(stat.label+" · "+stat.value,PAD,y+13);
    text("关键出货 · 图鉴实录",PAD,y+14,17,t.accent,INNER,700,SERIF);y+=30;
    const hits=shownHits(data,data.hideDetails);
    for(const hit of hits){
      box(PAD,y,INNER,86,t.panel);
      const x=PAD+(showArt?82:14),w=PAD+INNER-x-14;
      if(showArt) thumb(hit.id,hit.name,PAD+12,y+11,56,hit.quantity);
      text(hit.name+" × "+hit.quantity,x,y+22,16,t.ink,w,700);
      text(hit.rangeText + (hit.replacedQuantity ? " · 含重复转换" : "") + (hit.compensationQuantity ? " · 含返还" : ""),x,y+42,13,t.muted,w);
      const pool=poolByKey.get(data.poolKey);
      const reference=pool?.keyRules?.prizes?.includes(hit.id)&&depthReference(pool);
      const depth=drawDepth(hit.lastDraw,reference||data.totalDraws);
      box(x,y+53,w,11,t.bg,null);
      box(x,y+53,w*depth,11,t[depthTone(depth)],null);
      text(reference ? hit.lastDraw+"/"+reference+" 抽 · 保底参考" : "记录进度 "+Math.round(depth*100)+"%",x,y+76,11,t.muted,w);
      y+=94;
    }
    if(!hits.length){text("暂无关键出货",PAD,y+18,14,t.muted);y+=28;}
    if(data.hitCount>hits.length){text("另有 "+(data.hitCount-hits.length)+" 条关键出货",PAD,y+14,13,t.muted);y+=24;}

  }else{
    const featured=data.ratedPools.map(splashId).find(id=>artwork[id]?.preview);
    y=masthead(data.totals.poolCount?"观星问计 · 本期活动总结":"观星问计 · 本期帅点记录",data.periodLabel,data.totals.poolCount?"抽卡记录汇总":"帅点变化",featured);
    const totals=data.totals;
    if(totals.poolCount)y=kpis([{label:"统计池数",value:totals.poolCount+" 个"},{label:"累计抽/开",value:totals.totalActions+" 次"},{label:"关键出货",value:totals.keyHitCount+" 次"}],y,3);
    if(data.ratedPools.length){text("活动池战绩",PAD,y+18,17,t.accent,INNER,700,SERIF);y+=30;}
    for(const p of data.ratedPools){
      const x=PAD+(showArt?82:14),w=PAD+INNER-x-14;
      const top=y;
      if(showArt)thumb(poolId(p),p.poolName,PAD+12,y+12,56);
      text(p.poolName+(p.category==="recruit" ? " · "+(p.pityThreshold ? p.pityThreshold+" 抽保底" : "保底待核实") : ""),x,y+25,19,t.ink,w,700,SERIF);
      text(p.title+(p.meterIndex==null?"":" · "+p.tier+" 阶")+" · "+p.totalDraws+" "+p.unit,x,y+48,15,t.accent,w,600);
      y+=70;
      for(const h of shownHits(p,data.options.hideDetails).slice(0,data.options.hideDetails?2:8)){
        if(showArt)thumb(h.id,h.name,x,y,24);
        text(h.name+" × "+h.quantity+" · "+h.rangeText,x+(showArt?32:0),y+17,13,t.ink,w-(showArt?32:0));y+=32;
      }
      y+=10;ctx.strokeStyle=t.line;ctx.strokeRect(PAD,top,INNER,y-top);y+=12;
    }
    if(data.factualPools.length){text("其他活动统计",PAD,y+18,17,t.accent,INNER,700,SERIF);y+=30;}
    for(const p of data.factualPools){
      const top=y,x=PAD+(showArt?62:14),w=PAD+INNER-x-14;
      if(showArt)thumb(poolId(p),p.poolName,PAD+12,y+12,40);
      text(p.poolName,x,y+22,16,t.ink,w,700,SERIF);
      text(p.cardTag,x,y+44,13,t.accent,w);
      y=wrap(p.summaryLine,x,y+64,w,13)+10;
      ctx.strokeStyle=t.line;ctx.strokeRect(PAD,top,INNER,y-top);y+=10;
    }
    if(data.rankSummary){
      const rank=data.rankSummary;
      text("帅点记录",PAD,y+18,17,t.accent,INNER,700,SERIF);y+=30;
      box(PAD,y,INNER,98,t.panel,t.gold);
      text("帅点 首次 → 最新",PAD+14,y+23,12,t.muted,INNER-28);
      text(rank.firstScore+" → "+rank.latestScore,PAD+14,y+55,24,t.accent,INNER-28,700,SERIF);
      text(rank.net===null?"变化待观测":"本期已观测净增减 "+signedScore(rank.net),PAD+14,y+80,14,rank.net!==null&&rank.net<0?t.late:t.ink,INNER-28,700);
      y+=118;
      if(rank.crossPeriod){
        y=wrap("跨期未定位："+signedScore(rank.crossPeriod.change)+"（"+chinaDate(rank.crossPeriod.fromAt)+" → "+chinaDate(rank.crossPeriod.toAt)+"）",PAD,y,INNER,13,t.muted);
      }
      if(rank.sessionGap) y=wrap("期间存在登录会话间隔，以上仅按已观测记录统计。",PAD,y,INNER,12,t.muted);
      const changed=(rank.categories||[]).filter(row=>row.change!==0);
      if(changed.length){
        const cats=changed.map(row=>(RANK_CATEGORIES[row.type-1]||"分类"+row.type)+" "+signedScore(row.change)).join(" · ");
        y=wrap("来源变化："+cats,PAD,y,INNER,12,t.ink);
      }
      y=wrap("观测范围："+chinaDate(rank.firstAt)+" — "+chinaDate(rank.lastAt)+" · "+rank.coverage,PAD,y,INNER,11,t.muted);
      y+=10;
    }
  }
  if(height){
    const fy=height-49;
    ctx.strokeStyle=t.line;ctx.beginPath();ctx.moveTo(PAD,fy-24);ctx.lineTo(PAD+INNER,fy-24);ctx.stroke();
    text(data.brandFooter,PAD,fy,14,t.accent,INNER*.46,700);
    if(data.options?.showDate){
      ctx.textAlign="right";
      text(new Date().toLocaleDateString("zh-CN"),PAD+INNER,fy,11,t.muted,INNER*.5);
      ctx.textAlign="left";
    }
  }
  return Math.ceil(y+102);
}

export function createDrawShare({ document, container, ledger, pools = [], onStatus, art, getArtwork, rankLedger }) {
  if (!document || !container || !ledger) return null;
  const win = document.defaultView;
  const overlay = document.createElement("div");
  overlay.className = "draw-share-overlay";
  overlay.hidden = true;
  const style = document.createElement("style");
  style.textContent = SHARE_CSS;
  const modal = document.createElement("section");
  modal.className = "draw-share-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", "抽卡战绩分享");
  modal.innerHTML =
    '<div class="draw-share-head"><h3><span class="draw-brand">图</span>抽卡战绩分享工作台</h3><button type="button" data-share-close>返回抽卡记录</button></div><div class="draw-share-body"><div class="draw-share-controls"><div class="draw-share-mode"><button type="button" data-share-mode="single">当前池单张卡</button><button type="button" data-share-mode="period">本期活动总结</button></div><label class="draw-share-field">当前卡池<select data-share-pool></select></label><label class="draw-share-field">自定义署名（选填） <span data-share-count>0 / 16</span><input data-share-name maxlength="32" autocomplete="off" placeholder="留空则不显示"><small>署名由你填写，仅保存在本机</small></label><label class="draw-share-field">活动期<select data-share-period></select></label><fieldset class="share-picks" data-share-picks hidden><legend>分享哪些池子</legend><small data-share-picked></small><div data-share-list></div></fieldset><div class="draw-share-field">称号风格<select data-share-pack></select><div class="draw-share-choices"><button type="button" data-pack-choice="classic"><b>观星雅称版</b><small>天命欧皇 · 星宿眷顾</small></button><button type="button" data-pack-choice="empire"><b>主公玩梗版</b><small>恭喜爹可以称帝了 · 狗托可是帝王之征啊</small></button></div></div><div class="draw-share-field">配色<select data-share-theme></select><div class="draw-share-choices"><button type="button" data-theme-choice="light"><span class="draw-color-dots"><i style="background:#f3eadb"></i><i style="background:#b43b2b"></i></span><b>宣纸朱砂</b><small>素雅宣纸</small></button><button type="button" data-theme-choice="dark"><span class="draw-color-dots"><i style="background:#1a1510"></i><i style="background:#dfb665"></i></span><b>观星暗金</b></button></div></div><div class="draw-share-options"><label><input type="checkbox" data-share-art checked> 展示武将立绘与道具图标</label><label><input type="checkbox" data-share-details> 只晒关键出货</label><label><input type="checkbox" data-share-date> 显示生成日期</label></div><div class="draw-share-actions"><button type="button" class="draw-primary" data-share-save>保存 PNG 图片</button><button type="button" data-share-copy>一键复制图片</button><button type="button" data-share-text>复制文字总结</button><button type="button" data-share-txt>导出文本</button></div><p class="draw-share-status"></p></div><div class="draw-share-preview"><div class="draw-meta">高清战绩预览 · <span data-share-dim></span></div><canvas width="760" height="620" aria-label="战绩图预览"></canvas></div></div>';
  overlay.append(style, modal);
  container.append(overlay);
  const $ = (selector) => modal.querySelector(selector);
  const canvas = $("canvas");
  const status = $(".draw-share-status");
  const modeButtons = [...modal.querySelectorAll("[data-share-mode]")];
  const nameInput = $("[data-share-name]");
  const periodSelect = $("[data-share-period]");
  const poolSelect = $("[data-share-pool]");
  const artInput = $("[data-share-art]");
  const ownedArt = !art;
  art ||= createDrawArt(document);
  const packSelect = $("[data-share-pack]");
  const themeSelect = $("[data-share-theme]");
  const detailsInput = $("[data-share-details]");
  const dateInput = $("[data-share-date]");
  const saveButton = $("[data-share-save]");
  const copyButton = $("[data-share-copy]");
  const textButton = $("[data-share-text]");
  const txtButton = $("[data-share-txt]");
  let mode = "single";
  let current = null;
  let periods = [];
  let summary = null;
  let single = null;
  let rendered = null;
  let statusError = false;
  let renderToken = 0;
  let nameDirty = false;
  let nameTimer = null;
  let currentKey = "";
  let periodPools = [];
  const picks = $("[data-share-picks]"), poolListNode = $("[data-share-list]");
  const choices = new Map();
  let loadedKey = "", periodDetails = [], rankData = null;
  function resetPeriods() {
    choices.clear();
    loadedKey = "";
    periodDetails = [];
    rankData = null;
    poolListNode.replaceChildren();
    picks.hidden = true;
  }
  function showChoices(key, details) {
    const items = periodShareChoices(details);
    if (!choices.has(key))
      choices.set(key, new Set(items.filter(item => !item.shallow).map(item => item.key)));
    const selected = choices.get(key);
    poolListNode.replaceChildren(...items.map(item => {
      const label = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.dataset.sharePick = item.key;
      check.checked = selected.has(item.key);
      const name = document.createElement("span");
      name.textContent = item.name;
      const count = document.createElement("small");
      count.textContent = item.count + " " + item.unit + " · " + item.label;
      label.append(check, name, count);
      return label;
    }));
    picks.hidden = !items.length;
    poolListNode.scrollTop = 0;
  }
  poolListNode.addEventListener("change", event => {
    const input = event.target, key = input.dataset.sharePick;
    if (!key || mode !== "period" || loadedKey !== periodSelect.value) return;
    const selected = choices.get(loadedKey);
    if (input.checked) selected.add(key);
    else selected.delete(key);
    void refresh();
  });
  let rankEpoch = null;
  let unsubscribeRank = null;
  setExportState(false, false);

  packSelect.replaceChildren(
    ...Object.values(TITLE_PACKS).map((pack) => {
      const option = document.createElement("option");
      option.value = pack.id;
      option.textContent = pack.label;
      return option;
    }),
  );
  themeSelect.replaceChildren(
    ...SHARE_THEMES.map((theme) => {
      const option = document.createElement("option");
      option.value = theme;
      option.textContent = theme === "light" ? "素雅宣纸（浅色）" : "观星暗金（深色）";
      return option;
    }),
  );
  detailsInput.checked = true;
  dateInput.checked = false;
  themeSelect.value = DEFAULT_SHARE_THEME;
  try {
    nameInput.value = win.localStorage.getItem("yjcm-share-name") || "";
  } catch {
    nameInput.value = "";
  }

  function setStatus(text, error = false) {
    status.textContent = text;
    status.classList.toggle("error", error);
    statusError = error;
    onStatus?.(text, error);
  }
  function options() {
    return {
      titlePack: packSelect.value,
      theme: themeSelect.value,
      customName: normalizeShareName(nameInput.value),
      hideDetails: detailsInput.checked,
      showDate: dateInput.checked,
    };
  }
  function syncMode() {
    $("[data-share-mode=single]").disabled = poolSelect.options.length === 0;
    for (const button of modeButtons)
      button.setAttribute("aria-pressed", String(button.dataset.shareMode === mode));
    periodSelect.disabled = mode !== "period";
    picks.hidden = mode !== "period" || !poolListNode.childElementCount;
    poolSelect.disabled = mode !== "single" || !poolSelect.options.length;
    if (mode === "single") packSelect.disabled = !poolSelect.options.length;
    periodSelect.parentElement.hidden = mode !== "period";
    poolSelect.parentElement.hidden = mode !== "single";
  }
  function syncChoices() {
    modal.dataset.tone = themeSelect.value;
    $("[data-share-count]").textContent = [...normalizeShareName(nameInput.value)].length + " / 16";
    for (const button of modal.querySelectorAll("[data-pack-choice],[data-theme-choice]")) {
      const pack = button.dataset.packChoice;
      button.setAttribute("aria-pressed", String(pack ? pack === packSelect.value : button.dataset.themeChoice === themeSelect.value));
      button.disabled = !!pack && packSelect.disabled;
    }
  }
  function setExportState(hasImage, hasText) {
    saveButton.disabled = !hasImage;
    copyButton.disabled = !hasImage;
    textButton.disabled = !hasText;
    txtButton.disabled = !hasText;
  }
  function clearRendered() {
    canvas.hidden = true;
    $("[data-share-dim]").textContent = "";
    if (rendered) canvas.width = canvas.width;
    rendered = null;
    setExportState(false, false);
  }
  async function draw(myToken) {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      clearRendered();
      setStatus("当前浏览器不能生成本地图片，请换 Chrome / Edge 再试。", true);
      return;
    }
    const kind = mode === "period" ? "summary" : "single";
    if (kind === "summary") {
      if (!summary || summary.empty) {
        clearRendered();
        setStatus("请至少勾选一个活动池，或选择有帅点记录的活动期。", true);
        return;
      }
    } else {
      if (!single || !single.eligible) {
        clearRendered();
        setStatus(single?.reason || "当前池没有可生成的战绩图。", true);
        return;
      }
    }
    const data = kind === "summary" ? summary : single;
    const poolByKey = new Map([...pools, ...periodPools].map(pool => [pool.key, pool]));
    if (current?.pool) poolByKey.set(current.pool.key, current.pool);
    let artwork = getArtwork?.() || {};
    if (artInput.checked && !Object.keys(artwork).length && ledger.getArtwork) {
      const job = Promise.resolve().then(() => ledger.getArtwork()).catch(() => null);
      let timer;
      const result = await Promise.race([job, new Promise(resolve => timer = win.setTimeout(resolve, 4500))]);
      win.clearTimeout(timer);
      if (myToken !== renderToken) return;
      artwork = result || artwork;
    }
    const images = new Map(), paths = new Set();
    const showArt = artInput.checked;
    for (const item of kind === "summary" ? [...data.ratedPools, ...data.factualPools] : [data]) {
      const id = poolArtId(poolByKey.get(item.poolKey), artwork) || item.hits?.find(hit => artwork[hit.id]?.preview)?.id;
      if (showArt) {
        paths.add(artwork[id]?.icon);
        paths.add(artwork[id]?.preview);
        if (!artwork[id]?.preview) {
          const bigId=(poolByKey.get(item.poolKey)?.keyRules?.prizes || []).find(id=>artwork[id]?.preview);
          paths.add(artwork[bigId]?.preview);
        }
        for (const hit of shownHits(item, data.options?.hideDetails))
          paths.add(artwork[hit.id]?.icon);
      }
    }
    if (paths.size) {
      await Promise.all([...paths].filter(Boolean).map(async path => images.set(path, await art.load(path))));
      if (myToken !== renderToken) return;
    }
    // Measure on an unscaled context, then resize clears the measurement pass.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const size = poster(ctx, data, kind, images, showArt, poolByKey, artwork);
    // Limit physical height to common browser canvas limits; larger summaries
    // keep all rows and reduce resolution rather than silently dropping pools.
    const scale = Math.min(2, 16000 / size, Math.sqrt(24000000 / (WIDTH * size)));
    canvas.width = Math.floor(WIDTH * scale);
    canvas.height = Math.floor(size * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    poster(ctx, data, kind, images, showArt, poolByKey, artwork, size);
    $("[data-share-dim]").textContent = canvas.width + " × " + canvas.height + " px";
    rendered = { kind, data, height: size };
    canvas.hidden = false;
    canvas.style.height = "auto";
    setExportState(true, mode === "period" || mode === "summary");
    setStatus(kind === "summary" && !data.totals.poolCount ? "仅分享本期帅点，已生成预览。" : "预览已生成，可保存或复制。");
  }
  function periodLabel(item) {
    if (item?.label) return item.label;
    const start = chinaDate(item?.start);
    const end = chinaDate(item?.end);
    return [item?.title, start === "—" ? "" : `${start} — ${end}`]
      .filter(Boolean)
      .join(" · ") || "本期活动";
  }
  async function syncPeriods(token) {
    const activity = listActivityPeriods(pools);
    let rankPeriods = [];
    if (rankLedger) {
      try {
        rankPeriods = await rankLedger.listSharePeriods();
      } catch {
        rankPeriods = [];
      }
    }
    if (token !== undefined && token !== renderToken) return null;
    const map = new Map(activity.map((item) => [item.key, item]));
    for (const item of Array.isArray(rankPeriods) ? rankPeriods : []) {
      if (
        item?.kind === "period" &&
        /^period:\d+:\d+$/.test(item.key) &&
        !map.has(item.key)
      )
        map.set(item.key, item);
    }
    const next = [...map.values()].sort(
      (a, b) => (b.start || 0) - (a.start || 0) || (b.end || 0) - (a.end || 0),
    );
    const previous = periodSelect.value;
    periods = next;
    periodSelect.replaceChildren(
      ...periods.map((item) => {
        const option = document.createElement("option");
        option.value = item.key;
        option.textContent = periodLabel(item);
        return option;
      }),
    );
    if (periods.some((item) => item.key === previous))
      periodSelect.value = previous;
    return periods;
  }
  async function loadPeriod(key) {
    const keys = selectPoolsForPeriod(pools, key).map((pool) => pool.key);
    const details = await Promise.all(keys.map(poolKey => ledger.readPool(poolKey)));
    if (details.some((d,i) => d?.pool?.key !== keys[i]))
      throw new Error("账本已变化，请重新打开总结。");
    let rankSummary = null;
    if (rankLedger && /^period:\d+:\d+$/.test(key)) {
      try {
        rankSummary = await rankLedger.readPeriodSummary(key);
      } catch {
        rankSummary = null;
      }
    }
    return { details, rankSummary };
  }
  async function refresh() {
    if (overlay.hidden) return;
    const myToken = ++renderToken;
    win.clearTimeout(nameTimer);
    nameDirty = false;
    const opts = options();
    summary = null;
    clearRendered();
    syncChoices();
    periodSelect.disabled = mode !== "period";
    setStatus("正在生成本地预览…");
    try {
      if (mode === "period") {
        const key = periodSelect.value;
        if (!key) {
          summary = null;
          clearRendered();
          picks.hidden = true;
          setStatus("暂无可分享的限时活动或帅点记录。", true);
          return;
        }
        if (loadedKey !== key) {
          loadedKey = "";
          poolListNode.replaceChildren();
          picks.hidden = true;
          const next = await loadPeriod(key);
          if (myToken !== renderToken) return;
          loadedKey = key;
          periodDetails = next.details.filter(d => isActivityPool(d.pool));
          periodPools = periodDetails.map(d => d.pool);
          rankData = next.rankSummary;
          showChoices(key, periodDetails);
        }
        summary = buildPeriodDrawSummary(periodDetails, {
          ...opts, selectedPoolKeys: choices.get(key), rankSummary: rankData,
          periodLabel: periodLabel(periods.find(item => item.key === key)),
        });
        $("[data-share-picked]").textContent = "已选 " + summary.totals.poolCount + " / " + poolListNode.childElementCount + " · 浅尝池可手动加入";
        packSelect.disabled = false;
        syncChoices();
        await draw(myToken);
      } else {
        if (!poolSelect.value) {
          single = null;
          clearRendered();
          setStatus("没有可单独分享的限时活动池。", true);
          return;
        }
        currentKey = poolSelect.value;
        if (current?.pool?.key !== currentKey) {
          const detail = await ledger.readPool(currentKey);
          if (myToken !== renderToken) return;
          current = detail;
        }
        const next = rateSinglePool(current, opts);
        if (myToken !== renderToken) return;
        single = next;
        if (single.eligible) {
          const official = [...next.hits, ...next.extraHits];
          const key = hit => [hit.id, hit.firstDraw, hit.lastDraw].join(":");
          const rows = new Map(official.map(hit => [key(hit), hit]));
          for (const hit of current.keyHits || []) {
            const rated = rows.get(key(hit));
            rows.set(key(hit), { ...hit, ...rated,
              rangeText: rated?.rangeText || (hit.exact ? `第 ${hit.firstDraw} ${next.unit}` : `第 ${hit.firstDraw}–${hit.lastDraw} ${next.unit}（${next.unit === "盒" ? "本次连开内" : "这次十连内"}）`),
            });
          }
          single = {
            ...next, hideDetails: opts.hideDetails,
            keyCount: new Set([...rows.values()].map(hit => hit.lastDraw)).size,
            hitCount: rows.size, hits: [...rows.values()], extraHits: [],
          };
        }
        packSelect.disabled = !single.eligible;
        syncChoices();
        if (!single.eligible) {
          clearRendered();
          setStatus(single.reason, true);
          return;
        }
        await draw(myToken);
      }
    } catch (error) {
      if (myToken !== renderToken) return;
      clearRendered();
      setStatus(error?.message || "生成失败，请稍后再试。", true);
    }
  }
  async function open({ detail, selectedPool, poolList, initialMode }) {
    const myToken = ++renderToken;
    win.clearTimeout(nameTimer);
    resetPeriods();
    periodSelect.replaceChildren();
    clearRendered();
    summary = single = null;
    current = detail;
    pools = Array.isArray(poolList) ? poolList : pools;
    currentKey = detail?.pool?.key || selectedPool?.key || "";
    const eligible = pools.filter(pool => canShareSinglePool(pool).eligible);
    poolSelect.replaceChildren(...eligible.map(pool => {
      const option = document.createElement("option");
      option.value = pool.key;
      option.textContent = pool.name;
      return option;
    }));
    poolSelect.value = eligible.some(pool => pool.key === currentKey) ? currentKey : eligible[0]?.key || "";
    const synced = await syncPeriods(myToken);
    if (myToken !== renderToken || !synced) return;
    const check = canShareSinglePool(detail?.pool || selectedPool);
    if (initialMode === "period" && (detail?.pool || selectedPool)) {
      const pool = detail?.pool || selectedPool;
      const key = "period:" + pool.periodStart + ":" + pool.periodEnd;
      if (periods.some(item => item.key === key)) periodSelect.value = key;
    }
    mode =
      initialMode === "period"
        ? "period"
        : check.eligible || !periods.length
          ? "single"
          : "period";
    if (!check.eligible && !periods.length) setStatus(check.reason, true);
    syncMode();
    syncChoices();
    if (myToken !== renderToken) return;
    overlay.hidden = false;
    modal.scrollTop = 0;
    await refresh();
  }
  function close() {
    renderToken++;
    win.clearTimeout(nameTimer);
    overlay.hidden = true;
    clearRendered();
    resetPeriods();
    periodSelect.replaceChildren();
  }
  async function blobOf() {
    const token = renderToken;
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      return token === renderToken ? blob : null;
    } catch {
      if (token !== renderToken) return null;
      artInput.checked = false;
      await refresh();
      const retry = renderToken;
      if (!rendered || retry !== token + 1) return null;
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      return retry === renderToken ? blob : null;
    }
  }
  async function savePng() {
    if (nameDirty) await refresh();
    if (!rendered) {
      setStatus("还没有可保存的图片，请先选好卡面。", true);
      return;
    }
    const blob = await blobOf();
    if (!blob) {
      setStatus("图片生成失败，请稍后再试。", true);
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `观星问计-${mode === "period" ? "本期总结" : single?.poolName || "抽卡战绩"}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("图片已保存。");
  }
  async function copyImage() {
    if (nameDirty) await refresh();
    if (!rendered) {
      setStatus("还没有可复制的图片，请先选好卡面。", true);
      return;
    }
    const blob = await blobOf();
    if (!blob || !win.navigator.clipboard || typeof win.ClipboardItem !== "function") {
      setStatus("当前浏览器不能复制图片，请点“保存 PNG 图片”。", true);
      return;
    }
    try {
      await win.navigator.clipboard.write([new win.ClipboardItem({ "image/png": blob })]);
      setStatus("图片已复制。");
    } catch {
      setStatus("复制失败，请点“保存 PNG 图片”手动保存。", true);
    }
  }
  async function copyText() {
    if (nameDirty) await refresh();
    if (!rendered) {
      setStatus("还没有可复制的总结，请先生成一版。", true);
      return;
    }
    const text = mode === "period" ? summary?.textSummary : "";
    if (!text) {
      setStatus("单池卡没有文字总结，请切到“本期活动总结”。", true);
      return;
    }
    try {
      await win.navigator.clipboard.writeText(text);
      setStatus("文字总结已复制。");
    } catch {
      setStatus("复制失败，请用“导出文本”。", true);
    }
  }
  async function exportText() {
    if (nameDirty) await refresh();
    if (!rendered) {
      setStatus("还没有可导出的总结，请先生成一版。", true);
      return;
    }
    const text = mode === "period" ? summary?.textSummary : "";
    if (!text) {
      setStatus("单池卡没有文字总结，请切到“本期活动总结”。", true);
      return;
    }
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "观星问计-本期抽卡总结.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("文字总结已导出。");
  }
  function rememberName() {
    try {
      win.localStorage.setItem("yjcm-share-name", normalizeShareName(nameInput.value));
    } catch {}
  }
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
    if (event.target.closest("[data-share-close]")) close();
    if (event.target.closest("[data-share-save]")) void savePng();
    if (event.target.closest("[data-share-copy]")) void copyImage();
    if (event.target.closest("[data-share-text]")) void copyText();
    if (event.target.closest("[data-share-txt]")) void exportText();
    const choice = event.target.closest("[data-pack-choice],[data-theme-choice]");
    if (choice) {
      if (choice.dataset.packChoice) packSelect.value = choice.dataset.packChoice;
      else themeSelect.value = choice.dataset.themeChoice;
      void refresh();
    }
    if (event.target.closest("[data-share-mode]")) {
      mode = event.target.closest("[data-share-mode]").dataset.shareMode;
      if (mode === "single") currentKey = poolSelect.value;
      syncMode();
      void refresh();
    }
  });
  overlay.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });
  overlay.addEventListener("keyup", (event) => event.stopPropagation());
  nameInput.addEventListener("input", event => {
    if (event.isComposing) return;
    nameInput.value = normalizeShareName(nameInput.value);
    syncChoices();
    nameDirty = true;
    win.clearTimeout(nameTimer);
    nameTimer = win.setTimeout(() => void refresh(), 120);
  });
  nameInput.addEventListener("compositionend", () => nameInput.dispatchEvent(new win.Event("input")));
  nameInput.addEventListener("change", () => {
    rememberName();
    nameDirty = true;
    void refresh();
  });
  poolSelect.addEventListener("change", () => { currentKey = poolSelect.value; void refresh(); });
  for (const input of [packSelect, themeSelect, periodSelect, detailsInput, dateInput, artInput])
    input.addEventListener("change", () => void refresh());
  if (typeof rankLedger?.subscribe === "function") {
    unsubscribeRank = rankLedger.subscribe((next) => {
      const epoch = next?.accountEpoch;
      if (rankEpoch === null) {
        rankEpoch = epoch;
        return;
      }
      if (epoch === rankEpoch) return;
      rankEpoch = epoch;
      const myToken = ++renderToken;
      clearRendered();
      summary = null;
      single = null;
      periodPools = [];
      resetPeriods();
      win.clearTimeout(nameTimer);
      periodSelect.replaceChildren();
      if (overlay.hidden) {
        periods = [];
        return;
      }
      setStatus("账号已切换，正在读取新的本期记录…");
      picks.hidden = true;
      void (async () => {
        const synced = await syncPeriods(myToken);
        if (myToken !== renderToken || !synced || overlay.hidden) return;
        await refresh();
      })();
    });
  }
  return {
    open,
    close,
    destroy() {
      close();
      unsubscribeRank?.();
      unsubscribeRank = null;
      if (ownedArt) art.destroy();
      win.clearTimeout(nameTimer);
      overlay.remove();
    },
    get state() {
      return { mode, rendered, statusError, single, summary };
    },
  };
}
