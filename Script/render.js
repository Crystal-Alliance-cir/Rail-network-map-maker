'use strict';
function laneHosts(){return (state.dts&&state.dts.length)?state.stations.concat(state.dts.filter(d=>!d.hidden&&d!==snapSelf)):state.stations;}
function getObj(key){
  const i=key.indexOf(':'),k=key.slice(0,i),id=+key.slice(i+1);
  const obj=k==='line'?getL(id):k==='st'?getS(id):k==='text'?getT(id):k==='img'?getImg(id):k==='dt'?getDt(id):k==='link'?getLink(id):null;
  return obj?{k,id,obj}:null;
}
function singleSel(){
  if(sel.size!==1)return null;
  return getObj([...sel][0]);
}

/* ================= text measuring / fonts ================= */
const mc=document.createElement('canvas').getContext('2d');
const mcache=new Map();
let capC=0.38;
function measure(s,size){
  if(!s)return 0;
  const k=size+'|'+s;
  let v=mcache.get(k);
  if(v===undefined){mc.font=size+'px '+FAMILY;v=mc.measureText(s).width;mcache.set(k,v);}
  return v;
}
function calcCap(){
  try{
    mc.font='100px '+FAMILY;
    const m=mc.measureText('南');
    if(m&&m.actualBoundingBoxAscent!=null){
      const v=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/200;
      if(v>0.3&&v<0.46)capC=v;
    }
  }catch(_){}
}
const fontChars=new Set();
function needFonts(text){
  let fresh='';
  for(const ch of Array.from(text)){if(!fontChars.has(ch)){fontChars.add(ch);fresh+=ch;}}
  if(!fresh||!document.fonts||!document.fonts.load)return;
  const latin=fresh.replace(/[^\x20-\x7e]/g,'')||'Aa';
  Promise.all([
    document.fonts.load('28px "Sawarabi Gothic"',fresh),
    document.fonts.load('28px "Sen"',latin)
  ]).then(()=>{mcache.clear();calcCap();requestRender();}).catch(()=>{});
}
function allText(){
  let t='';
  for(const s of state.stations)t+=s.text||'';
  for(const o of state.texts)t+=o.text||'';
  return t;
}

/* ================= geometry ================= */
function rotBB(cx,cy,w,h,deg){
  const t=rad(deg),c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));
  const hx=(w*c+h*s)/2,hy=(w*s+h*c)/2;
  return [cx-hx,cy-hy,cx+hx,cy+hy];
}
function bbPts(pts,pad){
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const p of pts){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);}
  return [x0-pad,y0-pad,x1+pad,y1+pad];
}
function distSeg(px,py,ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy;
  let t=l2?((px-ax)*dx+(py-ay)*dy)/l2:0;t=clamp(t,0,1);
  return Math.hypot(px-(ax+dx*t),py-(ay+dy*t));
}
function distPoly(pts,x,y){
  let d=Infinity;
  for(let i=0;i<pts.length-1;i++)d=Math.min(d,distSeg(x,y,pts[i][0],pts[i][1],pts[i+1][0],pts[i+1][1]));
  return d;
}
function polyCmds(pts,r,hops,gaps,vc){
  const c=[['M',pts[0][0],pts[0][1]]];
  const ev={};
  if(hops)for(const h of hops)(ev[h.seg]=ev[h.seg]||[]).push({t:h.t,w:h.R,h});
  if(gaps)for(const g of gaps)(ev[g.seg]=ev[g.seg]||[]).push({t:g.t,w:g.half,g});
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],p=pts[i],es=ev[i-1];
    if(es){
      const dx=p[0]-a[0],dy=p[1]-a[1],len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len;
      for(const e of es.slice().sort((m,q)=>(m.t-m.w)-(q.t-q.w))){
        c.push(['L',a[0]+ux*(e.t-e.w),a[1]+uy*(e.t-e.w)]);
        if(e.h)c.push(['A',a[0]+ux*e.t,a[1]+uy*e.t,e.w,Math.atan2(-uy,-ux),Math.atan2(uy,ux),e.h.ccw,a[0]+ux*(e.t+e.w),a[1]+uy*(e.t+e.w)]);
        else c.push(['M',a[0]+ux*(e.t+e.w),a[1]+uy*(e.t+e.w)]);
      }
    }
    const cvx=vc&&vc[i];
    if(cvx&&cvx.arc>0&&i<pts.length-1){   // §9.2 カーブ: 折れ曲がり角を半径Rの円弧にする（頂点とRから計算。制御点は持たない）
      const b=pts[i+1],d1=Math.hypot(p[0]-a[0],p[1]-a[1]),d2=Math.hypot(b[0]-p[0],b[1]-p[1]);
      if(d1>0.001&&d2>0.001){
        const u1x=(p[0]-a[0])/d1,u1y=(p[1]-a[1])/d1,u2x=(b[0]-p[0])/d2,u2y=(b[1]-p[1])/d2;
        const cr=u1x*u2y-u1y*u2x,dot=u1x*u2x+u1y*u2y,phi=Math.atan2(Math.abs(cr),dot);
        if(phi>1e-3&&phi<Math.PI-1e-3){
          let R=cvx.arc,t=R*Math.tan(phi/2);const tm=Math.min(d1,d2)/2;
          if(t>tm){t=tm;R=t/Math.tan(phi/2);}
          const t1x=p[0]-u1x*t,t1y=p[1]-u1y*t,t2x=p[0]+u2x*t,t2y=p[1]+u2y*t;
          const nx=cr>0?-u1y:u1y,ny=cr>0?u1x:-u1x,cx=t1x+nx*R,cy=t1y+ny*R;
          c.push(['L',t1x,t1y]);
          c.push(['A',cx,cy,R,Math.atan2(t1y-cy,t1x-cx),Math.atan2(t2y-cy,t2x-cx),cr<0,t2x,t2y]);
          continue;
        }
      }
    }
    const rq=cvx&&cvx.q>0?cvx.q:r;
    if(rq>0&&i<pts.length-1){
      const b=pts[i+1];
      const d1=Math.hypot(p[0]-a[0],p[1]-a[1]),d2=Math.hypot(b[0]-p[0],b[1]-p[1]);
      const d=Math.min(rq,d1/2,d2/2);
      if(d1>0.001&&d2>0.001&&d>0.01){
        c.push(['L',p[0]+(a[0]-p[0])/d1*d,p[1]+(a[1]-p[1])/d1*d]);
        c.push(['Q',p[0],p[1],p[0]+(b[0]-p[0])/d2*d,p[1]+(b[1]-p[1])/d2*d]);
        continue;
      }
    }
    c.push(['L',p[0],p[1]]);
  }
  return c;
}
function pathTo(x,cmds){
  for(const c of cmds){
    if(c[0]==='M')x.moveTo(c[1],c[2]);
    else if(c[0]==='L')x.lineTo(c[1],c[2]);
    else if(c[0]==='Q')x.quadraticCurveTo(c[1],c[2],c[3],c[4]);
    else if(c[0]==='A')x.arc(c[1],c[2],c[3],c[4],c[5],c[6]);
  }
}
function cmdSvg(c,n){
  if(c[0]==='A')return 'A'+n(c[3])+' '+n(c[3])+' 0 0 '+(c[6]?0:1)+' '+n(c[7])+' '+n(c[8]);
  return c[0]+c.slice(1).map(n).join(' ');
}
// 点線にする区間ごとに路線を分割する
function polyRuns(p){
  const n=p.pts.length-1,dash=p.dash,sw=p.sw;
  const vc=(i,j)=>p.vc?p.vc.slice(i,j+2):null;
  if((!dash||!dash.some(Boolean))&&!sw)return [{pts:p.pts,dashed:false,hops:p.hops||[],gaps:p.gaps||[],vc:p.vc||null,w:p.w}];
  const runs=[],re=(arr,i,j)=>(arr||[]).filter(h=>h.seg>=i&&h.seg<=j).map(h=>Object.assign({},h,{seg:h.seg-i}));
  const key=i=>((dash&&dash[i])?1:0)+':'+(sw?sw[i]:p.w);
  let i=0;
  while(i<n){
    let j=i;const f=key(i);
    while(j+1<n&&key(j+1)===f)j++;
    runs.push({pts:p.pts.slice(i,j+2),dashed:!!(dash&&dash[i]),hops:re(p.hops,i,j),gaps:re(p.gaps,i,j),vc:vc(i,j),w:sw?sw[i]:p.w});
    i=j+1;
  }
  return runs;
}
function segs(){
  const out=[];
  for(const L of state.lines){
    for(let i=0;i<L.pts.length-1;i++){
      const a=L.pts[i],b=L.pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<0.01)continue;
      out.push({ax:a[0],ay:a[1],bx:b[0],by:b[1],ux:dx/len,uy:dy/len,len,L,i});
    }
  }
  return out;
}
// §9.2 カーブの角の円弧（polyCmds と同じ計算）。駅を曲線上に置くときに使う
function cornerArcs(L){
  const out=[];if(!L.rad)return out;
  const P=L.pts;
  for(let i=1;i<P.length-1;i++){
    const R0=L.rad[i]||0;if(R0<=0)continue;
    const a=P[i-1],p=P[i],b=P[i+1],d1=Math.hypot(p[0]-a[0],p[1]-a[1]),d2=Math.hypot(b[0]-p[0],b[1]-p[1]);
    if(d1<=0.001||d2<=0.001)continue;
    const u1x=(p[0]-a[0])/d1,u1y=(p[1]-a[1])/d1,u2x=(b[0]-p[0])/d2,u2y=(b[1]-p[1])/d2;
    const cr=u1x*u2y-u1y*u2x,phi=Math.atan2(Math.abs(cr),u1x*u2x+u1y*u2y);
    if(!(phi>1e-3&&phi<Math.PI-1e-3))continue;
    let R=R0,t=R*Math.tan(phi/2);const tm=Math.min(d1,d2)/2;if(t>tm){t=tm;R=t/Math.tan(phi/2);}
    const t1x=p[0]-u1x*t,t1y=p[1]-u1y*t,t2x=p[0]+u2x*t,t2y=p[1]+u2y*t,nx=cr>0?-u1y:u1y,ny=cr>0?u1x:-u1x;
    out.push({i,cx:t1x+nx*R,cy:t1y+ny*R,R,t1:[t1x,t1y],t2:[t2x,t2y]});
  }
  return out;
}
// 点(x,y)に最も近い円弧上の点。円弧の扇形の中にあり、折れ線より近いときだけ返す
function arcFoot(L,x,y,maxD){
  let best=null;
  for(const A of cornerArcs(L)){
    const vx=x-A.cx,vy=y-A.cy,d=Math.hypot(vx,vy);if(d<1e-6)continue;
    const ax=A.t1[0]-A.cx,ay=A.t1[1]-A.cy,bx=A.t2[0]-A.cx,by=A.t2[1]-A.cy;
    const cab=ax*by-ay*bx,cav=ax*vy-ay*vx,cvb=vx*by-vy*bx;
    if(cab*cav<0||cab*cvb<0)continue;
    const dist=Math.abs(d-A.R);
    if(dist<=maxD&&(!best||dist<best.d))best={x:A.cx+vx/d*A.R,y:A.cy+vy/d*A.R,ux:-vy/d,uy:vx/d,d:dist};
  }
  return best;
}
function nearestOnLines(x,y,R){
  let best=null;
  for(const s of segs()){
    const t=clamp((x-s.ax)*s.ux+(y-s.ay)*s.uy,0,s.len);
    const px=s.ax+s.ux*t,py=s.ay+s.uy*t,d=Math.hypot(x-px,y-py);
    if(d<=R&&(!best||d<best.d))best={x:px,y:py,d,seg:s,t};
  }
  return best;
}

