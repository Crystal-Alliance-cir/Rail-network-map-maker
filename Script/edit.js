'use strict';
function isLockedO(o){
  if(!o)return false;
  const x=getObj(o.k+':'+o.id);if(!x)return false;
  if(x.obj.lock)return true;
  if(o.k==='st')return (x.obj.lineIds||[]).some(id=>{const L=getL(id);return L&&L.lock;});   // 路線のロックは、配下の駅にも効く
  return false;
}
function kindOK(k){return selKind==='all'||selKind===k||((k==='dt'||k==='link')&&selKind==='line');}
function pickable(o){return hitAny||(kindOK(o.k)&&!isLockedO(o));}
function dtHit(p,tol){
  for(const d of (state.dts||[]).slice().reverse()){if(d.hidden)continue;const o={k:'dt',id:d.id};if(!pickable(o))continue;const g=geom(d,state.s),dx=p.x-d.x,dy=p.y-d.y,t=rad(-g.rot),c=Math.cos(t),sn=Math.sin(t);if(Math.abs(dx*c-dy*sn)<=g.w/2+tol&&Math.abs(dx*sn+dy*c)<=g.h/2+tol)return o;}
  return null;
}
function hitTest(p,tolPx){
  const tol=tolPx/view.k,P=build();
  {const o=dtHit(p,tol);if(o)return o;}
  for(let i=P.length-1;i>=0;i--){
    const q=P[i];
    if(!q.o||!pickable(q.o))continue;
    if(q.t==='img'){if(p.x>=q.bb[0]-tol&&p.x<=q.bb[2]+tol&&p.y>=q.bb[1]-tol&&p.y<=q.bb[3]+tol)return q.o;continue;}
    if(q.t==='rr'){
      const dx=p.x-q.cx,dy=p.y-q.cy,t=rad(-q.rot),c=Math.cos(t),s=Math.sin(t);
      const lx=dx*c-dy*s,ly=dx*s+dy*c;
      if(Math.abs(lx)<=q.ow/2+tol&&Math.abs(ly)<=q.oh/2+tol)return q.o;
    }else if(q.t==='tx'){
      if(!q.s)continue;
      const b=q.bb;
      if(p.x>=b[0]-tol&&p.x<=b[2]+tol&&p.y>=b[1]-tol&&p.y<=b[3]+tol)return q.o;
    }else if(q.t==='poly'){
      if(distPoly(q.pts,p.x,p.y)<=Math.max(q.w/2,3)+tol)return q.o;
    }
  }
  return null;
}
// 当たった物をすべて、近い順（同じなら手前が先）に返す。タッチでは指の太さ分、広めに取って「いちばん近い物」を選ぶ
function hitAll(p,tolPx){
  const tol=tolPx/view.k,P=build(),seen=new Map();
  {const o=dtHit(p,tol);if(o)seen.set('dt:'+o.id,{o,key:'dt:'+o.id,d:0,z:1e9});}
  for(let i=P.length-1;i>=0;i--){
    const q=P[i];
    if(!q.o||!pickable(q.o))continue;
    let d=null;
    if(q.t==='img'){const b=q.bb;if(p.x>=b[0]-tol&&p.x<=b[2]+tol&&p.y>=b[1]-tol&&p.y<=b[3]+tol)d=Math.hypot(Math.max(0,b[0]-p.x,p.x-b[2]),Math.max(0,b[1]-p.y,p.y-b[3]))+0.5;}
    else if(q.t==='rr'){
      const dx=p.x-q.cx,dy=p.y-q.cy,t=rad(-q.rot),c=Math.cos(t),sn=Math.sin(t);
      const lx=dx*c-dy*sn,ly=dx*sn+dy*c;
      if(Math.abs(lx)<=q.ow/2+tol&&Math.abs(ly)<=q.oh/2+tol)d=Math.hypot(Math.max(0,Math.abs(lx)-q.ow/2),Math.max(0,Math.abs(ly)-q.oh/2));
    }else if(q.t==='tx'){
      if(!q.s)continue;
      const b=q.bb;
      if(p.x>=b[0]-tol&&p.x<=b[2]+tol&&p.y>=b[1]-tol&&p.y<=b[3]+tol)d=Math.hypot(Math.max(0,b[0]-p.x,p.x-b[2]),Math.max(0,b[1]-p.y,p.y-b[3]));
    }else if(q.t==='poly'){
      const dd=distPoly(q.pts,p.x,p.y);
      if(dd<=Math.max(q.w/2,3)+tol)d=Math.max(0,dd-q.w/2);
    }
    if(d===null)continue;
    const key=q.o.k+':'+q.o.id;
    if(!seen.has(key)||d<seen.get(key).d)seen.set(key,{o:q.o,key,d,z:i});
  }
  return [...seen.values()].sort((a,b)=>a.d-b.d||b.z-a.z);
}
function segHitsRect(ax,ay,bx,by,r){
  const inside=(x,y)=>x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3];
  if(inside(ax,ay)||inside(bx,by))return true;
  const ccw=(x1,y1,x2,y2,x3,y3)=>(y3-y1)*(x2-x1)>(y2-y1)*(x3-x1);
  const inter=(x1,y1,x2,y2,x3,y3,x4,y4)=>ccw(x1,y1,x3,y3,x4,y4)!==ccw(x2,y2,x3,y3,x4,y4)&&ccw(x1,y1,x2,y2,x3,y3)!==ccw(x1,y1,x2,y2,x4,y4);
  const [x0,y0,x1,y1]=r;
  return inter(ax,ay,bx,by,x0,y0,x1,y0)||inter(ax,ay,bx,by,x1,y0,x1,y1)||inter(ax,ay,bx,by,x1,y1,x0,y1)||inter(ax,ay,bx,by,x0,y1,x0,y0);
}
function finishMarquee(d){
  const r=[Math.min(d.a.x,d.b.x),Math.min(d.a.y,d.b.y),Math.max(d.a.x,d.b.x),Math.max(d.a.y,d.b.y)];
  if((r[2]-r[0])*view.k<4&&(r[3]-r[1])*view.k<4)return;
  const S=state.s,hit=new Set(d.add?sel:[]);
  const meets=b=>b[0]<=r[2]&&b[2]>=r[0]&&b[1]<=r[3]&&b[3]>=r[1];
  for(const L of state.lines){
    let ok=false;
    for(let i=0;i<L.pts.length-1&&!ok;i++)ok=segHitsRect(L.pts[i][0],L.pts[i][1],L.pts[i+1][0],L.pts[i+1][1],r);
    if(ok)hit.add('line:'+L.id);
  }
  for(const s of state.stations)if(meets(stBB(s,S)))hit.add('st:'+s.id);
  for(const t of state.texts){
    const size=t.size||S.labelSize,w=measure(t.text||'',size);
    if(meets([t.x-w/2,t.y-size/2,t.x+w/2,t.y+size/2]))hit.add('text:'+t.id);
  }
  for(const m of (state.images||[]))if(meets([m.x-m.w/2,m.y-m.h/2,m.x+m.w/2,m.y+m.h/2]))hit.add('img:'+m.id);
  for(const d of (state.dts||[]))if(meets(stBB(d,S)))hit.add('dt:'+d.id);
  for(const k of [...hit]){if(d.add&&sel.has(k))continue;const o=getObj(k);if(!o||o.obj.hidden||!pickable(o))hit.delete(k);}
  sel=hit;selVi=-1;selSeg=null;selWhole=true;onSelChange();
}

/* ================= pointer interaction ================= */
function detectDbl(e){
  const now=performance.now();
  const dbl=!!lastClick&&now-lastClick.t<350&&Math.hypot(lastClick.x-e.clientX,lastClick.y-e.clientY)<8;
  lastClick={t:now,x:e.clientX,y:e.clientY};
  return dbl;
}
function cap(e){try{cv.setPointerCapture(e.pointerId);}catch(_){}}
function withSnap(e,fn){
  const prev=snapOn;if(e&&e.altKey&&!(drag&&drag.altDup))snapOn=false;   // Alt+ドラッグ複製のときは、吸着を外さない
  try{return fn();}finally{snapOn=prev;}
}
/* ---- 路線の重なり防止（吸着とは別の処理） ----
   路線を新しく置く・動かすとき、既存の路線と重なる（並走して太さ分も離れていない）場合は、左右（縦の線なら左右、横の線なら上下）の
   空いているレーンへ寄せる。左右の優先は、近い方→同じ距離なら左（上）。両側にも置けないときは動かさず、警告だけ出す。
   駅や接続点は動かさない（路線本体だけを対象にする） */
function segOverlap(a0,a1,b0,b1,tolDist){
  const ax=a1[0]-a0[0],ay=a1[1]-a0[1],al=Math.hypot(ax,ay),bx=b1[0]-b0[0],by=b1[1]-b0[1],bl=Math.hypot(bx,by);
  if(al<1||bl<1)return false;
  const ux=ax/al,uy=ay/al,vx=bx/bl,vy=by/bl;
  if(Math.abs(ux*vy-uy*vx)>0.03)return false;
  const dist=Math.abs((b0[0]-a0[0])*uy-(b0[1]-a0[1])*ux);
  if(dist>tolDist)return false;
  const s0=(b0[0]-a0[0])*ux+(b0[1]-a0[1])*uy,s1=(b1[0]-a0[0])*ux+(b1[1]-a0[1])*uy;
  return Math.min(al,Math.max(s0,s1))-Math.max(0,Math.min(s0,s1))>6;
}

