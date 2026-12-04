'use strict';

/* ================= utils ================= */
// 右側パネル・詳細の窓・簡易編集の窓の3か所に同じイベントを付ける（あとのファイルからも使うので、ここで定義）
function onPanels(type,fn,opt){document.getElementById('insp').addEventListener(type,fn,opt);document.getElementById('detailPanel').addEventListener(type,fn,opt);document.getElementById('qedit').addEventListener(type,fn,opt);}
const $=(s,r)=>(r||document).querySelector(s);
const $$=(s,r)=>Array.from((r||document).querySelectorAll(s));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const numOr=(v,d)=>{v=parseFloat(v);return Number.isFinite(v)?v:d;};
const rad=d=>d*Math.PI/180;
const r2=v=>Math.round(v*100)/100;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ================= format (measured from the supplied spec image) ================= */
const FAMILY='"Sen","Sawarabi Gothic","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo","Noto Sans CJK JP",sans-serif';
const FONT_CSS_URL='https://fonts.googleapis.com/css2?family=Sawarabi+Gothic&family=Sen:wght@400..800&display=swap';
// SVGの中でGoogleフォント（Sen・Sawarabi Gothic）を読み込む。ブラウザなどでSVGを開いたときに、同じ字形で表示される（読み込めない環境では、下の代わりのフォントになる）
const SVG_FONT_STYLE='<defs><style><![CDATA[@import url(\''+FONT_CSS_URL+'\');]]></style></defs>';   // URLの & は、CDATAに入れてXMLとして正しくする
const FAMILY_SVG="Sen,'Sawarabi Gothic','Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic',Meiryo,sans-serif";
const BASE_STD={lineWidth:10,laneGap:40,stW:25,stH:40,stStroke:3,stGap:40,labelSize:28.5,labelBox:160,labelH:40,labelGap:20,hubW:120,hubH:40,hubSize:24,hubPad:14};
// 路面電車など超近距離向け: 文字・駅・線を小さく、間隔を狭くした別フォーマット
const BASE_TRAM={lineWidth:6,laneGap:22,stW:14,stH:22,stStroke:2,stGap:20,labelSize:16,labelBox:100,labelH:24,labelGap:12,hubW:70,hubH:24,hubSize:14,hubPad:8};
// アプリの版（アプリを更新したときに変える）と、JSONの形式の版（互換性のない構造変更をしたときだけ変える）は別々に管理する
const APP_VERSION='2026.10.14';
const DATA_VERSION=4; // v4（2026-11-25）: 駅は置いた路線に必ず所属する前提に変更。古い形式（v3以前）を開いたときは変換処理を行い、所属路線のない駅はどの路線に所属させるかを選ぶ。カーブ・画像・複線化・会社グループなどの項目もこの版から。v3: 距離モードを4種類にし、路線・駅が自分の大きさ(gap/width, mw/mh/fs)を持つ。盤の現在モード(s.mode)と個別設定(s.cur)を追加。v1・v2も読み込める（旧モードは読み替える）
// v2: 路線のモード・個別寸法・描画順(z)、駅の所属路線(lineIds)、履歴（任意）を追加
// ---- 路線ごとの距離モード（長距離・中距離・短距離）。路線単位で持ち、同じ図の中に混在できる ----
//   基準値(BASE)と、モードの倍率・個別設定は別々に持ち、表示中の寸法に倍率を重ねがけしない（計算のたびに基準から出す）
// ---- 距離モード（近距離・中距離・遠距離・超遠距離）。40pxグリッドを基準にした標準値 ----
//   モードを切り替えると、そのモードの標準値が「個別設定」に入り、これから置く駅・路線に使われる。すでにある駅や路線は変えない
const MODES={
  near:{name:'近距離',note:'LRT・路面電車',gap:20,mw:14,mh:22,lw:5,fs:16},
  mid:{name:'中距離',note:'MRT・地下鉄・モノレール',gap:40,mw:25,mh:40,lw:10,fs:28.5},
  far:{name:'遠距離',note:'一般鉄道',gap:80,mw:25,mh:40,lw:10,fs:28.5},
  xfar:{name:'超遠距離',note:'高速鉄道',gap:120,mw:25,mh:40,lw:10,fs:28.5}
};
const MODE_KEYS=['near','mid','far','xfar'];
const LEGACY_MODE={long:'far',mid:'mid',short:'near'};   // 旧データ（長・中・短）の読み替え
const modeStd=k=>MODES[k]||MODES.mid;
// いまの個別設定（駅間隔gap・駅マーカー幅mw×高さmh・路線幅lw・駅名文字fs）= モードの標準値 + 上書き。盤の倍率(scale)をかける前の値
const curVals=S=>Object.assign({},modeStd(S&&S.mode),(S&&S.cur)||{},{fs:modeStd(S&&S.mode).fs});   // 駅名の文字はモードの標準に従う
const posNum=v=>(typeof v==='number'&&Number.isFinite(v)&&v>0)?v:null;
// 旧データ（v2まで）の路線ごとの倍率。読み込み時の変換にだけ使う
function legacyFac(L){
  const LM={long:{gap:2,marker:1,label:1},mid:{gap:1,marker:1,label:1},short:{gap:0.5,marker:0.5,label:0.5}};
  const m=LM[L&&L.mode]||LM.mid,k=(L&&L.k)||{};
  return {gap:posNum(k.gap)||m.gap,marker:posNum(k.marker)||m.marker,label:posNum(k.label)||m.label};
}
let ssStamp=0;const ssCache=new WeakMap();
// 駅ごとの有効な寸法。駅が所属する路線（先頭）のモード・個別設定で、駅マーカーと駅名の大きさを決める
function SS(s,S){
  if(!s||S._ss)return S;
  const mw=s.mw,mh=s.mh,fs=s.fs;
  if(!(mw>0||mh>0||fs>0))return S;   // 大きさを持たない駅は、盤の基準のまま
  const k=S.scale||1,bw=S.stW/k,bh=S.stH/k,bl=S.labelSize/k;
  const W=mw>0?mw:bw,H=mh>0?mh:bh,F=fs>0?fs:bl;
  if(Math.abs(W-bw)<1e-9&&Math.abs(H-bh)<1e-9&&Math.abs(F-bl)<1e-9)return S;
  let c=ssCache.get(S);
  if(!c||c.stamp!==ssStamp){c={stamp:ssStamp,m:new Map()};ssCache.set(S,c);}
  const key=W+'|'+H+'|'+F;
  let o=c.m.get(key);
  if(!o){
    const mf=H/bh,lf=F/bl;
    o=Object.assign({},S);o._ss=true;
    o.stW=W*k;o.stH=H*k;o.stStroke=Math.max(1.2,S.stStroke*mf);
    o.hubSize=S.hubSize*mf;o.hubPad=S.hubPad*mf;
    o.labelSize=F*k;o.labelBox=S.labelBox*lf;o.labelH=S.labelH*lf;o.labelGap=S.labelGap*lf;
    c.m.set(key,o);
  }
  return o;
}
// 路線の駅間隔・路線幅（盤の倍率をかけた実寸）。路線が個別に持つ値が優先、なければそのモードの標準値
const lineGap=(L,S)=>((L&&L.gap>0)?L.gap:modeStd(L&&L.mode).gap)*((S&&S.scale)||1);
const lineW=(L,S)=>((L&&L.width!=null&&L.width>0)?L.width:modeStd(L&&L.mode).lw)*(((S||state.s)&&(S||state.s).scale)||1);
// これから新しく置く路線・駅の大きさ（いまの個別設定）
const newLineStyle=()=>{const S=state.s,c=curVals(S);return {mode:MODES[S.mode]?S.mode:'mid',k:null,gap:c.gap,width:c.lw,color:NEW_LINE_COLOR};};
const newStationStyle=()=>{const c=curVals(state.s);return {mw:c.mw,mh:c.mh,fs:c.fs};};
const nextZ=()=>state.lines.reduce((m,l)=>Math.max(m,l.z||0),0)+10;
const nextImgZ=()=>(state.images||[]).reduce((m,l)=>Math.max(m,l.z||0),0)+10;
// 橋・交差の種類。形は今は「アーチ橋」（上を⌒で跨ぐ）と「橋（下を切る）」。橋脚つきなどの新しい形は、ここに足す
const BRIDGE_TYPES={
  bridge:{label:'橋（下を切る）',kind:'gap'},
  arc:{label:'アーチ橋',kind:'hop'},
  pier:{label:'橋脚つき橋',kind:'gap',piers:true}   // 下を通る線路を切り、橋（上の線）の線路の下に「|」を2本置いて、その間に下の線路を通す
};
const BRIDGE_OPTS=[['none','なし']].concat(Object.keys(BRIDGE_TYPES).map(k=>[k,BRIDGE_TYPES[k].label]));
const NUMPOS_KEYS=['between','inside','left','right','top','bottom'];
const FORMATS={
  standard:{name:'標準（鉄道）',dims:BASE_STD,grid:5},
  tram:{name:'路面電車など（小さめ）',dims:BASE_TRAM,grid:2.5}
};
const baseDims=S=>(FORMATS[S.format]||FORMATS.standard).dims;
const FORMAT={
  format:'standard',
  mode:'mid', cur:null, legend:true,
  numPos:'between',
  scale:1,
  lineColor:'#828282', lineWidth:10, laneGap:40,
  stW:25, stH:40, stStroke:3, stGap:40, stInk:'#333333', stFill:'#ffffff',
  labelSize:28.5, labelBox:160, labelH:40, labelGap:20, labelColor:'#333333',
  hubW:120, hubH:40, hubSize:24, hubColor:'#333333', hubText:'#ffffff', hubPad:14,
  numShape:'circle',
  grid:5, bg:'#ffffff', transparent:false, margin:0,
  canvasFixed:false, canvasW:640, canvasH:360
};
function applyScale(S){
  ssStamp++;
  const k=Math.max(0.2,Math.min(5,S.scale||1));
  S.scale=k;
  const B=baseDims(S);
  for(const key in B)S[key]=r2(B[key]*k);
}
const LS_KEY='rosenzu-maker-v1', LS_PREF='rosenzu-maker-prefs-v1';
const POS=['right','left','top','bottom','none'];
const OPP={right:'left',left:'right',top:'bottom',bottom:'top'};
const MAXL=99; // レーン数の上限（手動入力時）
const SHOW_LINE_TAGS=false; // 乗換駅の路線名ラベル（廃止。暫定仕様のため残してある）
const LANE_Y=200; // vertical spacing between auto-generated route lanes
// 使う色は、この42色だけ（6色相×6段階＋無彩色6段階）。1行が1段階（左から 赤・橙・黄・緑・青・紫・無彩色）。段階1が最も淡く、段階6が原色。無彩色は段階1が最も濃く、段階6が白
const PRESET_COLORS=[
  '#EE8787','#F3B57E','#F3D77F','#6FCF97','#56CCF2','#BB6BD9','#333333',
  '#EB5757','#F2994A','#F2C94C','#27AE60','#2D9CDB','#9B51E0','#4F4F4F',
  '#E84040','#F58430','#E6B82F','#20B05A','#168BD0','#873DD0','#828282',
  '#E52B2B','#F87518','#EFD000','#16C044','#126BCF','#8422D8','#BDBDBD',
  '#F01818','#FC7900','#F7E800','#0BEA28','#0845E8','#820CE8','#F2F2F2',
  '#FF0000','#FF8000','#FFFF00','#00FF00','#0000FF','#8000FF','#FFFFFF'
];
const PRESET_HUES=['赤','橙','黄','緑','青','紫','無彩色'];
const NEW_LINE_COLOR='#828282';   // 新しい路線の最初の色（固定）
function nearestPreset(hex){
  const m=typeof hex==='string'&&/^#([0-9a-fA-F]{6})$/.exec(hex);
  if(!m)return NEW_LINE_COLOR;
  const v=parseInt(m[1],16),r=(v>>16)&255,g=(v>>8)&255,b=v&255;
  let best=PRESET_COLORS[0],bd=1e9;
  for(const c of PRESET_COLORS){const w=parseInt(c.slice(1),16),d=((w>>16)&255)-r,e=((w>>8)&255)-g,f=(w&255)-b,dd=d*d+e*e+f*f;if(dd<bd){bd=dd;best=c;}}
  return best;
}

