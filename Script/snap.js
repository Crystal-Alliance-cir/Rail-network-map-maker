'use strict';
function okDir(a,b){const dx=b[0]-a[0],dy=b[1]-a[1];return dx===0||dy===0||Math.abs(Math.abs(dx)-Math.abs(dy))<0.5;}
// 駅（ハブ駅）のレーンが並ぶ向き: n=レーンが並ぶ方向, d=線が走る方向
function axisOf(s){
  const th=(s.ang||0)*Math.PI/180,dx=Math.round(Math.cos(th)*1e6)/1e6,dy=Math.round(Math.sin(th)*1e6)/1e6;
  return {nx:-dy,ny:dx,dx,dy};
}
// 既存の線と、駅まわりのレーン線（レーン間隔で並ぶ平行ガイド）を吸着ガイドとして集める
function snapGuides(p){
  const S=state.s,out=[],gap=S.laneGap;
  for(const sg of segs())out.push({ax:sg.ax,ay:sg.ay,ux:sg.ux,uy:sg.uy,len:sg.len,pri:0});
  for(const s of laneHosts()){
    for(const sy of laneSystems(s,S)){
      const reach=gap*3+20+sy.half;
      const q=(p.x-s.x)*sy.nx+(p.y-s.y)*sy.ny,a=(p.x-s.x)*sy.dx+(p.y-s.y)*sy.dy;
      if(Math.abs(a)>reach)continue;
      const m0=Math.round(q/gap+(sy.count-1)/2);
      for(let m=m0-1;m<=m0+1;m++){
        if(m<-4||m>sy.count+3)continue;
        const off=(m-(sy.count-1)/2)*gap,cx=s.x+sy.nx*off,cy=s.y+sy.ny*off;
        out.push({ax:cx-sy.dx*reach,ay:cy-sy.dy*reach,ux:sy.dx,uy:sy.dy,len:reach*2,pri:1});
      }
    }
  }
  return out;
}
const half=v=>Math.round(v*2)/2;
// 2レーン以上の駅で、路線が通っていないレーンの目安線（グレー）。クリックでそのレーンに路線を追加できる
function laneGuides(){
  const S=state.s,out=[],gap=S.laneGap,ls=segs();
  for(const s of state.stations){
    if(!(tool==='line'||sel.has('st:'+s.id)))continue;
    for(const sy of laneSystems(s,S)){
      if(sy.count<2)continue;
      const reach=gap*4+sy.half,occ=[];
      let lo=Infinity,hi=-Infinity;
      for(let m=0;m<sy.count;m++){
        const off=(m-(sy.count-1)/2)*gap,cx=s.x+sy.nx*off,cy=s.y+sy.ny*off;
        let on=false;
        for(const sg of ls){
          if(Math.abs(sg.ux*sy.dy-sg.uy*sy.dx)>0.2)continue;
          if(Math.abs((sg.ax-cx)*sy.nx+(sg.ay-cy)*sy.ny)>3)continue;
          const t0=(sg.ax-s.x)*sy.dx+(sg.ay-s.y)*sy.dy,t1=t0+(sg.ux*sy.dx+sg.uy*sy.dy)*sg.len,l=Math.min(t0,t1),h=Math.max(t0,t1);
          if(h>=-(sy.half+10)&&l<=sy.half+10){on=true;lo=Math.min(lo,l);hi=Math.max(hi,h);}
        }
        occ.push(on);
      }
      if(!occ.some(Boolean))continue;
      // 目安線の長さは、すでに通っている路線の範囲に合わせる（長すぎるときは駅の前後で切る）
      const t0=Math.max(-reach,Math.min(lo,-sy.half)),t1=Math.min(reach,Math.max(hi,sy.half));
      occ.forEach((o,m)=>{
        if(o)return;
        const off=(m-(sy.count-1)/2)*gap,cx=s.x+sy.nx*off,cy=s.y+sy.ny*off;
        out.push({s,m,x1:cx+sy.dx*t0,y1:cy+sy.dy*t0,x2:cx+sy.dx*t1,y2:cy+sy.dy*t1});
      });
    }
  }
  return out;
}
// 駅の各レーンを、どの路線（とどの区間）が通っているか（空きレーンは line=null）
function stationLaneInfo(s){
  const S=state.s,gap=S.laneGap,ls=segs();
  return laneSystems(s,S).map(sy=>{
    const lanes=[];
    for(let m=0;m<sy.count;m++){
      const off=(m-(sy.count-1)/2)*gap,cx=s.x+sy.nx*off,cy=s.y+sy.ny*off;
      let line=null,segIdx=-1;
      for(const sg of ls){
        if(Math.abs(sg.ux*sy.dy-sg.uy*sy.dx)>0.2)continue;
        if(Math.abs((sg.ax-cx)*sy.nx+(sg.ay-cy)*sy.ny)>3)continue;
        const t0=(sg.ax-s.x)*sy.dx+(sg.ay-s.y)*sy.dy,t1=t0+(sg.ux*sy.dx+sg.uy*sy.dy)*sg.len,l=Math.min(t0,t1),h=Math.max(t0,t1);
        if(h>=-(sy.half+10)&&l<=sy.half+10){line=sg.L;segIdx=sg.i;break;}
      }
      lanes.push({m,cx,cy,line,segIdx});
    }
    return {sy,lanes};
  });
}
// 駅を中心に、通っている線路の位置を図にする。線路そのものをタップして、その路線（空きなら新しい路線）を選ぶ
function laneDiagram(s){
  const S=state.s,info=stationLaneInfo(s);
  if(!info.some(x=>x.lanes.length>=2))return '';
  const hub=s.kind==='hub';
  let cols=null,rows=null,colSi=0,rowSi=0;
  info.forEach((x,si)=>{
    const colLike=hub?(si===0):(Math.abs(x.sy.nx)>=Math.abs(x.sy.ny));   // レーンが横に並ぶ＝縦線の列
    if(colLike){cols=x;colSi=si;}else{rows=x;rowSi=si;}
  });
  const n=cols?cols.lanes.length:1,m=rows?rows.lanes.length:1;
  const spx=clamp(Math.floor(168/Math.max(n,1)),12,30),spy=clamp(Math.floor(110/Math.max(m,1)),12,30);
  const bw=cols?(n-1)*spx:0,bh=rows?(m-1)*spy:0;
  const W=Math.max(150,bw+76),H=Math.max(104,bh+76),cx0=W/2,cy0=H/2;
  const extX=bw/2+34,extY=bh/2+34;
  const sgx=cols?(Math.sign(cols.sy.nx)||1):1,sgy=rows?(Math.sign(rows.sy.ny)||1):1;   // キャンバスと同じ向きに並べる
  const pill=hub?{w:bw+26,h:bh+26,r:12}:(cols?{w:bw+26,h:32,r:16}:{w:32,h:bh+26,r:16});
  const selId=sel.size===1?[...sel][0]:'';
  let g='<rect x="'+(cx0-pill.w/2)+'" y="'+(cy0-pill.h/2)+'" width="'+pill.w+'" height="'+pill.h+'" rx="'+pill.r+'" style="fill:var(--field);stroke:var(--ink)" stroke-width="2"/>';
  const lane=(si,k,ln,x1,y1,x2,y2,hx,hy,hw,hh)=>{
    const occ=!!ln.line,col=occ?(ln.line.color||S.lineColor):'#9aa3a8',pressed=occ&&selId==='line:'+ln.line.id;
    const name=occ?lineLabel(ln.line):'空きレーン（タップで路線を追加）';
    return '<g data-lane="'+si+':'+k+'" role="button" tabindex="0" aria-label="'+esc(name)+'" aria-pressed="'+pressed+'" style="cursor:pointer"><title>'+esc(name)+'</title>'
      +(pressed?'<rect x="'+(hx-1)+'" y="'+(hy-1)+'" width="'+(hw+2)+'" height="'+(hh+2)+'" rx="6" fill="none" style="stroke:var(--guide)" stroke-width="2" stroke-dasharray="4 3"/>':'')
      +'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+esc(col)+'" stroke-width="'+(occ?6:2.5)+'" stroke-linecap="round"'+(occ?'':' stroke-dasharray="4 4"')+'/>'
      +'<rect x="'+hx+'" y="'+hy+'" width="'+hw+'" height="'+hh+'" fill="transparent" style="pointer-events:all"/></g>';
  };
  if(cols)cols.lanes.forEach((ln,k)=>{const x=cx0+sgx*(k-(n-1)/2)*spx,hw=Math.max(spx,24);g+=lane(colSi,k,ln,x,cy0-extY,x,cy0+extY,x-hw/2,cy0-extY-4,hw,extY*2+8);});
  if(rows)rows.lanes.forEach((ln,k)=>{const y=cy0+sgy*(k-(m-1)/2)*spy,hh=Math.max(spy,24);g+=lane(rowSi,k,ln,cx0-extX,y,cx0+extX,y,cx0-extX-4,y-hh/2,extX*2+8,hh);});
  return '<div class="row stack"><label>線路の位置</label><div class="lanefig"><svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" role="group" aria-label="駅を通る線路の位置">'+g+'</svg></div></div>'
    +'<p class="note" style="margin-top:-4px">図の線路をタップすると、その路線を選べます。破線は空きレーンで、タップすると路線を追加します。</p>';
}
function laneTap(spec){
  const o=singleSel();if(!o||o.k!=='st')return;
  const [si,m]=String(spec).split(':').map(Number);
  const inf=stationLaneInfo(o.obj)[si],ln=inf&&inf.lanes[m];
  if(!ln)return;
  if(ln.line){
    sel=new Set(['line:'+ln.line.id]);selVi=-1;selWhole=false;selSeg={id:ln.line.id,i:ln.segIdx>=0?ln.segIdx:0};
    onSelChange();requestRender();revealSel();toast('「'+lineLabel(ln.line)+'」を選びました');
  }else{
    const sy=inf.sy,gap=state.s.laneGap,reach=gap*3+sy.half;
    addLaneLine({s:o.obj,m,x1:ln.cx-sy.dx*reach,y1:ln.cy-sy.dy*reach,x2:ln.cx+sy.dx*reach,y2:ln.cy+sy.dy*reach});
  }
}
onPanels('click',e=>{const t=e.target.closest&&e.target.closest('[data-lane]');if(t)laneTap(t.getAttribute('data-lane'));});
onPanels('keydown',e=>{const t=e.target.closest&&e.target.closest('[data-lane]');if(t&&(e.key==='Enter'||e.key===' ')){e.preventDefault();laneTap(t.getAttribute('data-lane'));}});
function guideAt(p,tolPx){
  const tol=(tolPx||7)/view.k;let best=null,bd=tol;
  for(const g of laneGuides()){
    const d=distSeg(p.x,p.y,g.x1,g.y1,g.x2,g.y2);
    if(d<bd){bd=d;best=g;}
  }
  return best;
}
function addLaneLine(g){
  const L=Object.assign({id:nid(),z:nextZ(),pts:[[half(g.x1),half(g.y1)],[half(g.x2),half(g.y2)]],color:null,r:0,name:'',dash:null,cross:null,numShape:''},newLineStyle());
  state.lines.push(L);sel=new Set(['line:'+L.id]);selVi=-1;selSeg=null;
  commit();onSelChange();requestRender();toast('空きレーンに路線を追加しました');
}
function snapLinePoint(p,prev,free){
  const S=state.s,k=view.k;
  if(snapOn&&!free){
    const tol=12/k;
    // 1) 既存の折れ点・駅のレーン位置（駅の中心を含む）に吸着
    let best=null,bd=tol;
    for(const L of state.lines)for(const v of L.pts){
      const d=Math.hypot(v[0]-p.x,v[1]-p.y);
      if(d<bd&&(!prev||okDir(prev,v))){bd=d;best=v;}
    }
    const gap=S.laneGap;
    for(const s of state.stations){
      if(s.kind==='hub'){
        const l=hubLanes(s),mx0=Math.round((p.x-s.x)/gap+(l.x-1)/2),my0=Math.round((p.y-s.y)/gap+(l.y-1)/2);
        for(let mx=mx0-1;mx<=mx0+1;mx++)for(let my=my0-1;my<=my0+1;my++){
          if(mx<-4||mx>l.x+3||my<-4||my>l.y+3)continue;
          const px=s.x+(mx-(l.x-1)/2)*gap,py=s.y+(my-(l.y-1)/2)*gap;
          const d=Math.hypot(px-p.x,py-p.y)+((mx>=0&&mx<l.x&&my>=0&&my<l.y)?0:tol*0.3);
          if(d<bd&&(!prev||okDir(prev,[px,py]))){bd=d;best=[px,py];}
        }
        continue;
      }
      const ax=axisOf(s),lanes=clamp(Math.round(s.lanes||1),1,MAXL);
      const q=(p.x-s.x)*ax.nx+(p.y-s.y)*ax.ny;
      const m0=Math.round(q/gap+(lanes-1)/2);
      for(let m=m0-1;m<=m0+1;m++){
        if(m<-4||m>lanes+3)continue;
        const off=(m-(lanes-1)/2)*gap,px=s.x+ax.nx*off,py=s.y+ax.ny*off;
        const d=Math.hypot(px-p.x,py-p.y)+((m>=0&&m<lanes)?0:tol*0.3);
        if(d<bd&&(!prev||okDir(prev,[px,py]))){bd=d;best=[px,py];}
      }
    }
    if(best)return [best[0],best[1]];
    // 2) 既存の線・駅のレーン線の上にのせる（途中からの分岐など）
    const guides=snapGuides(p);
    if(!prev){
      let g0=null,gd=tol;
      for(const g of guides){
        const t=clamp((p.x-g.ax)*g.ux+(p.y-g.ay)*g.uy,0,g.len);
        const d=Math.hypot(p.x-(g.ax+g.ux*t),p.y-(g.ay+g.uy*t))+g.pri*tol*0.25;
        if(d<gd){gd=d;g0={g,t};}
      }
      if(g0){
        const g=g0.g,px=g.ax+g.ux*g0.t,py=g.ay+g.uy*g0.t;
        if(Math.abs(g.uy)<1e-3)return [G(p.x),half(g.ay)];
        if(Math.abs(g.ux)<1e-3)return [half(g.ax),G(p.y)];
        return [half(px),half(py)];
      }
    }else{
      const dx0=p.x-prev[0],dy0=p.y-prev[1];
      const a=Math.round(Math.atan2(dy0,dx0)/(Math.PI/4))*Math.PI/4;
      const ux=Math.round(Math.cos(a)),uy=Math.round(Math.sin(a));
      let q0;
      if(uy===0)q0=[G(p.x),prev[1]];
      else if(ux===0)q0=[prev[0],G(p.y)];
      else{const m=Math.max(0,(dx0*ux+dy0*uy)/2),mm=Math.round(m/gridV())*gridV();q0=[prev[0]+ux*mm,prev[1]+uy*mm];}
      let bx=null,bdist=tol;
      for(const g of guides){
        const den=ux*g.uy-uy*g.ux;
        if(Math.abs(den)<1e-6)continue;
        const rx=g.ax-prev[0],ry=g.ay-prev[1];
        const t=(rx*g.uy-ry*g.ux)/den,e=(rx*uy-ry*ux)/den;
        if(t<0.01||e<-1||e>g.len+1)continue;
        const X=[prev[0]+ux*t,prev[1]+uy*t],d=Math.hypot(X[0]-q0[0],X[1]-q0[1])+g.pri*tol*0.25;
        if(d<bdist){bdist=d;bx=X;}
      }
      if(bx)return [half(bx[0]),half(bx[1])];
    }
  }
  if(!prev||free||!snapOn)return [G(p.x),G(p.y)];
  const dx=p.x-prev[0],dy=p.y-prev[1];
  const a=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4;
  const ux=Math.round(Math.cos(a)),uy=Math.round(Math.sin(a));
  if(uy===0)return [G(p.x),prev[1]];
  if(ux===0)return [prev[0],G(p.y)];
  const m=Math.max(0,(dx*ux+dy*uy)/2),mm=snapOn?Math.round(m/gridV())*gridV():Math.round(m);
  return [prev[0]+ux*mm,prev[1]+uy*mm];
}
// 法線は常に角度[0,180)の向きに正規化する（引いた向きに左右されない）
function normNormal(ux,uy){if(uy<0||(uy===0&&ux<0)){ux=-ux;uy=-uy;}return [-uy,ux];}
// 駅・ハブ駅の各レーン中心点（レーンは線と直交する方向に並ぶ）
// 駅（ハブ駅）まわりの「レーンが並ぶ向き」。ハブ駅は縦横2方向、通常駅は線と直交する1方向
function laneSystems(s,S){
  if(s.kind==='hub'){
    const l=hubLanes(s),g=geom(s,S);
    return [{count:l.x,nx:1,ny:0,dx:0,dy:1,half:g.h/2},{count:l.y,nx:0,ny:1,dx:1,dy:0,half:g.w/2}];
  }
  const ax=axisOf(s);
  return [{count:clamp(Math.round(s.lanes||1),1,MAXL),nx:ax.nx,ny:ax.ny,dx:ax.dx,dy:ax.dy,half:geom(s,S).w/2}];
}
// 駅・ハブ駅の各レーン中心点（ハブ駅は縦横の格子点）
function stationLanePoints(s,S){
  if(s.kind==='hub'){
    const l=hubLanes(s),out=[];
    for(let iy=0;iy<l.y;iy++)for(let ix=0;ix<l.x;ix++)out.push({x:s.x+(ix-(l.x-1)/2)*S.laneGap,y:s.y+(iy-(l.y-1)/2)*S.laneGap});
    return out;
  }
  const lanes=clamp(Math.round(s.lanes||1),1,MAXL);
  if(lanes<=1)return [{x:s.x,y:s.y}];
  const span=(lanes-1)*S.laneGap,out=[],ax=axisOf(s);
  for(let i=0;i<lanes;i++){const t=-span/2+i*S.laneGap;out.push({x:s.x+ax.nx*t,y:s.y+ax.ny*t});}
  return out;
}
// 揃え（左/中央/右）で「路線にスナップするレーン」の番号
function anchorIndex(align,lanes){return align==='start'?0:align==='end'?lanes-1:Math.floor((lanes-1)/2);}
// 駅の中心から、スナップするレーンまでの距離（法線方向）
function anchorOffset(s,S){
  const lanes=clamp(Math.round(s.lanes||1),1,MAXL);
  return (anchorIndex(s.align,lanes)-(lanes-1)/2)*S.laneGap;
}
// ハブ駅: 中心から、スナップするレーン（横・縦それぞれの揃えで選んだ列と行）までの距離
function hubAnchorOff(s,S){
  const l=hubLanes(s);
  return [(anchorIndex(s.alignX,l.x)-(l.x-1)/2)*S.laneGap,(anchorIndex(s.alignY,l.y)-(l.y-1)/2)*S.laneGap];
}
function snapHubIntersection(p){
  const S=state.s,R=Math.max(14,18/view.k),ss=segs(),ix=[];
  for(let i=0;i<ss.length&&ix.length<80;i++)for(let j=i+1;j<ss.length&&ix.length<80;j++){
    const a=ss[i],b=ss[j],den=a.ux*b.uy-a.uy*b.ux;
    if(Math.abs(den)<0.02)continue;
    const dx=b.ax-a.ax,dy=b.ay-a.ay;
    const ta=(dx*b.uy-dy*b.ux)/den,tb=(dx*a.uy-dy*a.ux)/den;
    if(ta<-1||ta>a.len+1||tb<-1||tb>b.len+1)continue;
    ix.push([a.ax+a.ux*ta,a.ay+a.uy*ta]);
  }
  const cands=ix.slice();
  for(let i=0;i<ix.length;i++)for(let j=i+1;j<ix.length;j++){
    if(Math.hypot(ix[i][0]-ix[j][0],ix[i][1]-ix[j][1])<=S.laneGap*3)cands.push([(ix[i][0]+ix[j][0])/2,(ix[i][1]+ix[j][1])/2]);
  }
  let best=null;
  for(const c of cands){const d=Math.hypot(c[0]-p.x,c[1]-p.y);if(d<=R&&(!best||d<best.d))best={d,x:c[0],y:c[1]};}
  return best;
}
// 駅の向き(ang)から見たレーンが並ぶ方向（法線）
function normalOf(st){
  const th=((st.ang||0)%180)*Math.PI/180;
  return [Math.round(-Math.sin(th)*1e6)/1e6,Math.round(Math.cos(th)*1e6)/1e6];
}
// レーン数だけ増減する。§10.1 駅の基準座標（x,y）は変えない
function changeLanes(st,n){
  st.lanes=clamp(Math.round(n),1,MAXL);
}
/* ---- 路線に沿った等間隔スナップ: 路線の端、またはすでに置いてある駅を基準に、駅の間隔ごとに吸着 ---- */
function polyInfo(L){
  const cum=[0];
  for(let i=0;i<L.pts.length-1;i++)cum.push(cum[i]+Math.hypot(L.pts[i+1][0]-L.pts[i][0],L.pts[i+1][1]-L.pts[i][1]));
  return {cum,total:cum[cum.length-1]};
}
function polyProject(L,info,x,y){
  let best=null;
  for(let i=0;i<L.pts.length-1;i++){
    const a=L.pts[i],b=L.pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],len=info.cum[i+1]-info.cum[i];
    if(len<0.01)continue;
    const u=clamp(((x-a[0])*dx+(y-a[1])*dy)/(len*len),0,1),d=Math.hypot(x-(a[0]+dx*u),y-(a[1]+dy*u));
    if(!best||d<best.d)best={d,t:info.cum[i]+len*u};
  }
  return best;
}
function polyAt(L,info,t){
  t=clamp(t,0,info.total);
  for(let i=0;i<L.pts.length-1;i++){
    const len=info.cum[i+1]-info.cum[i];
    if(len<0.01)continue;
    if(t<=info.cum[i+1]+1e-9||i===L.pts.length-2){
      const a=L.pts[i],b=L.pts[i+1],u=clamp((t-info.cum[i])/len,0,1);
      return {x:a[0]+(b[0]-a[0])*u,y:a[1]+(b[1]-a[1])*u,ux:(b[0]-a[0])/len,uy:(b[1]-a[1])/len};
    }
  }
  return null;
}
// 駅（回転した長方形）が、進む向き(ux,uy)にとる半分の長さ
function supportAlong(s,S,ux,uy){
  const g=geom(s,S),r=(g.rot||0)*Math.PI/180,c=Math.cos(r),sn=Math.sin(r);
  return Math.abs(ux*c+uy*sn)*g.w/2+Math.abs(-ux*sn+uy*c)*g.h/2;
}
const angOfDir=(ux,uy)=>((Math.round(Math.atan2(uy,ux)*180/Math.PI)%180)+180)%180;
// 路線L上の長さtc付近で、駅の中心を置ける等間隔の位置（長さ）を返す。なければ null
function latticeT(st,L,info,tc,S){
  const d0=polyAt(L,info,tc);
  if(!d0)return null;
  const tmp=st.kind==='hub'?st:Object.assign({},st,{ang:angOfDir(d0.ux,d0.uy)});
  const half=supportAlong(tmp,S,d0.ux,d0.uy),gap=lineGap(L,S),pitch=2*half+gap;
  const others=[];
  for(const o of state.stations){
    if(o.id===st.id||!stationLines(o,state).includes(L))continue;
    const pr=polyProject(L,info,o.x,o.y),d=polyAt(L,info,pr.t);
    others.push({t:pr.t,half:supportAlong(o,S,d.ux,d.uy)});
  }
  const refs=[{t:0,half:0,end:1},{t:info.total,half:0,end:2}].concat(others.map(o=>({t:o.t,half:o.half,end:0})));
  // 近く（駅の間隔の4つ分以内）に置いてある駅があればそれを、なければ近い方の端を基準にする
  let ref=null,rd=Infinity;
  for(const r of refs){if(r.end)continue;const dd=Math.abs(r.t-tc);if(dd<rd){rd=dd;ref=r;}}
  if(!ref||rd>pitch*4){rd=Infinity;ref=null;for(const r of refs){if(!r.end)continue;const dd=Math.abs(r.t-tc);if(dd<rd){rd=dd;ref=r;}}}
  const cands=[],K=Math.ceil(info.total/pitch)+2;
  for(let k=0;k<=K;k++){
    if(ref.end===1)cands.push(k*pitch);
    else if(ref.end===2)cands.push(info.total-k*pitch);
    else{const off=ref.half+gap+half;cands.push(ref.t+off+k*pitch,ref.t-off-k*pitch);}
  }
  cands.sort((a,b)=>Math.abs(a-tc)-Math.abs(b-tc));
  // いちばん近い「あいている」位置。隣の駅との間隔が足りない所は飛ばし、2つ分より遠ければ吸着しない
  for(const c of cands){
    if(c<-0.5||c>info.total+0.5)continue;
    if(Math.abs(c-tc)>pitch*2)break;
    if(others.every(o=>Math.abs(c-o.t)>=o.half+gap+half-0.5))return clamp(c,0,info.total);
  }
  return null;
}
// 別の路線にある近くの駅に合わせる吸着（等間隔より優先。働いているあいだは等間隔・隣の駅からの固定間隔を一時的に外す）
//  ・並行する線（同じ向き）の駅: 線に沿う方向の中心をそろえる（横並び・縦並び）
//  ・交差する線・並行する線の駅: 駅の端と端をそろえる（同じ側の端どうし／反対側の端が接する）
// 相手は線と直交する方向に PAR_RANGE 以内の駅だけ。動かすのは置いている駅だけで、線の上からは外さない
const PAR_RANGE=200;
function parallelT(st,L,info,tc,S,cOff){
  const c0=polyAt(L,info,tc);
  if(!c0)return null;
  const ux=c0.ux,uy=c0.uy,nx=-uy,ny=ux,ang=angOfDir(ux,uy),R=Math.max(14,18/view.k);
  const tmp=st.kind==='hub'?st:Object.assign({},st,{ang}),half=supportAlong(tmp,S,ux,uy);
  const mates=[];
  for(const o of state.stations){
    if(o.id===st.id||!stationLines(o,state).includes(L))continue;
    const pr=polyProject(L,info,o.x,o.y),d=polyAt(L,info,pr.t);
    mates.push({t:pr.t,half:supportAlong(o,S,d.ux,d.uy)});
  }
  let best=null;
  for(const o of state.stations){
    if(o.id===st.id||stationLines(o,state).includes(L))continue;
    const rx=o.x-c0.x,ry=o.y-c0.y,perp=rx*nx+ry*ny,along=rx*ux+ry*uy;
    if(Math.abs(perp)<1||Math.abs(perp)>PAR_RANGE)continue;
    const ho=supportAlong(o,S,ux,uy),offs=[ho-half,half-ho,ho+half,-(ho+half)];
    if(sameTrack(o,ang))offs.push(0);
    for(const off of offs){
      const da=along+off;   // 置く駅の中心を動かす量（線に沿う方向）
      if(Math.abs(da)>R)continue;
      const t=tc+da;
      if(t<-0.5||t>info.total+0.5)continue;
      const d=polyAt(L,info,t);
      if(!d||Math.abs(d.ux-ux)>1e-3||Math.abs(d.uy-uy)>1e-3)continue;   // 線が曲がった先には合わせない
      if(!mates.every(m=>Math.abs(t-m.t)>=m.half+half-0.5))continue;   // 同じ線の駅と重なる位置は飛ばす（等間隔はここでは見ない）
      if(overlapsAt(tmp,d.x+cOff[0],d.y+cOff[1],S))continue;   // 他の線の駅（そろえる相手も含む）と重なる位置も飛ばす
      if(!best||Math.abs(da)<best.d)best={t:clamp(t,0,info.total),d:Math.abs(da)};
    }
  }
  return best?best.t:null;
}
// 駅を (x,y) に置いたとき、ほかの駅と重なるか（辺が接するだけなら重なりにしない）
function overlapsAt(st,x,y,S){
  const a=stBB(Object.assign({},st,{x,y}),S);
  return state.stations.some(o=>{
    if(o.id===st.id)return false;
    const b=stBB(o,S);
    return Math.min(a[2],b[2])-Math.max(a[0],b[0])>0.5&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>0.5;
  });
}
// 駅の間隔(40px)を保つ相手は、同じ向きの路線上の駅（とハブ駅）だけ。交差する別の路線の駅は対象外にする
function sameTrack(o,ang){return o.kind==='hub'||((((o.ang||0)%180)+180)%180)===ang;}
function changeHubLanes(st,key,n){
  const S=state.s,[ox,oy]=hubAnchorOff(st,S),ax=st.x+ox,ay=st.y+oy;
  st[key]=clamp(Math.round(n),1,MAXL);
  const [px,py]=hubAnchorOff(st,S);
  st.x=ax-px;st.y=ay-py;
}
// p は「スナップするレーン（揃えで選んだレーン）」を置きたい位置。そのレーンが路線・線の端にスナップし、
// 他のレーンはそこから法線方向に並ぶ。複数レーンのとき、左・右・中央のどれを路線にスナップさせるかが揃えの目的。
// ハブ駅: 縦横それぞれの揃えで選んだ列・行を、交点／線／線の端にスナップさせる
function snapHub(st,p){
  const S=state.s,[ox,oy]=hubAnchorOff(st,S),g=geom(st,S),hx=g.w/2,hy=g.h/2;
  if(!snapOn){st.x=Math.round((p.x-ox)*2)/2;st.y=Math.round((p.y-oy)*2)/2;return;}
  const hit=snapHubIntersection(p);
  if(hit){st.x=hit.x-ox;st.y=hit.y-oy;return;}
  const R=Math.max(14,18/view.k);
  let end=null,ed=R;
  for(const L of state.lines)for(const i of [0,L.pts.length-1]){
    const e=L.pts[i],d=Math.hypot(e[0]-p.x,e[1]-p.y);
    if(d<ed){ed=d;end=e;}
  }
  if(end){st.x=end[0]-ox;st.y=end[1]-oy;return;}
  const near=nearestOnLines(p.x,p.y,R);
  if(!near){st.x=G(p.x-ox-hx)+hx;st.y=G(p.y-oy-hy)+hy;return;}
  const sg=near.seg,tol=Math.max(50,20/view.k),gapL=lineGap(sg.L,S);
  st.ang=((Math.round(Math.atan2(sg.uy,sg.ux)*180/Math.PI)%180)+180)%180;
  {
    // 路線全体で、端または置いてある駅を基準に、駅の間隔ごとの位置へ吸着
    const L=sg.L,info=polyInfo(L),pr=polyProject(L,info,p.x,p.y);
    if(pr){
      const d0=polyAt(L,info,pr.t),offAlong=ox*d0.ux+oy*d0.uy;
      let t=parallelT(st,L,info,pr.t-offAlong,S,[-(ox-offAlong*d0.ux),-(oy-offAlong*d0.uy)]);
      if(t===null)t=latticeT(st,L,info,pr.t-offAlong,S);
      if(t!==null){
        const d=polyAt(L,info,clamp(t+offAlong,0,info.total));
        st.x=d.x-ox;st.y=d.y-oy;st.ang=angOfDir(d.ux,d.uy);return;
      }
    }
  }
  let cx=p.x-ox,cy=p.y-oy;
  if(Math.abs(sg.uy)<1e-3){
    cy=near.y-oy;cx=G(cx-hx)+hx;
    let best=null;
    for(const o of state.stations){
      if(o.id===st.id||!sameTrack(o,0))continue;
      const ob=stBB(o,S);
      if(Math.min(cy+hy,ob[3])-Math.max(cy-hy,ob[1])<=2)continue;
      for(const v of [ob[2]+gapL+hx,ob[0]-gapL-hx]){const d=Math.abs(v-cx);if(d<=tol&&(!best||d<best[1]))best=[v,d];}
    }
    if(best)cx=best[0];
  }else if(Math.abs(sg.ux)<1e-3){
    cx=near.x-ox;cy=G(cy-hy)+hy;
    let best=null;
    for(const o of state.stations){
      if(o.id===st.id||!sameTrack(o,90))continue;
      const ob=stBB(o,S);
      if(Math.min(cx+hx,ob[2])-Math.max(cx-hx,ob[0])<=2)continue;
      for(const v of [ob[3]+gapL+hy,ob[1]-gapL-hy]){const d=Math.abs(v-cy);if(d<=tol&&(!best||d<best[1]))best=[v,d];}
    }
    if(best)cy=best[0];
  }else{cx=near.x-ox;cy=near.y-oy;}
  st.x=cx;st.y=cy;
}
function snapStation(st,p){
  if(st.kind==='hub')return snapHub(st,p);
  const S=state.s,off0=anchorOffset(st,S);
  const [fnx,fny]=normalOf(st);
  if(!snapOn){st.x=Math.round((p.x-fnx*off0)*2)/2;st.y=Math.round((p.y-fny*off0)*2)/2;return;}
  const R=Math.max(14,18/view.k);
  // 線の端（始点・終点）に吸着
  let end=null,ed=R;
  for(const L of state.lines){
    for(const [i,j] of [[0,1],[L.pts.length-1,L.pts.length-2]]){
      const e=L.pts[i],f=L.pts[j],d=Math.hypot(e[0]-p.x,e[1]-p.y);
      if(d<ed){ed=d;end={x:e[0],y:e[1],dx:e[0]-f[0],dy:e[1]-f[1]};}
    }
  }
  let ax,ay,ang,line=null,onArc=false;
  if(end){
    ax=end.x;ay=end.y;ang=Math.round(Math.atan2(end.dy,end.dx)*180/Math.PI);
  }else{
    const near=nearestOnLines(p.x,p.y,R);
    if(!near){
      const c0={x:p.x-fnx*off0,y:p.y-fny*off0},gm=geom(st,S),bb=rotBB(0,0,gm.w,gm.h,gm.rot),hx=bb[2],hy=bb[3];
      st.x=G(c0.x-hx)+hx;st.y=G(c0.y-hy)+hy;return;
    }
    ax=near.x;ay=near.y;line=near.seg;ang=Math.round(Math.atan2(near.seg.uy,near.seg.ux)*180/Math.PI);
    const af=near.seg.L.rad?arcFoot(near.seg.L,p.x,p.y,Math.max(R,near.d+1)):null;   // カーブの上なら円弧に乗せ、向きは接線に合わせる
    if(af&&af.d<=near.d+0.5){ax=af.x;ay=af.y;ang=Math.round(Math.atan2(af.uy,af.ux)*180/Math.PI);onArc=true;}
  }
  ang=((ang%180)+180)%180;
  st.ang=ang;
  let [nx,ny]=normalOf(st);
  let cx=ax-nx*off0,cy=ay-ny*off0,latticed=false;
  if(!end&&line&&!onArc){
    // 路線全体で、端または置いてある駅を基準に、駅の間隔ごとの位置へ吸着
    const L=line.L,info=polyInfo(L),pr=polyProject(L,info,p.x,p.y);
    let t=null;
    if(pr){const d1=polyAt(L,info,pr.t),[mx,my]=normalOf({ang:angOfDir(d1.ux,d1.uy)});t=parallelT(st,L,info,pr.t,S,[-mx*off0,-my*off0]);}
    if(t===null&&pr)t=latticeT(st,L,info,pr.t,S);
    if(t!==null){
      const d=polyAt(L,info,t);
      ax=d.x;ay=d.y;ang=angOfDir(d.ux,d.uy);st.ang=ang;
      [nx,ny]=normalOf(st);cx=ax-nx*off0;cy=ay-ny*off0;latticed=true;
    }
  }
  if(!latticed&&!end&&!onArc&&ang%90===0){
    const gm=geom(st,S),h=gm.w/2;
    if(ang===0)cx=G(cx-h)+h;else cy=G(cy-h)+h;
    const tol=Math.max(50,20/view.k),ch=gm.h/2,gapL=line?lineGap(line.L,S):S.stGap; // 駅間隔は隣の駅から固定ギャップに吸着
    let best=null;
    for(const o of state.stations){
      if(o.id===st.id||!sameTrack(o,ang))continue;
      const ob=stBB(o,S);
      let cand;
      if(ang===0){
        if(Math.min(cy+ch,ob[3])-Math.max(cy-ch,ob[1])<=2)continue;
        cand=[ob[2]+gapL+h,ob[0]-gapL-h].map(v=>[v,Math.abs(v-cx)]);
      }else{
        if(Math.min(cx+ch,ob[2])-Math.max(cx-ch,ob[0])<=2)continue;
        cand=[ob[3]+gapL+h,ob[1]-gapL-h].map(v=>[v,Math.abs(v-cy)]);
      }
      for(const c of cand)if(c[1]<=tol&&(!best||c[1]<best[1]))best=c;
    }
    if(best){if(ang===0)cx=best[0];else cy=best[0];}
  }
  st.x=cx;st.y=cy;
}
function defaultsForAng(st){
  if(st.kind==='hub'){st.vert=false;st.pos='right';return;}
  if(st.ang===0){st.pos='bottom';st.vert=true;}
  else{st.pos='right';st.vert=false;}
}

