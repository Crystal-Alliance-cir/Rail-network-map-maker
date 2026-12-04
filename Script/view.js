'use strict';
/* ================= history / persistence ================= */
function snapshot(){return JSON.stringify(state);}
function commit(key){
  ssStamp++;altCands=null;
  pruneLinksOf(state);   // 消した駅につながっていた乗換を外す
  if(state.cx&&state.cx.length){const n=pruneCx(state);if(n)toast('交差の上下の設定を'+n+'件外しました（線の形が変わって、その交差がなくなったため）');}
  const js=snapshot(),now=Date.now();
  if(key&&key===lastKey&&now-lastT<800&&hist.i===hist.s.length-1&&hist.i>0){hist.s[hist.i]=js;}
  else{
    hist.s.length=hist.i+1;hist.s.push(js);hist.i++;
    if(hist.s.length>HIST_MAX){hist.s.shift();hist.i--;}
  }
  lastKey=key||null;lastT=now;
  scheduleSave();updateUndo();
}
// §23.3 自動保存はしない。変更があったら「未保存」の表示だけ更新する
const HIST_MAX=30;
let savedSnap=null;
function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>{updateSaveState();renderLayers();},250);}
function markSaved(){savedSnap=snapshot();updateSaveState();}
function isDirty(){return savedSnap===null?!!(state.lines.length||state.stations.length||state.texts.length||(state.images&&state.images.length)):snapshot()!==savedSnap;}
function updateSaveState(){const el=document.getElementById('saveState');if(!el)return;const d=isDirty();el.textContent=d?'● 未保存':'保存済み';el.title=d?'保存していない変更があります（ファイル → 保存）':'保存済みです';el.classList.toggle('dirty',d);}
window.addEventListener('beforeunload',e=>{if(isDirty()){e.preventDefault();e.returnValue='';}});
function loadJSON(js,keepSel){
  altCands=null;
  let o;try{o=JSON.parse(js);}catch(_){return false;}
  state=normalize(o);ssStamp++;
  const keep=new Set();
  if(keepSel)for(const k of sel)if(getObj(k))keep.add(k);
  sel=keep;selVi=-1;drawing=null;drag=null;
  onSelChange();requestRender();renderTB();applyTBX();
  return true;
}
function undo(){if(hist.i>0){hist.i--;lastKey=null;loadJSON(hist.s[hist.i],true);updateSaveState();updateUndo();}}
function redo(){if(hist.i<hist.s.length-1){hist.i++;lastKey=null;loadJSON(hist.s[hist.i],true);updateSaveState();updateUndo();}}
function updateUndo(){
  if(typeof renderTB==='function')setTimeout(renderTB,0);
  $$('[data-cmd="undo"]').forEach(b=>{b.disabled=hist.i<=0;});
  $$('[data-cmd="redo"]').forEach(b=>{b.disabled=hist.i>=hist.s.length-1;});
}
function savePrefs(){lsSet(LS_PREF,JSON.stringify({scale:prefs.scale,fmt:prefs.fmt,lanes:prefs.lanes,align:prefs.align,manualLanes:prefs.manualLanes,hubX:prefs.hubX,hubY:prefs.hubY,optH:prefs.optH,expRange:prefs.expRange,sideH:prefs.sideH,uiScale:prefs.uiScale,saveHistory:prefs.saveHistory,member:prefs.member,showGrid:prefs.showGrid,showGuides:prefs.showGuides,theme:prefs.theme,view:prefs.view,snap:snapOn,tutSeen:!!prefs.tutSeen,optOrder:prefs.optOrder||null}));}