/* ================= scene -> drawing primitives ================= */
function segIntersect(a,b,c,d){
  const r0=b[0]-a[0],r1=b[1]-a[1],s0=d[0]-c[0],s1=d[1]-c[1],den=r0*s1-r1*s0;
  if(Math.abs(den)<1e-9)return null;
  const t=((c[0]-a[0])*s1-(c[1]-a[1])*s0)/den,u=((c[0]-a[0])*r1-(c[1]-a[1])*r0)/den;
  if(t<0||t>1||u<0||u>1)return null;
  return {t,u,x:a[0]+r0*t,y:a[1]+r1*t};
}
// 旧データ(v1)の交差: 区間に橋・弧の設定がある路線が上だった。描画順(z)にその関係を移して、見た目を変えない
function legacyCrossOrder(st){
  const Ls=st.lines;
  for(let j=1;j<Ls.length;j++)for(let i=0;i<j;i++){
    const O=Ls[j],U=Ls[i];
    for(let b=0;b<O.pts.length-1;b++){
      const sO=(O.cross&&O.cross[b])||'';
      for(let a=0;a<U.pts.length-1;a++){
        const sU=(U.cross&&U.cross[a])||'';
        if(sO||!sU)continue;
        if(!segIntersect(O.pts[b],O.pts[b+1],U.pts[a],U.pts[a+1]))continue;
        if(U.z<O.z)U.z=O.z+0.5;
      }
    }
  }
  [...Ls].sort((p,q)=>p.z-q.z).forEach((l,i)=>{l.z=(i+1)*10;});
}
// ハブ駅のレーン数（横=列, 縦=行）。1×1から
function hubLanes(s){return {x:clamp(Math.round(s.lanesX||1),1,MAXL),y:clamp(Math.round(s.lanesY||1),1,MAXL)};}
function geom(s,S){
  S=SS(s,S);
  if(s.kind==='hub'){const l=hubLanes(s);return {w:S.stH+S.laneGap*(l.x-1),h:S.stH+S.laneGap*(l.y-1),rot:0};}
  const lanes=clamp(Math.round(s.lanes||1),1,MAXL);
  return {w:S.stW,h:S.stH+S.laneGap*(lanes-1),rot:s.ang||0};
}
function stBB(s,S){const g=geom(s,S);return rotBB(s.x,s.y,g.w,g.h,g.rot);}

const ROT_CH='ー―—–－〜～…‥（）「」『』［］｛｝〈〉《》【】〔〕≪≫';
const DOT_CH='、。，．';
const SMALL_CH='ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ';
function vGlyphs(text,size){
  const out=[];let buf='';
  const flush=()=>{if(buf){out.push({s:buf,rot:90,adv:measure(buf,size),dx:0,dy:0});buf='';}};
  for(const ch of Array.from(text)){
    if(ch>=' '&&ch<='~'){buf+=ch;continue;}
    flush();
    const g={s:ch,rot:0,adv:size,dx:0,dy:0};
    if(ROT_CH.includes(ch))g.rot=90;
    else if(DOT_CH.includes(ch)){g.dx=size*0.5;g.dy=-size*0.5;}
    else if(SMALL_CH.includes(ch)){g.dx=size*0.12;g.dy=-size*0.12;}
    out.push(g);
  }
  flush();
  return out;
}