/* ================= state ================= */
let state=null;
const hist={s:[],i:-1};
let lastKey=null,lastT=0,saveTimer=0;
let sel=new Set(), selVi=-1, selSeg=null, selWhole=false; // selSeg={id,i}: 選択中の路線の区間
let tool='select', drawing=null, drag=null, hoverPt=null, ghost=null;
let space=false, snapOn=true, lastClick=null;
let view={x:40,y:40,k:1};
let prefs={optH:0.4,expRange:'board',sideH:54,uiScale:'auto',scale:2,fmt:'png',lanes:1,align:'center',manualLanes:false,saveHistory:true,member:'none',hubX:1,hubY:1,showGrid:true,showGuides:true,theme:'auto',view:{left:true,right:true,toolbox:true,status:true}};
let css={};
let raf=0, textSig='';
const openG={};

function lsGet(k){try{return localStorage.getItem(k);}catch(_){return null;}}
let lsWarned=false;
function lsSet(k,v){try{localStorage.setItem(k,v);}catch(_){if(!lsWarned){lsWarned=true;try{toast('表示の設定をこのブラウザに保存できませんでした（保存先がいっぱいか、使えない設定です）');}catch(__){}}}}

function fresh(){return {v:DATA_VERSION,app:APP_VERSION,name:'',s:Object.assign({},FORMAT,{design:'',tb:null}),lines:[],stations:[],texts:[],table:[],cx:[],images:[],dts:[],links:[],seq:1};}
// 追加の項目（JSONに無ければ既定）。2026-11-25 にデータ形式を v4 に上げた（古い形式は開くときに変換する）
function extLine(lo,L){
  lo.company=L.company==null?'':String(L.company).slice(0,40);
  const n=lo.pts.length,inner=(arr,f)=>{if(!Array.isArray(arr))return null;const r=[];for(let i=0;i<n;i++)r.push(i>0&&i<n-1?f(arr[i]):0);return r.some(Boolean)?r:null;};
  lo.rad=inner(L.rad,v=>clamp(Math.round(numOr(v,0)/10)*10,0,200));   // §9.2 折れ曲がり角ごとのR（0〜200、10刻み。0は角のまま）
  lo.rnd=inner(L.rnd,v=>clamp(Math.round(numOr(v,0)),0,5));           // §12 ラウンド（0=無効、1〜5）
  lo.sw=Array.isArray(L.sw)?(()=>{const r=[];for(let i=0;i<n-1;i++){const v=+L.sw[i];r.push(LW_STEPS.includes(v)?v:0);}return r.some(Boolean)?r:null;})():null;   // §11 区間ごとの太さ（0=路線の太さ）
  lo.lock=!!L.lock;lo.hidden=!!L.hidden;lo.lo=Number.isFinite(parseFloat(L.lo))?parseFloat(L.lo):null;
  lo.parent=(L.parent!=null&&Number.isFinite(+L.parent))?+L.parent:null;   // §8.2 支線: 本線のID
  lo.sd=normSD(L.sd);   // 路線単位の共通プロパティ（この路線の駅の既定値）
}
const SD_KEYS=['pos','vert','wrap','trans','numPos'];
function normSD(v){
  if(!v||typeof v!=='object')return null;const r={};
  if(['top','left','right','bottom','none'].includes(v.pos))r.pos=v.pos;
  for(const k of ['vert','wrap','trans'])if(typeof v[k]==='boolean')r[k]=v[k];
  if(typeof v.numPos==='string'&&(v.numPos===''||NUMPOS_KEYS.includes(v.numPos)))r.numPos=v.numPos;
  return Object.keys(r).length?r:null;
}
function normTB(v){
  if(!Array.isArray(v))return null;
  const ok=v.filter(x=>typeof x==='string'&&TB_ITEMS.some(t=>t.id===x));
  return ok.length?ok.slice(0,16):null;
}
function fixIds(arrs){
  const used=new Set();let max=0;
  for(const a of arrs)for(const o of a){
    if(Number.isInteger(o.id)&&o.id>0&&!used.has(o.id)){used.add(o.id);max=Math.max(max,o.id);}else o.id=0;
  }
  for(const a of arrs)for(const o of a){if(!o.id)o.id=++max;}
  return max+1;
}
// 旧ハブ駅（横長の名札）の大きさを、レーン格子（横×縦）に換算する
function hubLegacyGrid(q,S){
  const extra=S.laneGap*(q.lanes-1);
  if(q.vert){
    const along=Math.max(S.hubW,Math.ceil(vGlyphs(q.text,S.hubSize).reduce((a,g)=>a+g.adv,0)+S.hubPad*2))+extra;
    return {x:1,y:Math.max(1,Math.round(along/S.stH))};
  }
  const along=Math.max(S.hubW,Math.ceil(measure(q.text,S.hubSize)+S.hubPad*2))+extra;
  return {x:Math.max(1,Math.round(along/S.stH)),y:1};
}
function normalize(o){
  const st=fresh();
  if(!o||typeof o!=='object')return st;
  if(o.s&&typeof o.s==='object'){
    for(const k in FORMAT){
      if(!(k in o.s))continue;
      const d=FORMAT[k],v=o.s[k];
      if(typeof d==='number'){const n=parseFloat(v);if(Number.isFinite(n))st.s[k]=n;}
      else if(typeof d==='boolean')st.s[k]=!!v;
      else if(typeof v==='string')st.s[k]=v;
    }
    if(st.s.numShape!=='square')st.s.numShape='circle';
    if(!FORMATS[st.s.format])st.s.format='standard';
    if(MODES[o.s.mode])st.s.mode=o.s.mode;
    st.s.legend=o.s.legend!==false;
    if(o.s.cur&&typeof o.s.cur==='object'){const c={};for(const k of ['gap','mw','mh','lw','fs']){const n=parseFloat(o.s.cur[k]);if(Number.isFinite(n)&&n>0)c[k]=n;}st.s.cur=Object.keys(c).length?c:null;}
    if(!NUMPOS_KEYS.includes(st.s.numPos))st.s.numPos='between';
    st.s.design=o.s.design==='geographic'?'geographic':(o.s.design==='diagram'?'diagram':'');
    st.s.tb=normTB(o.s.tb);
    st.s.ctx=Array.isArray(o.s.ctx)?o.s.ctx.filter(x=>typeof x==='string').slice(0,40):null;
    st.s.tbx=Array.isArray(o.s.tbx)?o.s.tbx.filter(x=>typeof x==='string').slice(0,32):null;
    st.s.lgHidden=Array.isArray(o.s.lgHidden)?o.s.lgHidden.map(Number).filter(Number.isFinite).slice(0,1000):null;
    st.s.coHidden=Array.isArray(o.s.coHidden)?o.s.coHidden.filter(x=>typeof x==='string').map(x=>x.slice(0,40)).slice(0,200):null;
    st.s.coOrder=Array.isArray(o.s.coOrder)?o.s.coOrder.filter(x=>typeof x==='string').map(x=>x.slice(0,40)).slice(0,200):null;
  }
  applyScale(st.s);
  const verIn=numOr(o.v,1),legacy=verIn<3,legacyTram=legacy&&st.s.format==='tram',lfMap=new WeakMap();
  if(legacyTram&&!(o.s&&MODES[o.s.mode]))st.s.mode='near';   // 旧「路面電車向け」の盤は、近距離モードの盤として読む
  const legacyCross=(o.s&&BRIDGE_TYPES[o.s.cross])?o.s.cross:(o.s&&o.s.hop===true?'arc':'');
  for(const L of (Array.isArray(o.lines)?o.lines:[])){
    if(!L||!Array.isArray(L.pts))continue;
    const pts=L.pts.map(p=>Array.isArray(p)?[parseFloat(p[0]),parseFloat(p[1])]:[NaN,NaN]).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
    if(pts.length<2)continue;
    let dash=null;
    if(Array.isArray(L.dash)){dash=[];for(let i=0;i<pts.length-1;i++)dash.push(L.dash[i]?1:0);if(!dash.some(Boolean))dash=null;}
    let cross=null;
    if(Array.isArray(L.cross)){cross=[];for(let i=0;i<pts.length-1;i++){const v=L.cross[i];cross.push(BRIDGE_TYPES[v]?v:'');}if(!cross.some(Boolean))cross=null;}
    else if(legacyCross)cross=new Array(pts.length-1).fill(legacyCross);
    const zz=parseFloat(L.z),wIn=parseFloat(L.width);
    let modeKey,gap=null,width=null,f=null;
    if(legacy){   // 旧データ: 長・中・短と個別倍率から、いまの見た目そのままの実寸（倍率をかける前）を出して、路線に持たせる
      f=legacyFac(L);const bd=legacyTram?BASE_TRAM:BASE_STD,sc=st.s.scale||1;
      modeKey=legacyTram?'near':(LEGACY_MODE[L.mode]||'mid');
      gap=bd.stGap*f.gap;width=Number.isFinite(wIn)?wIn/sc:bd.lineWidth;
    }else{
      modeKey=MODES[L.mode]?L.mode:'mid';
      const g=parseFloat(L.gap);gap=(Number.isFinite(g)&&g>0)?g:null;width=(Number.isFinite(wIn)&&wIn>0)?wIn:null;
    }
    const lo={id:L.id,mode:modeKey,k:null,gap,z:Number.isFinite(zz)?zz:null,pts,color:typeof L.color==='string'?L.color:null,width,r:Math.max(0,numOr(L.r,0)),name:L.name==null?'':String(L.name),dash,cross,numShape:['circle','square'].includes(L.numShape)?L.numShape:''};
    extLine(lo,L);
    if(f)lfMap.set(lo,f);
    st.lines.push(lo);
  }
  for(const s of (Array.isArray(o.stations)?o.stations:[])){
    if(!s)continue;
    const kind=s.kind==='hub'?'hub':'st';
    const q={id:s.id,kind,x:numOr(s.x,0),y:numOr(s.y,0),ang:numOr(s.ang,0),lanes:clamp(Math.round(numOr(s.lanes,1)),1,MAXL),text:s.text==null?'':String(s.text),pos:POS.includes(s.pos)?s.pos:'right',vert:!!s.vert,autoLabel:s.autoLabel!==false,align:['center','start','end'].includes(s.align)?s.align:'center',lineIds:Array.isArray(s.lineIds)?s.lineIds.filter(v=>Number.isInteger(v)):null,numPos:NUMPOS_KEYS.includes(s.numPos)?s.numPos:'',nums:(s.nums&&typeof s.nums==='object')?Object.fromEntries(Object.entries(s.nums).filter(([k,v])=>String(v==null?'':v).trim()).map(([k,v])=>[String(k),String(v)])):{},_num:s.num==null?'':String(s.num).trim()};
    if(kind==='hub'){
      if(Number.isFinite(parseFloat(s.lanesX))&&Number.isFinite(parseFloat(s.lanesY))){
        q.lanesX=clamp(Math.round(parseFloat(s.lanesX)),1,MAXL);q.lanesY=clamp(Math.round(parseFloat(s.lanesY)),1,MAXL);
      }else{const g=hubLegacyGrid(q,st.s);q.lanesX=g.x;q.lanesY=g.y;}
      q.alignX=['center','start','end'].includes(s.alignX)?s.alignX:'center';
      q.alignY=['center','start','end'].includes(s.alignY)?s.alignY:'center';
    }
    if(!legacy){const mw=parseFloat(s.mw),mh=parseFloat(s.mh),fs=parseFloat(s.fs);if(mw>0)q.mw=mw;if(mh>0)q.mh=mh;if(fs>0)q.fs=fs;}
    q.wrap=!!s.wrap;q.trans=!!s.trans;q.lock=!!s.lock;q.hidden=!!s.hidden;
    q.ov=Array.isArray(s.ov)?s.ov.filter((k,i,a)=>SD_KEYS.includes(k)&&a.indexOf(k)===i):[];   // 駅ごとに変えた項目（路線の共通より優先）
    st.stations.push(q);
  }
  for(const t of (Array.isArray(o.texts)?o.texts:[])){
    if(!t)continue;
    st.texts.push({id:t.id,x:numOr(t.x,0),y:numOr(t.y,0),text:t.text==null?'':String(t.text),size:Number.isFinite(parseFloat(t.size))?parseFloat(t.size):null,color:typeof t.color==='string'?t.color:null,lock:!!t.lock,hidden:!!t.hidden});
  }
  for(const d of (Array.isArray(o.dts)?o.dts:[])){   // 複線化オブジェクト（駅とは別。レーンの仕様だけ共通）
    if(!d)continue;
    const q={id:d.id,kind:'dt',x:numOr(d.x,0),y:numOr(d.y,0),ang:numOr(d.ang,0),lanes:clamp(Math.round(numOr(d.lanes,2)),1,MAXL),align:['center','start','end'].includes(d.align)?d.align:'center',lock:!!d.lock,hidden:!!d.hidden};
    const mw=parseFloat(d.mw),mh=parseFloat(d.mh);if(mw>0)q.mw=mw;if(mh>0)q.mh=mh;
    st.dts.push(q);
  }
  for(const k of (Array.isArray(o.links)?o.links:[])){   // 乗換（駅と駅をつなぐ線）。2026-12-04
    if(!k)continue;const a=+k.a,b=+k.b;if(!Number.isFinite(a)||!Number.isFinite(b)||a===b)continue;
    const q={id:k.id,a,b,style:LINK_STYLES.includes(k.style)?k.style:'bar'};if(typeof k.text==='string'&&k.text.trim())q.text=k.text.slice(0,60);st.links.push(q);   // text: 線の横に出す文字（乗り換え方法など）
  }
  for(const m of (Array.isArray(o.images)?o.images:[])){
    if(!m||typeof m.src!=='string'||!/^data:image\//.test(m.src))continue;
    const w=parseFloat(m.w),h=parseFloat(m.h);if(!(w>0&&h>0))continue;
    st.images.push({id:m.id,x:numOr(m.x,0),y:numOr(m.y,0),w,h,nw:parseFloat(m.nw)>0?parseFloat(m.nw):w,nh:parseFloat(m.nh)>0?parseFloat(m.nh):h,src:m.src,name:m.name==null?'':String(m.name).slice(0,80),z:numOr(m.z,0),lo:Number.isFinite(parseFloat(m.lo))?parseFloat(m.lo):null,lock:!!m.lock,hidden:!!m.hidden});
  }
  for(const r of (Array.isArray(o.table)?o.table:[])){
    if(!r)continue;
    st.table.push({id:r.id,routeNo:r.routeNo==null?'':String(r.routeNo),routeName:r.routeName==null?'':String(r.routeName),station:r.station==null?'':String(r.station),hub:!!r.hub,num:r.num==null?'':String(r.num).slice(0,12),mode:MODE_KEYS.includes(r.mode)?r.mode:(LEGACY_MODE[r.mode]||'')});
  }
  // 路線IDの重複: 同じIDの路線が2本以上あるとき、駅の所属・駅番号がどの路線のものかを、駅の位置から1本に決まるものだけ付け替える。
  // 決まらない（どちらにも・両方に重なる）ものは、推測で付け替えず外す（駅は残す）
  const dupFix=[],dupInfo={groups:0,remapped:0,dropped:0};
  {
    const by=new Map();
    for(const L of st.lines){if(Number.isInteger(L.id)&&L.id>0){const g=by.get(L.id)||[];g.push(L);by.set(L.id,g);}}
    for(const [id,g] of by){
      if(g.length<2)continue;
      dupInfo.groups+=g.length-1;
      for(const q of st.stations){
        const hasRef=(q.lineIds&&q.lineIds.includes(id))||(q.nums&&Object.prototype.hasOwnProperty.call(q.nums,String(id)));
        if(!hasRef)continue;
        const cand=stationLines(q,st).filter(l=>g.includes(l));
        if(cand.length===1){dupFix.push([q,id,cand[0]]);if(cand[0]!==g[0])dupInfo.remapped++;}   // 最初の路線のままなら、付け替えない
        else{if(q.lineIds)q.lineIds=q.lineIds.filter(v=>v!==id);if(q.nums)delete q.nums[String(id)];dupInfo.dropped++;}
      }
    }
  }
  st.seq=Math.max(fixIds([st.lines,st.stations,st.texts,st.table,st.images,st.dts,st.links]),numOr(o.seq,1));
  pruneLinksOf(st);
  { const ids=new Set(st.lines.map(l=>l.id)); for(const L of st.lines)if(L.parent!=null&&(!ids.has(L.parent)||L.parent===L.id))L.parent=null; }
  // 交差ごとの上下の設定（st.cx）: 路線が実在する2本の組で、上にする側がその2本のどちらかのものだけ読む
  st.cx=[];
  if(Array.isArray(o.cx)){
    const ids=new Set(st.lines.map(l=>l.id));
    for(const c of o.cx){
      if(!c||typeof c!=='object')continue;
      const a=Math.min(+c.a,+c.b),b=Math.max(+c.a,+c.b),x=parseFloat(c.x),y=parseFloat(c.y),ov=+c.over;
      if(a!==b&&ids.has(a)&&ids.has(b)&&Number.isFinite(x)&&Number.isFinite(y)&&(ov===a||ov===b))st.cx.push({a,b,x,y,over:ov});
    }
  }
  for(const [q,oldId,Lc] of dupFix){   // 新しいIDがついた路線へ、所属と駅番号を移す
    if(Lc.id===oldId)continue;
    if(q.lineIds){q.lineIds=q.lineIds.filter(v=>v!==oldId);if(!q.lineIds.includes(Lc.id))q.lineIds.push(Lc.id);}
    if(q.nums&&q.nums[String(oldId)]!=null){q.nums[String(Lc.id)]=q.nums[String(oldId)];delete q.nums[String(oldId)];}
  }
  // 旧形式の駅番号（駅に1つ）は、その駅に最も近い路線の番号として引き継ぐ
  for(const q of st.stations){
    if(q._num&&!Object.keys(q.nums).length){const ls=stationLines(q,st);q.nums[ls.length?String(ls[0].id):'0']=q._num;}
    delete q._num;
  }
  // 描画順(z)。無いものは、いまの並び順で振る（旧データの見た目を変えない）
  st.lines.forEach((l,i)=>{if(l.z==null)l.z=(i+1)*10;});
  const ver=numOr(o.v,1),warn={older:ver<DATA_VERSION,newer:ver>DATA_VERSION,bad:0};
  if(dupInfo.groups)warn.dupIds=dupInfo;
  const ids=new Set(st.lines.map(l=>l.id));
  for(const q of st.stations){
    // 所属路線: 旧データ（項目なし）は、いまの位置から求めて補う（座標は変えない）。あるものは、存在しない路線への参照を外す
    if(q.lineIds===null)q.lineIds=stationLines(q,st).map(l=>l.id);
    else{const n0=q.lineIds.length;q.lineIds=q.lineIds.filter(id=>ids.has(id));warn.bad+=n0-q.lineIds.length;}
    for(const k of Object.keys(q.nums)){if(k!=='0'&&!ids.has(+k)){delete q.nums[k];warn.bad++;}}
  }
  if(legacy){   // 旧データの駅は、これまでの見た目そのままの大きさを、駅自身に持たせる
    const bd=legacyTram?BASE_TRAM:BASE_STD;
    for(const q of st.stations){
      const L=(q.lineIds&&q.lineIds.length)?st.lines.find(l=>l.id===q.lineIds[0]):null;
      const f=(L&&lfMap.get(L))||{marker:1,label:1};
      q.mw=bd.stW*f.marker;q.mh=bd.stH*f.marker;q.fs=bd.labelSize*f.label;
    }
  }
  if(ver<2)legacyCrossOrder(st);
  st.name=o.name==null?'':String(o.name);
  st.v=DATA_VERSION;st.app=APP_VERSION;
  Object.defineProperty(st,'_warn',{value:warn,enumerable:false,writable:true,configurable:true});
  return st;
}
// 既定のサンプル（添付された Ushiokawa.json の配置）
const DEFAULT_PROJECT={"v":2,"app":"2026.10.14","name":"","s":{"format":"standard","numPos":"between","scale":1,"lineColor":"#808080","lineWidth":10,"laneGap":40,"stW":25,"stH":40,"stStroke":3,"stGap":40,"stInk":"#000000","stFill":"#ffffff","labelSize":28.5,"labelBox":160,"labelH":40,"labelGap":20,"labelColor":"#000000","hubW":120,"hubH":40,"hubSize":24,"hubColor":"#231815","hubText":"#ffffff","hubPad":14,"numShape":"square","grid":5,"bg":"#ffffff","transparent":false,"margin":10,"canvasFixed":false,"canvasW":3840,"canvasH":2160},"lines":[{"id":1,"mode":"mid","k":null,"z":170,"pts":[[2000,825],[2970,825]],"color":"#56CCF2","width":null,"r":0,"name":"","dash":null,"cross":["bridge"],"numShape":""},{"id":12,"mode":"mid","k":null,"z":10,"pts":[[1205,785],[2210,785]],"color":"#2D9CDB","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":14,"mode":"mid","k":null,"z":20,"pts":[[2000,785],[2000,410]],"color":"#BB6BD9","width":null,"r":0,"name":"北鉄黒潮線","dash":null,"cross":null,"numShape":""},{"id":24,"mode":"mid","k":null,"z":30,"pts":[[1205,780],[1205,410],[1797.5,410],[1797.5,410],[2045,410],[2097.5,410],[2097.5,330],[2145,330]],"color":"#EB5757","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":68,"mode":"mid","k":null,"z":40,"pts":[[2000,825],[2000,1560],[1855,1560]],"color":"#F3B57E","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":82,"mode":"mid","k":null,"z":50,"pts":[[1920,1000],[1920,1200]],"color":"#EB5757","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":93,"mode":"mid","k":null,"z":60,"pts":[[2250,825],[2250,937.5],[2290,1005],[2290,1270],[2570,1270],[2755,1270]],"color":"#9B51E0","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":100,"mode":"mid","k":null,"z":70,"pts":[[2250,1200],[2250,1392.5],[2040,1392.5],[2040,1440]],"color":"#56CCF2","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":108,"mode":"mid","k":null,"z":80,"pts":[[1732.5,785],[1732.5,945],[1732.5,1440],[2755,1440],[2755,1270]],"color":"#EB5757","width":null,"r":0,"name":"EXR線","dash":null,"cross":null,"numShape":""},{"id":109,"mode":"mid","k":null,"z":90,"pts":[[2970,370],[2580,370],[2580,555],[2170,555],[2170,825],[2170,945],[1957.5,945],[1205,945],[1205,785]],"color":"#EE8787","width":null,"r":0,"name":"砂鉄春戸線","dash":null,"cross":null,"numShape":""},{"id":118,"mode":"mid","k":null,"z":100,"pts":[[2210,785],[2210,965],[2210,1055],[2975,1055]],"color":"#EB5757","width":null,"r":0,"name":"明日鉄東戸本線(春永線)","dash":null,"cross":null,"numShape":""},{"id":128,"mode":"mid","k":null,"z":110,"pts":[[1205,250],[1205,377.5],[1277.5,450],[1422.5,450],[1422.5,905],[1490,905],[1490,1170],[1490,1245],[1490,1350],[1490,1480],[2975,1480]],"color":"#56CCF2","width":null,"r":0,"name":"砂鉄雪山線","dash":[0,0,0,0,0,0,1,1,0,0],"cross":null,"numShape":""},{"id":131,"mode":"mid","k":null,"z":120,"pts":[[1530,1025],[1530,1170],[1185,1170]],"color":"#BB6BD9","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":154,"mode":"mid","k":null,"z":130,"pts":[[1735,1520],[1695,1520],[1695,1887.5],[1735,1887.5]],"color":"#6FCF97","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":163,"mode":"mid","k":null,"z":140,"pts":[[1655,1750],[1655,1830],[1535,1830]],"color":"#F2994A","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":174,"mode":"mid","k":null,"z":150,"pts":[[2250,827],[2250,745],[2560,745],[2560,860],[2410,860],[2410,985],[2755,985],[2755,690],[2210,690],[2210,825]],"color":"#F2994A","width":null,"r":0,"name":"春戸市内線","dash":null,"cross":null,"numShape":""},{"id":175,"mode":"mid","k":null,"z":160,"pts":[[2755,1270],[2755,985],[2620,825],[2620,330],[2145,330],[2145,250]],"color":"#27AE60","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""},{"id":187,"mode":"mid","k":null,"z":180,"pts":[[1277.5,250],[1277.5,370],[1407.5,370]],"color":"#56CCF2","width":null,"r":0,"name":"","dash":null,"cross":null,"numShape":""}],"stations":[{"id":2,"kind":"hub","x":1205,"y":785,"ang":0,"lanes":1,"text":"奏壌","pos":"top","vert":true,"autoLabel":false,"align":"center","lineIds":[12,24,109],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":3,"kind":"hub","x":1422.5,"y":785,"ang":0,"lanes":2,"text":"なな諸島","pos":"top","vert":false,"autoLabel":false,"align":"end","lineIds":[12,128],"numPos":"","nums":{},"lanesX":3,"lanesY":1,"alignX":"center","alignY":"center"},{"id":4,"kind":"st","x":1732.5,"y":785,"ang":90,"lanes":1,"text":"卯之原","pos":"top","vert":true,"autoLabel":false,"align":"center","lineIds":[12,108],"numPos":"","nums":{}},{"id":5,"kind":"hub","x":2000,"y":805,"ang":0,"lanes":2,"text":"潮川","pos":"top","vert":true,"autoLabel":false,"align":"center","lineIds":[1,12,14,68],"numPos":"","nums":{},"lanesX":1,"lanesY":2,"alignX":"center","alignY":"center"},{"id":6,"kind":"hub","x":2755,"y":825,"ang":0,"lanes":1,"text":"紅葉台","pos":"bottom","vert":false,"autoLabel":true,"align":"center","lineIds":[1,174],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":7,"kind":"st","x":2097.5,"y":825,"ang":0,"lanes":1,"text":"西春戸","pos":"bottom","vert":false,"autoLabel":true,"align":"center","lineIds":[1],"numPos":"","nums":{}},{"id":8,"kind":"hub","x":2230,"y":805,"ang":0,"lanes":2,"text":"春戸","pos":"bottom","vert":false,"autoLabel":true,"align":"center","lineIds":[1,12,93,109,118,174],"numPos":"","nums":{},"lanesX":4,"lanesY":2,"alignX":"center","alignY":"center"},{"id":9,"kind":"st","x":2970,"y":825,"ang":0,"lanes":1,"text":"平野","pos":"bottom","vert":true,"autoLabel":true,"align":"center","lineIds":[1],"numPos":"","nums":{}},{"id":10,"kind":"hub","x":2620,"y":825,"ang":0,"lanes":1,"text":"東春戸","pos":"bottom","vert":false,"autoLabel":true,"align":"center","lineIds":[1,175],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":15,"kind":"st","x":2000,"y":672.5,"ang":90,"lanes":1,"text":"北潮川","pos":"right","vert":false,"autoLabel":true,"align":"center","lineIds":[14],"numPos":"","nums":{}},{"id":16,"kind":"st","x":2000,"y":607.5,"ang":90,"lanes":1,"text":"背山新田","pos":"right","vert":false,"autoLabel":true,"align":"center","lineIds":[14],"numPos":"","nums":{}},{"id":17,"kind":"st","x":2000,"y":542.5,"ang":90,"lanes":1,"text":"北背山","pos":"right","vert":false,"autoLabel":true,"align":"center","lineIds":[14],"numPos":"","nums":{}},{"id":18,"kind":"st","x":2000,"y":477.5,"ang":90,"lanes":1,"text":"荒津","pos":"right","vert":false,"autoLabel":true,"align":"center","lineIds":[14],"numPos":"","nums":{}},{"id":19,"kind":"st","x":2057.5,"y":410,"ang":0,"lanes":1,"text":"岳下","pos":"top","vert":true,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":20,"kind":"st","x":1927.5,"y":410,"ang":0,"lanes":1,"text":"黒潮","pos":"bottom","vert":true,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":23,"kind":"hub","x":2145,"y":330,"ang":90,"lanes":1,"text":"北林","pos":"top","vert":false,"autoLabel":false,"align":"center","lineIds":[24,175],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":25,"kind":"st","x":1862.5,"y":410,"ang":0,"lanes":1,"text":"小木崎口","pos":"bottom","vert":true,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":26,"kind":"st","x":1797.5,"y":410,"ang":0,"lanes":1,"text":"小木崎","pos":"bottom","vert":true,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":27,"kind":"st","x":1732.5,"y":410,"ang":0,"lanes":1,"text":"北なな諸島","pos":"bottom","vert":true,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":28,"kind":"st","x":1667.5,"y":410,"ang":0,"lanes":1,"text":"八瀬原","pos":"bottom","vert":true,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":29,"kind":"st","x":1602.5,"y":410,"ang":0,"lanes":1,"text":"友倉","pos":"bottom","vert":true,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":31,"kind":"st","x":1537.5,"y":410,"ang":0,"lanes":1,"text":"能登湖","pos":"bottom","vert":true,"autoLabel":true,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":32,"kind":"st","x":1407.5,"y":410,"ang":0,"lanes":3,"text":"岩羽","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[24,128,187],"numPos":"","nums":{}},{"id":33,"kind":"st","x":1342.5,"y":410,"ang":0,"lanes":3,"text":"農協南","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[24,128,187],"numPos":"","nums":{}},{"id":34,"kind":"st","x":1277.5,"y":430,"ang":0,"lanes":2,"text":"蛇川","pos":"bottom","vert":true,"autoLabel":false,"align":"center","lineIds":[24,128],"numPos":"","nums":{}},{"id":35,"kind":"st","x":1205,"y":477.5,"ang":90,"lanes":1,"text":"西蛇川","pos":"left","vert":true,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":36,"kind":"st","x":1205,"y":542.5,"ang":90,"lanes":1,"text":"熱砂","pos":"left","vert":false,"autoLabel":false,"align":"center","lineIds":[24],"numPos":"","nums":{}},{"id":52,"kind":"st","x":1205,"y":607.5,"ang":90,"lanes":1,"text":"北奏町","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[24],"numPos":"","nums":{}},{"id":53,"kind":"st","x":1205,"y":672.5,"ang":90,"lanes":1,"text":"奏壌北口","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[24],"numPos":"","nums":{}},{"id":70,"kind":"st","x":2000,"y":1067.5,"ang":90,"lanes":1,"text":"黒沼口","pos":"right","vert":false,"autoLabel":false,"align":"end","lineIds":[68],"numPos":"","nums":{}},{"id":71,"kind":"st","x":1960,"y":1132.5,"ang":90,"lanes":3,"text":"黒沼","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[68,82],"numPos":"","nums":{}},{"id":72,"kind":"st","x":2000,"y":1197.5,"ang":90,"lanes":1,"text":"黒沼南","pos":"right","vert":false,"autoLabel":false,"align":"end","lineIds":[68],"numPos":"","nums":{}},{"id":73,"kind":"st","x":2000,"y":1262.5,"ang":90,"lanes":1,"text":"南部橋","pos":"right","vert":false,"autoLabel":false,"align":"end","lineIds":[68],"numPos":"","nums":{}},{"id":74,"kind":"st","x":2000,"y":1327.5,"ang":90,"lanes":1,"text":"西城西","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[68],"numPos":"","nums":{}},{"id":75,"kind":"st","x":2020,"y":1392.5,"ang":90,"lanes":2,"text":"城西","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[68,100],"numPos":"","nums":{}},{"id":76,"kind":"hub","x":2020,"y":1480,"ang":90,"lanes":1,"text":"吹雪","pos":"right","vert":false,"autoLabel":false,"align":"end","lineIds":[68,100,108,128],"numPos":"","nums":{},"lanesX":2,"lanesY":3,"alignX":"center","alignY":"center"},{"id":79,"kind":"st","x":1920,"y":1067.5,"ang":90,"lanes":1,"text":"黒沼神社","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[82],"numPos":"","nums":{}},{"id":80,"kind":"st","x":1920,"y":1002.5,"ang":90,"lanes":1,"text":"黒沼北口","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[82],"numPos":"","nums":{}},{"id":81,"kind":"st","x":1920,"y":1197.5,"ang":90,"lanes":1,"text":"黒沼南口","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[82],"numPos":"","nums":{}},{"id":84,"kind":"st","x":1922.5,"y":1560,"ang":0,"lanes":1,"text":"養蜂林園","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[68],"numPos":"","nums":{}},{"id":85,"kind":"st","x":1857.5,"y":1560,"ang":0,"lanes":1,"text":"中之島","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[68],"numPos":"","nums":{}},{"id":94,"kind":"st","x":2290,"y":1127.5,"ang":90,"lanes":1,"text":"La.Isatol","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[93],"numPos":"","nums":{}},{"id":95,"kind":"hub","x":2290,"y":1055,"ang":90,"lanes":1,"text":"梅雨戸","pos":"right","vert":false,"autoLabel":false,"align":"end","lineIds":[93,118],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":96,"kind":"hub","x":2270,"y":1200,"ang":90,"lanes":1,"text":"晴坂山王","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[93,100],"numPos":"","nums":{},"lanesX":2,"lanesY":1,"alignX":"end","alignY":"center"},{"id":97,"kind":"st","x":2482.5,"y":1270,"ang":0,"lanes":1,"text":"元夏戸","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[93],"numPos":"","nums":{}},{"id":98,"kind":"st","x":2682.5,"y":1270,"ang":0,"lanes":1,"text":"東夏戸","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[93],"numPos":"","nums":{}},{"id":99,"kind":"hub","x":2755,"y":1270,"ang":90,"lanes":1,"text":"夏戸","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[93,108,175],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":102,"kind":"st","x":2250,"y":1272.5,"ang":90,"lanes":1,"text":"甘傘","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[100],"numPos":"","nums":{}},{"id":103,"kind":"st","x":2250,"y":1337.5,"ang":90,"lanes":1,"text":"宮廷前","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[100],"numPos":"","nums":{}},{"id":107,"kind":"hub","x":2000,"y":945,"ang":90,"lanes":1,"text":"東緑野","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[68,109],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":110,"kind":"st","x":1732.5,"y":850,"ang":90,"lanes":1,"text":"坑口","pos":"right","vert":false,"autoLabel":false,"align":"end","lineIds":[108],"numPos":"","nums":{}},{"id":112,"kind":"hub","x":1732.5,"y":945,"ang":0,"lanes":1,"text":"黒森峰","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[108,109],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":115,"kind":"st","x":2112.5,"y":945,"ang":0,"lanes":1,"text":"芦川","pos":"bottom","vert":false,"autoLabel":true,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":116,"kind":"st","x":2190,"y":897.5,"ang":90,"lanes":2,"text":"芦川ゲートウェイ","pos":"bottom","vert":true,"autoLabel":false,"align":"end","lineIds":[109,118],"numPos":"","nums":{}},{"id":119,"kind":"st","x":1887.5,"y":945,"ang":0,"lanes":1,"text":"緑野","pos":"top","vert":false,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":120,"kind":"st","x":1620,"y":945,"ang":0,"lanes":1,"text":"西黒森","pos":"top","vert":false,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":122,"kind":"hub","x":1490,"y":925,"ang":0,"lanes":2,"text":"龍ケ島","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[109,128],"numPos":"","nums":{},"lanesX":1,"lanesY":2,"alignX":"center","alignY":"end"},{"id":123,"kind":"st","x":1425,"y":925,"ang":0,"lanes":2,"text":"令和島","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[109,128],"numPos":"","nums":{}},{"id":124,"kind":"st","x":1360,"y":945,"ang":0,"lanes":1,"text":"梅浜台","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":125,"kind":"st","x":1295,"y":945,"ang":0,"lanes":1,"text":"口岸(柴山)","pos":"bottom","vert":true,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":126,"kind":"st","x":1205,"y":922.5,"ang":90,"lanes":1,"text":"幌市","pos":"left","vert":true,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":127,"kind":"st","x":1205,"y":857.5,"ang":90,"lanes":1,"text":"森久保","pos":"left","vert":true,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":134,"kind":"st","x":1530,"y":1025,"ang":90,"lanes":1,"text":"東龍ヶ島","pos":"right","vert":false,"autoLabel":false,"align":"end","lineIds":[131],"numPos":"","nums":{}},{"id":135,"kind":"hub","x":1490,"y":1170,"ang":90,"lanes":1,"text":"アスレチック","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[128,131],"numPos":"","nums":{},"lanesX":3,"lanesY":1,"alignX":"center","alignY":"center"},{"id":136,"kind":"st","x":1377.5,"y":1170,"ang":0,"lanes":1,"text":"新瀧島","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[131],"numPos":"","nums":{}},{"id":137,"kind":"st","x":1312.5,"y":1170,"ang":0,"lanes":1,"text":"珊瑚","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[131],"numPos":"","nums":{}},{"id":138,"kind":"st","x":1247.5,"y":1170,"ang":0,"lanes":1,"text":"卯月","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[131],"numPos":"","nums":{}},{"id":139,"kind":"st","x":1185,"y":1170,"ang":0,"lanes":1,"text":"如月","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[131],"numPos":"","nums":{}},{"id":141,"kind":"st","x":1490,"y":1242.5,"ang":90,"lanes":1,"text":"シーラント","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[128],"numPos":"","nums":{}},{"id":149,"kind":"hub","x":1735,"y":1480,"ang":0,"lanes":1,"text":"江西","pos":"bottom","vert":false,"autoLabel":true,"align":"end","lineIds":[108,128,154],"numPos":"","nums":{},"lanesX":1,"lanesY":3,"alignX":"center","alignY":"center"},{"id":151,"kind":"st","x":1602.5,"y":1480,"ang":0,"lanes":1,"text":"龍重古","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[128],"numPos":"","nums":{}},{"id":153,"kind":"st","x":1807.5,"y":1440,"ang":0,"lanes":1,"text":"南部","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[108],"numPos":"","nums":{}},{"id":155,"kind":"st","x":1695,"y":1562.5,"ang":90,"lanes":1,"text":"砂堀","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[154],"numPos":"","nums":{}},{"id":156,"kind":"st","x":1695,"y":1627.5,"ang":90,"lanes":1,"text":"迅帝","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[154],"numPos":"","nums":{}},{"id":157,"kind":"st","x":1695,"y":1692.5,"ang":90,"lanes":1,"text":"西大南","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[154],"numPos":"","nums":{}},{"id":158,"kind":"hub","x":1675,"y":1750,"ang":90,"lanes":1,"text":"山野","pos":"right","vert":false,"autoLabel":true,"align":"end","lineIds":[154,163],"numPos":"","nums":{},"lanesX":2,"lanesY":1,"alignX":"end","alignY":"center"},{"id":161,"kind":"st","x":1735,"y":1887.5,"ang":0,"lanes":1,"text":"緑砂","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[154],"numPos":"","nums":{}},{"id":165,"kind":"st","x":1600,"y":1830,"ang":0,"lanes":1,"text":"兎足","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[163],"numPos":"","nums":{}},{"id":166,"kind":"st","x":1535,"y":1830,"ang":0,"lanes":1,"text":"滑園","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[163],"numPos":"","nums":{}},{"id":183,"kind":"st","x":2600,"y":487.5,"ang":90,"lanes":2,"text":"山野川","pos":"right","vert":false,"autoLabel":false,"align":"start","lineIds":[109,175],"numPos":"","nums":{}},{"id":184,"kind":"st","x":2600,"y":422.5,"ang":90,"lanes":2,"text":"二門","pos":"right","vert":false,"autoLabel":false,"align":"start","lineIds":[109,175],"numPos":"","nums":{}},{"id":188,"kind":"st","x":2112.5,"y":1480,"ang":0,"lanes":1,"text":"吹雪祭り会場","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[128],"numPos":"","nums":{}},{"id":189,"kind":"st","x":2682.5,"y":1460,"ang":0,"lanes":2,"text":"秋戸","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[108,128],"numPos":"","nums":{}},{"id":191,"kind":"st","x":2170,"y":712.5,"ang":90,"lanes":1,"text":"冬戸","pos":"left","vert":false,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":193,"kind":"st","x":2217.5,"y":330,"ang":0,"lanes":1,"text":"玉屋野","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[175],"numPos":"","nums":{}},{"id":194,"kind":"st","x":2282.5,"y":330,"ang":0,"lanes":1,"text":"雄池","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[175],"numPos":"","nums":{}},{"id":195,"kind":"st","x":2347.5,"y":330,"ang":0,"lanes":1,"text":"森間","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[175],"numPos":"","nums":{}},{"id":196,"kind":"st","x":2752.5,"y":370,"ang":0,"lanes":1,"text":"屋松","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":197,"kind":"st","x":2970,"y":370,"ang":0,"lanes":1,"text":"玉子浦","pos":"bottom","vert":true,"autoLabel":true,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":198,"kind":"st","x":2432.5,"y":555,"ang":0,"lanes":1,"text":"冬戸城","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":199,"kind":"st","x":2367.5,"y":555,"ang":0,"lanes":1,"text":"片平新町","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":200,"kind":"st","x":2302.5,"y":555,"ang":0,"lanes":1,"text":"出葉台下","pos":"top","vert":true,"autoLabel":false,"align":"end","lineIds":[109],"numPos":"","nums":{}},{"id":201,"kind":"st","x":2620,"y":617.5,"ang":90,"lanes":1,"text":"下柚木","pos":"right","vert":false,"autoLabel":true,"align":"center","lineIds":[175],"numPos":"","nums":{}},{"id":202,"kind":"st","x":2620,"y":552.5,"ang":90,"lanes":1,"text":"新千鳥","pos":"right","vert":false,"autoLabel":true,"align":"center","lineIds":[175],"numPos":"","nums":{}},{"id":203,"kind":"hub","x":2620,"y":690,"ang":0,"lanes":1,"text":"しせらげ村","pos":"right","vert":false,"autoLabel":true,"align":"center","lineIds":[174,175],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":205,"kind":"hub","x":2755,"y":985,"ang":90,"lanes":1,"text":"境沢","pos":"right","vert":false,"autoLabel":true,"align":"start","lineIds":[174,175],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":206,"kind":"hub","x":2755,"y":1055,"ang":90,"lanes":1,"text":"堀水","pos":"right","vert":false,"autoLabel":true,"align":"start","lineIds":[118,175],"numPos":"","nums":{},"lanesX":1,"lanesY":1,"alignX":"center","alignY":"center"},{"id":207,"kind":"st","x":2755,"y":752.5,"ang":90,"lanes":1,"text":"出海台","pos":"right","vert":false,"autoLabel":true,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":212,"kind":"st","x":2975,"y":1055,"ang":0,"lanes":1,"text":"南平野","pos":"bottom","vert":true,"autoLabel":true,"align":"start","lineIds":[118],"numPos":"","nums":{}},{"id":214,"kind":"st","x":2482.5,"y":1055,"ang":0,"lanes":1,"text":"天野原湧川","pos":"bottom","vert":false,"autoLabel":false,"align":"start","lineIds":[118],"numPos":"","nums":{}},{"id":217,"kind":"st","x":2482.5,"y":690,"ang":0,"lanes":1,"text":"夢叶台","pos":"top","vert":false,"autoLabel":false,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":218,"kind":"st","x":2367.5,"y":690,"ang":0,"lanes":1,"text":"北春戸","pos":"top","vert":false,"autoLabel":false,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":221,"kind":"st","x":2617.5,"y":985,"ang":0,"lanes":1,"text":"湧川","pos":"top","vert":false,"autoLabel":false,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":222,"kind":"st","x":2482.5,"y":985,"ang":0,"lanes":1,"text":"天野原","pos":"top","vert":false,"autoLabel":false,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":224,"kind":"st","x":2410,"y":957.5,"ang":90,"lanes":1,"text":"農協前","pos":"left","vert":false,"autoLabel":false,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":225,"kind":"st","x":2410,"y":892.5,"ang":90,"lanes":1,"text":"植林場前","pos":"left","vert":false,"autoLabel":false,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":226,"kind":"st","x":2367.5,"y":745,"ang":0,"lanes":1,"text":"高徳平","pos":"bottom","vert":false,"autoLabel":true,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":232,"kind":"st","x":2482.5,"y":745,"ang":0,"lanes":1,"text":"新井橋","pos":"bottom","vert":false,"autoLabel":false,"align":"start","lineIds":[174],"numPos":"","nums":{}},{"id":233,"kind":"st","x":2755,"y":1127.5,"ang":90,"lanes":1,"text":"節山","pos":"right","vert":false,"autoLabel":true,"align":"start","lineIds":[175],"numPos":"","nums":{}},{"id":234,"kind":"st","x":2755,"y":1192.5,"ang":90,"lanes":1,"text":"北夏戸","pos":"right","vert":false,"autoLabel":true,"align":"start","lineIds":[175],"numPos":"","nums":{}},{"id":238,"kind":"st","x":2975,"y":1480,"ang":0,"lanes":1,"text":"扇浜","pos":"bottom","vert":true,"autoLabel":true,"align":"start","lineIds":[128],"numPos":"","nums":{}}],"texts":[{"id":170,"x":1170,"y":1900,"text":"乗り換え案内用に調整されています","size":null,"color":null}],"table":[],"seq":242};
function demoState(){return normalize(JSON.parse(JSON.stringify(DEFAULT_PROJECT)));}
const nid=()=>state.seq++;
const getL=id=>state.lines.find(o=>o.id===id);
const getS=id=>state.stations.find(o=>o.id===id);
const getT=id=>state.texts.find(o=>o.id===id);
const getImg=id=>(state.images||[]).find(o=>o.id===id);
const getDt=id=>(state.dts||[]).find(o=>o.id===id);
const getLink=id=>(state.links||[]).find(o=>o.id===id);
// 乗換: 見た目は 太い棒（bar）／細い二重線（double）／点線（dash）。直線だけ。つないだ駅を動かすと追従し、駅を消すと一緒に消える
const LINK_STYLES=['bar','double','dash'];
function pruneLinksOf(st){
  if(!st.links)st.links=[];if(!st.links.length)return 0;
  const ids=new Set(st.stations.map(s=>s.id)),seen=new Set(),n0=st.links.length;
  st.links=st.links.filter(k=>{if(!ids.has(k.a)||!ids.has(k.b)||k.a===k.b)return false;const key=Math.min(k.a,k.b)+'-'+Math.max(k.a,k.b);if(seen.has(key))return false;seen.add(key);return true;});
  return n0-st.links.length;
}
// レーンのスナップ先: 駅と複線化オブジェクト（複線化は駅のデータとは別に持つ）
let snapSelf=null;   // 動かしている複線化そのものには吸着しない