/* ================= canvas / view ================= */
const cv=$('#cv'),ctx=cv.getContext('2d'),stage=$('#stage'),insp=$('#insp');
const optArea=$('#optArea'),propArea=$('#propArea'),detailEl=$('#detailPanel'),detailBody=$('#detailBody');
// 右側のパネル（オプション・プロパティ）と、詳細設定ウィンドウで、同じ操作を受け付ける
function readCss(){
  const cs=getComputedStyle(document.documentElement),g=n=>cs.getPropertyValue(n).trim();
  css={ws:g('--ws')||'#e4e7e9',dot:g('--dot')||'#c1c6cb',guide:g('--guide')||'#e60012',edge:g('--edge')||'#9aa0a5',rule:g('--rule')||'#dde0e3'};
}
function requestRender(){if(!raf)raf=requestAnimationFrame(render);}
function sizeOf(){return {W:cv.clientWidth||stage.clientWidth||900,H:cv.clientHeight||stage.clientHeight||600};}
function resize(){
  const {W,H}=sizeOf(),dpr=window.devicePixelRatio||1;
  cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
  requestRender();
}
function fit(){
  const {W,H}=sizeOf(),B=bounds(build(),state.s);
  if(!B){view={x:W/2-160,y:H/2-100,k:1};return;}
  const pad=Math.min(48,W/8),k=clamp(Math.min((W-pad*2)/B.w,(H-pad*2)/B.h),0.15,2);
  view.k=k;view.x=(W-B.w*k)/2-B.x*k;view.y=(H-B.h*k)/2-B.y*k;
}
// §3.3 選択対象のズーム
function zoomSel(){
  if(!sel.size){toast('ズームするものを選んでください');return;}
  const P=build();let bb=null;
  for(const p of P){if(p.o&&p.bb&&sel.has(p.o.k+':'+p.o.id))bb=bb?[Math.min(bb[0],p.bb[0]),Math.min(bb[1],p.bb[1]),Math.max(bb[2],p.bb[2]),Math.max(bb[3],p.bb[3])]:p.bb.slice();}
  if(!bb)return;
  const {W,H}=sizeOf(),w=Math.max(40,bb[2]-bb[0]),h=Math.max(40,bb[3]-bb[1]),pad=Math.min(80,W/6),k=clamp(Math.min((W-pad*2)/w,(H-pad*2)/h),0.15,4);
  view.k=k;view.x=W/2-(bb[0]+bb[2])/2*k;view.y=H/2-(bb[1]+bb[3])/2*k;requestRender();
}
function fitContent(){
  const {W,H}=sizeOf(),B=bounds(build(),Object.assign({},state.s,{canvasFixed:false,margin:Math.max(state.s.margin||0,state.s.stH)}));
  if(!B)return fit();
  const pad=Math.min(48,W/8),k=clamp(Math.min((W-pad*2)/B.w,(H-pad*2)/B.h),0.15,2);
  view.k=k;view.x=(W-B.w*k)/2-B.x*k;view.y=(H-B.h*k)/2-B.y*k;
}
function zoomAt(sx,sy,f){
  const k2=clamp(view.k*f,0.1,6),wx=(sx-view.x)/view.k,wy=(sy-view.y)/view.k;
  view.k=k2;view.x=sx-wx*k2;view.y=sy-wy*k2;requestRender();
}
function evWorld(e){
  const r=cv.getBoundingClientRect(),sx=e.clientX-r.left,sy=e.clientY-r.top;
  return {x:(sx-view.x)/view.k,y:(sy-view.y)/view.k,sx,sy};
}

// グリッド: 標準駅間隔（40px×全体サイズ）を基準にする。路線モードでは変えない。半分の間隔（短距離で使う）も薄く出す。
// 表示の有無（ここ）と、吸着の有無・細かさ（S.grid）は別々の設定
function drawGrid(W,H,dpr,onBoard){
  const base=BASE_STD.stGap*state.s.scale,half=base/2,k=view.k;
  ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.strokeStyle=onBoard?'#5b6670':css.dot;ctx.lineWidth=1;
  const x0=-view.x/k,y0=-view.y/k,x1=(W-view.x)/k,y1=(H-view.y)/k;
  const lines=(step,alpha)=>{
    if(step*k<7)return;
    ctx.globalAlpha=alpha;ctx.beginPath();
    for(let x=Math.floor(x0/step)*step;x<=x1;x+=step){const sx=Math.round(x*k+view.x)+0.5;ctx.moveTo(sx,0);ctx.lineTo(sx,H);}
    for(let y=Math.floor(y0/step)*step;y<=y1;y+=step){const sy=Math.round(y*k+view.y)+0.5;ctx.moveTo(0,sy);ctx.lineTo(W,sy);}
    ctx.stroke();
  };
  lines(half,onBoard?0.12:0.35);
  lines(base,onBoard?0.28:0.8);
  ctx.restore();
  return half*k;
}
let checker=null;
function checkerPattern(){
  if(checker)return checker;
  const c=document.createElement('canvas');c.width=c.height=16;
  const x=c.getContext('2d');x.fillStyle='#ffffff';x.fillRect(0,0,16,16);x.fillStyle='#d9dcdf';x.fillRect(0,0,8,8);x.fillRect(8,8,8,8);
  checker=ctx.createPattern(c,'repeat');return checker;
}