// ハブ駅の駅名：マーカー内に収まるよう文字サイズを自動で縮小する
function hubTextFit(s,S,g){
  S=SS(s,S);
  const bb=rotBB(s.x,s.y,g.w,g.h,g.rot),k=((g.rot%90)===0)?1:0.7,pad=Math.max(2,S.stStroke);
  const aw=Math.max(1,(bb[2]-bb[0])*k-pad*2),ah=Math.max(1,(bb[3]-bb[1])*k-pad*2);
  if(s.vert){
    const tot=vGlyphs(s.text,100).reduce((a,q)=>a+q.adv,0)/100||1;
    return Math.max(4,Math.min(S.hubSize,ah/tot,aw));
  }
  const tw=measure(s.text,100)/100||1;
  return Math.max(4,Math.min(S.hubSize,aw/tw,ah));
}
function pillPrims(s,S,P){
  S=SS(s,S);
  const g=geom(s,S),o={k:'st',id:s.id},sw=S.stStroke,iw=g.w-sw,ih=g.h-sw;
  const bb=rotBB(s.x,s.y,g.w,g.h,g.rot);
  if(s.kind==='hub'){
    P.push({t:'rr',cx:s.x,cy:s.y,w:iw,h:ih,ow:g.w,oh:g.h,rot:0,r:Math.min(S.stH/2,Math.min(iw,ih)/2),fill:S.hubColor,stroke:S.hubColor,sw:s.trans?TRANS_SW*(S.scale||1):sw,fa:s.trans?TRANS_ALPHA:1,o,bb});
    if(s.text){
      const size=hubTextFit(s,S,g);
      if(s.vert){
        const gl=vGlyphs(s.text,size),H=gl.reduce((a,q)=>a+q.adv,0);
        let y=s.y-H/2;
        for(const q of gl){
          P.push({t:'tx',x:s.x+q.dx,y:y+q.adv/2+q.dy,s:q.s,size,c:s.trans?readableOnWhite(S.hubColor):S.hubText,sh:s.trans?'#ffffff':null,anchor:'middle',sx:1,rot:q.rot,o,hub:true,bb:[s.x-size/2,y,s.x+size/2,y+q.adv]});
          y+=q.adv;
        }
      }else{
        const tw=measure(s.text,size);
        P.push({t:'tx',x:s.x,y:s.y,s:s.text,size,c:s.trans?readableOnWhite(S.hubColor):S.hubText,sh:s.trans?'#ffffff':null,anchor:'middle',sx:1,rot:0,o,hub:true,bb:[s.x-tw/2,s.y-size/2,s.x+tw/2,s.y+size/2]});
      }
    }
  }else{
    P.push({t:'rr',cx:s.x,cy:s.y,w:iw,h:ih,ow:g.w,oh:g.h,rot:g.rot,r:Math.min(iw,ih)/2,fill:S.stFill,stroke:S.stInk,sw:s.trans?TRANS_SW*(S.scale||1):sw,fa:s.trans?TRANS_ALPHA:1,o,bb});
  }
}
// §15.1 透過: 駅の背景の不透明度30%、外枠は極細線
const TRANS_ALPHA=0.3,TRANS_SW=1;
function numBadgeD(S){return Math.ceil(S.labelSize*1.3);}
// 駅番号の枠の幅（文字が長いと横に広がる。円は楕円形、四角は角丸の長方形になる）
function numBadgeW(S,text){const d=numBadgeD(S);return Math.max(d,Math.ceil(measure(text,S.labelSize)+S.labelSize*0.7));}
// その駅を通っている路線（駅の大きさの範囲に線がある路線）
// 置いた位置を通る路線（直線の区間に加えて、カーブの円弧の上も）
function placedLines(s){
  const out=stationLines(s,state),tol=Math.max(...(()=>{const g=geom(s,state.s);return [g.w,g.h];})())/2+4;
  for(const L of state.lines){if(out.includes(L)||!L.rad)continue;const f=arcFoot(L,s.x,s.y,tol);if(f)out.push(L);}
  return out;
}
function stationLines(s,st){
  const S=st.s,g=geom(s,S),tol=Math.max(g.w,g.h)/2+4,out=[];
  for(const L of st.lines){
    let hit=false;
    for(let i=0;i<L.pts.length-1&&!hit;i++){
      const a=L.pts[i],b=L.pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<0.01)continue;
      const ux=dx/len,uy=dy/len,t=clamp((s.x-a[0])*ux+(s.y-a[1])*uy,0,len);
      if(Math.hypot(s.x-(a[0]+ux*t),s.y-(a[1]+uy*t))<=tol)hit=true;
    }
    if(hit)out.push(L);
  }
  return out;
}
const lineLabel=L=>(L.name&&L.name.trim())||('路線'+L.id);
// 駅番号（路線ごと）。路線の並び順。キー '0' は路線なし
function numEntries(s,st){
  const out=[];
  if(!s.nums)return out;
  for(const k of Object.keys(s.nums)){
    const t=String(s.nums[k]==null?'':s.nums[k]).trim();
    if(!t)continue;
    const L=k==='0'?null:st.lines.find(l=>String(l.id)===k);
    if(k!=='0'&&!L)continue;
    out.push({L,text:t,order:L?st.lines.indexOf(L):-1});
  }
  out.sort((x,y)=>x.order-y.order);
  return out;
}
// 駅番号の配置。between=駅と駅名の間 / inside=駅の中（通常駅のみ・枠なし） / left,right,top,bottom=駅の左右上下
//  駅名と同じ側を選んだときは「駅と駅名の間」になる。ハブ駅の「駅の中」は「駅と駅名の間（=右）」として扱う
function numMode(s,S,lp){
  let m=s.numPos||S.numPos||'between';
  if(m==='inside'&&s.kind==='hub')m='between';
  const hasLabel=s.kind!=='hub'&&!!s.text&&!!lp&&lp!=='none';
  if(m==='inside')return {mode:'inside'};
  if(m==='between')return {mode:'between',side:hasLabel?lp:'right'};
  if(hasLabel&&m===lp)return {mode:'between',side:lp};
  return {mode:'side',side:m};
}
function labelGapFor(s,S,pos){
  S=SS(s,S);
  let extra=0;
  if(s.nums){
    const es=numEntries(s,state);
    if(es.length&&numMode(s,S,pos).mode==='between'){
      if(pos==='right'||pos==='left')for(const e of es)extra+=numBadgeW(S,e.text)+S.labelGap;
      else extra=numBadgeD(S)+S.labelGap;
    }
  }
  return S.labelGap+extra;
}
function labelBBox(s,S,pos){
  S=SS(s,S);
  if(s.kind==='hub'||!s.text||pos==='none'||!pos)return null;
  const size=s.size||S.labelSize,g=geom(s,S);
  const bb=rotBB(s.x,s.y,g.w,g.h,g.rot),hx=(bb[2]-bb[0])/2,hy=(bb[3]-bb[1])/2,gap=labelGapFor(s,S,pos);
  const dx=0,dy=0;
  if(s.vert)return vLayout(s,S,pos,size,hx,hy,gap).bb;
  return labelLayout(s,S,pos,size,hx,hy,gap).bb;
}
// 縦書きの駅名の配置。折り返しなし: 表示領域（labelBox）の高さに収まるよう縮める（これまでどおり）。
// 自動折り返しあり: 縮めずに、表示領域の高さで次の列へ折り返す。列は日本語の縦書きと同じく右から左へ並ぶ
function vLayout(s,S,pos,size,hx,hy,gap){
  const gl=vGlyphs(s.text,size),cols=[];
  let k=1;
  if(s.wrap){
    let cur=[],h=0;
    for(const q of gl){if(cur.length&&h+q.adv>S.labelBox){cols.push(cur);cur=[];h=0;}cur.push(q);h+=q.adv;}
    if(cur.length)cols.push(cur);
  }else{
    const H0=gl.reduce((a,q)=>a+q.adv,0);k=H0>S.labelBox?S.labelBox/H0:1;cols.push(gl);
  }
  const sz=size*k,lw=sz*1.2,n=cols.length,hs=cols.map(c=>c.reduce((a,q)=>a+q.adv*k,0)),H=Math.max(...hs),Wb=sz+(n-1)*lw;
  let xR,y0;   // xR: 1列目（いちばん右）の中心
  if(pos==='right'){xR=s.x+hx+gap+Wb-sz/2;y0=s.y-H/2;}
  else if(pos==='left'){xR=s.x-hx-gap-sz/2;y0=s.y-H/2;}
  else{xR=s.x+(Wb-sz)/2;y0=pos==='bottom'?s.y+hy+gap:s.y-hy-gap-H;}
  const items=[];
  cols.forEach((c,i)=>{const cx=xR-i*lw;let y=y0;for(const q of c){const adv=q.adv*k;items.push({q,cx,y,adv,sz,k});y+=adv;}});
  return {items,bb:[xR-(n-1)*lw-sz/2,y0,xR+sz/2,y0+H]};
}
// §16.1／§16.2 駅名の横書きの配置。縮めずに描く（表示幅は描画で確保）。自動折り返しが有効な駅は、表示領域（labelBox）の幅で次の行へ折り返す
function wrapLines(text,size,maxW){
  const out=[];let cur='';
  for(const ch of Array.from(String(text))){
    const t=cur+ch;
    if(cur&&measure(t,size)>maxW){
      const sp=cur.lastIndexOf(' ');
      if(sp>0&&ch!==' '){out.push(cur.slice(0,sp));cur=cur.slice(sp+1)+ch;}
      else{out.push(cur);cur=ch===' '?'':ch;}
    }else cur=t;
  }
  if(cur||!out.length)out.push(cur);
  return out;
}
function labelLayout(s,S,pos,size,hx,hy,gap){
  const rows=s.wrap?wrapLines(s.text,size,S.labelBox):[String(s.text)];
  const lh=size*1.2,n=rows.length,ws=rows.map(r=>measure(r,size)),W=Math.max(...ws);
  const out=[];let bb;
  if(pos==='right'||pos==='left'){
    const right=pos==='right',x=right?s.x+hx+gap:s.x-hx-gap,y0=s.y-(n-1)*lh/2;
    rows.forEach((r,i)=>out.push({s:r,x,y:y0+i*lh,anchor:right?'start':'end'}));
    bb=right?[x,y0-size/2,x+W,y0+(n-1)*lh+size/2]:[x-W,y0-size/2,x,y0+(n-1)*lh+size/2];
  }else{
    const bottom=pos==='bottom',c1=bottom?s.y+hy+gap+S.labelH/2:s.y-hy-gap-S.labelH/2-(n-1)*lh;
    rows.forEach((r,i)=>out.push({s:r,x:s.x,y:c1+i*lh,anchor:'middle'}));
    bb=[s.x-W/2,c1-size/2,s.x+W/2,c1+(n-1)*lh+size/2];
  }
  return {rows:out,bb};
}
function bbOverlap(a,b){return a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];}
function effectivePos(st){
  const S=st.s,map=new Map(),placed=[];
  for(const t of st.texts){
    if(!t.text)continue;
    const size=t.size||S.labelSize,w=measure(t.text,size);
    placed.push([t.x-w/2,t.y-size/2,t.x+w/2,t.y+size/2]);
  }
  for(const s of st.stations){
    if(s.kind==='hub'||!s.text||s.pos==='none'){map.set(s.id,s.pos);continue;}
    let pos=s.pos;
    if(s.autoLabel!==false){
      const bbA=labelBBox(s,S,pos);
      if(bbA&&placed.some(p=>bbOverlap(bbA,p))){
        const opp=OPP[pos];
        const bbB=opp&&labelBBox(s,S,opp);
        if(bbB&&!placed.some(p=>bbOverlap(bbB,p)))pos=opp;
      }
    }
    map.set(s.id,pos);
    const bbF=labelBBox(s,S,pos);
    if(bbF)placed.push(bbF);
  }
  return map;
}
function labelPrims(s,S,P,pos){
  S=SS(s,S);
  pos=pos||s.pos;
  if(s.kind==='hub'||!s.text||pos==='none')return;
  const size=s.size||S.labelSize,g=geom(s,S),o={k:'st',id:s.id};
  const bb=rotBB(s.x,s.y,g.w,g.h,g.rot),hx=(bb[2]-bb[0])/2,hy=(bb[3]-bb[1])/2,gap=labelGapFor(s,S,pos);
  const dx=0,dy=0;
  if(s.vert){
    for(const it of vLayout(s,S,pos,size,hx,hy,gap).items){
      const q=it.q,k=it.k;
      P.push({t:'tx',x:it.cx+q.dx*k,y:it.y+it.adv/2+q.dy*k,s:q.s,size:it.sz,c:S.labelColor,sh:s.trans?'#ffffff':null,anchor:'middle',sx:1,rot:q.rot,o,bb:[it.cx-it.sz/2,it.y,it.cx+it.sz/2,it.y+it.adv]});
    }
    return;
  }
  const lay=labelLayout(s,S,pos,size,hx,hy,gap);
  for(const r of lay.rows){const w=measure(r.s,size),x0=r.anchor==='start'?r.x:r.anchor==='end'?r.x-w:r.x-w/2;P.push({t:'tx',x:r.x,y:r.y,s:r.s,size,c:S.labelColor,sh:s.trans?'#ffffff':null,anchor:r.anchor,sx:1,rot:0,o,bb:[x0,r.y-size/2,x0+w,r.y+size/2]});}
}
function contrastColor(hex){
  const m=typeof hex==='string'&&/^#([0-9a-fA-F]{6})$/.exec(hex);
  if(!m)return '#000000';
  const n=parseInt(m[1],16),r=(n>>16)&255,g=(n>>8)&255,b=n&255;
  return (0.299*r+0.587*g+0.114*b)>140?'#000000':'#ffffff';
}
function lineTags(st){
  const S=st.s,out=[];
  if(st.lines.length<2)return out;
  const allSegs=[];
  for(const L of st.lines){
    for(let i=0;i<L.pts.length-1;i++){
      const a=L.pts[i],b=L.pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<0.01)continue;
      allSegs.push({ax:a[0],ay:a[1],ux:dx/len,uy:dy/len,len,id:L.id});
    }
  }
  for(const s of st.stations){
    const g=geom(s,S),tol=Math.max(g.w,g.h)/2+2,hits=new Map();
    for(const sg of allSegs){
      const t=clamp((s.x-sg.ax)*sg.ux+(s.y-sg.ay)*sg.uy,0,sg.len);
      const px=sg.ax+sg.ux*t,py=sg.ay+sg.uy*t,d=Math.hypot(s.x-px,s.y-py);
      if(d<=tol){const cur=hits.get(sg.id);if(!cur||d<cur.d)hits.set(sg.id,{d,ux:sg.ux,uy:sg.uy});}
    }
    const named=[...hits.entries()].map(([lid,info])=>({line:st.lines.find(l=>l.id===lid),info})).filter(e=>e.line&&e.line.name&&e.line.name.trim());
    if(named.length<2)continue;
    const clear=Math.max(g.w,g.h)/2+16;
    for(const e of named)out.push({x:s.x+e.info.ux*clear,y:s.y+e.info.uy*clear,text:e.line.name.trim(),color:e.line.color||S.lineColor});
  }
  return out;
}
function lineSegs(st){
  const out=[];
  for(const L of st.lines){
    for(let i=0;i<L.pts.length-1;i++){
      const a=L.pts[i],b=L.pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<0.01)continue;
      out.push({a,b,ax:a[0],ay:a[1],ux:dx/len,uy:dy/len,len,L});
    }
  }
  return out;
}
// 路線名: 線の内側に重ねず、線と平行に、線のわきに置く。駅と駅の間に、文字と余白が入る空きがあるところだけに出し、
// 駅・駅名・駅番号・文字・ほかの路線名・ほかの路線に重なるところには出さない（無理に押し込まない）。
// 文字の大きさは、路線のモードで決める（近距離10px／それ以外18px。盤の倍率をかける）
function lineNameSize(L,S){return (L&&L.mode==='near'?10:18)*((S&&S.scale)||1);}
function lineNameSpots(st,P){
  const S=st.s,out=[],ls=lineSegs(st);
  const obst=[];   // 邪魔になるもの（駅・駅名・番号・文字など）の外枠
  for(const p of (P||[])){if(p.bb&&(p.t==='rr'||p.t==='tx'||p.t==='arc')&&!p.legend)obst.push(p.bb);}
  const placed=[];
  const hit=(a,b,m)=>!(a[2]+m<=b[0]||a[0]-m>=b[2]||a[3]+m<=b[1]||a[1]-m>=b[3]);
  for(const L of st.lines){
    const name=(L.name||'').trim();
    if(!name)continue;
    const size=lineNameSize(L,S),w=lineW(L,S),tw=measure(name,size),pad=8*(S.scale||1);
    const need=tw+pad*2,off=w/2+4*(S.scale||1)+size*0.5;   // §16.3 線路から4px以上離す
    for(const sg of ls){
      if(sg.L!==L||sg.len<need)continue;
      let nx=sg.uy,ny=-sg.ux;                       // 線の左側（上向き寄り）を基本にする
      if(ny>1e-6||(Math.abs(ny)<=1e-6&&nx>0)){nx=-nx;ny=-ny;}   // 上、または左へ
      let ang=Math.atan2(sg.uy,sg.ux)*180/Math.PI;if(ang>90||ang<=-90)ang+=180;   // 文字は逆さにしない
      const ok=t=>{
        const cx=sg.ax+sg.ux*t+nx*off,cy=sg.ay+sg.uy*t+ny*off;
        const hw=Math.abs(sg.ux)*tw/2+Math.abs(sg.uy)*size/2,hh=Math.abs(sg.uy)*tw/2+Math.abs(sg.ux)*size/2;
        const bb=[cx-hw,cy-hh,cx+hw,cy+hh];
        for(const o of obst)if(hit(bb,o,2))return null;
        for(const q of placed)if(hit(bb,q,3))return null;
        // ほかの路線の線に重ならない（わきの文字の両端と中央で確かめる）
        const nS=Math.max(2,Math.ceil(tw/(size*0.4)));   // 文字の長さにそって細かく確かめる
        for(let q=0;q<=nS;q++){
          const f=q/nS-0.5,px=cx+sg.ux*tw*f,py=cy+sg.uy*tw*f;
          for(const o of ls){
            if(o.L===L)continue;
            const tt=clamp((px-o.ax)*o.ux+(py-o.ay)*o.uy,0,o.len),qx=o.ax+o.ux*tt,qy=o.ay+o.uy*tt;
            if(Math.hypot(px-qx,py-qy)<lineW(o.L,S)/2+size/2+2)return null;
          }
        }
        return {cx,cy,bb};
      };
      // 空きの続く範囲（文字を置ける中心位置の連なり）ごとに、真ん中に1つ置く
      const step=Math.max(3,sg.len/120);let run=null;const runs=[];
      for(let t=need/2;t<=sg.len-need/2+0.01;t+=step){
        const r=ok(t);
        if(r){if(!run)run={a:t,b:t};else run.b=t;}else if(run){runs.push(run);run=null;}
      }
      if(run)runs.push(run);
      for(const rn of runs){
        const t=(rn.a+rn.b)/2,r=ok(t);
        if(!r)continue;
        placed.push(r.bb);
        out.push({x:r.cx,y:r.cy,ang,text:name,color:L.color||S.lineColor,size,bb:r.bb});
      }
    }
  }
  return out;
}
// 乗換の文字: 路線名と同じく、線と平行に線のわき（上、または左）へ置く。乗換の線の真ん中に1つ。大きさは路線名の標準（18px×盤の倍率）
function linkTextSpots(st){
  const S=st.s,out=[];
  if(!st.links||!st.links.length)return out;
  const sm=new Map(st.stations.map(s=>[s.id,s]));
  for(const k of st.links){
    const text=(k.text||'').trim();if(!text)continue;
    const a=sm.get(k.a),b=sm.get(k.b);if(!a||!b)continue;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<1e-6)continue;
    const ux=dx/len,uy=dy/len,ga=geom(a,SS(a,S)),gb=geom(b,SS(b,S));
    const W=Math.max(4,Math.min(ga.w,ga.h,gb.w,gb.h)*0.6),size=lineNameSize(null,S),tw=measure(text,size);
    const off=W/2+4*(S.scale||1)+size*0.5;
    let nx=uy,ny=-ux;if(ny>1e-6||(Math.abs(ny)<=1e-6&&nx>0)){nx=-nx;ny=-ny;}
    let ang=Math.atan2(uy,ux)*180/Math.PI;if(ang>90||ang<=-90)ang+=180;
    const cx=(a.x+b.x)/2+nx*off,cy=(a.y+b.y)/2+ny*off;
    const hw=Math.abs(ux)*tw/2+Math.abs(uy)*size/2,hh=Math.abs(uy)*tw/2+Math.abs(ux)*size/2;
    out.push({x:cx,y:cy,ang,text,size,bb:[cx-hw,cy-hh,cx+hw,cy+hh]});
  }
  return out;
}
// 白い背景で読める色にする（薄い路線色は少し暗くする）
function readableOnWhite(hex){   // 白地で読めるよう、薄い色はその色のまま暗くする（パレットには置き換えない）
  const m=typeof hex==='string'&&/^#([0-9a-fA-F]{6})/.exec(hex);
  if(!m)return '#333333';
  const v=parseInt(m[1],16);let r=(v>>16)&255,g=(v>>8)&255,b=v&255,n=0;
  while((0.2126*r+0.7152*g+0.0722*b)/255>0.6&&n<8){r=Math.round(r*0.85);g=Math.round(g*0.85);b=Math.round(b*0.85);n++;}
  return n?'#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase():hex;
}
function stationLineColor(s,st){
  const S=st.s,g=geom(s,S),tol=Math.max(g.w,g.h)/2+4;
  let best=null,bd=Infinity;
  for(const sg of lineSegs(st)){
    const t=clamp((s.x-sg.ax)*sg.ux+(s.y-sg.ay)*sg.uy,0,sg.len);
    const px=sg.ax+sg.ux*t,py=sg.ay+sg.uy*t,d=Math.hypot(s.x-px,s.y-py);
    if(d<=tol&&d<bd){bd=d;best=sg.L.color||S.lineColor;}
  }
  return best;
}
function numberBadges(st){
  const S0=st.s,out=[],posMap=effectivePos(st);
  for(const s of st.stations){
    const es=numEntries(s,st);
    if(!es.length)continue;
    const S=SS(s,S0),d=numBadgeD(S),g=S.labelGap;
    const nm=numMode(s,S,s.kind==='hub'?null:posMap.get(s.id));
    if(nm.mode==='inside')continue;
    const gm=geom(s,S),mb=rotBB(s.x,s.y,gm.w,gm.h,gm.rot);
    const ws=es.map(e=>numBadgeW(S,e.text)),tot=ws.reduce((a,w)=>a+w,0)+g*(es.length-1);
    const mk=(e,w,x,y)=>out.push({x,y,text:e.text,color:(e.L&&e.L.color)||S.lineColor,w,d,fs:S.labelSize,sw:Math.max(1.5,S.labelSize*0.07),shape:(e.L&&e.L.numShape)||S.numShape});
    if(nm.side==='right'||nm.side==='left'){
      let x=nm.side==='right'?mb[2]+g:mb[0]-g-tot;
      es.forEach((e,i)=>{mk(e,ws[i],x+ws[i]/2,s.y);x+=ws[i]+g;});
    }else{
      const y=nm.side==='bottom'?mb[3]+g+d/2:mb[1]-g-d/2;
      let x=s.x-tot/2;
      es.forEach((e,i)=>{mk(e,ws[i],x+ws[i]/2,y);x+=ws[i]+g;});
    }
  }
  return out;
}
// 駅の中に駅番号を入れる（通常駅。駅そのものが枠になるので、囲いは使わない）。収まるよう文字を縮め、必要なら英字と数字を2行に分ける
function numInsidePrims(s,es,S,P){
  S=SS(s,S);
  const g=geom(s,S),ang=((Math.round(g.rot||0)%180)+180)%180,pad=S.stStroke+1.5;
  let iw,ih;
  if(ang===0){iw=g.w-2*pad;ih=g.h-2*pad;}
  else if(ang===90){iw=g.h-2*pad;ih=g.w-2*pad;}
  else{iw=ih=Math.min(g.w,g.h)*0.62;}
  const unit=t=>measure(t,100)/100;
  const A=es.map(e=>[{e,t:e.text}]);
  const B=es.map(e=>{const m=/^(\D+)(\d.*)$/.exec(e.text);return m?[{e,t:m[1]},{e,t:m[2]}]:[{e,t:e.text}];});
  let best=null;
  for(const lay of [A,B]){
    const lines=lay.flat(),mw=Math.max(...lines.map(l=>unit(l.t))),sz=Math.max(3,Math.min(S.labelSize,iw/mw,ih/(lines.length*1.05)));
    if(!best||sz>best.sz+0.01)best={lines,sz};
  }
  const sz=best.sz,lh=sz*1.05,y0=s.y-lh*best.lines.length/2+lh/2;
  best.lines.forEach((l,i)=>{
    const y=y0+i*lh,w=measure(l.t,sz);
    P.push({t:'tx',x:s.x,y,s:l.t,size:sz,c:(l.e.L&&l.e.L.color)||S.lineColor,anchor:'middle',sx:1,rot:0,o:{k:'st',id:s.id},bb:[s.x-w/2,y-sz/2,s.x+w/2,y+sz/2]});
  });
}
// 描画順(z): 数が大きいほど手前。座標や駅IDとは別に持ち、保存・Undo/Redoの対象
function lineOrder(st){
  const idx=new Map(st.lines.map((l,i)=>[l,i]));
  return [...st.lines].sort((a,b)=>((a.z||0)-(b.z||0))||(idx.get(a)-idx.get(b)));
}
function renumberZ(arr){arr.forEach((l,k)=>{l.z=(k+1)*10;});}
function reorderLine(id,how){
  const arr=lineOrder(state),i=arr.findIndex(l=>l.id===id);
  if(i<0)return false;
  const [L]=arr.splice(i,1);
  const j=how==='front'?arr.length:how==='back'?0:how==='up'?Math.min(arr.length,i+1):Math.max(0,i-1);
  arr.splice(j,0,L);renumberZ(arr);return true;
}
// upId の路線を、downId の路線のすぐ上（手前）にする。すでに上なら何もしない
function placeAbove(upId,downId){
  const arr=lineOrder(state),u=arr.findIndex(l=>l.id===upId),d=arr.findIndex(l=>l.id===downId);
  if(u<0||d<0||u>d)return false;
  const [L]=arr.splice(u,1);
  arr.splice(arr.findIndex(l=>l.id===downId)+1,0,L);renumberZ(arr);return true;
}
// 区間 L[i] と交わっている他の路線
function crossingLines(L,i){
  const out=[];
  for(const U of state.lines){
    if(U===L)continue;
    let hit=false;
    for(let a=0;a<U.pts.length-1&&!hit;a++)if(segIntersect(L.pts[i],L.pts[i+1],U.pts[a],U.pts[a+1]))hit=true;
    if(hit)out.push(U);
  }
  return out;
}
const isAbove=(a,b)=>lineOrder(state).findIndex(l=>l===a)>lineOrder(state).findIndex(l=>l===b);
// 橋・アーチ橋を設定した区間は、交わる路線の上を通る（上にならないと描画されないため、手前へ出す）
function raiseAboveCrossings(L,segs){
  let changed=false;
  for(const i of segs)for(const U of crossingLines(L,i))if(placeAbove(L.id,U.id))changed=true;
  return changed;
}
// 他の路線を跨ぐ箇所。区間ごとに「なし／橋／弧」を決める（区間の設定が上を跨ぐ側。両方に設定があれば後から引いた路線が手前）
//  橋: 下を通る路線を、交差部分で途切れさせる　弧: 手前の路線が ⌒ の形で跨ぐ　駅・ハブ駅の近くの交差は乗換なので対象外
// 交差ごとの上下: 2本の路線が複数の地点で交差しても、地点ごとに「どちらが上か」を決められる（st.cx）。地点は「2路線のID＋交差の位置」で見分ける
const CX_TOL=24;
function cxFind(st,idA,idB,x,y){
  const lo=Math.min(idA,idB),hi=Math.max(idA,idB);let best=null,bd=CX_TOL;
  for(const c of (st.cx||[])){if(c.a!==lo||c.b!==hi)continue;const d=Math.hypot(c.x-x,c.y-y);if(d<=bd){bd=d;best=c;}}
  return best;
}
// すべての交差地点（線の組と位置）。overは、いまその地点で上にある路線のID、manualは地点ごとの設定があるか
function listCrossings(st){
  const out=[],Ls=lineOrder(st);
  for(let j=1;j<Ls.length;j++)for(let i=0;i<j;i++){
    const Zo=Ls[j],Zu=Ls[i];
    for(let b=0;b<Zo.pts.length-1;b++){
      const ob=Zo.pts[b],oe=Zo.pts[b+1],olen=Math.hypot(oe[0]-ob[0],oe[1]-ob[1]);if(olen<0.01)continue;
      const ux=(oe[0]-ob[0])/olen,uy=(oe[1]-ob[1])/olen;
      for(let a=0;a<Zu.pts.length-1;a++){
        const ua=Zu.pts[a],ue=Zu.pts[a+1],ulen=Math.hypot(ue[0]-ua[0],ue[1]-ua[1]);if(ulen<0.01)continue;
        const vx=(ue[0]-ua[0])/ulen,vy=(ue[1]-ua[1])/ulen,den=ux*vy-uy*vx;if(Math.abs(den)<0.25)continue;
        const dx=ua[0]-ob[0],dy=ua[1]-ob[1],t=(dx*vy-dy*vx)/den,e=(dx*uy-dy*ux)/den;
        if(t<0||t>olen||e<0||e>ulen)continue;
        const cx=ob[0]+ux*t,cy=ob[1]+uy*t,m=cxFind(st,Zo.id,Zu.id,cx,cy);
        out.push({a:Math.min(Zo.id,Zu.id),b:Math.max(Zo.id,Zu.id),x:cx,y:cy,over:m?m.over:Zo.id,manual:!!m,segO:{id:Zo.id,i:b},segU:{id:Zu.id,i:a}});
      }
    }
  }
  return out;
}
// 形が変わって、設定した交差がなくなったら、その設定を外す（外した数を返す）
function pruneCx(st){
  if(!st.cx||!st.cx.length)return 0;
  const all=listCrossings(st),before=st.cx.length;
  st.cx=st.cx.filter(c=>all.some(k=>k.a===c.a&&k.b===c.b&&Math.hypot(k.x-c.x,k.y-c.y)<=CX_TOL));
  for(const c of st.cx){const k=all.filter(k=>k.a===c.a&&k.b===c.b).sort((p,q)=>Math.hypot(p.x-c.x,p.y-c.y)-Math.hypot(q.x-c.x,q.y-c.y))[0];if(k){c.x=k.x;c.y=k.y;}}   // 少し動いた交差には、設定を追従させる
  return before-st.cx.length;
}
function computeCrossings(st){
  const S=st.s,out=new Map();
  if(st.lines.length<2||!st.lines.some(L=>L.cross))return out;
  const sbbs=st.stations.map(s=>{const g=geom(s,S);return rotBB(s.x,s.y,g.w,g.h,g.rot);});
  const slot=id=>{let e=out.get(id);if(!e){e={hops:[],gaps:[],piers:[]};out.set(id,e);}return e;};
  const Ls=lineOrder(st);   // 後ろの路線ほど手前（上）。地点ごとの設定があれば、その地点だけ上下を入れ替える
  for(let j=1;j<Ls.length;j++){
    const Zo=Ls[j];
    for(let i=0;i<j;i++){
      const Zu=Ls[i];
      for(let b=0;b<Zo.pts.length-1;b++){
        const ob=Zo.pts[b],oe=Zo.pts[b+1],zlen=Math.hypot(oe[0]-ob[0],oe[1]-ob[1]);
        if(zlen<0.01)continue;
        const zx=(oe[0]-ob[0])/zlen,zy=(oe[1]-ob[1])/zlen;
        for(let a=0;a<Zu.pts.length-1;a++){
          const ua=Zu.pts[a],ue=Zu.pts[a+1],ulen0=Math.hypot(ue[0]-ua[0],ue[1]-ua[1]);
          if(ulen0<0.01)continue;
          const vx0=(ue[0]-ua[0])/ulen0,vy0=(ue[1]-ua[1])/ulen0,den=zx*vy0-zy*vx0;
          if(Math.abs(den)<0.25)continue;
          const dx=ua[0]-ob[0],dy=ua[1]-ob[1];
          const tz=(dx*vy0-dy*vx0)/den,ez=(dx*zy-dy*zx)/den;
          const cx=ob[0]+zx*tz,cy=ob[1]+zy*tz;
          const m=cxFind(st,Zo.id,Zu.id,cx,cy),swap=!!(m&&m.over===Zu.id);
          const O=swap?Zu:Zo,U=swap?Zo:Zu,bI=swap?a:b,aI=swap?b:a,t=swap?ez:tz,e=swap?tz:ez;
          const olen=swap?ulen0:zlen,ulen=swap?zlen:ulen0,ux=swap?vx0:zx,uy=swap?vy0:zy;
          const style=(O.cross&&O.cross[bI])||'';
          if(!style)continue;
          const wo=lineW(O,S),wu=lineW(U,S),R=Math.max(6,(wo+wu)/2+3);
          if(sbbs.some(bb=>cx>bb[0]-R-4&&cx<bb[2]+R+4&&cy>bb[1]-R-4&&cy<bb[3]+R+4))continue;
          if((BRIDGE_TYPES[style]||{}).kind==='hop'){
            const mO=R+wo/2+(O.r||0)+2,mU=wu/2+2;
            if(t<mO||t>olen-mO||e<mU||e>ulen-mU)continue;
            const E=slot(O.id);
            if(E.hops.some(h=>h.seg===bI&&Math.abs(h.t-t)<2*R+2))continue;
            const [nx,ny]=normNormal(ux,uy),bx=-nx,by=-ny;
            E.hops.push({seg:bI,t,R,ccw:!((bx*uy+by*(-ux))>0),cx,cy,a0:Math.atan2(-uy,-ux),a1:Math.atan2(uy,ux),w:wo});
          }else{
            const gh=wo/2+Math.max(4,wu*0.4)+wu/2,mU=gh+2,mO=wo/2+2;
            if(e<mU||e>ulen-mU||t<mO||t>olen-mO)continue;
            const E=slot(U.id);
            if(E.gaps.some(g=>g.seg===aI&&Math.abs(g.t-e)<2*gh+2))continue;
            E.gaps.push({seg:aI,t:e,half:gh,cx,cy,w:wu});
            if((BRIDGE_TYPES[style]||{}).piers)slot(O.id).piers.push({cx,cy,ux,uy,wo,wu});   // 橋（上の線O）の両側に橋脚
          }
        }
      }
    }
  }
  return out;
}
// 左下の「路線一覧」（凡例）。キャンバス（台紙）の中に描き、画像・SVGの書き出しにも入る。路線のデータを読んで作るだけで、別のデータは持たない。
// 路線がないときは何も描かない。クリックなどの操作の邪魔にならないよう、選べる要素にはしない（o:null）
// §17 常に複数列。鉄道会社ごとに見出しを付けて、会社ごとに列を分ける（会社の無い路線は見出しなしで先頭の列）。1列は最大 LEGEND_ROWS 行で、あふれたら次の列へ続ける
const LEGEND_ROWS=8;
function legendPrims(st,P){
  const S=st.s;
  if(S.legend===false)return;
  const coHid=S.coHidden||[],lgHid=S.lgHidden||[],loOf=(L,i)=>Number.isFinite(L.lo)?L.lo:(i+1)*10;
  const shown=st.lines.map((L,i)=>[L,loOf(L,i)]).sort((a,b)=>a[1]-b[1]).map(x=>x[0]).filter(L=>!L.hidden&&!lgHid.includes(L.id)&&!coHid.includes((L.company||'').trim()));   // 並びはレイヤーと共通
  if(!shown.length)return;
  const k=S.scale||1,pad=14*k,rowH=30*k,swW=36*k,swH=10*k,gapX=10*k,fs=20*k,tFs=15*k,hFs=15*k,margin=24*k,colGap=26*k,titleH=26*k,maxTW=380*k;
  const groups=[],gm=new Map();
  for(const L of shown){
    const c=(L.company||'').trim();
    if(!gm.has(c)){const g={head:c,items:[]};gm.set(c,g);groups.push(g);}
    const name=(L.name&&String(L.name).trim())||'（名称なし）',tw=measure(name,fs);
    gm.get(c).items.push({name,color:L.color||S.lineColor,tw,sx:tw>maxTW?maxTW/tw:1});
  }
  {const ord=(S.coOrder||[]);const ix=h=>{const i=ord.indexOf(h);return i<0?1e6:i;};groups.forEach((g,i)=>g._i=i);groups.sort((a,b)=>((a.head?1:0)-(b.head?1:0))||(ix(a.head)-ix(b.head))||(a._i-b._i));}
  let bx0=0,by1=S.canvasH,rowsMax=LEGEND_ROWS;
  if(S.canvasFixed){
    const availH=S.canvasH-margin*2-pad*2-titleH;
    rowsMax=Math.max(1,Math.min(LEGEND_ROWS,Math.floor(availH/rowH)-1));
  }
  const hasHead=groups.some(g=>g.head);
  const cols=[];
  for(const g of groups)for(let i=0;i<g.items.length;i+=rowsMax)cols.push({head:i===0?g.head:'',items:g.items.slice(i,i+rowsMax)});
  const rowsUsed=Math.max(...cols.map(c=>c.items.length))+(hasHead?1:0);
  if(!S.canvasFixed){const cb=bounds(P,S);if(!cb)return;bx0=cb.x;by1=cb.y+cb.h+margin*2+titleH+pad*2+rowH*rowsUsed;}
  const colW=cols.map(c=>{let m=c.head?measure(c.head,hFs):0;for(const it of c.items)m=Math.max(m,swW+gapX+it.tw*it.sx);return m;});
  const W=pad*2+colW.reduce((a,b)=>a+b,0)+colGap*(cols.length-1),H=pad*2+titleH+rowsUsed*rowH;
  const x=bx0+margin,y=by1-margin-H;
  P.push({t:'rr',cx:x+W/2,cy:y+H/2,w:W-1.5,h:H-1.5,ow:W,oh:H,rot:0,r:10*k,fill:S.transparent?'#ffffff':(S.bg||'#ffffff'),stroke:'#BDBDBD',sw:1.5,o:null,legend:true,bb:[x,y,x+W,y+H]});
  const tw0=measure('路線一覧',tFs);
  P.push({t:'tx',x:x+pad,y:y+pad+titleH/2-2*k,s:'路線一覧',size:tFs,c:'#4F4F4F',anchor:'start',sx:1,rot:0,o:null,legend:true,bb:[x+pad,y+pad,x+pad+tw0,y+pad+titleH]});
  let cx=x+pad;
  cols.forEach((c,ci)=>{
    let r=0;
    if(hasHead){
      if(c.head){const cy=y+pad+titleH+rowH/2,hw=measure(c.head,hFs);P.push({t:'tx',x:cx,y:cy,s:c.head,size:hFs,c:'#4F4F4F',anchor:'start',sx:1,rot:0,o:null,legend:true,bold:true,bb:[cx,cy-hFs/2,cx+hw,cy+hFs/2]});}
      r=1;
    }
    for(const it of c.items){
      const cy=y+pad+titleH+r*rowH+rowH/2;r++;
      P.push({t:'rr',cx:cx+swW/2,cy,w:swW,h:swH,ow:swW,oh:swH,rot:0,r:swH/2,fill:it.color,stroke:null,sw:0,o:null,legend:true,bb:[cx,cy-swH/2,cx+swW,cy+swH/2]});
      const tx=cx+swW+gapX,w=it.tw*it.sx;
      P.push({t:'tx',x:tx,y:cy,s:it.name,size:fs,c:S.labelColor,anchor:'start',sx:it.sx,rot:0,o:null,legend:true,bb:[tx,cy-fs/2,tx+w,cy+fs/2]});
    }
    cx+=colW[ci]+colGap;
  });
}
// §9.2／§12 角ごとの形。R（円弧）がある角はRを優先し、無ければラウンド（1〜5段階: 段階×線の太さ の丸め）
const ROUND_UNIT=1;
function cornerSpec(L,w){
  if(!L.rad&&!L.rnd)return null;
  const out=[];let any=false;
  for(let i=0;i<L.pts.length;i++){
    const ra=L.rad&&L.rad[i]||0,rn=L.rnd&&L.rnd[i]||0;
    if(ra>0){out.push({arc:ra});any=true;}else if(rn>0){out.push({q:rn*w*ROUND_UNIT});any=true;}else out.push(null);
  }
  return any?out:null;
}
// §18.3 非表示はデータを消さない。描画・書き出しのときだけ外す（路線を隠すと、その路線だけに属する駅も隠れる）
function visibleView(st){
  const hl=new Set(st.lines.filter(L=>L.hidden).map(L=>L.id));
  const im=st.images||[];
  if(!hl.size&&!st.stations.some(s=>s.hidden)&&!st.texts.some(t=>t.hidden)&&!im.some(m=>m.hidden))return st;
  const v=Object.assign({},st);
  v.lines=st.lines.filter(L=>!L.hidden);
  v.stations=st.stations.filter(s=>!s.hidden&&!(s.lineIds&&s.lineIds.length&&s.lineIds.every(id=>hl.has(id))));
  v.texts=st.texts.filter(t=>!t.hidden);
  v.images=im.filter(m=>!m.hidden);
  v.cx=(st.cx||[]).filter(c=>!hl.has(c.a)&&!hl.has(c.b));
  return v;
}
// 乗換（駅と駅をつなぐ線）。駅の中心どうしを直線で結び、駅がその上に描かれる
function linkPrims(st,S,P){
  if(!st.links||!st.links.length)return;
  const sm=new Map(st.stations.map(s=>[s.id,s]));
  for(const k of st.links){
    const a=sm.get(k.a),b=sm.get(k.b);if(!a||!b)continue;
    const ga=geom(a,SS(a,S)),gb=geom(b,SS(b,S));
    const W=Math.max(4,Math.min(ga.w,ga.h,gb.w,gb.h)*0.6),sw=S.stStroke||2,pts=[[a.x,a.y],[b.x,b.y]],o={k:'link',id:k.id},bb=bbPts(pts,W/2);
    if(k.style==='double'){
      const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,nx=-dy/len*W/2,ny=dx/len*W/2,lw=Math.max(1.5,sw*0.8);
      P.push({t:'poly',pts,c:'rgba(0,0,0,0)',w:W,r:0,dash:null,o,bb,link:true});   // 選ぶための見えない幅
      for(const s of [1,-1])P.push({t:'poly',pts:[[a.x+nx*s,a.y+ny*s],[b.x+nx*s,b.y+ny*s]],c:S.stInk,w:lw,r:0,dash:null,o:null,bb,link:true});
    }else if(k.style==='dash'){
      P.push({t:'poly',pts,c:'rgba(0,0,0,0)',w:W,r:0,dash:null,o,bb,link:true});
      P.push({t:'poly',pts,c:S.stInk,w:Math.max(2,sw),r:0,dash:[true],o:null,bb,link:true});
    }else{
      P.push({t:'poly',pts,c:S.stInk,w:W,r:0,dash:null,o,bb,link:true});
      P.push({t:'poly',pts,c:S.stFill,w:Math.max(1,W-2*sw),r:0,dash:null,o:null,bb,link:true});
    }
  }
}
function build(st){
  st=visibleView(st||state);
  const S=st.s,P=[];
  // 画像は背景のすぐ上（路線より下）。画像どうしは z の順
  for(const m of (st.images||[]).slice().sort((a,b)=>(a.z||0)-(b.z||0)))P.push({t:'img',cx:m.x,cy:m.y,w:m.w,h:m.h,src:m.src,o:{k:'img',id:m.id},bb:[m.x-m.w/2,m.y-m.h/2,m.x+m.w/2,m.y+m.h/2]});
  const crMap=computeCrossings(st);
  for(const L of lineOrder(st)){
    const w=lineW(L,S),cr=crMap.get(L.id),hops=cr&&cr.hops.length?cr.hops:null,gaps=cr&&cr.gaps.length?cr.gaps:null;
    // 橋脚: 橋（この線）の線路の下に「|」を2本。その間を下の線路が通る。この線の線より先（下）に描くので、橋が上に見える
    if(cr&&cr.piers&&cr.piers.length){
      const kk=S.scale||1;
      for(const pr of cr.piers){
        const thick=Math.max(2.5*kk,pr.wo*0.28),len=pr.wo+12*kk,d=pr.wu/2+5*kk+thick/2,rot=Math.atan2(pr.uy,pr.ux)*180/Math.PI+90;
        for(const sgn of [-1,1]){
          const cx=pr.cx+pr.ux*d*sgn,cy=pr.cy+pr.uy*d*sgn;
          P.push({t:'rr',cx,cy,w:thick,h:len,ow:thick,oh:len,rot:Math.atan2(pr.uy,pr.ux)*180/Math.PI,r:Math.min(1.5,thick/2),fill:'#333333',stroke:null,sw:0,o:null,pier:true,bb:rotBB(cx,cy,thick,len,Math.atan2(pr.uy,pr.ux)*180/Math.PI)});
        }
      }
    }
    let bb=bbPts(L.pts,w/2);
    if(hops)for(const h of hops){
      bb=[Math.min(bb[0],h.cx-h.R-w),Math.min(bb[1],h.cy-h.R-w),Math.max(bb[2],h.cx+h.R+w),Math.max(bb[3],h.cy+h.R+w)];
      if(!S.transparent)P.push({t:'arc',cx:h.cx,cy:h.cy,r:h.R,a0:h.a0,a1:h.a1,ccw:h.ccw,w:w+4,c:S.bg,o:null,bb:[h.cx-h.R,h.cy-h.R,h.cx+h.R,h.cy+h.R]});
    }
    P.push({t:'poly',pts:L.pts,c:L.color||S.lineColor,w,sw:L.sw?L.sw.map(v=>v>0?v*(S.scale||1):w):null,r:L.r||0,dash:L.dash||null,hops,gaps,vc:cornerSpec(L,w),o:{k:'line',id:L.id},bb});
  }
  linkPrims(st,S,P);   // 乗換は路線より上、駅より下
  for(const s of st.stations)if(s.kind!=='hub')pillPrims(s,S,P);
  for(const s of st.stations)if(s.kind==='hub')pillPrims(s,S,P);
  const posMap=effectivePos(st);
  for(const s of st.stations){
    if(s.kind==='hub'||!s.nums)continue;
    const es=numEntries(s,st);
    if(es.length&&numMode(s,S,posMap.get(s.id)).mode==='inside')numInsidePrims(s,es,S,P);
  }
  for(const s of st.stations)labelPrims(s,S,P,posMap.get(s.id));
  for(const tag of (SHOW_LINE_TAGS?lineTags(st):[])){
    const tagSize=14,padX=8,padY=4,tw=measure(tag.text,tagSize),w=tw+padX*2,h=tagSize+padY*2;
    const bg=tag.color,fg=contrastColor(bg);
    P.push({t:'rr',cx:tag.x,cy:tag.y,w,h,ow:w,oh:h,rot:0,r:h/2,fill:bg,stroke:null,sw:0,o:null,bb:rotBB(tag.x,tag.y,w,h,0)});
    P.push({t:'tx',x:tag.x,y:tag.y,s:tag.text,size:tagSize,c:fg,anchor:'middle',sx:1,rot:0,o:null,bb:[tag.x-tw/2,tag.y-tagSize/2,tag.x+tw/2,tag.y+tagSize/2]});
  }
  for(const nb of numberBadges(st)){
    const d=nb.d,w=nb.w,sw=nb.sw;
    const r=nb.shape==='square'?Math.min(5,d*0.14):d/2;
    P.push({t:'rr',cx:nb.x,cy:nb.y,w:w-sw,h:d-sw,ow:w,oh:d,rot:0,r,fill:S.bg||'#ffffff',stroke:nb.color,sw,o:null,bb:rotBB(nb.x,nb.y,w,d,0)});
    P.push({t:'tx',x:nb.x,y:nb.y,s:nb.text,size:nb.fs,c:nb.color,anchor:'middle',sx:1,rot:0,o:null,bb:[nb.x-w/2,nb.y-d/2,nb.x+w/2,nb.y+d/2]});
  }
  for(const t of st.texts){
    const size=t.size||S.labelSize,w=measure(t.text||'',size);
    P.push({t:'tx',x:t.x,y:t.y,s:t.text||'',size,c:t.color||S.labelColor,anchor:'middle',sx:1,rot:0,o:{k:'text',id:t.id},bb:[t.x-w/2,t.y-size/2,t.x+w/2,t.y+size/2]});
  }
  for(const e of linkTextSpots(st)){   // 乗換の文字（線のわき・平行）。路線名より先に置き、路線名はこれを避ける
    P.push({t:'tx',x:e.x,y:e.y,s:e.text,size:e.size,c:S.stInk,anchor:'middle',sx:1,rot:e.ang,o:null,linkText:true,bb:e.bb});
  }
  for(const e of lineNameSpots(st,P)){   // 路線名（線のわき・平行）。ほかの要素を避けるため、最後に置く
    P.push({t:'tx',x:e.x,y:e.y,s:e.text,size:e.size,c:readableOnWhite(e.color),anchor:'middle',sx:1,rot:e.ang,o:null,lineName:true,bb:e.bb});
  }
  legendPrims(st,P);
  return P;
}
function bounds(P,S){
  if(S&&S.canvasFixed){
    const w=Math.max(1,Math.round(S.canvasW||1)),h=Math.max(1,Math.round(S.canvasH||1));
    return {x:0,y:0,w,h};
  }
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const p of P){
    if(!p.bb||(p.t==='tx'&&!p.s))continue;
    const b=p.bb;
    if(!(isFinite(b[0])&&isFinite(b[1])&&isFinite(b[2])&&isFinite(b[3])))continue;
    x0=Math.min(x0,b[0]);y0=Math.min(y0,b[1]);x1=Math.max(x1,b[2]);y1=Math.max(y1,b[3]);
  }
  if(!isFinite(x0))return null;
  const m=Math.max(0,S.margin||0);
  x0=Math.floor(x0-m+1e-6);y0=Math.floor(y0-m+1e-6);x1=Math.ceil(x1+m-1e-6);y1=Math.ceil(y1+m-1e-6);
  return {x:x0,y:y0,w:Math.max(1,x1-x0),h:Math.max(1,y1-y0)};
}