function overlapPairs(polys,ignore){
  const pairs=[];
  for(const P of polys)for(let i=0;i<P.pts.length-1;i++)for(const O of state.lines){
    if(ignore.has(O.id))continue;
    const tol=Math.max(P.w,lineW(O))*0.9;
    for(let j=0;j<O.pts.length-1;j++)if(segOverlap(P.pts[i],P.pts[i+1],O.pts[j],O.pts[j+1],tol))pairs.push({a:[P.pts[i],P.pts[i+1]],b:[O.pts[j],O.pts[j+1]]});
  }
  return pairs;
}
function avoidOverlap(polys,ignore){
  const g=state.s.laneGap,pairs=overlapPairs(polys,ignore);
  if(!pairs.length)return {pairs,shift:null,blocked:false};
  const dirs=[];
  for(const pr of pairs){
    const dx=pr.b[1][0]-pr.b[0][0],dy=pr.b[1][1]-pr.b[0][1],l=Math.hypot(dx,dy)||1;
    let nx=-dy/l,ny=dx/l;
    if(nx>1e-6||(Math.abs(nx)<=1e-6&&ny>0)){nx=-nx;ny=-ny;}   // 左（縦に近い向きなら上）向き
    // いまの位置が、相手の線から法線方向にどれだけずれているか（ちょうどレーン間隔に置くための補正）
    const off=(pr.a[0][0]-pr.b[0][0])*nx+(pr.a[0][1]-pr.b[0][1])*ny;
    if(!dirs.some(d=>Math.abs(d[0]-nx)<1e-3&&Math.abs(d[1]-ny)<1e-3))dirs.push([nx,ny,off]);
  }
  const cands=[];
  for(const d of dirs)for(let k=1;k<=3;k++){
    cands.push([d[0]*(g*k-d[2]),d[1]*(g*k-d[2]),k],[d[0]*(-g*k-d[2]),d[1]*(-g*k-d[2]),k]);   // 左（上）側を先に
  }
  // §1.1／§13.2: システムが勝手に線を動かさない。空いている位置は「候補」として出すだけ（選んだときだけ動く）
  const all=cands.concat((()=>{const f=[];for(const d of dirs)for(let k=4;k<=14;k++)f.push([d[0]*(g*k-d[2]),d[1]*(g*k-d[2]),k],[d[0]*(-g*k-d[2]),d[1]*(-g*k-d[2]),k]);return f;})());
  all.sort((a,b)=>Math.hypot(a[0],a[1])-Math.hypot(b[0],b[1]));   // 実際に動かす距離が近い順
  const alts=[];
  for(const c of all){
    if(alts.length>=3)break;
    const moved=polys.map(P=>({w:P.w,pts:P.pts.map(q=>[q[0]+c[0],q[1]+c[1]])}));
    if(!overlapPairs(moved,ignore).length&&!alts.some(a=>Math.hypot(a[0]-c[0],a[1]-c[1])<g*0.5))alts.push([c[0],c[1]]);
  }
  return {pairs,shift:null,blocked:true,alts};
}
// ---- 交差の直接選択 ----
// 2本の路線が交わる所（円の中心）をクリックすると「交差」を選べる。パネルで、どちらを上にするか、橋の種類を決める
let selCx=null;   // {a,b,x,y}
function crossingAt(p,tol){
  if(state.lines.length<2)return null;
  let best=null,bd=tol;
  for(const k of listCrossings(state)){const d=Math.hypot(k.x-p.x,k.y-p.y);if(d<=bd){bd=d;best=k;}}
  return best;
}
function curCx(){
  if(!selCx)return null;
  let best=null,bd=CX_TOL;
  for(const k of listCrossings(state)){if(k.a!==selCx.a||k.b!==selCx.b)continue;const d=Math.hypot(k.x-selCx.x,k.y-selCx.y);if(d<=bd){bd=d;best=k;}}
  if(best){selCx.x=best.x;selCx.y=best.y;}
  return best;
}
function selectCx(k){sel=new Set();selVi=-1;selSeg=null;selWhole=false;selCx={a:k.a,b:k.b,x:k.x,y:k.y};onSelChange();requestRender();}
function drawCxSel(){
  const k=curCx();if(!k)return;
  ctx.save();ctx.strokeStyle=css.guide;ctx.lineWidth=3/view.k;ctx.beginPath();ctx.arc(k.x,k.y,17/view.k,0,Math.PI*2);ctx.stroke();
  ctx.setLineDash([5/view.k,4/view.k]);ctx.beginPath();ctx.arc(k.x,k.y,24/view.k,0,Math.PI*2);ctx.stroke();ctx.restore();
}
function crossingSection(){
  const k=curCx();
  if(!k){selCx=null;return '';}
  const A=getL(k.a),B=getL(k.b),O=getL(k.over),bI=k.over===k.segO.id?k.segO.i:k.segU.i;
  const style=(O&&O.cross&&O.cross[bI])||'',pos=Math.round(k.x*10)/10+', '+Math.round(k.y*10)/10;
  const tag=(L)=>'<i class="chip" style="background:'+esc((L&&L.color)||state.s.lineColor)+'"></i>'+esc(L?lineLabel(L):'路線');
  const val=(o)=>k.a+':'+k.b+':'+Math.round(k.x*100)/100+':'+Math.round(k.y*100)/100+':'+o;
  let h='<section class="sec"><h2>交差</h2><p class="note" style="margin:0 0 8px">'+tag(A)+' と '+tag(B)+' が交わる所（'+esc(pos)+'）</p>';
  h+='<div class="row"><label>上になる線</label><div class="seg" role="group">'
    +'<button type="button" data-a="cx.set" data-v="'+val(k.a)+'" aria-pressed="'+(k.manual&&k.over===k.a)+'">'+esc(A?lineLabel(A):'A')+'</button>'
    +'<button type="button" data-a="cx.set" data-v="'+val(k.b)+'" aria-pressed="'+(k.manual&&k.over===k.b)+'">'+esc(B?lineLabel(B):'B')+'</button>'
    +'<button type="button" data-a="cx.set" data-v="'+val(0)+'" aria-pressed="'+(!k.manual)+'" title="路線ごとの上下（重なり順）に従う">路線の順</button></div></div>';
  h+='<div class="row stack"><label>交差の種類</label>'+inSeg('cx.style',BRIDGE_OPTS.map(([v,l])=>[k.over+':'+bI+':'+(v==='none'?'':v),l]),k.over+':'+bI+':'+style).replace('class="seg"','class="seg s4"').replace(/（/g,'<wbr>（')+'</div>';
  h+='<p class="note">交差の種類は、上になる線（'+esc(O?lineLabel(O):'')+'）の、この区間の設定です。同じ区間の、ほかの交差にも同じ種類が使われます。</p>';
  h+='<div class="btns"><button type="button" class="mini" data-act="selline" data-id="'+k.a+'">'+esc(A?lineLabel(A):'A')+'を選ぶ</button><button type="button" class="mini" data-act="selline" data-id="'+k.b+'">'+esc(B?lineLabel(B):'B')+'を選ぶ</button></div></section>';
  return h;
}
// ---- 代替位置の提示 ----
// 重なりを避けられなかったとき、置ける場所の候補を破線で見せる（最大3つ）。タップするとそこへ移動する。何もしなければ、そのまま。
let altCands=null;   // {items:[{pts:[[x,y],…],chip:[x,y],apply()}]}
function showAlts(items,msg){
  altCands=null;
  if(!items.length)return false;
  altCands={items};requestRender();
  toast(msg+'（候補は破線の①〜'+['①','②','③'][items.length-1]+'。タップするとそこへ移動します）');
  return true;
}
function clearAlts(){if(altCands){altCands=null;requestRender();}}
function altHit(p){
  if(!altCands)return -1;
  const tolChip=16/view.k,tolLine=9/view.k;
  for(let i=0;i<altCands.items.length;i++){
    const it=altCands.items[i];
    if(Math.hypot(p.x-it.chip[0],p.y-it.chip[1])<=tolChip)return i;
    for(let j=0;j<it.pts.length-1;j++){
      const a=it.pts[j],b=it.pts[j+1],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy||1,t=clamp(((p.x-a[0])*dx+(p.y-a[1])*dy)/l2,0,1);
      if(Math.hypot(p.x-(a[0]+dx*t),p.y-(a[1]+dy*t))<=tolLine)return i;
    }
  }
  return -1;
}
function drawAlts(){
  if(!altCands)return;
  ctx.save();
  altCands.items.forEach((it,i)=>{
    ctx.strokeStyle=css.guide;ctx.globalAlpha=0.9;ctx.lineWidth=3/view.k;ctx.setLineDash([9/view.k,6/view.k]);
    ctx.beginPath();it.pts.forEach((q,j)=>j?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle=css.guide;ctx.beginPath();ctx.arc(it.chip[0],it.chip[1],12/view.k,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ffffff';ctx.font=(13/view.k)+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(i+1),it.chip[0],it.chip[1]+0.5/view.k);
  });
  ctx.restore();
}
function shiftSel(dx,dy){
  for(const key of sel){
    const o=getObj(key);if(!o)continue;
    if(o.k==='line')o.obj.pts=o.obj.pts.map(q=>[q[0]+dx,q[1]+dy]);else{o.obj.x+=dx;o.obj.y+=dy;}
  }
  ssStamp++;
}
function polyMid(pts){let L=0;for(let i=0;i<pts.length-1;i++)L+=Math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]);let t=L/2;for(let i=0;i<pts.length-1;i++){const d=Math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]);if(t<=d||i===pts.length-2){const f=d?t/d:0;return [pts[i][0]+(pts[i+1][0]-pts[i][0])*f,pts[i][1]+(pts[i+1][1]-pts[i][1])*f];}t-=d;}return pts[0];}
// 動かしている間に出す、レーン間隔のガイド（重なった相手の路線の左右）
let ovGuides=[];
function setOvGuides(pairs){
  ovGuides=[];
  const g=state.s.laneGap,seen=new Set();
  for(const pr of pairs){
    const [b0,b1]=pr.b,key=b0.join(',')+'|'+b1.join(',');
    if(seen.has(key))continue;seen.add(key);
    const dx=b1[0]-b0[0],dy=b1[1]-b0[1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;
    for(const sg of [1,-1])ovGuides.push([b0[0]+nx*g*sg,b0[1]+ny*g*sg,b1[0]+nx*g*sg,b1[1]+ny*g*sg]);
  }
}
// 吸着したとき、他の駅・線の点と縦横がそろっていれば赤いガイド線を出す
let guides=[];
function setGuides(pts,ex,extra){
  guides=[];
  if(!prefs.showGuides||!pts||!pts.length)return;
  const others=extra?extra.slice():[];
  for(const s of state.stations){if(ex&&ex.st&&ex.st.has(s.id))continue;others.push([s.x,s.y]);}
  for(const L of state.lines){
    if(ex&&ex.line&&ex.line.has(L.id))continue;
    L.pts.forEach((v,i)=>{if(ex&&ex.v&&ex.v.has(L.id+':'+i))return;others.push(v);});
  }
  const tol=0.6,v=[],h=[];
  for(const P of pts){
    for(const Q of others){
      if(Math.abs(P[0]-Q[0])<tol&&Math.abs(P[1]-Q[1])>1)v.push({x:P[0],y1:Math.min(P[1],Q[1]),y2:Math.max(P[1],Q[1]),d:Math.abs(P[1]-Q[1])});
      if(Math.abs(P[1]-Q[1])<tol&&Math.abs(P[0]-Q[0])>1)h.push({y:P[1],x1:Math.min(P[0],Q[0]),x2:Math.max(P[0],Q[0]),d:Math.abs(P[0]-Q[0])});
    }
  }
  v.sort((a,b)=>a.d-b.d);h.sort((a,b)=>a.d-b.d);
  for(const g of v.slice(0,4))guides.push([g.x,g.y1,g.x,g.y2]);
  for(const g of h.slice(0,4))guides.push([g.x1,g.y,g.x2,g.y]);
}
function clearGuides(){if(guides.length){guides=[];requestRender();}}
const ptrs=new Map();
let pinch=null,touchIgnore=false,lastPointerType='mouse',gestureStart=null;
document.addEventListener('pointerdown',e=>{lastPointerType=e.pointerType||'mouse';},true);
function cancelDrag(){
  lastMoveEv=null;
  if(drag&&(drag.type==='move'||drag.type==='vertex'||drag.type==='seg'||drag.type==='imgrs')&&(drag.started||drag.moved))loadJSON(hist.s[hist.i],true);
  drag=null;pinch=null;hoverPt=null;guides=[];ovGuides=[];
  onSelChange();requestRender();
}
function onCancel(e){
  if(e.pointerType==='touch'){ptrs.delete(e.pointerId);if(!ptrs.size)touchIgnore=false;}
  cancelDrag();
}
function startPinch(){
  // 1本指の操作が途中なら、確定せずに取りやめる（ピンチ中に駅や路線が動かないように）
  if(drag&&(drag.type==='move'||drag.type==='vertex'||drag.type==='seg'||drag.type==='imgrs')&&(drag.started||drag.moved))loadJSON(hist.s[hist.i],true);
  if(drawing&&gestureStart&&drawing.pts.length>gestureStart.draw&&performance.now()-gestureStart.t<700){
    drawing.pts.length=gestureStart.draw;if(!drawing.pts.length)drawing=null;
  }
  guides=[];hoverPt=null;ghost=null;
  const [a,b]=[...ptrs.values()],r=cv.getBoundingClientRect();
  const cx=(a.x+b.x)/2-r.left,cy=(a.y+b.y)/2-r.top;
  pinch={d0:Math.hypot(a.x-b.x,a.y-b.y)||1,k0:view.k,wx:(cx-view.x)/view.k,wy:(cy-view.y)/view.k};
  drag={type:'pinch'};
  requestRender();
}
function onDown(e){
  if(popEl){closeMenu();return;}
  if(e.button===0||e.pointerType==='touch'){qeDown={x:e.clientX,y:e.clientY};if(qeOpen&&qeMode!=='opt')closeQE();}
  if(altCands){const ai=altHit(evWorld(e));if(ai>=0){const it=altCands.items[ai];altCands=null;it.apply();return;}clearAlts();}
  if(e.pointerType==='touch'){
    if(touchIgnore)return;
    ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(ptrs.size>=2){startPinch();cap(e);return;}
    gestureStart={t:performance.now(),draw:drawing?drawing.pts.length:0};
  }
  if(e.pointerType==='mouse'&&e.button===2){if(drawing)finishLine();return;}
  const p=evWorld(e);
  if(e.button===1||(e.button===0&&(space||tool==='pan'))){
    drag={type:'pan',sx:e.clientX,sy:e.clientY,vx:view.x,vy:view.y};cap(e);cv.style.cursor='grabbing';e.preventDefault();return;
  }
  if(e.button!==0&&e.pointerType==='mouse')return;
  const dbl=detectDbl(e);
  if(tool==='line')return lineDown(e,p,dbl);
  if(tool==='station'||tool==='hub')return placeStation(e,p);
  if(tool==='dt')return placeDt(e,p);
  if(tool==='link')return linkDown(e,p);
  if(tool==='text')return placeText(e,p);
  if(tool==='erase')return eraseDown(e,p);
  if(tool==='marquee')return marqueeDown(e,p);
  selectDown(e,p,dbl);
}
function eraseDown(e,p){
  const touch=e.pointerType==='touch';
  let hit;
  if(touch){const c=hitAll(p,14);hit=c.length?c[0].o:null;}else hit=hitTest(p,6);
  if(!hit)return;
  if(hit.k==='line'){state.lines=state.lines.filter(L=>L.id!==hit.id);removeLineRefs([hit.id]);}
  else if(hit.k==='st')state.stations=state.stations.filter(s=>s.id!==hit.id);
  else if(hit.k==='text')state.texts=state.texts.filter(t=>t.id!==hit.id);
  else if(hit.k==='link')state.links=(state.links||[]).filter(k=>k.id!==hit.id);
  sel=new Set();selVi=-1;
  commit();onSelChange();requestRender();
  if(touch)toast('削除しました',{label:'元に戻す',fn:undo});
}
function marqueeDown(e,p){
  if(!e.shiftKey)sel=new Set();
  selVi=-1;drag={type:'marquee',a:p,b:p,add:e.shiftKey};cap(e);
  onSelChange();
}
// いま引いた点が既存路線の「端」なら、その路線（延伸の候補）を返す
function lineEndsAt(q){
  const out=[];
  for(const L of state.lines){
    const a=L.pts[0],b=L.pts[L.pts.length-1];
    if(Math.hypot(a[0]-q[0],a[1]-q[1])<0.75)out.push({L,atEnd:false});
    else if(Math.hypot(b[0]-q[0],b[1]-q[1])<0.75)out.push({L,atEnd:true});
  }
  return out;
}
let pendingStart=null;
function askExtend(q,cands){
  pendingStart={q,cands,done:false};
  const box=$('#extBtns');
  box.innerHTML=cands.slice(0,4).map((c,i)=>'<button class="hubbtn" type="button" data-ext="'+i+'">「'+esc((c.L.name||'').trim()||'路線'+c.L.id)+'」を延伸する</button>').join('')
    +'<button class="hubbtn" type="button" data-ext="new">新しい路線として引く</button>';
  showDlg($('#dlgExt'));
}
function resolveExtend(choice){
  const ps=pendingStart;if(!ps||ps.done)return;
  ps.done=true;pendingStart=null;
  hideDlg($('#dlgExt'));
  if(choice==='cancel')return;
  const c=choice==='new'?null:ps.cands[+choice];
  drawing={pts:[ps.q],ext:c?{id:c.L.id,atEnd:c.atEnd}:null,curve:lineCurve};
  hoverPt=ps.q;updateHint();requestRender();
}
function lineDown(e,p,dbl){
  const prev=drawing?drawing.pts[drawing.pts.length-1]:null;
  const q=withSnap(e,()=>snapLinePoint(p,prev,e.shiftKey));
  if(!drawing){
    if(lineBranch){   // §8.2 支線: 本線の上から引き始める。本線との関係と色を引き継ぐ
      let best=null,bd=Math.max(10,14/view.k);
      for(const L of state.lines){if(L.hidden)continue;const d=distPoly(L.pts,q[0],q[1]);if(d<=Math.max(bd,lineW(L)/2+4/view.k)&&(!best||d<best.d))best={L,d};}
      if(!best){toast('支線は、本線（既存の路線）の上から引き始めてください');return;}
      drawing={pts:[q],curve:false,branch:best.L.id};hoverPt=q;updateHint();requestRender();
      toast(lineLabel(best.L)+'の支線を引きます（ダブルクリックで確定）');return;
    }
    const cands=lineEndsAt(q);
    if(cands.length){askExtend(q,cands);return;}
    drawing={pts:[q],curve:lineCurve};
  }else{
    if(dbl||(q[0]===prev[0]&&q[1]===prev[1])){finishLine();return;}
    drawing.pts.push(q);
  }
  hoverPt=q;updateHint();requestRender();
}
// スマートフォンでは、路線・駅などを1つ置いたら選択ツールに戻す（2026-11-27）
function backToSelect(){if(isPhoneUI()&&tool!=='select')setTool('select');}
function finishLine(){
  const d=drawing;drawing=null;hoverPt=null;let placedOne=false;
  if(d){
    const pts=d.pts.filter((p,i)=>i===0||p[0]!==d.pts[i-1][0]||p[1]!==d.pts[i-1][1]);
    if(pts.length>=2){
      const E=d.ext?getL(d.ext.id):null;
      if(E){
        const add=pts.slice(1);
        const n0=E.pts.length;
        if(d.ext.atEnd){E.pts.push(...add);if(E.dash)E.dash.push(...add.map(()=>0));if(E.cross)E.cross.push(...add.map(()=>''));if(E.sw)E.sw.push(...add.map(()=>0));for(const k of ['rad','rnd'])if(E[k])E[k].push(...add.map(()=>0));}
        else{E.pts.unshift(...add.slice().reverse());if(E.dash)E.dash.unshift(...add.map(()=>0));if(E.cross)E.cross.unshift(...add.map(()=>''));if(E.sw)E.sw.unshift(...add.map(()=>0));for(const k of ['rad','rnd'])if(E[k])E[k].unshift(...add.map(()=>0));}
        if(d.curve){E.rad=E.rad&&E.rad.length===E.pts.length?E.rad:new Array(E.pts.length).fill(0);const lo=d.ext.atEnd?n0-1:0,hi=d.ext.atEnd?E.pts.length-2:add.length;for(let i=Math.max(1,lo);i<=Math.min(E.pts.length-2,hi);i++)if(!E.rad[i])E.rad[i]=CURVE_R0;}
        sel=new Set(['line:'+E.id]);selVi=-1;selSeg=null;commit();onSelChange();placedOne=true;
      }else{
        let np=pts,note=null,alt=null;
        if(snapOn){
          const ov=avoidOverlap([{pts,w:curVals(state.s).lw*(state.s.scale||1)}],new Set());
          if(ov.shift){np=pts.map(q=>[q[0]+ov.shift[0],q[1]+ov.shift[1]]);note='既存の路線と重なるため、隣のレーンへ寄せました';}
          else if(ov.blocked){note='既存の路線と重なっています。描いた位置のまま置きました';alt=ov.alts||[];}
        }
        const L=Object.assign({id:nid(),z:nextZ(),pts:np,color:null,r:0,name:'',dash:null,cross:null,numShape:''},newLineStyle());
        if(d.branch!=null&&getL(d.branch)){const M=getL(d.branch);L.parent=M.id;L.color=M.color||null;if(M.company)L.company=M.company;}   // 支線: 本線の色を引き継ぐ（あとで個別に変えられる）
        if(d.curve&&np.length>=3)L.rad=np.map((_,i)=>i>0&&i<np.length-1?CURVE_R0:0);   // §9.2 カーブツール: 置いたあと各角にR（初期値40）
        state.lines.push(L);sel=new Set(['line:'+L.id]);selVi=-1;selSeg=null;commit();onSelChange();placedOne=true;
        if(alt&&alt.length){
          showAlts(alt.map(a=>{const pp=L.pts.map(q=>[q[0]+a[0],q[1]+a[1]]);return {pts:pp,chip:polyMid(pp),apply(){L.pts=L.pts.map(q=>[q[0]+a[0],q[1]+a[1]]);commit('alt');onSelChange();requestRender();toast('候補の位置へ移動しました（元に戻すで戻せます）');}};}),'既存の路線と重なっています。描いた位置のまま置きました。空いている位置へ移すなら候補を選んでください');
        }else if(note)toast(note);
      }
    }
  }
  updateHint();requestRender();
  if(placedOne)backToSelect();
}
// 複線化: 駅と同じ操作（クリックで置く・線へスナップ・向きは線に合わせる）。駅名・駅番号は持たない
function newDt(){return Object.assign({id:0,kind:'dt',x:0,y:0,ang:0,lanes:Math.max(2,prefs.lanes),align:prefs.align||'center'},(()=>{const v=newStationStyle();return {mw:v.mw,mh:v.mh};})());}
function placeDt(e,p){
  const d=newDt();withSnap(e,()=>snapStation(d,p));d.id=nid();
  state.dts.push(d);sel=new Set(['dt:'+d.id]);selVi=-1;selSeg=null;selWhole=true;commit();onSelChange();
  backToSelect();
}
// 複線化オブジェクトの表示（編集画面だけ。PNG・SVGには入らない）: レーンごとの ◯ を ｜ でつなぐ
// 乗換ツール: 1つ目の駅をクリック → 2つ目の駅をクリックでつなぐ（同じ駅をもう一度押すか Esc で取り消し）
let linkA=null,linkHover=null;
function linkStationAt(e,p){
  const touch=e.pointerType==='touch',c=touch?hitAll(p,16):null;
  if(c){const h=c.find(x=>x.o.k==='st');return h?h.o.id:null;}
  const tol=8/view.k,P=build();
  for(let i=P.length-1;i>=0;i--){const q=P[i];if(!q.o||q.o.k!=='st'||q.t!=='rr')continue;const dx=p.x-q.cx,dy=p.y-q.cy,t=rad(-q.rot),c2=Math.cos(t),s2=Math.sin(t),lx=dx*c2-dy*s2,ly=dx*s2+dy*c2;if(Math.abs(lx)<=q.ow/2+tol&&Math.abs(ly)<=q.oh/2+tol)return q.o.id;}
  return null;
}
function linkDown(e,p){
  const id=linkStationAt(e,p);
  if(id==null){if(linkA!=null){linkA=null;updateHint();requestRender();}else toast('つなぐ駅をクリックしてください');return;}
  if(linkA==null||!getS(linkA)){linkA=id;updateHint();requestRender();return;}
  if(id===linkA){linkA=null;updateHint();requestRender();return;}
  const a=linkA,b=id;linkA=null;
  if((state.links||[]).some(k=>(k.a===a&&k.b===b)||(k.a===b&&k.b===a))){toast('この2駅はもうつながっています');updateHint();requestRender();return;}
  const k={id:nid(),a,b,style:'bar'};state.links.push(k);
  sel=new Set(['link:'+k.id]);selVi=-1;selSeg=null;selWhole=true;commit();onSelChange();updateHint();requestRender();
  backToSelect();
}
function drawLinkPending(){
  if(tool!=='link'||linkA==null)return;const s=getS(linkA);if(!s)return;
  const k=view.k,g=geom(s,SS(s,state.s));
  ctx.save();ctx.strokeStyle=css.guide;ctx.lineWidth=2/k;ctx.setLineDash([5/k,4/k]);
  ctx.strokeRect(s.x-g.w/2-5/k,s.y-g.h/2-5/k,g.w+10/k,g.h+10/k);
  if(linkHover){ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(linkHover.x,linkHover.y);ctx.stroke();}
  ctx.restore();
}
function drawDts(){
  const D=(state.dts||[]).filter(d=>!d.hidden);
  if(!D.length&&!(tool==='dt'&&ghost))return;
  const S=state.s,k=view.k,r=Math.max(4/k,Math.min(S.laneGap*0.22,10));
  const one=(d,alpha,selected)=>{
    const pts=stationLanePoints(d,S);
    ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=css.guide;ctx.lineWidth=(selected?2.2:1.6)/k;
    for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1],dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy)||1;ctx.beginPath();ctx.moveTo(a.x+dx/l*r,a.y+dy/l*r);ctx.lineTo(b.x-dx/l*r,b.y-dy/l*r);ctx.stroke();}
    for(const q of pts){ctx.beginPath();ctx.arc(q.x,q.y,r,0,Math.PI*2);ctx.stroke();}
    if(selected){const g=geom(d,S);ctx.translate(d.x,d.y);if(g.rot)ctx.rotate(rad(g.rot));ctx.setLineDash([4/k,3/k]);ctx.lineWidth=1.2/k;ctx.strokeRect(-g.w/2-4/k,-g.h/2-4/k,g.w+8/k,g.h+8/k);}
    ctx.restore();
  };
  for(const d of D)one(d,sel.has('dt:'+d.id)?0.95:0.6,sel.has('dt:'+d.id));
  if(tool==='dt'&&ghost&&ghost.kind==='dt')one(ghost,0.4,false);
}
function placeStation(e,p){
  const kind=tool==='hub'?'hub':'st';
  const st={id:0,kind,x:0,y:0,ang:0,lanes:prefs.lanes,text:'',pos:'right',vert:false,autoLabel:true,align:prefs.align||'center',nums:{},lineIds:[]};
  if(kind==='hub'){st.lanesX=prefs.hubX;st.lanesY=prefs.hubY;st.alignX='center';st.alignY='center';}
  Object.assign(st,newStationStyle());
  withSnap(e,()=>snapStation(st,p));
  st.id=nid();
  st.text=kind==='hub'?'駅名':'駅名';
  // 駅ツールで路線の上に置いたら、その路線に自動で所属させる（2026-11-25 の指示。カーブの円弧の上も含む）
  st.lineIds=placedLines(st).map(l=>l.id);
  defaultsForAng(st);applyStationSD(st);
  state.stations.push(st);
  sel=new Set(['st:'+st.id]);selVi=-1;
  commit();onSelChange();
  if(window.matchMedia&&matchMedia('(pointer:fine)').matches)setTimeout(()=>{const i=$('[data-a="st.text"]',insp);if(i){i.focus();i.select();}},0);
  backToSelect();
}
function placeText(e,p){
  const t={id:nid(),x:G(p.x),y:G(p.y),text:'テキスト',size:null,color:null};
  state.texts.push(t);sel=new Set(['text:'+t.id]);selVi=-1;
  commit();onSelChange();
  if(window.matchMedia&&matchMedia('(pointer:fine)').matches)setTimeout(()=>{const i=$('[data-a="text.text"]',insp);if(i){i.focus();i.select();}},0);
  backToSelect();
}
function nearestSegIndex(L,p){
  let bi=0,bd=Infinity;
  for(let i=0;i<L.pts.length-1;i++){
    const d=distSeg(p.x,p.y,L.pts[i][0],L.pts[i][1],L.pts[i+1][0],L.pts[i+1][1]);
    if(d<bd){bd=d;bi=i;}
  }
  return bi;
}
function vertexAt(p,tol){
  let best=null,bd=tol;
  for(const L of state.lines)for(let i=0;i<L.pts.length;i++){
    const d=Math.hypot(L.pts[i][0]-p.x,L.pts[i][1]-p.y);
    if(d<=bd){bd=d;best={L,i};}
  }
  return best;
}
// 折れ点を削除（区間ごとの点線設定も詰める）
function removeVertex(L,i){
  L.pts.splice(i,1);
  for(const key of ['rad','rnd']){const A=L[key];if(!A)continue;A.splice(i,1);if(A.length){A[0]=0;A[A.length-1]=0;}if(!A.some(Boolean))L[key]=null;}
  for(const key of ['dash','cross','sw']){
    const A=L[key];
    if(!A)continue;
    if(i===0)A.splice(0,1);
    else if(i>=A.length)A.splice(A.length-1,1);
    else A.splice(i,1);
    if(!A.some(Boolean))L[key]=null;
  }
}
// 複数レーン駅のレーン位置（各レーンの点・レーン線）に点を吸着。戻り値は [x,y] か null
function laneSnapPoint(q,tol){
  const S=state.s,gap=S.laneGap;
  let best=null,bd=tol;
  for(const s of laneHosts()){
    const sys=laneSystems(s,S);
    if(!sys.some(y=>y.count>=2))continue;
    if(s.kind==='hub'){
      const l=hubLanes(s),mx0=Math.round((q[0]-s.x)/gap+(l.x-1)/2),my0=Math.round((q[1]-s.y)/gap+(l.y-1)/2);
      for(let mx=mx0-1;mx<=mx0+1;mx++)for(let my=my0-1;my<=my0+1;my++){
        if(mx<-4||mx>l.x+3||my<-4||my>l.y+3)continue;
        const px=s.x+(mx-(l.x-1)/2)*gap,py=s.y+(my-(l.y-1)/2)*gap,d=Math.hypot(px-q[0],py-q[1]);
        if(d<bd){bd=d;best=[px,py];}
      }
    }else{
      const sy=sys[0],qq=(q[0]-s.x)*sy.nx+(q[1]-s.y)*sy.ny,a=(q[0]-s.x)*sy.dx+(q[1]-s.y)*sy.dy;
      if(Math.abs(a)>gap*4+20)continue;
      const m0=Math.round(qq/gap+(sy.count-1)/2);
      for(let m=m0-1;m<=m0+1;m++){
        if(m<-4||m>sy.count+3)continue;
        const off=(m-(sy.count-1)/2)*gap,px=s.x+sy.nx*off,py=s.y+sy.ny*off,d=Math.hypot(px-q[0],py-q[1]);
        if(d<bd){bd=d;best=[px,py];}
      }
    }
  }
  if(best)return best;
  bd=tol;
  for(const s of state.stations){
    for(const sy of laneSystems(s,S)){
      if(sy.count<2)continue;
      const a=(q[0]-s.x)*sy.dx+(q[1]-s.y)*sy.dy;
      if(Math.abs(a)>gap*3+20+sy.half)continue;
      const qq=(q[0]-s.x)*sy.nx+(q[1]-s.y)*sy.ny,m0=Math.round(qq/gap+(sy.count-1)/2);
      for(let m=m0-1;m<=m0+1;m++){
        if(m<-4||m>sy.count+3)continue;
        const off=(m-(sy.count-1)/2)*gap,dd=Math.abs(qq-off);
        if(dd<bd){bd=dd;best=[q[0]+sy.nx*(off-qq),q[1]+sy.ny*(off-qq)];}
      }
    }
  }
  return best;
}
let pendingTap=null,tapCycle=null;
// 画像の枠のハンドル（8か所）。角は縦横比を保ち（Shiftで自由）、辺はその方向だけ伸び縮みする
const IMG_H=[['nw',0,0],['n',1,0],['ne',2,0],['e',2,1],['se',2,2],['s',1,2],['sw',0,2],['w',0,1]];
const IMG_CUR={nw:'nwse-resize',se:'nwse-resize',ne:'nesw-resize',sw:'nesw-resize',n:'ns-resize',s:'ns-resize',e:'ew-resize',w:'ew-resize'};
function imgHandleAt(p,touch){
  if(sel.size!==1||tool!=='select')return null;
  const o=singleSel();if(!o||o.k!=='img'||o.obj.hidden||isLockedO(o))return null;
  const m=o.obj,r=(touch?16:7)/view.k,xs=[m.x-m.w/2,m.x,m.x+m.w/2],ys=[m.y-m.h/2,m.y,m.y+m.h/2];
  for(const [h,i,j] of IMG_H)if(Math.abs(p.x-xs[i])<=r&&Math.abs(p.y-ys[j])<=r)return {m,h};
  return null;
}
function selectDown(e,p,dbl){
  const touch=e.pointerType==='touch';
  {const ih=imgHandleAt(p,touch);if(ih){const m=ih.m;drag={type:'imgrs',m,h:ih.h,x0:m.x-m.w/2,y0:m.y-m.h/2,x1:m.x+m.w/2,y1:m.y+m.h/2,ar:m.w/m.h,moved:false};cap(e);return;}}
  let hit;
  if(touch){
    const cands=hitAll(p,14);
    hit=cands.length?cands[0].o:null;
    pendingTap=cands.length>1?{cands,p,x:e.clientX,y:e.clientY}:null;
  }else hit=hitTest(p,5);
  // 折れ点の選択（線の上、または何もない所で折れ点の近くをクリック）
  if((!hit||hit.k==='line')&&!e.shiftKey){
    const vx=vertexAt(p,(touch?18:9)/view.k);
    if(vx){
      sel=new Set(['line:'+vx.L.id]);selVi=vx.i;selSeg=null;selWhole=false;
      drag={type:'vertex',L:vx.L,i:vx.i,moved:false};cap(e);onSelChange();return;
    }
  }
  // 2本の路線が交わる所（駅や文字がない所）をクリック → その交差を選ぶ
  selCx=null;
  if((!hit||hit.k==='line')&&!e.shiftKey&&!dbl){const cxk=crossingAt(p,(touch?16:8)/view.k);if(cxk){selectCx(cxk);return;}}
  // 路線を通していないレーンの目安線をクリック → そのレーンに路線を追加
  if(!hit){const g=guideAt(p,touch?14:7);if(g){addLaneLine(g);return;}}
  if(hit&&hit.k==='line'&&dbl){addVertex(hit.id,p);return;}
  if(hit){
    const key=hit.k+':'+hit.id;
    if(hit.k==='line'&&!e.shiftKey){
      const L=getL(hit.id);
      if(sel.has(key)&&(sel.size>1||selWhole)){beginMove(e,p);}
      else{
        // 路線そのものではなく、クリックした「点と点の間の線」を選択する
        sel=new Set([key]);selVi=-1;selWhole=false;
        const i=nearestSegIndex(L,p);selSeg={id:L.id,i};
        drag={type:'seg',L,i,start:p,sx:e.clientX,sy:e.clientY,started:false,a0:L.pts[i].slice(),b0:L.pts[i+1].slice()};cap(e);
      }
      onSelChange();return;
    }
    if(e.shiftKey){if(sel.has(key))sel.delete(key);else sel.add(key);}
    else if(!sel.has(key))sel=new Set([key]);
    selVi=-1;selSeg=null;selWhole=false;
    if(sel.has(key))beginMove(e,p);
  }else if(e.pointerType==='touch'){
    drag={type:'pan',sx:e.clientX,sy:e.clientY,vx:view.x,vy:view.y};cap(e);
  }else{
    if(!e.shiftKey)sel=new Set();
    selVi=-1;selSeg=null;selWhole=false;drag={type:'marquee',a:p,b:p,add:e.shiftKey};cap(e);
  }
  onSelChange();
}
function beginMove(e,p){
  const snap0=new Map();
  for(const key of sel){
    const o=getObj(key);if(!o||isLockedO(o)||o.k==='link')continue;   // ロック中は動かさない。乗換は駅に付いてくるので動かさない
    if(o.k==='line')snap0.set(key,o.obj.pts.map(q=>[q[0],q[1]]));
    else snap0.set(key,{x:o.obj.x,y:o.obj.y});
  }
  let anchor0=null;
  if(sel.size===1){
    const o=getObj([...sel][0]);
    if(o&&(o.k==='st'||o.k==='dt')){
      if(o.obj.kind==='hub'){const [ox,oy]=hubAnchorOff(o.obj,state.s);anchor0={x:o.obj.x+ox,y:o.obj.y+oy};}
      else{const [nx,ny]=normalOf(o.obj),off=anchorOffset(o.obj,state.s);anchor0={x:o.obj.x+nx*off,y:o.obj.y+ny*off};}
    }
  }
  drag={type:'move',start:p,sx:e.clientX,sy:e.clientY,started:false,snap0,anchor0,altDup:!!e.altKey};cap(e);
}
function addVertex(id,p){
  const L=getL(id);if(!L)return;
  let bi=-1,bd=Infinity;
  for(let i=0;i<L.pts.length-1;i++){
    const d=distSeg(p.x,p.y,L.pts[i][0],L.pts[i][1],L.pts[i+1][0],L.pts[i+1][1]);
    if(d<bd){bd=d;bi=i;}
  }
  if(bi<0)return;
  const a=L.pts[bi],b=L.pts[bi+1];
  let q;
  if(a[1]===b[1])q=[G(p.x),a[1]];
  else if(a[0]===b[0])q=[a[0],G(p.y)];
  else{const dx=b[0]-a[0],dy=b[1]-a[1],t=clamp(((p.x-a[0])*dx+(p.y-a[1])*dy)/(dx*dx+dy*dy),0,1);q=[Math.round(a[0]+dx*t),Math.round(a[1]+dy*t)];}
  L.pts.splice(bi+1,0,q);
  if(L.dash)L.dash.splice(bi+1,0,L.dash[bi]);
  if(L.cross)L.cross.splice(bi+1,0,L.cross[bi]);
  if(L.sw)L.sw.splice(bi+1,0,L.sw[bi]);
  for(const k of ['rad','rnd'])if(L[k])L[k].splice(bi+1,0,0);
  sel=new Set(['line:'+id]);selVi=bi+1;selSeg=null;selWhole=false;
  commit();onSelChange();requestRender();
}
// ---- 画面端の処理 ----
// (1) ドラッグ（移動・折れ点・区間・範囲選択）が画面の端に近づいたら、画面を自動で送る
// (2) 選んだもの・動かしたものが画面の外や、作成ツールの下に隠れたら、見える位置まで画面を寄せる（拡大縮小はしない）
let lastMoveEv=null,edgeRAF=0;
const EDGE=28;
function edgeVec(e){
  const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let vx=0,vy=0;
  if(x<EDGE)vx=-(EDGE-x)/EDGE;else if(x>r.width-EDGE)vx=(x-(r.width-EDGE))/EDGE;
  if(y<EDGE)vy=-(EDGE-y)/EDGE;else if(y>r.height-EDGE)vy=(y-(r.height-EDGE))/EDGE;
  return [clamp(vx,-1,1),clamp(vy,-1,1)];
}
function isDragging(){return !!(drag&&drag.type!=='pan'&&drag.type!=='pinch'&&(drag.started||drag.moved||drag.type==='marquee'));}
function edgeTick(){
  if(!lastMoveEv||!isDragging()){edgeRAF=0;return;}
  const [vx,vy]=edgeVec(lastMoveEv);if(!vx&&!vy){edgeRAF=0;return;}
  edgeRAF=-1;   // onMove の中で、もう1つ予約しない（予約が増えると、送る速さが倍々になる）
  const sp=14;view.x-=vx*sp;view.y-=vy*sp;
  onMove(lastMoveEv);requestRender();
  edgeRAF=requestAnimationFrame(edgeTick);
}
function revealSel(){
  if(!sel.size)return;
  const P=build();let bb=null;
  for(const p of P){if(p.o&&p.bb&&sel.has(p.o.k+':'+p.o.id))bb=bb?[Math.min(bb[0],p.bb[0]),Math.min(bb[1],p.bb[1]),Math.max(bb[2],p.bb[2]),Math.max(bb[3],p.bb[3])]:p.bb.slice();}
  if(!bb)return;
  const r=cv.getBoundingClientRect(),m=10;
  let x0=bb[0]*view.k+view.x,y0=bb[1]*view.k+view.y,x1=bb[2]*view.k+view.x,y1=bb[3]*view.k+view.y;
  const pal=document.getElementById('palette');let pr=null;
  if(pal&&!document.body.classList.contains('hide-left')&&getComputedStyle(pal).display!=='none'){const q=pal.getBoundingClientRect();pr={l:q.left-r.left,t:q.top-r.top,r:q.right-r.left,b:q.bottom-r.top};}
  let dx=0,dy=0;
  if(x0<m)dx=m-x0;else if(x1>r.width-m)dx=(r.width-m)-x1;
  if(y0<m)dy=m-y0;else if(y1>r.height-m)dy=(r.height-m)-y1;
  if(x1-x0>r.width-2*m)dx=m-x0;if(y1-y0>r.height-2*m)dy=m-y0;   // 画面より大きいときは、左上を見せる
  x0+=dx;x1+=dx;y0+=dy;y1+=dy;
  if(pr&&!(x1<=pr.l||x0>=pr.r||y1<=pr.t||y0>=pr.b)){   // 作成ツールの下にあるときは、右か下へ（近いほう）ずらす
    const toRight=pr.r+m-x0,toDown=pr.b+m-y0,okR=x1+toRight<=r.width-m,okD=y1+toDown<=r.height-m;
    if(okR&&(!okD||toRight<=toDown))dx+=toRight;else if(okD)dy+=toDown;else dx+=toRight;
  }
  if(dx||dy){view.x+=dx;view.y+=dy;requestRender();}
}
function onMove(e){
  if(e.pointerType==='touch'){
    if(ptrs.has(e.pointerId))ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(drag&&drag.type==='pinch'){
      if(ptrs.size>=2&&pinch){
        const [a,b]=[...ptrs.values()],r=cv.getBoundingClientRect();
        const d=Math.hypot(a.x-b.x,a.y-b.y)||1,k=clamp(pinch.k0*d/pinch.d0,0.1,6),cx=(a.x+b.x)/2-r.left,cy=(a.y+b.y)/2-r.top;
        view.k=k;view.x=cx-pinch.wx*k;view.y=cy-pinch.wy*k;requestRender();
      }
      return;
    }
    if(touchIgnore)return;
  }
  const p=evWorld(e);
  $('#coord').textContent='x '+Math.round(p.x)+'  y '+Math.round(p.y);
  lastMoveEv=e;
  if(isDragging()){const [vx,vy]=edgeVec(e);if((vx||vy)&&!edgeRAF)edgeRAF=requestAnimationFrame(edgeTick);}
  if(tool==='link'&&linkA!=null&&!drag){linkHover=p;requestRender();}
  if(drag){
    if(drag.type==='pan'){view.x=drag.vx+(e.clientX-drag.sx);view.y=drag.vy+(e.clientY-drag.sy);requestRender();return;}
    if(drag.type==='marquee'){drag.b=p;requestRender();return;}
    if(drag.type==='imgrs'){
      const d=drag,m=d.m,h=d.h,MIN=8;let x0=d.x0,y0=d.y0,x1=d.x1,y1=d.y1;
      if(h.includes('w'))x0=Math.min(p.x,x1-MIN);if(h.includes('e'))x1=Math.max(p.x,x0+MIN);
      if(h.includes('n'))y0=Math.min(p.y,y1-MIN);if(h.includes('s'))y1=Math.max(p.y,y0+MIN);
      if(h.length===2&&!e.shiftKey){   // 角: 縦横比を保つ（動かした量の大きいほうに合わせる）
        let w=x1-x0,hh=y1-y0;
        if(w/d.ar>=hh)hh=w/d.ar;else w=hh*d.ar;
        if(h.includes('w'))x0=x1-w;else x1=x0+w;
        if(h.includes('n'))y0=y1-hh;else y1=y0+hh;
      }
      m.x=Math.round((x0+x1)/2*2)/2;m.y=Math.round((y0+y1)/2*2)/2;m.w=Math.round(x1-x0);m.h=Math.round(y1-y0);
      d.moved=true;cv.style.cursor=IMG_CUR[h];requestRender();return;
    }
    if(drag.type==='vertex'){
      drag.moved=true;
      const L=drag.L,i=drag.i;
      withSnap(e,()=>{
        let x=G(p.x),y=G(p.y);
        if(snapOn&&!e.shiftKey){
          const tol=8/view.k;
          for(const j of [i-1,i+1]){
            if(j<0||j>=L.pts.length)continue;
            if(Math.abs(p.x-L.pts[j][0])<tol)x=L.pts[j][0];
            if(Math.abs(p.y-L.pts[j][1])<tol)y=L.pts[j][1];
          }
        }
        if(snapOn&&!e.shiftKey){const r=laneSnapPoint([x,y],8/view.k);if(r){x=r[0];y=r[1];}}
        L.pts[i]=[x,y];
      });
      setGuides([L.pts[i]],{v:new Set([L.id+':'+i,L.id+':'+(i-1),L.id+':'+(i+1)])});
      syncFields();requestRender();return;
    }
    if(drag.type==='seg'){
      // 区間は縦横どちらにも自由に動かせる（両端の点を一緒に動かす）。隣の点とそろう位置には吸着する
      if(!drag.started){if(Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<3)return;drag.started=true;}
      const L=drag.L,i=drag.i,a0=drag.a0,b0=drag.b0;
      let dx=p.x-drag.start.x,dy=p.y-drag.start.y;
      withSnap(e,()=>{
        if(snapOn){const g=gridV();dx=Math.round(dx/g)*g;dy=Math.round(dy/g)*g;}
        if(snapOn&&!e.shiftKey){
          const tol=8/view.k;let ax=null,ay=null;
          for(const [v,nb] of [[a0,L.pts[i-1]],[b0,L.pts[i+2]]]){
            if(!nb)continue;
            const mx=nb[0]-(v[0]+dx),my=nb[1]-(v[1]+dy);
            if(Math.abs(mx)<tol&&(ax===null||Math.abs(mx)<Math.abs(ax)))ax=mx;
            if(Math.abs(my)<tol&&(ay===null||Math.abs(my)<Math.abs(ay)))ay=my;
          }
          if(ax!==null)dx+=ax;
          if(ay!==null)dy+=ay;
          let adj=null,ad=Infinity;
          for(const v of [a0,b0]){
            const q=[v[0]+dx,v[1]+dy],r=laneSnapPoint(q,8/view.k);
            if(r){const d=Math.hypot(r[0]-q[0],r[1]-q[1]);if(d<ad){ad=d;adj=[r[0]-q[0],r[1]-q[1]];}}
          }
          if(adj){dx+=adj[0];dy+=adj[1];}
        }
        // 重なり防止（吸着とは別。Altで一時的に外せる）
        if(snapOn){
          const ov=avoidOverlap([{pts:[[a0[0]+dx,a0[1]+dy],[b0[0]+dx,b0[1]+dy]],w:lineW(L)}],new Set([L.id]));
          if(ov.shift){dx+=ov.shift[0];dy+=ov.shift[1];}
          drag.ovShift=ov.shift;drag.blocked=ov.blocked;setOvGuides(ov.pairs);
        }else{drag.ovShift=null;drag.blocked=false;ovGuides=[];}
      });
      L.pts[i]=[a0[0]+dx,a0[1]+dy];L.pts[i+1]=[b0[0]+dx,b0[1]+dy];
      setGuides([L.pts[i],L.pts[i+1]],{v:new Set([L.id+':'+(i-1),L.id+':'+i,L.id+':'+(i+1),L.id+':'+(i+2)])});
      syncFields();requestRender();return;
    }
    if(drag.type==='move'){
      if(!drag.started){
        if(Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<3)return;
        drag.started=true;
        if(drag.altDup&&!drag.dupDone){   // Alt+ドラッグ: 元の場所にそのまま残し、コピーのほうを動かす（履歴は移動と同じ1回）
          duplicateSel({off:0,noCommit:true});drag.dupDone=true;
          const snap0=new Map();
          for(const key of sel){const o=getObj(key);if(!o)continue;if(o.k==='line')snap0.set(key,o.obj.pts.map(q=>[q[0],q[1]]));else snap0.set(key,{x:o.obj.x,y:o.obj.y});}
          drag.snap0=snap0;
        }
      }
      let dx=p.x-drag.start.x,dy=p.y-drag.start.y;
      const keys=[...sel];
      withSnap(e,()=>{
        if(keys.length===1&&(keys[0].startsWith('st:')||keys[0].startsWith('dt:'))){
          const o=getObj(keys[0]),o0=drag.snap0.get(keys[0]);
          if(o&&o0){snapSelf=o.obj;try{snapStation(o.obj,drag.anchor0?{x:drag.anchor0.x+dx,y:drag.anchor0.y+dy}:{x:o0.x+dx,y:o0.y+dy});}finally{snapSelf=null;}setGuides([[o.obj.x,o.obj.y]],{st:new Set([o.obj.id])});}
        }else{
          if(snapOn){const g=gridV();dx=Math.round(dx/g)*g;dy=Math.round(dy/g)*g;}
          if(snapOn&&!e.shiftKey){
            let adj=null,ad=Infinity;
            for(const key of keys){
              const o0=drag.snap0.get(key);
              if(!o0||!key.startsWith('line:'))continue;
              for(const v of o0){const q=[v[0]+dx,v[1]+dy],r=laneSnapPoint(q,8/view.k);if(r){const d=Math.hypot(r[0]-q[0],r[1]-q[1]);if(d<ad){ad=d;adj=[r[0]-q[0],r[1]-q[1]];}}}
            }
            if(adj){dx+=adj[0];dy+=adj[1];}
          }
          // 重なり防止（吸着とは別）: 動かす路線だけが対象。駅や接続点は動かさない
          const mvLines=keys.filter(k=>k.startsWith('line:'));
          if(snapOn&&mvLines.length){
            const polys=mvLines.map(k=>{const o=getObj(k),o0=drag.snap0.get(k);return o&&o0?{pts:o0.map(q=>[q[0]+dx,q[1]+dy]),w:lineW(o.obj)}:null;}).filter(Boolean);
            const ov=avoidOverlap(polys,new Set(mvLines.map(k=>+k.slice(5))));
            if(ov.shift){dx+=ov.shift[0];dy+=ov.shift[1];}
            drag.ovShift=ov.shift;drag.blocked=ov.blocked;setOvGuides(ov.pairs);
          }else{drag.ovShift=null;drag.blocked=false;ovGuides=[];}
          for(const key of keys){
            const o=getObj(key),o0=drag.snap0.get(key);
            if(!o||!o0)continue;
            if(o.k==='line')o.obj.pts=o0.map(q=>[q[0]+dx,q[1]+dy]);
            else{o.obj.x=o0.x+dx;o.obj.y=o0.y+dy;}
          }
          const mv=[],ids=new Set(),lids=new Set();
          for(const key of keys){const o=getObj(key);if(!o)continue;if(o.k==='line'){lids.add(o.obj.id);for(const q of o.obj.pts)mv.push(q);}else if(o.k==='st'){ids.add(o.obj.id);mv.push([o.obj.x,o.obj.y]);}}
          setGuides(mv.slice(0,60),{st:ids,line:lids});
        }
      });
      syncFields();requestRender();return;
    }
  }
  if(tool==='line'){
    const prev=drawing?drawing.pts[drawing.pts.length-1]:null;
    hoverPt=withSnap(e,()=>snapLinePoint(p,prev,e.shiftKey));
    setGuides([hoverPt],{},drawing?drawing.pts.slice(0,-1):null);requestRender();
  }else if(tool==='station'||tool==='hub'){
    const g={id:0,kind:tool==='hub'?'hub':'st',x:0,y:0,ang:0,lanes:prefs.lanes,text:'駅名',pos:'right',vert:false,autoLabel:true,align:prefs.align||'center',nums:{},lineIds:[]};
    if(g.kind==='hub'){g.lanesX=prefs.hubX;g.lanesY=prefs.hubY;g.alignX='center';g.alignY='center';}
    withSnap(e,()=>snapStation(g,p));
    defaultsForAng(g);
    ghost=g;setGuides([[g.x,g.y]],{});requestRender();
  }else if(tool==='dt'){
    const g=newDt();withSnap(e,()=>snapStation(g,p));ghost=g;setGuides([[g.x,g.y]],{});requestRender();
  }else if(tool==='select'&&!space){
    {const ih=imgHandleAt(p,false);cv.style.cursor=ih?IMG_CUR[ih.h]:hitTest(p,5)?'move':'default';}
  }
}
function onUp(e){
  lastMoveEv=null;
  // 簡易編集: 選択ツールで動かさずにクリック（タップ）したら、選んだものの近くに編集窓を出す
  if(tool==='select'&&!isPhoneUI()&&qeDown&&Math.hypot(e.clientX-qeDown.x,e.clientY-qeDown.y)<6&&!(ptrs&&ptrs.size>1)){const x=e.clientX,y=e.clientY;setTimeout(()=>{if(!drawing&&(sel.size||selCx))openQE(x,y);},0);}
  qeDown=null;
  if(e.pointerType==='touch'){
    ptrs.delete(e.pointerId);
    if(drag&&drag.type==='pinch'){
      if(ptrs.size<2){drag=null;pinch=null;touchIgnore=ptrs.size>0;}
      requestRender();return;
    }
    if(touchIgnore){if(!ptrs.size)touchIgnore=false;return;}
    // 重なった物: 同じ場所を続けてタップ（ドラッグなし）すると、次の物を選ぶ。ドラッグするときは切り替えない
    if(pendingTap&&drag&&tool==='select'&&(drag.type==='move'||drag.type==='seg'||drag.type==='vertex')&&!(drag.started||drag.moved)&&Math.hypot(e.clientX-pendingTap.x,e.clientY-pendingTap.y)<10){
      const pt=pendingTap,keys=pt.cands.map(c=>c.key).join('|'),now=performance.now();
      if(tapCycle&&tapCycle.keys===keys&&now-tapCycle.t<2200&&Math.hypot(pt.x-tapCycle.x,pt.y-tapCycle.y)<14){
        tapCycle.idx=(tapCycle.idx+1)%pt.cands.length;tapCycle.t=now;
        const c=pt.cands[tapCycle.idx];
        sel=new Set([c.key]);selVi=-1;selWhole=false;selSeg=null;
        if(c.o.k==='line'){const Lc=getL(c.o.id);if(Lc)selSeg={id:Lc.id,i:nearestSegIndex(Lc,pt.p)};}
        onSelChange();
        toast('重なっている '+pt.cands.length+' 個のうち '+(tapCycle.idx+1)+' 番目を選びました');
      }else tapCycle={keys,x:pt.x,y:pt.y,t:now,idx:0};
    }
    pendingTap=null;
  }
  if(!drag)return;
  const d=drag;drag=null;
  try{cv.releasePointerCapture(e.pointerId);}catch(_){}
  if(d.type==='pan')cv.style.cursor=space||tool==='pan'?'grab':'';
  if(d.type==='imgrs'){if(d.moved){commit('imgrs');renderInspector();}cv.style.cursor='default';return;}
  if(d.type==='move'&&d.started){commit('move');renderInspector();revealSel();}
  else if(d.type==='vertex'&&d.moved){
    commit('vertex');renderInspector();revealSel();
    {
      const L=d.L,vi=d.i,ig=new Set([L.id]);
      if(overlapPairs([{pts:L.pts,w:lineW(L)}],ig).length){
        // 折れ点の移動先の候補: 隣のレーンの方向へ、近い順に（折れ点のまわりの線が、どこにも重ならない位置）
        const g=state.s.laneGap,cur=L.pts[vi],c=[];
        for(const pr of overlapPairs([{pts:L.pts,w:lineW(L)}],ig)){
          const dx=pr.b[1][0]-pr.b[0][0],dy=pr.b[1][1]-pr.b[0][1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l,off=(cur[0]-pr.b[0][0])*nx+(cur[1]-pr.b[0][1])*ny;
          for(let k=1;k<=8;k++)for(const sg of [1,-1]){const t=sg*g*k-off;c.push([cur[0]+nx*t,cur[1]+ny*t,Math.abs(t)]);}
        }
        c.sort((a,b)=>a[2]-b[2]);
        const okc=[];
        for(const q of c){
          if(okc.length>=3)break;
          const pts=L.pts.map((p2,ix)=>ix===vi?[q[0],q[1]]:p2);
          if(!overlapPairs([{pts,w:lineW(L)}],ig).length&&!okc.some(o=>Math.hypot(o[0]-q[0],o[1]-q[1])<g*0.5))okc.push(q);
        }
        const items=okc.map(q=>({pts:[[q[0]-10,q[1]],[q[0]+10,q[1]]],chip:[q[0],q[1]],apply(){L.pts[vi]=[q[0],q[1]];commit('alt');onSelChange();requestRender();toast('候補の位置へ移動しました（元に戻すで戻せます）');}}));
        if(items.length)showAlts(items,'折れ点が既存の路線と重なっています');
        else toast('既存の路線と重なっています（元に戻すで戻せます）');
      }
    }
  }
  else if(d.type==='seg'&&d.started){commit('seg');renderInspector();}
  else if(d.type==='marquee')finishMarquee(d);
  if(d&&(d.type==='move'||d.type==='seg')&&d.started){
    let altItems=[];
    if(d.blocked){
      if(d.type==='move'){
        const ls=[...sel].filter(k=>k.startsWith('line:')).map(k=>getL(+k.slice(5))).filter(Boolean);
        const ov=ls.length?avoidOverlap(ls.map(L=>({pts:L.pts,w:lineW(L)})),new Set(ls.map(L=>L.id))):null;
        if(ov&&ov.blocked&&ov.alts)altItems=ov.alts.map(a=>{const pp=ls[0].pts.map(q=>[q[0]+a[0],q[1]+a[1]]);return {pts:pp,chip:polyMid(pp),apply(){shiftSel(a[0],a[1]);commit('alt');onSelChange();requestRender();toast('候補の位置へ移動しました（元に戻すで戻せます）');}};});
      }else{
        const L=d.L,i=d.i,ov=avoidOverlap([{pts:[L.pts[i],L.pts[i+1]],w:lineW(L)}],new Set([L.id]));
        if(ov.blocked&&ov.alts)altItems=ov.alts.map(a=>{const pp=[[L.pts[i][0]+a[0],L.pts[i][1]+a[1]],[L.pts[i+1][0]+a[0],L.pts[i+1][1]+a[1]]];return {pts:pp,chip:polyMid(pp),apply(){L.pts[i]=pp[0];L.pts[i+1]=pp[1];commit('alt');onSelChange();requestRender();toast('候補の位置へ移動しました（元に戻すで戻せます）');}};});
      }
    }
    if(d.blocked&&altItems.length)showAlts(altItems,'既存の路線と重なっています。置いた位置のままです。空いている位置へ移すなら候補を選んでください');
    else if(d.blocked)toast('既存の路線と重なっています。近くに空いている位置がないため、置いた位置のままです（元に戻すで戻せます）');
    else if(d.ovShift)toast('既存の路線と重なるため、隣のレーンへ寄せました（Altを押しながらだと寄せません）');
  }
  guides=[];ovGuides=[];requestRender();
}
function onLeave(){hoverPt=null;ghost=null;guides=[];ovGuides=[];requestRender();}
function onWheel(e){
  e.preventDefault();
  const r=cv.getBoundingClientRect();
  if(e.ctrlKey||e.metaKey){
    zoomAt(e.clientX-r.left,e.clientY-r.top,Math.exp(-clamp(e.deltaY,-50,50)*0.01));
  }else{
    if(e.shiftKey&&!e.deltaX){view.x-=e.deltaY;}else{view.x-=e.deltaX;view.y-=e.deltaY;}
    requestRender();
  }
}

/* ================= editing actions ================= */
// 路線を削除したとき: 所属していた駅は残し、その路線への参照（所属・駅番号）だけを外す
function removeLineRefs(ids){
  const set=new Set(ids);
  for(const s of state.stations){
    if(s.lineIds)s.lineIds=s.lineIds.filter(id=>!set.has(id));
    for(const k of Object.keys(s.nums||{}))if(set.has(+k))delete s.nums[k];
  }
}
function deleteSel(){
  if(!sel.size)return;
  const one=singleSel();
  if(one&&one.k==='line'&&selVi>=0&&one.obj.pts.length>2){
    removeVertex(one.obj,selVi);selVi=-1;selSeg=null;commit();onSelChange();requestRender();return;
  }
  const goneLines=state.lines.filter(L=>sel.has('line:'+L.id)).map(L=>L.id);
  state.lines=state.lines.filter(L=>!sel.has('line:'+L.id));
  removeLineRefs(goneLines);
  state.stations=state.stations.filter(s=>!sel.has('st:'+s.id));
  state.texts=state.texts.filter(t=>!sel.has('text:'+t.id));
  state.images=(state.images||[]).filter(m=>!sel.has('img:'+m.id));
  state.dts=(state.dts||[]).filter(d=>!sel.has('dt:'+d.id));
  state.links=(state.links||[]).filter(k=>!sel.has('link:'+k.id));
  sel=new Set();selVi=-1;selSeg=null;selWhole=false;commit();onSelChange();requestRender();
}
function duplicateSel(opts){
  if(!sel.size)return;
  const ns=new Set(),off=(opts&&opts.off!=null)?opts.off:(state.s.grid>0?state.s.grid*4:20),idMap=new Map();
  for(const L of state.lines.slice())if(sel.has('line:'+L.id)){
    const c=JSON.parse(JSON.stringify(L));c.id=nid();c.z=nextZ();c.pts=c.pts.map(p=>[p[0]+off,p[1]+off]);state.lines.push(c);ns.add('line:'+c.id);idMap.set(L.id,c.id);
  }
  for(const s of state.stations.slice())if(sel.has('st:'+s.id)){
    const c=JSON.parse(JSON.stringify(s));c.id=nid();c.x+=off;c.y+=off;
    c.lineIds=(c.lineIds||[]).map(id=>idMap.get(id)||id);
    for(const k of Object.keys(c.nums||{}))if(idMap.has(+k)){c.nums[idMap.get(+k)]=c.nums[k];delete c.nums[k];}
    state.stations.push(c);ns.add('st:'+c.id);
  }
  for(const t of state.texts.slice())if(sel.has('text:'+t.id)){
    const c=JSON.parse(JSON.stringify(t));c.id=nid();c.x+=off;c.y+=off;state.texts.push(c);ns.add('text:'+c.id);
  }
  for(const m of (state.images||[]).slice())if(sel.has('img:'+m.id)){const c=JSON.parse(JSON.stringify(m));c.id=nid();c.x+=off;c.y+=off;c.z=nextImgZ();state.images.push(c);ns.add('img:'+c.id);}
  for(const d of (state.dts||[]).slice())if(sel.has('dt:'+d.id)){const c=JSON.parse(JSON.stringify(d));c.id=nid();c.x+=off;c.y+=off;state.dts.push(c);ns.add('dt:'+c.id);}
  sel=ns;selVi=-1;if(!(opts&&opts.noCommit))commit();onSelChange();requestRender();
}
// コピー＆貼り付け: 選択中の路線・駅・文字を覚えておき、貼り付けるたびに少しずつずらして新しく置く（複製と同じ仕組みを使う）
let clipboard=null,pasteCount=0;
function copySel(){
  if(!sel.size){toast('コピーするものを選んでください');return false;}
  const lines=[],stations=[],texts=[];
  for(const L of state.lines)if(sel.has('line:'+L.id))lines.push(JSON.parse(JSON.stringify(L)));
  for(const s of state.stations)if(sel.has('st:'+s.id))stations.push(JSON.parse(JSON.stringify(s)));
  for(const t of state.texts)if(sel.has('text:'+t.id))texts.push(JSON.parse(JSON.stringify(t)));
  const images=(state.images||[]).filter(m=>sel.has('img:'+m.id)).map(m=>JSON.parse(JSON.stringify(m)));
  const dts=(state.dts||[]).filter(d=>sel.has('dt:'+d.id)).map(d=>JSON.parse(JSON.stringify(d)));
  const n=lines.length+stations.length+texts.length+images.length+dts.length;
  if(!n){toast('コピーできるものが選ばれていません');return false;}
  clipboard={lines,stations,texts,images,dts};pasteCount=0;
  updatePasteBtn();
  toast(n+'個をコピーしました（貼り付けは Ctrl+V またはボタン）');
  return true;
}
function pasteClip(){
  if(!clipboard){toast('先にコピーしてください');return;}
  pasteCount++;
  const step=state.s.grid>0?state.s.grid*4:20,off=step*pasteCount,ns=new Set(),idMap=new Map();
  for(const L of clipboard.lines){
    const c=JSON.parse(JSON.stringify(L));c.id=nid();c.z=nextZ();c.pts=c.pts.map(p=>[p[0]+off,p[1]+off]);state.lines.push(c);ns.add('line:'+c.id);idMap.set(L.id,c.id);
  }
  for(const s of clipboard.stations){
    const c=JSON.parse(JSON.stringify(s));c.id=nid();c.x+=off;c.y+=off;
    // 所属・駅番号は、いっしょに貼り付けた路線にだけ付け替える（コピー元の路線を勝手に引き継がない）
    c.lineIds=(c.lineIds||[]).map(id=>idMap.get(id)).filter(Boolean);
    const nums={};for(const k of Object.keys(c.nums||{}))if(idMap.has(+k))nums[idMap.get(+k)]=c.nums[k];c.nums=nums;
    state.stations.push(c);ns.add('st:'+c.id);
  }
  for(const t of clipboard.texts){
    const c=JSON.parse(JSON.stringify(t));c.id=nid();c.x+=off;c.y+=off;state.texts.push(c);ns.add('text:'+c.id);
  }
  for(const d of (clipboard.dts||[])){const c=JSON.parse(JSON.stringify(d));c.id=nid();c.x+=off;c.y+=off;state.dts.push(c);ns.add('dt:'+c.id);}
  for(const m of (clipboard.images||[])){const c=JSON.parse(JSON.stringify(m));c.id=nid();c.x+=off;c.y+=off;c.z=nextImgZ();state.images.push(c);ns.add('img:'+c.id);}
  sel=ns;selVi=-1;selSeg=null;selWhole=false;commit();onSelChange();requestRender();revealSel();
  toast(ns.size+'個を貼り付けました');
}
function updatePasteBtn(){$$('[data-cmd="paste"]').forEach(b=>{b.disabled=!clipboard;});if(typeof renderTB==='function')renderTB();}
function selectAll(){
  sel=new Set();
  for(const L of state.lines)sel.add('line:'+L.id);
  for(const s of state.stations)sel.add('st:'+s.id);
  for(const t of state.texts)sel.add('text:'+t.id);
  for(const m of (state.images||[]))sel.add('img:'+m.id);
  for(const d of (state.dts||[]))sel.add('dt:'+d.id);
  for(const k of [...sel]){const o=getObj(k);if(!o||o.obj.hidden||!pickable(o))sel.delete(k);}
  selVi=-1;selSeg=null;selWhole=true;onSelChange();requestRender();
}
function nudge(dx,dy){
  if(!sel.size)return;
  const one=singleSel();
  if(one&&one.k==='line'&&selVi>=0){one.obj.pts[selVi]=[one.obj.pts[selVi][0]+dx,one.obj.pts[selVi][1]+dy];}
  else for(const key of sel){
    const o=getObj(key);if(!o)continue;
    if(o.k==='line')o.obj.pts=o.obj.pts.map(q=>[q[0]+dx,q[1]+dy]);
    else{o.obj.x+=dx;o.obj.y+=dy;}
  }
  commit('nudge');syncFields();requestRender();
}
const CURVE_R0=40;   // §9.2 カーブのRの初期値
let lineCurve=false,lineBranch=false;   // lineBranch: 支線ツール（§8.2）   // カーブツール（路線ツールの一種）を使っているとき true