function drawSel(P){
  const k=view.k;
  ctx.save();ctx.strokeStyle=css.guide;ctx.fillStyle=css.guide;ctx.lineWidth=1.5/k;
  for(const q of P){
    if(!q.o||!sel.has(q.o.k+':'+q.o.id))continue;
    if(q.t==='img'){const b=q.bb;ctx.save();ctx.lineWidth=1.5/k;ctx.strokeRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);
      if(sel.size===1&&!isLockedO(q.o)){const s=8/k,xs=[b[0],(b[0]+b[2])/2,b[2]],ys=[b[1],(b[1]+b[3])/2,b[3]];ctx.fillStyle='#ffffff';for(const [,i,j] of IMG_H){ctx.fillRect(xs[i]-s/2,ys[j]-s/2,s,s);ctx.strokeRect(xs[i]-s/2,ys[j]-s/2,s,s);}}   // 画像編集ソフトのような8つのハンドル
      ctx.restore();continue;}
    if(q.t==='rr'){
      const pad=5/k;
      ctx.save();ctx.translate(q.cx,q.cy);if(q.rot)ctx.rotate(rad(q.rot));ctx.setLineDash([4/k,3/k]);
      ctx.strokeRect(-q.ow/2-pad,-q.oh/2-pad,q.ow+2*pad,q.oh+2*pad);ctx.restore();
    }else if(q.t==='tx'&&q.s&&q.o.k!=='st'){
      const pad=3/k,b=q.bb;ctx.save();ctx.setLineDash([4/k,3/k]);
      ctx.strokeRect(b[0]-pad,b[1]-pad,b[2]-b[0]+2*pad,b[3]-b[1]+2*pad);ctx.restore();
    }else if(q.t==='tx'&&q.s&&q.o.k==='st'&&q.sx!==undefined&&q.anchor!=='middle'||q.t==='tx'&&q.s&&q.o.k==='st'&&!q.hub&&q.rot===0&&q.size!==state.s.hubSize){
      const pad=3/k,b=q.bb;ctx.save();ctx.globalAlpha=0.55;ctx.setLineDash([2/k,3/k]);
      ctx.strokeRect(b[0]-pad,b[1]-pad,b[2]-b[0]+2*pad,b[3]-b[1]+2*pad);ctx.restore();
    }else if(q.t==='poly'){
      const sub=q.o.k==='line'&&sel.size===1&&!selWhole&&((selSeg&&selSeg.id===q.o.id)||selVi>=0);
      ctx.save();ctx.globalAlpha=sub?0.1:0.28;ctx.lineWidth=q.w+8/k;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=css.guide;
      ctx.beginPath();pathTo(ctx,polyCmds(q.pts,q.r,q.hops,q.gaps,q.vc));
      ctx.stroke();ctx.restore();
      if(sub&&selSeg&&selSeg.id===q.o.id&&selSeg.i<q.pts.length-1){
        ctx.save();ctx.globalAlpha=0.55;ctx.lineWidth=q.w+8/k;ctx.lineCap='round';ctx.strokeStyle=css.guide;
        ctx.beginPath();ctx.moveTo(q.pts[selSeg.i][0],q.pts[selSeg.i][1]);ctx.lineTo(q.pts[selSeg.i+1][0],q.pts[selSeg.i+1][1]);ctx.stroke();ctx.restore();
      }
    }
  }
  const one=singleSel();
  if(one&&one.k==='line'){
    const hs=8/k;
    one.obj.pts.forEach((v,i)=>{
      ctx.fillStyle=i===selVi?css.guide:'#ffffff';
      ctx.fillRect(v[0]-hs/2,v[1]-hs/2,hs,hs);ctx.strokeRect(v[0]-hs/2,v[1]-hs/2,hs,hs);
    });
  }
  ctx.restore();
}
function drawPreview(){
  const S=state.s,k=view.k;
  if(tool==='line'){
    ctx.save();
    if(drawing){
      const pts=drawing.pts.map(p=>[p[0],p[1]]);
      if(hoverPt)pts.push(hoverPt);
      if(pts.length>=2){
        const E0=drawing.ext?getL(drawing.ext.id):null;ctx.globalAlpha=0.8;ctx.lineWidth=(E0?lineW(E0,S):curVals(S).lw*(S.scale||1));ctx.strokeStyle=(E0&&E0.color)||S.lineColor;ctx.lineCap='round';ctx.lineJoin='round';
        ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);ctx.stroke();
      }
    }
    ctx.globalAlpha=1;ctx.fillStyle=css.guide;
    if(drawing)for(const p of drawing.pts){ctx.beginPath();ctx.arc(p[0],p[1],3.5/k,0,Math.PI*2);ctx.fill();}
    if(hoverPt){ctx.beginPath();ctx.arc(hoverPt[0],hoverPt[1],4.5/k,0,Math.PI*2);ctx.lineWidth=1.5/k;ctx.strokeStyle=css.guide;ctx.stroke();}
    ctx.restore();
  }else if((tool==='station'||tool==='hub')&&ghost){
    const P=[];pillPrims(ghost,S,P);labelPrims(ghost,S,P);
    ctx.save();ctx.globalAlpha=0.55;drawPrims(ctx,P);ctx.restore();
  }
  if(drag&&drag.type==='marquee'){
    const a=drag.a,b=drag.b;
    ctx.save();ctx.fillStyle=css.guide;ctx.globalAlpha=0.07;
    ctx.fillRect(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.abs(a.x-b.x),Math.abs(a.y-b.y));
    ctx.globalAlpha=1;ctx.strokeStyle=css.guide;ctx.lineWidth=1/k;ctx.setLineDash([4/k,3/k]);
    ctx.strokeRect(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.abs(a.x-b.x),Math.abs(a.y-b.y));
    ctx.restore();
  }
}
function render(){
  raf=0;
  const {W,H}=sizeOf(),dpr=window.devicePixelRatio||1;
  if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(H*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);}
  const S=state.s;
  const t=allText();
  if(t!==textSig){textSig=t;needFonts(t+'AaBbCc0123456789');}
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle=css.ws;ctx.fillRect(0,0,W,H);
  if(prefs.showGrid)drawGrid(W,H,dpr);
  const P=build(),B=bounds(P,S);
  ctx.setTransform(dpr*view.k,0,0,dpr*view.k,dpr*view.x,dpr*view.y);
  if(B){
    if(S.transparent){
      ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=checkerPattern();
      ctx.fillRect(B.x*view.k+view.x,B.y*view.k+view.y,B.w*view.k,B.h*view.k);ctx.restore();
    }else{ctx.fillStyle=S.bg;ctx.fillRect(B.x,B.y,B.w,B.h);}
    ctx.strokeStyle=css.edge;ctx.lineWidth=1/view.k;ctx.strokeRect(B.x-0.5/view.k,B.y-0.5/view.k,B.w+1/view.k,B.h+1/view.k);
    if(prefs.showGrid){   // 台紙の上にもグリッドを重ねる（書き出しには入らない）
      ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.beginPath();ctx.rect(B.x*view.k+view.x,B.y*view.k+view.y,B.w*view.k,B.h*view.k);ctx.clip();
      drawGrid(W,H,dpr,true);ctx.restore();
    }
  }
  drawPrims(ctx,P);
  const GL=laneGuides();
  if(GL.length){
    ctx.save();ctx.strokeStyle='#9aa0a6';ctx.globalAlpha=0.9;ctx.lineWidth=Math.max(2,S.lineWidth*0.5);ctx.lineCap='butt';ctx.setLineDash([S.lineWidth*0.8,S.lineWidth*0.8]);
    for(const g of GL){ctx.beginPath();ctx.moveTo(g.x1,g.y1);ctx.lineTo(g.x2,g.y2);ctx.stroke();}
    ctx.restore();
  }
  drawSel(P);
  drawCxMarks();
  drawCxSel();
  drawAlts();drawAlignPrev();drawDts();drawLinkPending();
  if(ovGuides.length){
    ctx.save();ctx.strokeStyle=css.guide;ctx.globalAlpha=0.55;ctx.lineWidth=1.5/view.k;ctx.setLineDash([6/view.k,5/view.k]);
    for(const g of ovGuides){ctx.beginPath();ctx.moveTo(g[0],g[1]);ctx.lineTo(g[2],g[3]);ctx.stroke();}
    ctx.restore();
  }
  if(guides.length){
    ctx.save();ctx.strokeStyle=css.guide;ctx.lineWidth=1/view.k;ctx.globalAlpha=0.9;
    for(const g of guides){ctx.beginPath();ctx.moveTo(g[0],g[1]);ctx.lineTo(g[2],g[3]);ctx.stroke();}
    ctx.restore();
  }
  drawPreview();
  $('#zPct').textContent=Math.round(view.k*100)+'%';
}

/* ================= hit testing ================= */
// §18.2 ロック中のものと、§21.2 選択の種類（全・駅・線・字）に合わないものは、キャンバスでは選べない（hitAny のときだけ選べる: 右クリック）
let selKind='all',hitAny=false;