/* ================= drawing backends ================= */
function rrPath(x,l,t,w,h,r){
  r=Math.min(r,w/2,h/2);
  x.beginPath();
  x.moveTo(l+r,t);x.lineTo(l+w-r,t);x.arc(l+w-r,t+r,r,-Math.PI/2,0);
  x.lineTo(l+w,t+h-r);x.arc(l+w-r,t+h-r,r,0,Math.PI/2);
  x.lineTo(l+r,t+h);x.arc(l+r,t+h-r,r,Math.PI/2,Math.PI);
  x.lineTo(l,t+r);x.arc(l+r,t+r,r,Math.PI,Math.PI*1.5);
  x.closePath();
}
const imgCache=new Map();
function imgOf(src){
  let im=imgCache.get(src);
  if(!im){im=new Image();im.onload=()=>{try{requestRender();}catch(_){}};im.src=src;imgCache.set(src,im);}
  return im;
}
function drawPrims(x,P){
  for(const p of P){
    if(p.t==='img'){const im=imgOf(p.src);if(im.complete&&im.naturalWidth)x.drawImage(im,p.cx-p.w/2,p.cy-p.h/2,p.w,p.h);continue;}
    if(p.t==='poly'){
      for(const run of polyRuns(p)){
        x.beginPath();pathTo(x,polyCmds(run.pts,p.r,run.hops,run.gaps,run.vc));
        x.lineWidth=run.w||p.w;x.strokeStyle=p.c;x.lineJoin='round';
        if(run.dashed){x.lineCap='butt';const rw=run.w||p.w;x.setLineDash([rw*1.4,rw*1.0]);}else{x.lineCap='round';x.setLineDash([]);}
        x.stroke();
      }
      x.setLineDash([]);
    }else if(p.t==='arc'){
      x.beginPath();x.arc(p.cx,p.cy,p.r,p.a0,p.a1,p.ccw);
      x.lineWidth=p.w;x.strokeStyle=p.c;x.lineCap='butt';x.stroke();
    }else if(p.t==='rr'){
      x.save();x.translate(p.cx,p.cy);if(p.rot)x.rotate(rad(p.rot));
      rrPath(x,-p.w/2,-p.h/2,p.w,p.h,p.r);
      if(p.fill){x.fillStyle=p.fill;if(p.fa!=null&&p.fa<1){x.globalAlpha*=p.fa;x.fill();x.globalAlpha/=p.fa;}else x.fill();}
      if(p.stroke&&p.sw>0){x.lineWidth=p.sw;x.strokeStyle=p.stroke;x.lineJoin='round';x.stroke();}
      x.restore();
    }else if(p.t==='tx'){
      if(!p.s)continue;
      x.save();x.translate(p.x,p.y);if(p.rot)x.rotate(rad(p.rot));if(p.sx!==1)x.scale(p.sx,1);
      x.font=(p.bold?'bold ':'')+p.size+'px '+FAMILY;x.fillStyle=p.c;
      x.textAlign=p.anchor==='middle'?'center':p.anchor==='end'?'right':'left';
      x.textBaseline='alphabetic';
      if(p.sh){x.lineJoin='round';x.lineWidth=p.size*0.22;x.strokeStyle=p.sh;x.strokeText(p.s,0,capC*p.size);}
      x.fillText(p.s,0,capC*p.size);
      x.restore();
    }
  }
}
// 要素が書き出し範囲Bにかかっているか（台紙内のみの書き出しで、台紙の外にしかない要素を出力から外すために使う）
function primTouches(p,B){
  let x0,y0,x1,y1;
  if(p.t==='poly'){
    if(!p.pts||!p.pts.length)return false;
    x0=Infinity;y0=Infinity;x1=-Infinity;y1=-Infinity;
    for(const q of p.pts){x0=Math.min(x0,q[0]);y0=Math.min(y0,q[1]);x1=Math.max(x1,q[0]);y1=Math.max(y1,q[1]);}
    const m=(p.w||0)/2+(p.r||0);x0-=m;y0-=m;x1+=m;y1+=m;
  }else if(p.t==='arc'){const m=(p.r||0)+(p.w||0);x0=p.cx-m;y0=p.cy-m;x1=p.cx+m;y1=p.cy+m;}
  else if(p.t==='rr'){const m=((p.w||0)+(p.h||0))/2;x0=p.cx-m;y0=p.cy-m;x1=p.cx+m;y1=p.cy+m;}
  else if(p.t==='img'){x0=p.bb[0];y0=p.bb[1];x1=p.bb[2];y1=p.bb[3];}
  else if(p.t==='tx'){
    const len=String(p.s||'').length,W=(p.size||0)*Math.max(1,len)*(p.sx||1),H=(p.size||0)*1.3;
    const m=p.rot?Math.max(W,H):0;
    const ax=p.anchor==='middle'?p.x-W/2:(p.anchor==='end'?p.x-W:p.x);
    x0=(p.rot?p.x-m:ax);x1=(p.rot?p.x+m:ax+W);y0=(p.rot?p.y-m:p.y);y1=(p.rot?p.y+m:p.y+H);
  }else return true;
  return x1>=B.x&&x0<=B.x+B.w&&y1>=B.y&&y0<=B.y+B.h;
}
// onlyInside: 台紙内のみ → 範囲にまったくかからない要素は、viewBoxで隠すのではなく、出力データから外す
function toSVG(P,B,S,scale,onlyInside){
  if(onlyInside)P=P.filter(p=>primTouches(p,B));
  const n=v=>+(+v).toFixed(2),sc=scale>0?scale:1;
  const o=[];
  o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+n(B.x)+' '+n(B.y)+' '+n(B.w)+' '+n(B.h)+'" width="'+n(B.w*sc)+'" height="'+n(B.h*sc)+'">');
  o.push(SVG_FONT_STYLE);
  if(!S.transparent)o.push('<rect x="'+n(B.x)+'" y="'+n(B.y)+'" width="'+n(B.w)+'" height="'+n(B.h)+'" fill="'+esc(S.bg)+'"/>');
  for(const p of P){
    if(p.t==='img'){o.push('<image x="'+n(p.cx-p.w/2)+'" y="'+n(p.cy-p.h/2)+'" width="'+n(p.w)+'" height="'+n(p.h)+'" preserveAspectRatio="none" href="'+esc(p.src)+'"/>');continue;}
    if(p.t==='poly'){
      for(const run of polyRuns(p)){
        const d=polyCmds(run.pts,p.r,run.hops,run.gaps,run.vc).map(c=>cmdSvg(c,n)).join(' ');
        o.push('<path d="'+d+'" fill="none" stroke="'+esc(p.c)+'" stroke-width="'+n(run.w||p.w)+'" stroke-linecap="'+(run.dashed?'butt':'round')+'" stroke-linejoin="round"'+(run.dashed?' stroke-dasharray="'+n((run.w||p.w)*1.4)+' '+n((run.w||p.w)*1.0)+'"':'')+'/>');
      }
    }else if(p.t==='arc'){
      const sx=p.cx+Math.cos(p.a0)*p.r,sy=p.cy+Math.sin(p.a0)*p.r,ex=p.cx+Math.cos(p.a1)*p.r,ey=p.cy+Math.sin(p.a1)*p.r;
      o.push('<path d="M'+n(sx)+' '+n(sy)+' A'+n(p.r)+' '+n(p.r)+' 0 0 '+(p.ccw?0:1)+' '+n(ex)+' '+n(ey)+'" fill="none" stroke="'+esc(p.c)+'" stroke-width="'+n(p.w)+'" stroke-linecap="butt"/>');
    }else if(p.t==='rr'){
      const tf='translate('+n(p.cx)+' '+n(p.cy)+')'+(p.rot?' rotate('+n(p.rot)+')':'');
      o.push('<rect x="'+n(-p.w/2)+'" y="'+n(-p.h/2)+'" width="'+n(p.w)+'" height="'+n(p.h)+'" rx="'+n(Math.min(p.r,p.w/2,p.h/2))+'" transform="'+tf+'" fill="'+(p.fill?esc(p.fill):'none')+'"'+(p.fa!=null&&p.fa<1?' fill-opacity="'+n(p.fa)+'"':'')+(p.stroke&&p.sw>0?' stroke="'+esc(p.stroke)+'" stroke-width="'+n(p.sw)+'"':'')+'/>');
    }else if(p.t==='tx'&&p.s){
      const tf='translate('+n(p.x)+' '+n(p.y)+')'+(p.rot?' rotate('+n(p.rot)+')':'')+(p.sx!==1?' scale('+n(p.sx)+' 1)':'');
      o.push('<text transform="'+tf+'" y="'+n(capC*p.size)+'" font-family="'+FAMILY_SVG+'" font-size="'+n(p.size)+'"'+(p.bold?' font-weight="bold"':'')+' fill="'+esc(p.c)+'"'+(p.sh?' stroke="'+esc(p.sh)+'" stroke-width="'+n(p.size*0.22)+'" stroke-linejoin="round" paint-order="stroke"':'')+' text-anchor="'+p.anchor+'">'+esc(p.s)+'</text>');
    }
  }
  o.push('</svg>');
  return o.join('\n');
}
// 書き出す範囲: 「台紙内のみ」＝台紙の大きさ／「全要素を含む範囲」＝台紙の外も含めて、あるものすべて（余白つき）
function exportBounds(P){
  const S=state.s;
  if(prefs.expRange==='all')return bounds(P,Object.assign({},S,{canvasFixed:false}));
  return bounds(P,S);
}
// PNGを描く前に、Sen・Sawarabi Gothic が読み込まれるのを待つ（最大2秒。読み込めなければ、代わりのフォントで描く）
async function ensureFonts(){
  try{
    if(!document.fonts||!document.fonts.load)return;
    await Promise.race([Promise.all([document.fonts.load('28px "Sawarabi Gothic"','あ路線図'),document.fonts.load('28px Sen','Ab12'),document.fonts.ready]),new Promise(r=>setTimeout(r,2000))]);
  }catch(_){}
}
function exportSVGText(){
  const P=build(),B=exportBounds(P);if(!B)return null;
  return toSVG(P,B,state.s,prefs.scale,prefs.expRange!=='all');
}
function exportCanvas(scale){
  const P=build(),S=state.s,B=exportBounds(P);
  if(!B)return null;
  scale=Math.max(0.5,scale);
  scale=Math.min(scale,8192/B.w,8192/B.h);
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(B.w*scale));c.height=Math.max(1,Math.round(B.h*scale));
  const x=c.getContext('2d'),sx=c.width/B.w,sy=c.height/B.h;
  x.setTransform(sx,0,0,sy,-B.x*sx,-B.y*sy);
  if(!S.transparent){x.fillStyle=S.bg;x.fillRect(B.x,B.y,B.w,B.h);}
  drawPrims(x,P);
  return {canvas:c,B,scale};
}

/* ================= snapping ================= */
const gridV=()=>state.s.grid>0?state.s.grid:1;
const G=v=>snapOn?Math.round(v/gridV())*gridV():Math.round(v*2)/2;
