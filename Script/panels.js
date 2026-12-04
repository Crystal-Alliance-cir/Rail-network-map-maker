'use strict';
/* ---- Jsonフォルダー（index.html と同じ場所）から、起動画面とサンプルを取得する ---- */
const JSON_DIR='Json/';
function jsonUrl(file){return new URL(JSON_DIR+String(file).split('/').map(encodeURIComponent).join('/'),document.baseURI).href;}
async function fetchText(url,ms){
  const ac=new AbortController(),t=setTimeout(()=>ac.abort(),ms||4000);
  try{
    const r=await fetch(url,{cache:'no-cache',signal:ac.signal});
    if(!r.ok)throw new Error('HTTP '+r.status);
    return await r.text();
  }finally{clearTimeout(t);}
}
const okRelFile=f=>typeof f==='string'&&f.length>0&&!/^[a-z]+:/i.test(f)&&!f.startsWith('/')&&!f.includes('\\')&&!f.split('/').includes('..');
// Json/index.json（あれば）: {"start":"起動画面のファイル名"}。サンプルの一覧は、ここではなく Json/sample フォルダーの中身をそのまま使う
function normManifest(o){
  return {start:(o&&!Array.isArray(o)&&okRelFile(o.start))?o.start:''};
}
async function loadManifest(){
  if(location.protocol==='file:')return null;
  try{return normManifest(JSON.parse(await fetchText(jsonUrl('index.json'),3500)));}catch(_){return null;}
}
const isProjectLike=o=>!!o&&typeof o==='object'&&(Array.isArray(o.lines)||Array.isArray(o.stations)||Array.isArray(o.texts));
// 初回起動（自動保存がないとき）: Json/index.json の start → Json/start.json → Json/rosenzu-project.json の順に探して表示。なければ内蔵サンプル
async function startFromFolder(){
  let o=null;
  if(location.protocol!=='file:'){
    // 候補は同時に取りに行き（1つずつ待たない）、見つかったものを優先順（index.json の start → start.json → rosenzu-project.json）で使う
    const get=f=>fetchText(jsonUrl(f),4500).then(t=>{const j=JSON.parse(t);return isProjectLike(j)?j:null;}).catch(()=>null);
    const fixed=['start.json','rosenzu-project.json'].map(get);
    const m=await loadManifest();
    if(m&&m.start)o=await get(m.start);
    for(const p of fixed){if(o)break;o=await p;}
  }
  if(state.lines.length||state.stations.length||state.texts.length||hist.i>0)return; // 読み込み中に、もう描き始めていたら置き換えない
  state=o?normalize(o):demoState();
  curFile=null;
  hist.s=[snapshot()];hist.i=0;
  sel=new Set();selVi=-1;selSeg=null;selWhole=false;
  fit();onSelChange();updateProjName();updateUndo();markSaved();requestRender();
}

/* ---- サンプル: Json/sample フォルダーにある .json を、すべて一覧にする ----
   フォルダーそのもの（index.html と同じ場所の Json/sample/）を見に行き、サーバーが返すフォルダーの一覧ページから .json を拾う。
   GitHub などのAPIは使わない。一覧を返さないサーバーでは、フォルダー内の index.json（ファイル名の並び）があればそれを使う */
const SAMPLE_DIRS=['sample','samples','Sample','Samples','サンプル'];
async function listViaIndexPage(dir){
  const base=new URL(JSON_DIR+encodeURIComponent(dir)+'/',document.baseURI);
  let html;
  try{html=await fetchText(base.href,3500);}catch(_){return null;}
  if(!/<a\s/i.test(html))return null;
  const doc=new DOMParser().parseFromString(html,'text/html'),files=[];
  for(const a of doc.querySelectorAll('a[href]')){
    const href=a.getAttribute('href');
    if(!href||href[0]==='?'||href[0]==='#')continue;
    let u;try{u=new URL(href,base);}catch(_){continue;}
    if(u.origin!==base.origin||!u.pathname.startsWith(base.pathname))continue;
    let rel;try{rel=decodeURIComponent(u.pathname.slice(base.pathname.length));}catch(_){continue;}
    if(!rel||rel.includes('/')||!/\.json$/i.test(rel)||rel.toLowerCase()==='index.json')continue;
    if(!files.some(x=>x.name===rel))files.push({name:rel,url:u.href});
  }
  return files.length?{dir,files}:null;
}
async function listViaFolderManifest(dir){
  try{
    const o=JSON.parse(await fetchText(new URL(JSON_DIR+encodeURIComponent(dir)+'/index.json',document.baseURI).href,3500));
    const arr=Array.isArray(o)?o:(o&&Array.isArray(o.files)?o.files:[]);
    const base=new URL(JSON_DIR+encodeURIComponent(dir)+'/',document.baseURI);
    const files=arr.filter(f=>okRelFile(f)&&/\.json$/i.test(f)&&f.toLowerCase()!=='index.json').map(f=>({name:f,url:new URL(f.split('/').map(encodeURIComponent).join('/'),base).href}));
    return files.length?{dir,files}:null;
  }catch(_){return null;}
}
const natCmp=(a,b)=>a.name.localeCompare(b.name,'ja',{numeric:true});
let sampleListCache=null;
async function listSampleFiles(){
  if(location.protocol==='file:')return null;
  if(sampleListCache&&Date.now()-sampleListCache.t<60000)return sampleListCache.res;
  let res=null;
  for(let i=0;!res&&i<SAMPLE_DIRS.length;i++)res=(await listViaIndexPage(SAMPLE_DIRS[i]))||(await listViaFolderManifest(SAMPLE_DIRS[i]));
  if(res)res.files.sort(natCmp);
  sampleListCache={t:Date.now(),res};
  return res;
}
const dlgS=$('#dlgSamples');
let smpFiles=[];
async function openSamples(){
  showDlg(dlgS);
  $('#smpNote').textContent='';
  $('#smpList').innerHTML='<p class="note">Json/sample フォルダーを調べています…</p>';
  const res=await listSampleFiles();
  smpFiles=res?res.files.map(f=>({name:f.name,url:f.url,title:'',info:'',text:null,bad:false})):[];
  let h='';
  if(smpFiles.length){
    $('#smpNote').textContent='index.html と同じ場所の「Json/'+res.dir+'」フォルダーにある .json を、すべて表示しています（'+smpFiles.length+'件）。名前はJSONの中のプロジェクト名です。';
    h=smpFiles.map((f,i)=>'<button type="button" class="smpitem" data-i="'+i+'"><b>'+esc(f.name.replace(/\.json$/i,''))+'</b><small>'+esc(f.name)+' ・ 読み込み中…</small></button>').join('');
  }else if(res){
    $('#smpNote').textContent='「Json/'+res.dir+'」フォルダーに .json がありません。';
  }else{
    $('#smpNote').textContent='「Json/sample」フォルダーの中身を取得できませんでした。index.html と同じ場所に Json/sample フォルダーがあり、サーバーがフォルダーの一覧を返す必要があります（ローカルサーバーなど）。一覧を返さないサーバー（GitHub Pages など）では、Json/sample/index.json にファイル名の並びを置くと表示できます。内蔵のサンプルは使えます。';
  }
  h+='<button type="button" class="smpitem" data-builtin="1"><b>内蔵サンプル（Ushiokawa）</b><small>このファイルに埋め込んである予備のサンプルです</small></button>';
  $('#smpList').innerHTML=h;
  // 各ファイルの中のプロジェクト名を読んで、一覧を更新する（同時に4つまで）
  let next=0;
  const worker=async()=>{
    while(next<smpFiles.length){
      const i=next++,f=smpFiles[i];
      try{
        f.text=await fetchText(f.url,6000);
        const o=JSON.parse(f.text);
        if(!isProjectLike(o))throw new Error('format');
        f.title=(o.name!=null?String(o.name).trim():'');
        f.info=(Array.isArray(o.lines)?o.lines.length:0)+'路線・'+(Array.isArray(o.stations)?o.stations.length:0)+'駅';
      }catch(_){f.bad=true;}
      const b=$('#smpList button[data-i="'+i+'"]');
      if(!b)continue;
      b.innerHTML='<b>'+esc(f.title||f.name.replace(/\.json$/i,''))+'</b><small>'+esc(f.name)+(f.bad?' ・ 読み込めない形式です':' ・ '+esc(f.info))+'</small>';
      if(f.bad)b.disabled=true;
    }
  };
  await Promise.all([worker(),worker(),worker(),worker()]);
}
$('#smpList').addEventListener('click',async e=>{
  const b=e.target.closest('button.smpitem');if(!b||b.disabled)return;
  if(b.dataset.builtin){guarded(()=>{hideDlg(dlgS);loadSample();});return;}
  const f=smpFiles[+b.dataset.i];if(!f)return;
  b.disabled=true;
  try{
    const txt=f.text||await fetchText(f.url,6000);
    let go=true;if(isDirty()){const r=await askUnsaved();if(r==='cancel')go=false;else if(r==='save')await saveProject();}
    if(go&&importText(txt)){curFile=null;updateProjName();hideDlg(dlgS);}
  }catch(_){toast('取得できませんでした: '+f.name);}
  b.disabled=false;
});
$('#smpClose').addEventListener('click',()=>hideDlg(dlgS));

/* ---- board settings dialog ---- */
const dlgB=$('#dlgBoard'),boardBody=$('#boardBody');
function renderBoard(){
  const S=state.s,bp=(k,label,v)=>'<label class="chk"><input type="checkbox" data-bp="'+k+'"'+(v?' checked':'')+'> '+label+'</label>';
  let h='<section class="bsec"><h3>プロジェクト</h3><div class="row" style="grid-template-columns:96px 1fr"><label>プロジェクト名</label>'+inTxt('proj.name',state.name||'',{ph:'例: 牛尾川線'})+'</div><p class="note">ファイル名とは別に、JSONの中に保存されます。サンプルの一覧には、この名前が出ます。</p></section>';
  h+=designHTML();
  h+='<section class="bsec"><h3>台紙サイズ</h3>'+inChk('S.canvasFixed',S.canvasFixed,'サイズを固定する')
    +(S.canvasFixed?'<div class="g2">'+fld('幅',inNum('S.canvasW',S.canvasW,{min:10}))+fld('高さ',inNum('S.canvasH',S.canvasH,{min:10}))+'</div>':'<p class="note">内容に合わせて自動的に決まります。</p>')
    +'<div class="presets">'+[['Full HD 1920×1080',1920,1080],['HD 1280×720',1280,720],['4K 3840×2160',3840,2160],['正方形 1080×1080',1080,1080]].map(q=>'<button type="button" class="mini" data-bsize="'+q[1]+'x'+q[2]+'">'+q[0]+'</button>').join('')+'</div>'
    +'<p class="note">固定すると、この範囲の外は書き出しで切れます。</p></section>';
  h+='<section class="bsec"><h3>全体サイズ</h3><div class="row" style="grid-template-columns:96px 1fr"><label>サイズ (%)</label>'+inNum('S.scale',Math.round(S.scale*100),{min:20,max:500,step:5})+'</div><p class="note">駅・線・文字の基準の大きさを、比率そのままに拡大縮小します。</p><div class="fonts"><span>英語</span><b style="font-family:Sen,sans-serif">Sen</b><span>日本語</span><b style="font-family:\'Sawarabi Gothic\',sans-serif">Sawarabi Gothic</b></div></section>';
  h+='<section class="bsec"><h3>吸着・表示</h3>'+bp('snap','吸着する（路線を引く・駅を置くときは、Altを押している間だけ外せます）',snapOn)
    +'<div class="row gridrow"><label>グリッド (px)</label>'+inSeg('S.grid',[[1,'1'],[2.5,'2.5'],[5,'5'],[10,'10'],[20,'20']],S.grid,true)+'</div>'
    +bp('showGrid','グリッド表示（標準駅間隔の40pxを基準に線で表示。半分の20pxは薄く表示。路線モードでは変わりません）',prefs.showGrid)
    +bp('showGuides','ガイド表示（吸着したとき、他の駅や線とそろうと赤い線を出す）',prefs.showGuides)+'</section>';
  h+='<section class="bsec"><h3>背景色</h3><div class="row"><label>色</label>'+inCol('S.bg',S.bg)+'</div>'+swatchRow('S.bg',S.bg)+inChk('S.transparent',S.transparent,'透明にする（書き出し時）')+'</section>';
  boardBody.innerHTML=h;
}
function openBoard(){renderBoard();showDlg(dlgB);}
boardBody.addEventListener('input',e=>{
  const el=e.target;
  if(el.dataset.bp){if(el.dataset.bp==='snap')snapOn=el.checked;else prefs[el.dataset.bp]=el.checked;savePrefs();requestRender();return;}
  if(!el.dataset.a)return;
  const path=el.dataset.a;
  if(el.type==='checkbox'){setField(path,el.checked);commit(path);renderBoard();return;}
  if(el.tagName==='SELECT'){setField(path,el.dataset.t==='n'?parseFloat(el.value):el.value);commit(path);return;}
  if(el.type==='number'){const v=parseFloat(el.value);if(!Number.isFinite(v))return;setField(path,v);commit(path);return;}
  setField(path,el.value);commit(path);
});
boardBody.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.act==='design'){applyDesign(b.dataset.v);renderBoard();return;}
  if(b.dataset.bsize){const [w,h]=b.dataset.bsize.split('x').map(Number),S=state.s;S.canvasFixed=true;S.canvasW=w;S.canvasH=h;commit('board');fit();renderBoard();requestRender();return;}
  if(b.dataset.a){const v=b.dataset.t==='n'?parseFloat(b.dataset.v):b.dataset.v;setField(b.dataset.a,v);commit(b.dataset.a);renderBoard();}
});
$('#boardClose').addEventListener('click',()=>hideDlg(dlgB));
$('#boardReset').addEventListener('click',()=>{
  const cw=state.s.canvasFixed,fw=state.s.canvasW,fh=state.s.canvasH;
  const fm=state.s.format,tb=state.s.tb,tbx=state.s.tbx,coOrder=state.s.coOrder;state.s=Object.assign({},FORMAT,{format:fm,canvasFixed:cw,canvasW:fw,canvasH:fh,design:'',tb,tbx,coOrder,coHidden:state.s.coHidden,lgHidden:state.s.lgHidden,ctx:state.s.ctx});state.s.grid=FORMATS[fm].grid;applyScale(state.s);
  commit();renderBoard();renderInspector();requestRender();toast('ボード設定を初期値に戻しました');
});

$('#toolopts').addEventListener('click',e=>{
  const b=e.target.closest('button[data-lanes]');
  if(b){prefs.lanes=+b.dataset.lanes;savePrefs();updateToolOpts();return;}
  const mb=e.target.closest('button[data-member]');
  if(mb){prefs.member=mb.dataset.member==='near'?'near':'none';savePrefs();updateToolOpts();return;}
  const h=e.target.closest('button[data-hub]');
  if(h){if(h.dataset.hub==='x')prefs.hubX=+h.dataset.n;else prefs.hubY=+h.dataset.n;savePrefs();updateToolOpts();}
});
$('#toolopts').addEventListener('input',e=>{
  const el=e.target;
  if(el.classList&&el.classList.contains('lanerange')){   // 置くときのレーン数（スライダー）
    const k=el.dataset.lk.split(':')[1],v=clamp(parseInt(el.value,10)||1,1,LANE_SLIDER_MAX);
    if(k==='lanes')prefs.lanes=v;else if(k==='hubX')prefs.hubX=v;else if(k==='hubY')prefs.hubY=v;
    savePrefs();const o=el.nextElementSibling;if(o)o.textContent=String(v);el.setAttribute('aria-valuetext',v+'本');return;
  }
  if(el.id==='optManual'){prefs.manualLanes=el.checked;savePrefs();updateToolOpts();return;}
  if(el.id==='optLanes'){const v=parseInt(el.value,10);if(Number.isFinite(v)){prefs.lanes=clamp(v,1,MAXL);savePrefs();}}
  if(el.id==='optHX'){const v=parseInt(el.value,10);if(Number.isFinite(v)){prefs.hubX=clamp(v,1,MAXL);savePrefs();}}
  if(el.id==='optHY'){const v=parseInt(el.value,10);if(Number.isFinite(v)){prefs.hubY=clamp(v,1,MAXL);savePrefs();}}
});
cv.addEventListener('pointerdown',onDown);
cv.addEventListener('pointermove',onMove);
cv.addEventListener('pointerup',onUp);
cv.addEventListener('pointercancel',onCancel);
cv.addEventListener('pointerleave',onLeave);
// §21.4 右クリックメニュー（複製・削除・ロック・プロパティ・所属確認・同じ種類の中での描画順）
cv.addEventListener('contextmenu',e=>{
  e.preventDefault();
  if(drawing)return;
  const p=evWorld(e);hitAny=true;let o;try{o=hitTest(p,8);}finally{hitAny=false;}
  if(o){const key=o.k+':'+o.id;if(!sel.has(key)){sel=new Set([key]);selVi=-1;selSeg=null;selWhole=true;onSelChange();}}
  if(!sel.size)return;
  openCtxMenu(e.clientX,e.clientY);
});
// 右クリックメニューの項目（「設定 → 右クリックメニューの設定」で入れ替え・外す・追加。保存データに入る）
const CTX_ITEMS=[
  {id:'qedit',t:'その場で編集',c:'qedit'},
  {id:'dup',t:'複製',c:'dup',k:'Ctrl+D'},
  {id:'del',t:'削除',c:'del',k:'Delete'},
  {id:'copy',t:'コピー',c:'copy',k:'Ctrl+C'},
  {id:'paste',t:'貼り付け',c:'paste',k:'Ctrl+V'},
  {id:'lock',t:l=>l?'ロックを解除':'ロック',c:'lock',label:'ロック／解除'},
  {id:'props',t:'プロパティ',c:'props'},
  {id:'detail',t:'詳細…',c:'detailwin'},
  {id:'reset',t:'デフォルトに戻す…',c:'resetdlg'},
  {id:'belong',t:'所属確認',c:'belong'},
  {id:'zsel',t:'選択をズーム',c:'zsel'},
  {id:'z:top',t:'最前面へ',c:'z:top',z:1},{id:'z:up',t:'前面へ',c:'z:up',z:1},{id:'z:down',t:'背面へ',c:'z:down',z:1},{id:'z:bottom',t:'最背面へ',c:'z:bottom',z:1}
];
const CTX_DEFAULT=['dup','del','lock','-','props','belong','reset','-','z:top','z:up','z:down','z:bottom'];
function ctxLayout(){const v=state.s&&state.s.ctx;return Array.isArray(v)&&v.length?v.filter(x=>x==='-'||CTX_ITEMS.some(i=>i.id===x)):CTX_DEFAULT;}
let ctxDraft=null;
function openCtxEdit(){ctxDraft=ctxLayout().slice();renderCtxEdit();showDlg($('#dlgCtx'));}
function ctxLabel(id){if(id==='-')return '――― 区切り線 ―――';const it=CTX_ITEMS.find(x=>x.id===id);return it?(it.label||it.t):id;}
function renderCtxEdit(){
  const off=CTX_ITEMS.filter(i=>!ctxDraft.includes(i.id)).map(i=>i.id).concat(['-']);
  $('#ctxList').innerHTML='<p class="note" style="margin:0 0 4px">右クリックしたときに上から並ぶ順です。</p>'
    +ctxDraft.map((id,i)=>'<div class="tberow"><span class="nm">'+esc(ctxLabel(id))+'</span><button type="button" class="mini" data-cx="up" data-i="'+i+'"'+(i?'':' disabled')+' aria-label="前へ">↑</button><button type="button" class="mini" data-cx="down" data-i="'+i+'"'+(i<ctxDraft.length-1?'':' disabled')+' aria-label="後ろへ">↓</button><button type="button" class="mini" data-cx="rm" data-i="'+i+'">外す</button></div>').join('')
    +'<p class="note" style="margin:8px 0 4px">追加できるもの</p>'+off.map(id=>'<div class="tberow"><span class="nm">'+esc(ctxLabel(id))+'</span><button type="button" class="mini" data-cx="add" data-id="'+id+'">追加</button></div>').join('');
}
function applyCtxDraft(){state.s.ctx=JSON.stringify(ctxDraft)===JSON.stringify(CTX_DEFAULT)?null:ctxDraft.slice();commit('ctx');}
function openCtxMenu(x,y){
  closeMenu();
  const keys=[...sel],kinds=new Set(keys.map(k=>k.split(':')[0])),one=kinds.size===1;
  const locked=keys.every(k=>{const o=getObj(k);return o&&o.obj.lock;});
  const items=ctxLayout().map(id=>id==='-'?'-':CTX_ITEMS.find(x=>x.id===id)).filter(Boolean).map(it=>it==='-'?'-':Object.assign({},it,{t:typeof it.t==='function'?it.t(locked):it.t,dis:it.z?()=>!one:it.dis}));
  while(items[0]==='-')items.shift();while(items.at(-1)==='-')items.pop();
  const pop=document.createElement('div');pop.className='menupop';pop.setAttribute('role','menu');pop.id='ctxMenu';
  pop.innerHTML=items.map(it=>it==='-'?'<hr>':'<button type="button" role="menuitem" data-c="'+it.c+'"'+((it.dis&&it.dis())?' disabled title="描画順は同じ種類のものだけで変えられます"':'')+'><span class="mk"></span><span class="mt">'+it.t+'</span><span class="mk2">'+(it.k||'')+'</span></button>').join('');
  document.body.appendChild(pop);popEl=pop;
  const u=uiScale();pop.style.transformOrigin='top left';pop.style.transform='scale('+u+')';
  const r=pop.getBoundingClientRect();
  pop.style.left=Math.max(6,Math.min(x,innerWidth-r.width-6))+'px';pop.style.top=Math.max(6,Math.min(y,innerHeight-r.height-6))+'px';
}
function toggleLock(){
  if(!sel.size){toast('ロックするものを選んでください');return;}
  const objs=[...sel].map(getObj).filter(Boolean),on=!objs.every(o=>o.obj.lock);
  for(const o of objs)o.obj.lock=on;
  commit();onSelChange();renderLayers();
  toast(on?(objs.some(o=>o.k==='line')?'ロックしました（路線は配下の駅もまとめてロック）':'ロックしました'):'ロックを解除しました');
}
function showProps(){
  if(isPhoneUI()){openQE(0,0,true);return;}   // スマートフォンは右側パネルがないので、編集のダイアログを開く
  const side=$('#side');if(side&&side.hidden){try{runCmd('show:side');}catch(_){}}
  const pa=$('#propArea');if(pa){pa.scrollTop=0;pa.classList.remove('flash');void pa.offsetWidth;pa.classList.add('flash');const f=pa.querySelector('input,button');if(f)try{f.focus({preventScroll:true});}catch(_){}}
}
function showBelong(){
  const o=singleSel();
  if(!o){toast(sel.size+'個を選んでいます。所属確認は1つだけ選んだときに使えます');return;}
  if(o.k==='st'){const ls=(o.obj.lineIds||[]).map(getL).filter(Boolean);toast(ls.length?'所属路線: '+ls.map(lineLabel).join('、'):'どの路線にも所属していません');}
  else if(o.k==='line'){const ss=state.stations.filter(s=>(s.lineIds||[]).includes(o.id));const P=o.obj.parent!=null?getL(o.obj.parent):null;toast((o.obj.company?'鉄道会社: '+o.obj.company+'　':'')+(P?'本線: '+lineLabel(P)+'　':'')+'所属駅: '+(ss.length?ss.length+'駅（'+ss.slice(0,6).map(s=>s.text||'無名').join('、')+(ss.length>6?'…':'')+'）':'なし'));}
  else if(o.k==='img')toast('画像は路線・駅とは別のレイヤーです');
  else toast('文字はどこにも所属しません');
}
// §19 描画順は同じ種類の中だけで変える（文字→駅→路線→背景 の種類の順は変えない）
function zOrderSel(how){
  const keys=[...sel],kinds=new Set(keys.map(k=>k.split(':')[0]));
  if(kinds.size!==1){toast('描画順は、同じ種類のものだけを選んで変えてください');return;}
  const kind=[...kinds][0],map={top:'front',up:'up',down:'down',bottom:'back'}[how];
  if(!map)return;
  if(kind==='line'){
    const ids=keys.map(k=>+k.slice(5));
    const order=lineOrder(state).filter(L=>ids.includes(L.id));
    (map==='front'||map==='down'?order:order.slice().reverse()).forEach(L=>reorderLine(L.id,map));
  }else{
    const arr=kind==='st'?state.stations:kind==='text'?state.texts:state.images.slice().sort((a,b)=>a.z-b.z);
    const pick=arr.filter(o=>sel.has(kind+':'+o.id)),rest=arr.filter(o=>!sel.has(kind+':'+o.id));
    let out;
    if(map==='front')out=rest.concat(pick);
    else if(map==='back')out=pick.concat(rest);
    else{
      out=arr.slice();
      const idx=pick.map(o=>out.indexOf(o)).sort((a,b)=>map==='up'?b-a:a-b);
      for(const i of idx){const j=map==='up'?i+1:i-1;if(j<0||j>=out.length||pick.includes(out[j]))continue;[out[i],out[j]]=[out[j],out[i]];}
    }
    if(kind==='st')state.stations=out;else if(kind==='text')state.texts=out;else{out.forEach((m,i)=>m.z=(i+1)*10);}
  }
  commit();onSelChange();renderLayers();
  toast({front:'最前面',up:'1つ前面',down:'1つ背面',back:'最背面'}[map]+'にしました');
}
cv.addEventListener('wheel',onWheel,{passive:false});


/* ================= §3.2／§18 レイヤーパネル ================= */
// 並び順（lo）は描画順（z）とは別に持つ（§19）。路線＝親、所属駅＝子。画像は路線の階層とは別。開閉の状態は保存しない
const lyrOpen=new Set();          // 開いている路線（所属駅を表示）
const coClosed=new Set();         // 閉じている会社グループ
let lyrEdit=null,lyrDrag=null;
const ICON_EYE='<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
const ICON_EYEOFF='<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 5.6A10 10 0 0112 5.5c6.4 0 10 6.5 10 6.5a17 17 0 01-3.2 3.9M6.2 6.9A17 17 0 002 12s3.6 6.5 10 6.5a9.6 9.6 0 004.3-1"/></svg>';
const ICON_LOCK='<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';
const ICON_UNLOCK='<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 017.6-1.7"/></svg>';
function lyrSorted(arr){arr.forEach((o,i)=>{if(!Number.isFinite(o.lo))o.lo=(i+1)*10;});return arr.slice().sort((a,b)=>a.lo-b.lo);}
// 鉄道会社＝レイヤーのグループ。グループの並び（coOrder）は、キャンバス内の路線一覧の見出しの並びにもそのまま使う。路線のない会社も残せる
function coList(){const o=(state.s.coOrder||[]).filter((c,i,a)=>c&&a.indexOf(c)===i);for(const L of lyrSorted(state.lines)){const c=(L.company||'').trim();if(c&&!o.includes(c))o.push(c);}return o;}
function coLines(c){return lyrSorted(state.lines).filter(L=>(L.company||'').trim()===c);}
function renderLayers(){
  const el=document.getElementById('lyrBody');if(!el)return;
  if(lyrEdit&&el.contains(document.activeElement))return;
  const S=state.s,top=el.scrollTop;
  const btns=(on,lk,mv)=>(mv?'<button type="button" class="ic mv" data-lmv="-1" title="上へ" aria-label="上へ">↑</button><button type="button" class="ic mv" data-lmv="1" title="下へ" aria-label="下へ">↓</button>':'')
    +'<button type="button" class="ic" data-lvis aria-pressed="'+on+'" title="'+(on?'非表示にする':'表示する')+'" aria-label="'+(on?'非表示にする':'表示する')+'">'+(on?ICON_EYE:ICON_EYEOFF)+'</button>'
    +'<button type="button" class="ic" data-llock aria-pressed="'+lk+'" title="'+(lk?'ロックを解除':'ロック')+'" aria-label="'+(lk?'ロックを解除':'ロック')+'">'+(lk?ICON_LOCK:ICON_UNLOCK)+'</button>';
  const row=(key,cls,inner,o,extra)=>'<div class="lyr'+(cls?' '+cls:'')+(sel.has(key)?' sel':'')+(o.hidden?' off':'')+'" role="treeitem" data-lk="'+key+'"'+(extra||'')+'>'+inner+btns(!o.hidden,!!o.lock,true)+'</div>';
  const lineRow=(L,depth)=>{
    const key='line:'+L.id,open=lyrOpen.has(L.id),kids=state.stations.filter(s=>(s.lineIds||[]).includes(L.id));
    const name=lyrEdit===key?'<input type="text" data-lname value="'+esc(L.name||'')+'" aria-label="路線名">':esc(lineLabel(L));
    let h=row(key,depth?'in1':'',(kids.length?'<button type="button" class="car" data-lcar aria-expanded="'+open+'" aria-label="所属駅を'+(open?'折りたたむ':'展開')+'">▶</button>':'<span style="width:18px;flex:none"></span>')
      +'<i class="chip" style="background:'+esc(L.color||S.lineColor)+'"></i><span class="nm" title="ダブルクリックで名前を変更">'+name+'</span>',L,' draggable="true" aria-expanded="'+open+'"');
    if(open)for(const s of kids)h+=row('st:'+s.id,depth?'in2':'child','<span class="nm">'+esc(s.text||'（名前なし）')+(s.kind==='hub'?' <small class="note">ハブ</small>':'')+'</span>',s);
    return h;
  };
  let h='<div class="lyrgrp lyrhd" data-cohead="">路線（会社なし）</div>';
  const free=lyrSorted(state.lines).filter(L=>!(L.company||'').trim());
  if(!free.length&&!coList().length)h+='<p class="note" style="margin:2px 10px">路線はまだありません</p>';
  for(const L of free)h+=lineRow(L,0);
  for(const c of coList()){
    const ls=coLines(c),open=!coClosed.has(c),allHid=ls.length>0&&ls.every(L=>L.hidden),allLk=ls.length>0&&ls.every(L=>L.lock),key='co:'+c;
    const name=lyrEdit===key?'<input type="text" data-cname value="'+esc(c)+'" aria-label="会社名">':esc(c)+' <small class="note">'+ls.length+'路線</small>';
    h+='<div class="lyr grp'+(allHid?' off':'')+'" role="treeitem" data-co="'+esc(c)+'" draggable="true" aria-expanded="'+open+'"><button type="button" class="car" data-cocar aria-expanded="'+open+'" aria-label="'+(open?'折りたたむ':'展開')+'">▶</button><span class="nm" title="ダブルクリックで会社名を変更">'+name+'</span>'
      +'<button type="button" class="ic mv" data-comv="-1" title="上へ" aria-label="上へ">↑</button><button type="button" class="ic mv" data-comv="1" title="下へ" aria-label="下へ">↓</button>'
      +'<button type="button" class="ic" data-covis aria-pressed="'+!allHid+'" title="会社の路線をまとめて'+(allHid?'表示':'非表示')+'">'+(allHid?ICON_EYEOFF:ICON_EYE)+'</button>'
      +'<button type="button" class="ic" data-colock aria-pressed="'+allLk+'" title="会社の路線をまとめて'+(allLk?'ロック解除':'ロック')+'">'+(allLk?ICON_LOCK:ICON_UNLOCK)+'</button>'
      +'<button type="button" class="ic" data-codel title="グループを解除（路線は「会社なし」へ）" aria-label="グループを解除">×</button></div>';
    if(open){if(!ls.length)h+='<p class="note in1" style="margin:2px 0 2px 30px">路線をここへドラッグ</p>';for(const L of ls)h+=lineRow(L,1);}
  }
  const lone=state.stations.filter(s=>!(s.lineIds||[]).length);
  if(lone.length){h+='<div class="lyrgrp">所属なしの駅</div>';for(const s of lone)h+=row('st:'+s.id,'','<span class="nm">'+esc(s.text||'（名前なし）')+'</span>',s);}
  if((state.dts||[]).length){h+='<div class="lyrgrp">複線化</div>';for(const d of state.dts)h+=row('dt:'+d.id,'','<span class="nm">複線化（'+(d.lanes||1)+'レーン）</span>',d);}
  if(state.texts.length){h+='<div class="lyrgrp">文字</div>';for(const t of state.texts)h+=row('text:'+t.id,'','<span class="nm">'+esc(t.text||'（空の文字）')+'</span>',t);}
  h+='<div class="lyrgrp">画像（背景・すべての路線の下）</div>';
  const ims=lyrSorted(state.images||[]);
  if(!ims.length)h+='<p class="note" style="margin:2px 10px">画像はまだありません（右上の＋から追加）</p>';
  for(const m of ims)h+=row('img:'+m.id,'','<span class="nm">'+esc(m.name||'画像')+'</span>',m,' draggable="true"');
  el.innerHTML=h;el.scrollTop=top;
  const inp=el.querySelector('input[data-lname],input[data-cname]');if(inp){inp.focus();inp.select();}
}
function lyrObj(rowEl){const k=rowEl&&rowEl.dataset.lk;return k?getObj(k):null;}
function collapseLayers(){lyrOpen.clear();renderLayers();}
function toggleLayers(){
  const lay=$('#layers');
  if(matchMedia('(max-width:860px)').matches){const open=!lay.classList.contains('open');lay.classList.toggle('open',open);if(open){collapseLayers();}return;}
  prefs.view.layers=prefs.view.layers===false;savePrefs();applyView();
  if(prefs.view.layers!==false)collapseLayers();   // §3.2 レイヤーを再表示したときは、全路線を折りたたむ
}
// 会社グループの操作
function addCompany(){
  const have=coList();let n=1,name;do{name='新しい会社'+(n>1?n:'');n++;}while(have.includes(name));
  state.s.coOrder=have.concat(name);commit('co');lyrEdit='co:'+name;renderLayers();
}
function renameCompany(oldN,newN){
  newN=(newN||'').trim().slice(0,40);
  if(!newN||newN===oldN){renderLayers();return;}
  if(coList().includes(newN)){toast('同じ名前の会社があります（路線をドラッグすると移せます）');renderLayers();return;}
  for(const L of state.lines)if((L.company||'').trim()===oldN)L.company=newN;
  state.s.coOrder=coList().map(c=>c===oldN?newN:c);
  if(state.s.coHidden)state.s.coHidden=state.s.coHidden.map(c=>c===oldN?newN:c);
  commit('co');onSelChange();
}
function deleteCompany(c){
  const ls=coLines(c);for(const L of ls)L.company='';
  state.s.coOrder=coList().filter(x=>x!==c);
  if(state.s.coHidden)state.s.coHidden=state.s.coHidden.filter(x=>x!==c);
  commit('co');onSelChange();toast('「'+c+'」のグループを解除しました（'+ls.length+'路線は「会社なし」へ。元に戻すで戻せます）');
}
function moveCompany(c,dir){const o=coList(),i=o.indexOf(c),j=i+dir;if(i<0||j<0||j>=o.length)return;[o[i],o[j]]=[o[j],o[i]];state.s.coOrder=o;commit('co');renderLayers();requestRender();}
function setLineCompany(L,c){L.company=c||'';if(c&&!coList().includes(c))state.s.coOrder=coList().concat(c);}
{
  const body=$('#lyrBody');
  $('#lyrClose').addEventListener('click',()=>{const lay=$('#layers');if(lay.classList.contains('open'))lay.classList.remove('open');else{prefs.view.layers=false;savePrefs();applyView();}});
  $('#lyrCollapse').addEventListener('click',collapseLayers);
  $('#lyrAddCo').addEventListener('click',addCompany);
  // 右上の＋: 追加するレイヤーの種類を選ぶ（今回は画像レイヤーだけ）
  $('#lyrAdd').addEventListener('click',()=>showDlg($('#dlgLyrAdd')));
  $('#lyrAddClose').addEventListener('click',()=>hideDlg($('#dlgLyrAdd')));
  $('#dlgLyrAdd').addEventListener('click',e=>{const b=e.target.closest('[data-lyradd]');if(!b)return;hideDlg($('#dlgLyrAdd'));if(b.dataset.lyradd==='image')$('#imgPick').click();});
  $('#lyrBtn').addEventListener('click',toggleLayers);
  /* スマートフォン：作成ツールの列が横にはみ出しているとき、続きがある側に「›」「‹」を出す */
  (()=>{
    const pal=document.getElementById('palette');if(!pal)return;
    const upd=()=>{const max=pal.scrollWidth-pal.clientWidth;pal.classList.toggle('more-l',max>1&&pal.scrollLeft>1);pal.classList.toggle('more-r',max>1&&pal.scrollLeft<max-1);};
    pal.addEventListener('scroll',upd,{passive:true});addEventListener('resize',upd);
    if(window.ResizeObserver)new ResizeObserver(upd).observe(pal);
    upd();
  })();
  // 名前のダブルクリック: 1回目のクリックで一覧が描き直されてもよいように、同じ行の名前を0.45秒以内に2回押したら編集にする
  let lyrTap=null;
  body.addEventListener('click',e=>{
    {
      const nm=e.target.closest('.nm'),row=e.target.closest('.lyr');
      if(nm&&row&&!e.target.closest('input')){
        const key=row.classList.contains('grp')?'co:'+row.dataset.co:row.dataset.lk,now=performance.now();
        if(lyrTap&&lyrTap.k===key&&now-lyrTap.t<450&&(key.startsWith('co:')||key.startsWith('line:'))){lyrTap=null;lyrEdit=key;renderLayers();return;}
        lyrTap={k:key,t:now};
      }else lyrTap=null;
    }
    const g=e.target.closest('.lyr.grp');
    if(g){
      const c=g.dataset.co,ls=coLines(c);
      if(e.target.closest('[data-cocar]')){if(coClosed.has(c))coClosed.delete(c);else coClosed.add(c);renderLayers();return;}
      if(e.target.closest('[data-covis]')){const show=ls.every(L=>L.hidden);for(const L of ls)L.hidden=!show;if(!show)for(const L of ls)sel.delete('line:'+L.id);ssStamp++;commit('lvis');if(show)lyrOpen.clear();onSelChange();return;}
      if(e.target.closest('[data-colock]')){const on=!ls.every(L=>L.lock);for(const L of ls)L.lock=on;commit('llock');onSelChange();toast(on?'「'+c+'」の路線をまとめてロックしました':'ロックを解除しました');return;}
      if(e.target.closest('[data-codel]')){deleteCompany(c);return;}
      const mv=e.target.closest('[data-comv]');if(mv){moveCompany(c,+mv.dataset.comv);return;}
      if(e.target.closest('input'))return;
      const keys=ls.filter(L=>!L.hidden).map(L=>'line:'+L.id);   // 会社をクリック＝その会社の路線をまとめて選ぶ
      if(keys.length){sel=new Set(keys);selVi=-1;selSeg=null;selWhole=true;selCx=null;onSelChange();revealSel();}
      return;
    }
    const r=e.target.closest('.lyr');if(!r)return;
    const o=lyrObj(r);if(!o)return;
    if(e.target.closest('[data-lcar]')){if(lyrOpen.has(o.id))lyrOpen.delete(o.id);else lyrOpen.add(o.id);renderLayers();return;}
    if(e.target.closest('[data-lvis]')){
      const show=!!o.obj.hidden;o.obj.hidden=!show;
      if(!show)sel.delete(r.dataset.lk);
      ssStamp++;commit('lvis');if(show)lyrOpen.clear();   // §18.3 再表示したときは全路線を折りたたむ
      onSelChange();return;
    }
    if(e.target.closest('[data-llock]')){o.obj.lock=!o.obj.lock;commit('llock');onSelChange();toast(o.obj.lock?(o.k==='line'?'ロックしました（配下の駅もまとめてロック）':'ロックしました'):'ロックを解除しました');return;}
    const mv=e.target.closest('[data-lmv]');if(mv){lyrMove(o,+mv.dataset.lmv);return;}
    if(e.target.closest('input'))return;
    if(o.obj.hidden){toast('非表示のものは選べません。目のボタンで表示してください');return;}
    const key=r.dataset.lk;
    if(e.shiftKey||e.metaKey||e.ctrlKey){if(sel.has(key))sel.delete(key);else sel.add(key);}else sel=new Set([key]);
    selVi=-1;selSeg=null;selWhole=true;selCx=null;onSelChange();revealSel();
    const lay=$('#layers');if(lay.classList.contains('open')&&!(e.shiftKey||e.metaKey||e.ctrlKey))lay.classList.remove('open');
  });
  body.addEventListener('dblclick',e=>{
    if(lyrEdit||e.target.closest('input'))return;   // クリック2回の判定ですでに編集中
    const g=e.target.closest('.lyr.grp');if(g&&e.target.closest('.nm')){lyrEdit='co:'+g.dataset.co;renderLayers();return;}
    const r=e.target.closest('.lyr');const o=lyrObj(r);if(o&&o.k==='line'&&e.target.closest('.nm')){lyrEdit=r.dataset.lk;renderLayers();}
  });
  const endEdit=(ok)=>{
    const inp=body.querySelector('input[data-lname],input[data-cname]');if(!inp||!lyrEdit)return;
    const key=lyrEdit,v=inp.value;lyrEdit=null;
    if(key.startsWith('co:')){if(ok)renameCompany(key.slice(3),v);else renderLayers();return;}
    const o=getObj(key);if(ok&&o&&o.obj.name!==v){o.obj.name=v;commit('lname');onSelChange();}else renderLayers();
  };
  body.addEventListener('keydown',e=>{if(!e.target.matches('input[data-lname],input[data-cname]'))return;if(e.key==='Enter'){e.preventDefault();endEdit(true);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();endEdit(false);}});
  body.addEventListener('focusout',e=>{if(e.target.matches('input[data-lname],input[data-cname]'))setTimeout(()=>endEdit(true),0);});
  // ドラッグ: 路線→路線（並べ替え・その会社へ）／路線→会社の見出し（その会社へ）／路線→「会社なし」（グループから外す）／会社→会社（会社の並べ替え）／画像→画像
  const clr=()=>body.querySelectorAll('.dropt,.dropb,.dropin').forEach(x=>x.classList.remove('dropt','dropb','dropin'));
  const target=e=>e.target.closest('.lyr[draggable="true"],.lyrhd');
  const okDrop=(src,t)=>{if(!t||!src)return false;const sk=src.split(':')[0];if(sk==='co')return !!(t.dataset.co!=null&&t.classList.contains('grp'));if(sk==='line')return t.classList.contains('grp')||t.classList.contains('lyrhd')||(t.dataset.lk||'').startsWith('line:');return (t.dataset.lk||'').split(':')[0]===sk;};
  body.addEventListener('dragstart',e=>{const r=e.target.closest('[draggable="true"]');if(!r){e.preventDefault();return;}lyrDrag=r.classList.contains('grp')?'co:'+r.dataset.co:r.dataset.lk;try{e.dataTransfer.setData('text/plain',lyrDrag);e.dataTransfer.effectAllowed='move';}catch(_){}});
  body.addEventListener('dragover',e=>{const t=target(e);if(!okDrop(lyrDrag,t))return;e.preventDefault();clr();if(lyrDrag.startsWith('line:')&&(t.classList.contains('grp')||t.classList.contains('lyrhd')))t.classList.add('dropin');else{const b=t.getBoundingClientRect();t.classList.add(e.clientY<b.top+b.height/2?'dropt':'dropb');}});
  body.addEventListener('dragleave',e=>{const t=target(e);if(t)t.classList.remove('dropt','dropb','dropin');});
  body.addEventListener('drop',e=>{
    const t=target(e);e.preventDefault();const src=lyrDrag;lyrDrag=null;clr();
    if(!okDrop(src,t))return;
    const b=t.getBoundingClientRect(),after=e.clientY>=b.top+b.height/2;
    if(src.startsWith('co:')){const o=coList(),c=src.slice(3),d=t.dataset.co;if(c===d)return;const rest=o.filter(x=>x!==c);rest.splice(rest.indexOf(d)+(after?1:0),0,c);state.s.coOrder=rest;commit('co');renderLayers();requestRender();return;}
    if(src.startsWith('line:')){
      const L=getL(+src.slice(5));if(!L)return;
      if(t.classList.contains('grp')){setLineCompany(L,t.dataset.co);coClosed.delete(t.dataset.co);commit('co');renderLayers();requestRender();toast(lineLabel(L)+'を「'+t.dataset.co+'」へ入れました');return;}
      if(t.classList.contains('lyrhd')){setLineCompany(L,'');commit('co');renderLayers();requestRender();toast(lineLabel(L)+'を会社のグループから外しました');return;}
      const D=getL(+t.dataset.lk.slice(5));if(!D||D===L)return;
      setLineCompany(L,(D.company||'').trim());lyrPlace(src,t.dataset.lk,after);requestRender();return;
    }
    if(src===t.dataset.lk)return;
    lyrPlace(src,t.dataset.lk,after);
  });
  body.addEventListener('dragend',()=>{lyrDrag=null;clr();});
}
function lyrList(kind){return lyrSorted(kind==='line'?state.lines:kind==='img'?state.images:[]);}
function lyrPlace(srcKey,dstKey,after){
  const kind=srcKey.split(':')[0],arr=lyrList(kind),s=getObj(srcKey),d=getObj(dstKey);
  if(!s||!d||!arr.length)return;
  const rest=arr.filter(o=>o!==s.obj),i=rest.indexOf(d.obj);
  rest.splice(after?i+1:i,0,s.obj);rest.forEach((o,j)=>o.lo=(j+1)*10);
  commit('lorder');renderLayers();
}
function lyrMove(o,dir){
  if(o.k!=='line'&&o.k!=='img'){
    const arr=o.k==='st'?state.stations:o.k==='dt'?state.dts:state.texts,i=arr.indexOf(o.obj),j=i+dir;
    if(j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]];commit('lorder');renderLayers();return;
  }
  // 路線は同じ会社の中で上下する
  const arr=o.k==='line'?lyrList('line').filter(L=>(L.company||'').trim()===(o.obj.company||'').trim()):lyrList(o.k),i=arr.indexOf(o.obj),j=i+dir;
  if(j<0||j>=arr.length)return;
  lyrPlace(o.k+':'+o.id,o.k+':'+arr[j].id,dir>0);
  requestRender();
}

/* ================= §3.5／§3.6 下部ツールバー（グループ・ドロップダウン・最大4×4のカスタマイズ） ================= */
const TB_ITEMS=[
  {id:'g:move',label:'選択・移動系',tools:['marquee','erase','pan']},
  {id:'g:line',label:'路線系',tools:['line','curve','branch','dt']},
  {id:'g:station',label:'駅',tools:['station','hub','link']},
  {id:'text',label:'文字',tools:['text']},
  {id:'g:image',label:'画像系',cmd:'image',icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17l5-5 4 4 3-3 4 4"/></svg>',short:'画像'},
  {id:'undo',label:'元に戻す',cmd:'undo'},
  {id:'redo',label:'やり直し',cmd:'redo'},
  {id:'dup',label:'複製',cmd:'dup'},
  {id:'del',label:'削除',cmd:'del'},
  {id:'copy',label:'コピー',cmd:'copy'},
  {id:'paste',label:'貼り付け',cmd:'paste'},
  {id:'layers',label:'レイヤー',cmd:'layers',icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4"/><path d="M4 16l8 4 8-4"/></svg>',short:'レイヤー'},
  {id:'fit',label:'全体を表示',cmd:'fit',icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',short:'全体'},
  {id:'zsel',label:'選択をズーム',cmd:'zsel',icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/><rect x="8" y="8" width="5" height="5" rx="1"/></svg>',short:'選択'}
];
const TB_DEFAULT=['g:move','g:line','g:station','text','g:image','undo','redo'];
const TB_MAX=16;
const tbCur={};
const TOOL_UI={};
for(const b of $$('.palette .tool[data-tool],.tbx .tool[data-tool]')){const svg=b.querySelector('svg'),sp=b.querySelector('span');TOOL_UI[b.dataset.tool]={icon:svg?svg.outerHTML:'',label:sp?sp.textContent:b.dataset.tool,title:b.title};}
const CMD_UI={};
for(const b of $$('.tbx .cmd[data-cmd]')){const svg=b.querySelector('svg'),sp=b.querySelector('span');CMD_UI[b.dataset.cmd]={icon:svg?svg.outerHTML:'',label:sp?sp.textContent:'',title:b.title};}
function tbLayout(){return (state.s&&state.s.tb)||TB_DEFAULT;}
function renderTB(){
  const el=document.getElementById('btb');if(!el)return;
  const sel0=TOOL_UI.select||{icon:'',label:'選択'};
  let h='<div class="bsel" role="group" aria-label="選択"><button class="tool" type="button" data-tbtool="select" aria-pressed="'+(tool==='select')+'" title="'+esc(sel0.title||'選択')+'">'+sel0.icon+'<span>'+esc(sel0.label)+'</span></button>'
    +'</div>';
  const kindH='<div class="bkind"><div class="seg" role="group" aria-label="選択する種類">'+[['all','全'],['st','駅'],['line','線'],['text','字']].map(([v,l])=>'<button type="button" data-selkind="'+v+'" aria-pressed="'+(selKind===v)+'" title="'+({all:'すべて',st:'駅だけ',line:'路線だけ',text:'文字だけ'}[v])+'を選ぶ">'+l+'</button>').join('')+'</div></div>';   // フィルタは右側
  const items=tbLayout().map(id=>TB_ITEMS.find(t=>t.id===id)).filter(Boolean);
  h+='<div class="bgrid" style="--tbc:'+Math.min(items.length,TB_MAX)+'">';
  for(const it of items){
    if(it.tools){
      const cur=it.tools.includes(tbCur[it.id])?tbCur[it.id]:it.tools[0],ui=TOOL_UI[cur]||{icon:'',label:cur},want=(tool==='line'?(lineCurve?'curve':lineBranch?'branch':'line'):tool);
      h+='<div class="bitem'+(it.tools.length>1?' grp':'')+'"><button class="tool" type="button" data-tbtool="'+cur+'" aria-pressed="'+(want===cur)+'" title="'+esc(ui.title||ui.label)+'">'+ui.icon+'<span>'+esc(ui.label)+'</span></button>'
        +(it.tools.length>1?'<button type="button" class="dd" data-tbdd="'+it.id+'" aria-haspopup="true" title="'+esc(it.label)+'のツールを切り替える" aria-label="'+esc(it.label)+'のツールを切り替える">▾</button>':'')+'</div>';
    }else{
      const ui=CMD_UI[it.cmd]||{icon:it.icon||'',label:it.short||it.label};
      const dis=(it.cmd==='undo'&&hist.i<=0)||(it.cmd==='redo'&&hist.i>=hist.s.length-1)||(it.cmd==='paste'&&!clipboard);
      h+='<div class="bitem"><button class="cmd" type="button" data-cmd="'+it.cmd+'" title="'+esc(ui.title||it.label)+'"'+(dis?' disabled':'')+'>'+(ui.icon||it.icon||'')+'<span>'+esc(ui.label||it.short||it.label)+'</span></button></div>';
    }
  }
  h+='</div>'+kindH+'<button type="button" class="mini tbedit" data-tbedit title="ツールバーの配置を変える（最大16個）">配置…</button>';
  el.innerHTML=h;
}
function setSelKind(k){
  selKind=['all','st','line','text'].includes(k)?k:'all';
  if(selKind!=='all'){const keep=new Set([...sel].filter(x=>x.startsWith(selKind+':')));if(keep.size!==sel.size){sel=keep;selVi=-1;selSeg=null;onSelChange();}}
  $$('#tbxKind [data-selkind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.selkind===selKind)));
  renderTB();toast({all:'すべての種類を選べます',st:'駅だけを選べます',line:'路線だけを選べます',text:'文字だけを選べます'}[selKind]);
}
$('#tbxQE').addEventListener('click',()=>{if(sel.size||selCx)openQE(qeLast.x,qeLast.y,true);else openQE(0,0,true,'opt');});
$('#tbxKind').addEventListener('click',e=>{const k=e.target.closest('[data-selkind]');if(k)setSelKind(k.dataset.selkind);});
$('#btb').addEventListener('click',e=>{
  const t=e.target.closest('[data-tbtool]');if(t){setTool(t.dataset.tbtool);return;}
  const k=e.target.closest('[data-selkind]');if(k){setSelKind(k.dataset.selkind);return;}
  if(e.target.closest('[data-tbedit]')){openTBEdit();return;}
  const dd=e.target.closest('[data-tbdd]');
  if(dd){
    const it=TB_ITEMS.find(x=>x.id===dd.dataset.tbdd);if(!it)return;
    closeMenu();
    const pop=document.createElement('div');pop.className='menupop';pop.setAttribute('role','menu');
    pop.innerHTML=it.tools.map(tn=>{const ui=TOOL_UI[tn]||{label:tn};return '<button type="button" role="menuitem" data-c="tool:'+tn+'"><span class="mk">'+((((tool==='line'?(lineCurve?'curve':lineBranch?'branch':'line'):tool))===tn)?'✓':'')+'</span><span class="mt">'+esc(ui.label)+'</span><span class="mk2"></span></button>';}).join('');
    document.body.appendChild(pop);popEl=pop;
    const r=dd.getBoundingClientRect(),u=uiScale();pop.style.transformOrigin='bottom left';pop.style.transform='scale('+u+')';
    const pr=pop.getBoundingClientRect();pop.style.left=Math.max(6,Math.min(r.left-40,innerWidth-pr.width-6))+'px';pop.style.top=Math.max(6,r.top-pr.height-4)+'px';
    e.stopPropagation();
  }
});
// ツールバーの配置（最大16個＝4×4）。保存データに入る（§23.1 操作パネルのカスタマイズ）
let tbDraft=null;
function openTBEdit(){
  tbDraft=tbLayout().slice();
  renderTBEdit();showDlg($('#dlgTB'));
}
function renderTBEdit(){
  const list=$('#tbeList');
  const on=tbDraft.map(id=>TB_ITEMS.find(t=>t.id===id)).filter(Boolean),off=TB_ITEMS.filter(t=>!tbDraft.includes(t.id));
  list.innerHTML='<p class="note" style="margin:0 0 4px">並べる（'+tbDraft.length+'/'+TB_MAX+'）。選択ツールと「全・駅・線・字」は左端に常にあります。</p>'
    +on.map((t,i)=>'<div class="tberow"><span class="nm">'+esc(t.label)+(t.tools&&t.tools.length>1?' <small class="note">（▾で切り替え）</small>':'')+'</span><button type="button" class="mini" data-tbe="up" data-i="'+i+'"'+(i?'':' disabled')+' aria-label="前へ">↑</button><button type="button" class="mini" data-tbe="down" data-i="'+i+'"'+(i<on.length-1?'':' disabled')+' aria-label="後ろへ">↓</button><button type="button" class="mini" data-tbe="rm" data-i="'+i+'">外す</button></div>').join('')
    +(off.length?'<p class="note" style="margin:8px 0 4px">追加できるもの</p>'+off.map(t=>'<div class="tberow"><span class="nm">'+esc(t.label)+'</span><button type="button" class="mini" data-tbe="add" data-id="'+t.id+'"'+(tbDraft.length>=TB_MAX?' disabled':'')+'>追加</button></div>').join(''):'');
}
function applyTBDraft(){
  const same=JSON.stringify(tbDraft)===JSON.stringify(TB_DEFAULT);
  state.s.tb=same?null:tbDraft.slice();commit('tb');renderTB();
}
$('#tbeList').addEventListener('click',e=>{
  const b=e.target.closest('button[data-tbe]');if(!b)return;
  const i=+b.dataset.i,a=b.dataset.tbe;
  if(a==='up'&&i>0)[tbDraft[i-1],tbDraft[i]]=[tbDraft[i],tbDraft[i-1]];
  else if(a==='down'&&i<tbDraft.length-1)[tbDraft[i+1],tbDraft[i]]=[tbDraft[i],tbDraft[i+1]];
  else if(a==='rm')tbDraft.splice(i,1);
  else if(a==='add'&&tbDraft.length<TB_MAX)tbDraft.push(b.dataset.id);
  applyTBDraft();renderTBEdit();   // 即時反映（取り消しはUndo）
});
$('#tbeReset').addEventListener('click',()=>{tbDraft=TB_DEFAULT.slice();applyTBDraft();renderTBEdit();toast('ツールバーをデフォルトに戻しました');});
$('#tbeClose').addEventListener('click',()=>hideDlg($('#dlgTB')));

/* ================= §26 操作チュートリアル（初回に表示・ヘルプから再表示）。編集中のデータには触れない ================= */
const TUT=[
  // 2026-11-27: 文はユーザー指定のとおり、短く
  {t:'路線を引く',d:'点を置いていき、ダブルクリックで完成。',k:'line'},
  {t:'駅を置く',d:'既存駅がある場合は、自動で間隔を最適化します。',k:'station'},
  {t:'その他',d:'他の駅に合わさるように、ガイドも出ます。',k:'snap'}
];
let tutI=0;
function tutScene(k){   // 2026-11-27: 文に合わせて差し替え（①点を置いてダブルクリックで完成 ②既存駅との間隔を自動で最適化 ③他の駅に合わせるガイド）
  const CUR='<path class="cur" d="M0 0l12 8-5 1 3 6-3 1-3-6-4 3z"/>';
  const ST=(cx,cy,c)=>'<rect class="ts'+(c?' '+c:'')+'" x="'+(cx-6)+'" y="'+(cy-14)+'" width="12" height="28" rx="6"/>';
  if(k==='line')return '<svg viewBox="0 0 300 150" class="tL"><path class="tl" d="M30 110H150V50H270" pathLength="1"/>'
    +[[30,110],[150,110],[150,50],[270,50]].map((p,i)=>'<circle class="tc p'+(i+1)+'" cx="'+p[0]+'" cy="'+p[1]+'" r="5"/>').join('')
    +[[30,110,30,136,'k1'],[150,110,150,136,'k2'],[150,50,118,40,'k3']].map(q=>'<circle class="ck '+q[4]+'" cx="'+q[0]+'" cy="'+q[1]+'" r="12"/><text class="tlab cl '+q[4]+'" x="'+q[2]+'" y="'+q[3]+'" text-anchor="middle">クリック</text>').join('')   // シングルクリックは輪が1つ
    +'<circle class="rip r1" cx="270" cy="50" r="12"/><circle class="rip r2" cx="270" cy="50" r="12"/>'   // ダブルクリックは輪が2つ続けて
    +'<text class="tlab lab1" x="232" y="88" text-anchor="middle">ダブルクリック</text><text class="tlab lab2" x="232" y="88" text-anchor="middle">完成</text>'+CUR+'</svg>';
  if(k==='station')return '<svg viewBox="0 0 300 150" class="tS"><path class="tl done" d="M20 80H280"/>'
    +ST(60,80)+ST(120,80)+ST(180,80,'nw')   // 既存駅は動かさない。置こうとしている駅が、ちょうどいい間隔の位置に吸い付く
    +'<g class="dim"><path d="M60 118H120M120 118H180M60 112v12M120 112v12M180 112v12"/><text x="90" y="140" text-anchor="middle">等間隔</text><text x="150" y="140" text-anchor="middle">等間隔</text></g>'
    +'<circle class="ck ks" cx="180" cy="80" r="12"/><text class="tlab cl ks" x="180" y="52" text-anchor="middle">クリック</text>'
    +CUR+'</svg>';
  return '<svg viewBox="0 0 300 150" class="tG"><path class="tl done" d="M20 45H280"/><path class="tl done" d="M20 112H280"/>'
    +'<path class="gd" d="M110 18V138"/><text class="tlab glab" x="116" y="28">ガイド</text>'
    +ST(110,45)+ST(110,112,'drag')
    +'<g class="hold"><circle r="11"/><text class="tlab" x="0" y="30" text-anchor="middle">ドラッグ</text></g>'+CUR+'</svg>';   // 押したまま動かしている間だけ、押している印
}
function renderTut(){
  const s=TUT[tutI];
  $('#tutTitle').textContent='操作チュートリアル：'+s.t;
  $('#tutText').textContent=s.d;
  $('#tutStage').innerHTML=tutScene(s.k);
  $('#tutStep').textContent=(tutI+1)+' / '+TUT.length;
  $('#tutPrev').disabled=tutI===0;
  $('#tutNext').textContent=tutI===TUT.length-1?'はじめる':'次へ';
  fitTut();
}
function openTutorial(){tutI=0;renderTut();showDlg($('#dlgTut'));fitTut();}
// 2026-12-04: 低い画面でダイアログがスクロールしないよう、はみ出す分だけ図の高さを縮める（図は縦横比を保って中央に縮小）。
// 拡大率（zoom）の影響を受けないよう、実際の表示サイズ（getBoundingClientRect）で計算する
function fitTut(){
  const d=$('#dlgTut');if(!d.open)return;
  const box=d.querySelector('.dlg'),svg=$('#tutStage svg');if(!box||!svg)return;
  svg.style.maxHeight='';
  const over=box.scrollHeight-box.clientHeight;if(over<=0)return;
  const bh=box.getBoundingClientRect().height,sr=svg.getBoundingClientRect().height,sh=parseFloat(getComputedStyle(svg).height);
  if(!box.offsetHeight||!sh)return;
  const k=bh/box.offsetHeight,f=sr/sh;   // 枠の単位→表示px、図の単位→表示px
  svg.style.maxHeight=Math.max(40,sr-over*k-2)/f+'px';
}
addEventListener('resize',fitTut);
$('#tutPrev').addEventListener('click',()=>{if(tutI>0){tutI--;renderTut();}});
$('#tutNext').addEventListener('click',()=>{if(tutI<TUT.length-1){tutI++;renderTut();}else hideDlg($('#dlgTut'));});
$('#tutClose').addEventListener('click',()=>hideDlg($('#dlgTut')));
$('#dlgTut').addEventListener('close',()=>{if(!prefs.tutSeen){prefs.tutSeen=true;savePrefs();}});

/* ================= 設定 → ツールボックスの並び替え（4列のグリッド上で入れ替える。保存データに入る） ================= */
const TBX_KEY=b=>b.dataset.tool?'tool:'+b.dataset.tool:'cmd:'+b.dataset.cmd;
const TBX_EL=new Map();
const TBX_DEFAULT=[];
for(const b of $$('#toolbox .tbx-row > button')){const k=TBX_KEY(b);TBX_EL.set(k,b);TBX_DEFAULT.push(k);}
function tbxOrder(){if(Array.isArray(state.s&&state.s.tbx))return state.s.tbx.filter((k,i,a)=>TBX_EL.has(k)&&a.indexOf(k)===i);return TBX_DEFAULT.slice();}   // 並べたボタンだけをツールボックスに出す
function applyTBX(){
  const box=document.getElementById('toolbox');if(!box)return;
  box.querySelectorAll('.tbx-row').forEach(r=>r.remove());
  const ord=tbxOrder();
  for(let i=0;i<ord.length;i+=4){const row=document.createElement('div');row.className='tbx-row';for(const k of ord.slice(i,i+4))row.appendChild(TBX_EL.get(k));box.appendChild(row);}
}
let tbxPick=-1,tbxDragI=-1;
function openTBX(){tbxPick=-1;renderTBXGrid();showDlg($('#dlgTBX'));}
function renderTBXGrid(){
  const ord=tbxOrder(),off=TBX_DEFAULT.filter(k=>!ord.includes(k)),lab=k=>{const b=TBX_EL.get(k),sp=b.querySelector('span');return sp?sp.textContent:k;},ic=k=>{const svg=TBX_EL.get(k).querySelector('svg');return svg?svg.outerHTML:'';};
  $('#tbxGrid').innerHTML=ord.map((k,i)=>'<div class="tbxwrap"><button type="button" class="tbxcell" draggable="true" data-i="'+i+'" aria-pressed="'+(tbxPick===i)+'" title="'+esc(TBX_EL.get(k).title||'')+'">'+ic(k)+'<span>'+esc(lab(k))+'</span></button><button type="button" class="tbxrm" data-rm="'+i+'" title="外す" aria-label="'+esc(lab(k))+'を外す">×</button></div>').join('')||'<p class="note">ボタンがありません。下から追加してください。</p>';
  $('#tbxOff').innerHTML=off.length?'<p class="note" style="margin:0 0 4px">追加できるもの</p><div class="tbxgrid">'+off.map(k=>'<button type="button" class="tbxcell tbxadd" data-add="'+k+'" title="追加">'+ic(k)+'<span>＋ '+esc(lab(k))+'</span></button>').join('')+'</div>':'';
}
function setTBX(o){state.s.tbx=JSON.stringify(o)===JSON.stringify(TBX_DEFAULT)?null:o;commit('tbx');applyTBX();tbxPick=-1;renderTBXGrid();}
function swapTBX(i,j){
  if(i===j||i<0||j<0)return;
  const o=tbxOrder();[o[i],o[j]]=[o[j],o[i]];setTBX(o);   // 即時反映（取り消しはUndo）
}
{
  const g=$('#tbxGrid');
  g.addEventListener('click',e=>{const r=e.target.closest('[data-rm]');if(r){const o=tbxOrder();o.splice(+r.dataset.rm,1);setTBX(o);return;}const c=e.target.closest('.tbxcell');if(!c)return;const i=+c.dataset.i;if(tbxPick<0){tbxPick=i;renderTBXGrid();}else if(tbxPick===i){tbxPick=-1;renderTBXGrid();}else swapTBX(tbxPick,i);});
  g.addEventListener('dragstart',e=>{const c=e.target.closest('.tbxcell');if(!c)return;tbxDragI=+c.dataset.i;try{e.dataTransfer.setData('text/plain',c.dataset.i);e.dataTransfer.effectAllowed='move';}catch(_){}});
  g.addEventListener('dragover',e=>{const c=e.target.closest('.tbxcell');if(!c||tbxDragI<0)return;e.preventDefault();g.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));c.classList.add('over');});
  g.addEventListener('drop',e=>{const c=e.target.closest('.tbxcell');e.preventDefault();const i=tbxDragI;tbxDragI=-1;if(c)swapTBX(i,+c.dataset.i);});
  g.addEventListener('dragend',()=>{tbxDragI=-1;g.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));});
  $('#tbxOff').addEventListener('click',e=>{const c=e.target.closest('[data-add]');if(!c)return;const o=tbxOrder();o.push(c.dataset.add);setTBX(o);});
  $('#tbxReset').addEventListener('click',()=>{state.s.tbx=null;commit('tbx');applyTBX();tbxPick=-1;renderTBXGrid();toast('ツールボックスをデフォルトに戻しました');});
  $('#tbxClose').addEventListener('click',()=>hideDlg($('#dlgTBX')));
}

/* ================= 古い形式（v3以前）のJSONの変換: 所属路線のない駅を、どの路線に所属させるか選ぶ ================= */
let cvPick=null;   // 駅ID → 路線ID（0＝所属なし）
function cvCands(s){
  return state.lines.map(L=>({L,d:distPoly(L.pts,s.x,s.y)})).sort((a,b)=>a.d-b.d).slice(0,4);
}
function openConvert(ver,ids){
  cvPick=new Map();
  for(const id of ids){const s=getS(id);if(!s)continue;const c=cvCands(s),g=geom(s,state.s),tol=Math.max(g.w,g.h)/2+8;cvPick.set(id,c.length&&c[0].d<=tol?c[0].L.id:0);}   // 初期値: 線の上にある駅は、その線
  $('#cvTitle').textContent='古い形式（v'+ver+'）のデータを変換します';
  renderConvert();showDlg($('#dlgConvert'));
}
function renderConvert(){
  const S=state.s,ids=[...cvPick.keys()];
  $('#cvNote').textContent='この版から、駅は必ず路線に所属します。所属路線のない駅が '+ids.length+' 駅あります。駅ごとに所属させる路線を選んでください（近い順に4本まで。最初は線の上にある駅だけ、その線を選んであります）。';
  $('#cvList').innerHTML=ids.map(id=>{const s=getS(id);if(!s)return '';const cur=cvPick.get(id);
    return '<div class="cvrow" data-st="'+id+'"><div class="cvname">'+esc(s.text||'（名前なし）')+(s.kind==='hub'?' <small class="note">ハブ</small>':'')+'<button type="button" class="mini" data-cvshow="'+id+'">図で見る</button></div><div class="seg" role="group" aria-label="所属させる路線">'
      +cvCands(s).map(c=>'<button type="button" data-cvset="'+c.L.id+'" aria-pressed="'+(cur===c.L.id)+'"><i class="chip" style="background:'+esc(c.L.color||S.lineColor)+'"></i>'+esc(lineLabel(c.L))+'</button>').join('')
      +'<button type="button" data-cvset="0" aria-pressed="'+(cur===0)+'">所属なし</button></div></div>';}).join('');
}
$('#cvList').addEventListener('click',e=>{
  const sh=e.target.closest('[data-cvshow]');if(sh){const id=+sh.dataset.cvshow;sel=new Set(['st:'+id]);selVi=-1;selSeg=null;onSelChange();zoomSel();return;}
  const b=e.target.closest('[data-cvset]');if(!b)return;
  const id=+b.closest('.cvrow').dataset.st;cvPick.set(id,+b.dataset.cvset);renderConvert();
});
$('#cvAllNear').addEventListener('click',()=>{for(const id of cvPick.keys()){const s=getS(id),c=s?cvCands(s):[];cvPick.set(id,c.length?c[0].L.id:0);}renderConvert();});
$('#cvAllNone').addEventListener('click',()=>{for(const id of cvPick.keys())cvPick.set(id,0);renderConvert();});
$('#cvApply').addEventListener('click',()=>{
  let n=0;
  for(const [id,lid] of cvPick){const s=getS(id);if(s&&lid&&getL(lid)){s.lineIds=[lid];n++;}}
  cvPick=null;hideDlg($('#dlgConvert'));ssStamp++;commit('convert');onSelChange();requestRender();
  toast('変換しました（'+n+'駅を路線に所属させました。元に戻すで変換前に戻せます）');
});
$('#cvLater').addEventListener('click',()=>{cvPick=null;hideDlg($('#dlgConvert'));toast('所属なしの駅はそのままです。駅のプロパティの「所属路線」から、あとで選べます');});
$('#dlgConvert').addEventListener('close',()=>{cvPick=null;});

/* ================= 簡易編集の窓（選んだものの近く。スマートフォンは画面中央のダイアログ） =================
   中身は右側のプロパティと同じ（詳細編集の「詳細…」も下部に付く）。PCの右側パネルと同時に使える */
let qeOpen=false,qeMode='obj',qeDown=null,qeLast={x:0,y:0};
const qeEl=document.getElementById('qedit');
const isPhoneUI=()=>matchMedia('(max-width:860px)').matches;
function qeTitle(){
  if(qeMode==='opt')return 'オプション';
  if(qeMode==='peek'){const it=selObjs();if(it.length===1){const o=it[0];return o.k==='line'?'路線':o.k==='st'?(o.obj.kind==='hub'?'ハブ駅':'駅'):o.k==='img'?'画像':o.k==='dt'?'複線化':o.k==='link'?'乗換':'文字';}}
  const items=selObjs();
  if(!items.length)return selCx?'交差':'編集';
  if(items.length>1)return items.length+'個を選択中';
  const o=items[0];return o.k==='line'?(selVi>=0&&!selWhole?'路線の点':selSeg&&!selWhole?'路線の区間':'路線')+'：'+lineLabel(o.obj):o.k==='st'?(o.obj.kind==='hub'?'ハブ駅':'駅')+'：'+(o.obj.text||'（名前なし）'):o.k==='img'?'画像':o.k==='dt'?'複線化':o.k==='link'?'乗換':'文字';
}
function renderQE(h){
  if(!qeOpen)return;
  const a=document.activeElement;
  if(a&&qeEl.contains(a)&&(a.tagName==='TEXTAREA'||(a.tagName==='INPUT'&&['text','color','number','search'].includes(a.type))))return;   // 入力中は作り直さない
  if(qeMode!=='opt'&&!sel.size&&!selCx){closeQE();return;}
  $('#qeTitle').textContent=qeTitle();
  const body=$('#qeBody'),st=body.scrollTop;
  qeEl.classList.toggle('peek',qeMode==='peek');
  body.innerHTML=qeMode==='opt'?settingsHTML():qeMode==='peek'?peekHTML():(h!=null?h:propArea.querySelector('.cols')?propArea.querySelector('.cols').innerHTML:propArea.innerHTML);
  if(qeMode!=='peek')helpify(body);
  body.scrollTop=st;
}
/* ---- 浮いている窓（簡易編集・詳細）の置き場所：なるべく駅や路線に被らないところ（努力目標。どこも被るときは、いちばん被りの少ないところ） ---- */
// 画面上の障害物（駅・駅名・文字・路線の区間）。w は重み（選んでいるものは特に避ける）
function popObstacles(){
  const r=cv.getBoundingClientRect(),k=view.k,ox=r.left+view.x,oy=r.top+view.y,O=[];
  const keyOf=o=>o?o.k+':'+o.id:null;
  for(const p of build()){
    if(p.t==='img'||p.legend||p.pier||!p.bb)continue;
    const wt=(p.o&&sel.has(keyOf(p.o)))?5:1;
    if(p.t==='poly'&&Array.isArray(p.pts)&&p.pts.length>1&&!p.link){
      const hw=(p.w||4)*k/2;
      for(let i=0;i<p.pts.length-1;i++){const a=p.pts[i],b=p.pts[i+1];O.push({seg:true,x0:a[0]*k+ox,y0:a[1]*k+oy,x1:b[0]*k+ox,y1:b[1]*k+oy,hw,wt});}
      continue;
    }
    O.push({l:p.bb[0]*k+ox,t:p.bb[1]*k+oy,r:p.bb[2]*k+ox,b:p.bb[3]*k+oy,wt});
  }
  return O;
}
// 線分のうち長方形（線の太さぶん広げる）の中にある長さ（Liang–Barsky）
function segInRect(o,L,T,R,B){
  L-=o.hw;T-=o.hw;R+=o.hw;B+=o.hw;
  let t0=0,t1=1;const dx=o.x1-o.x0,dy=o.y1-o.y0;
  for(const [pp,q] of [[-dx,o.x0-L],[dx,R-o.x0],[-dy,o.y0-T],[dy,B-o.y0]]){
    if(pp===0){if(q<0)return 0;continue;}
    const t=q/pp;if(pp<0){if(t>t1)return 0;if(t>t0)t0=t;}else{if(t<t0)return 0;if(t<t1)t1=t;}
  }
  return Math.max(0,t1-t0)*Math.hypot(dx,dy)*o.hw*2;
}
function popCost(O,L,T,w,h){
  const R=L+w,B=T+h;let c=0;
  for(const o of O){
    if(o.seg){if(Math.max(o.x0,o.x1)+o.hw<L||Math.min(o.x0,o.x1)-o.hw>R||Math.max(o.y0,o.y1)+o.hw<T||Math.min(o.y0,o.y1)-o.hw>B)continue;c+=segInRect(o,L,T,R,B)*o.wt;}
    else{const ix=Math.min(R,o.r)-Math.max(L,o.l),iy=Math.min(B,o.b)-Math.max(T,o.t);if(ix>0&&iy>0)c+=ix*iy*o.wt;}
  }
  return c;
}
// 候補（cands: 優先順の位置）と、画面内を一定間隔で並べた位置の中から、被りが少なく、もとの位置に近いところを選ぶ
function popBestPos(w,h,cands,box,avoidEls){
  const fit=(x,y)=>[Math.round(clamp(x,box.l,Math.max(box.l,box.r-w))),Math.round(clamp(y,box.t,Math.max(box.t,box.b-h)))];
  let O=[];try{O=popObstacles();}catch(e){O=[];}
  for(const el of avoidEls||[]){if(!el||el.hidden)continue;const q=el.getBoundingClientRect();if(q.width&&q.height)O.push({l:q.left,t:q.top,r:q.right,b:q.bottom,wt:3});}
  const pref=fit(cands[0][0],cands[0][1]);
  const list=cands.map(c=>fit(c[0],c[1])),step=24;
  for(let y=box.t;y<=box.b-h;y+=step)for(let x=box.l;x<=box.r-w;x+=step)list.push(fit(x,y));
  let best=pref,bc=Infinity;
  list.forEach((p,i)=>{
    const d=Math.hypot(p[0]-pref[0],p[1]-pref[1]),c=popCost(O,p[0],p[1],w,h)+d*4+(i<cands.length?i:cands.length);   // 4: 100px離れるのは、駅1つぶんくらい被るのと同じ
    if(c<bc){bc=c;best=p;}
  });
  return best;
}
// zoom（UIの大きさ）が掛かっていても、画面上の位置 x,y に窓の左上を合わせる
function setPopPos(el,x,y){
  el.style.right='auto';el.style.left=x+'px';el.style.top=y+'px';
  const q=el.getBoundingClientRect();
  if(x&&Math.abs(q.left-x)>0.5)el.style.left=(x*x/q.left)+'px';
  if(y&&Math.abs(q.top-y)>0.5)el.style.top=(y*y/q.top)+'px';
}
function popBox(){const st=$('#stage').getBoundingClientRect();return {l:st.left+8,t:st.top+8,r:st.right-8,b:st.bottom-70};}   // 下の浮いたツールバーに重ねない
function placeQE(x,y){
  if(isPhoneUI()){qeEl.style.left='';qeEl.style.top='';qeEl.style.right='';delete qeEl.dataset.moved;return;}   // スマートフォンはCSSで画面中央
  if(qeEl.dataset.moved){clampPop(qeEl);return;}   // 手で動かした窓は、閉じるまでその位置
  const q=qeEl.getBoundingClientRect(),w=q.width,h=q.height,gap=18;
  const p=popBestPos(w,h,[[x+gap,y+gap],[x-gap-w,y+gap],[x+gap,y-gap-h],[x-gap-w,y-gap-h]],popBox(),[detail?detailEl:null]);
  setPopPos(qeEl,p[0],p[1]);
}
function placeDetail(){
  detailEl.style.left='';detailEl.style.top='';detailEl.style.right='';
  if(isPhoneUI()){delete detailEl.dataset.moved;return;}   // スマートフォンはCSSの位置のまま
  if(detailEl.dataset.moved){clampPop(detailEl);return;}
  const q=detailEl.getBoundingClientRect();   // CSSのいつもの位置を第一候補にする
  const p=popBestPos(q.width,q.height,[[q.left,q.top]],popBox(),[qeOpen?qeEl:null]);
  setPopPos(detailEl,p[0],p[1]);
}
// 画面からはみ出さないように戻す（見出しが必ず見えるように）
function clampPop(el){
  const q=el.getBoundingClientRect(),W=innerWidth,H=innerHeight;
  const x=clamp(q.left,Math.min(0,W-q.width),Math.max(0,W-q.width)),y=clamp(q.top,0,Math.max(0,H-40));
  if(x!==q.left||y!==q.top)setPopPos(el,x,y);
}
// PC: 見出しの「:::」をドラッグで移動
function popDraggable(el){
  const g=el.querySelector('.pgrip');if(!g)return;
  let d=null;
  g.addEventListener('pointerdown',e=>{
    if(isPhoneUI()||e.button!==0)return;
    const q=el.getBoundingClientRect();d={id:e.pointerId,dx:e.clientX-q.left,dy:e.clientY-q.top,w:q.width};
    g.setPointerCapture(e.pointerId);g.classList.add('dragging');e.preventDefault();
  });
  g.addEventListener('pointermove',e=>{
    if(!d||e.pointerId!==d.id)return;
    const x=clamp(e.clientX-d.dx,Math.min(0,innerWidth-d.w),Math.max(0,innerWidth-d.w)),y=clamp(e.clientY-d.dy,0,Math.max(0,innerHeight-40));
    setPopPos(el,x,y);el.dataset.moved='1';
  });
  const end=e=>{if(!d||e.pointerId!==d.id)return;d=null;g.classList.remove('dragging');};
  g.addEventListener('pointerup',end);g.addEventListener('pointercancel',end);
}
popDraggable(qeEl);popDraggable(detailEl);
function openQE(x,y,force,mode){
  qeMode=mode||(!force&&!isPhoneUI()?'peek':'obj');   // PCでクリックしたときは、編集できない小さな簡易版
  if(qeMode!=='opt'&&!sel.size&&!selCx)return;
  qeLast={x,y};qeOpen=true;qeEl.hidden=false;qeEl.classList.toggle('phone',isPhoneUI());
  renderQE(null);
  if(qeMode!=='opt')renderInspector();else renderQE(null);
  if(!x&&!y){const st=$('#stage').getBoundingClientRect();x=st.left+st.width/2;y=st.top+80;}
  placeQE(x,y);
  requestAnimationFrame(()=>qeEl.classList.add('show'));
}
function closeQE(){if(!qeOpen)return;qeOpen=false;qeEl.classList.remove('show');qeEl.hidden=true;delete qeEl.dataset.moved;}
$('#qeClose').addEventListener('click',closeQE);
$('#qeBody').addEventListener('click',()=>{if(qeMode==='peek'){closeQE();showProps();}});   // 簡易版は押すと右のプロパティへ
addEventListener('resize',()=>{if(qeOpen)placeQE(qeLast.x,qeLast.y);if(detail)placeDetail();});
$('#ctxList').addEventListener('click',e=>{
  const b=e.target.closest('[data-cx]');if(!b)return;const i=+b.dataset.i,a=b.dataset.cx;
  if(a==='up'&&i>0)[ctxDraft[i-1],ctxDraft[i]]=[ctxDraft[i],ctxDraft[i-1]];
  else if(a==='down'&&i<ctxDraft.length-1)[ctxDraft[i+1],ctxDraft[i]]=[ctxDraft[i],ctxDraft[i+1]];
  else if(a==='rm')ctxDraft.splice(i,1);
  else if(a==='add')ctxDraft.push(b.dataset.id);
  applyCtxDraft();renderCtxEdit();   // 即時反映（取り消しはUndo）
});
$('#ctxReset').addEventListener('click',()=>{ctxDraft=CTX_DEFAULT.slice();applyCtxDraft();renderCtxEdit();toast('右クリックメニューをデフォルトに戻しました');});
$('#ctxClose').addEventListener('click',()=>hideDlg($('#dlgCtx')));

/* ================= 未保存の確認（新規作成・開く・サンプル・データ・QRの読み込み前） ================= */
let unsavedRes=null;
function askUnsaved(){
  if(!isDirty())return Promise.resolve('ok');
  return new Promise(res=>{unsavedRes=res;showDlg($('#dlgUnsaved'));});
}
async function guarded(fn){
  if(!isDirty()){fn();return;}   // 変更がなければ、その場ですぐ実行する
  const r=await askUnsaved();
  if(r==='cancel')return;
  if(r==='save'){try{await saveProject();}catch(_){toast('保存できませんでした');return;}}
  fn();
}
$('#dlgUnsaved').addEventListener('click',e=>{const b=e.target.closest('[data-unsv]');if(!b)return;const r=b.dataset.unsv,f=unsavedRes;unsavedRes=null;hideDlg($('#dlgUnsaved'));if(f)f(r);});
$('#dlgUnsaved').addEventListener('close',()=>{if(unsavedRes){const f=unsavedRes;unsavedRes=null;f('cancel');}});

/* ================= 設定 → オプションの並び替え／会社一覧の並び替え ================= */
let ordKind='opt';
function companies(){return coList();}
function openOrder(kind){ordKind=kind==='co'?'co':'opt';renderOrder();showDlg($('#dlgOrder'));}
// キャンバス内の路線一覧の並び替え: 会社の並び（＝レイヤーの会社グループの並び）と、会社の中の路線の並び（＝レイヤーの並び）を共通で使う。
// 「外す」は路線一覧に出さないだけ（路線は消さない。レイヤーの表示・非表示とも別）
function lgGroups(){
  const by=new Map([['',[]]]);for(const c of coList())by.set(c,[]);
  for(const L of lyrSorted(state.lines)){const c=(L.company||'').trim();if(!by.has(c))by.set(c,[]);by.get(c).push(L);}
  return [...by.entries()].map(([c,ls])=>({c,ls}));
}
function renderOrder(){
  const co=ordKind==='co';
  $('#ordTitle').textContent=co?'キャンバス内路線一覧の並び替え':'オプションの並び替え';
  if(!co){
    const list=optOrder(),off=OPT_PARTS.map(p=>p[0]).filter(k=>!list.includes(k)),label=k=>(OPT_PARTS.find(p=>p[0]===k)||[k,k])[1];
    $('#ordNote').textContent='右側のオプション欄に並ぶ順です。「外す」とその項目を出しません。表示の好みなので、このブラウザに保存します。';
    let h=list.length?list.map((k,i)=>'<div class="tberow"><span class="nm">'+esc(label(k))+'</span><button type="button" class="mini" data-ord="up" data-i="'+i+'"'+(i?'':' disabled')+' aria-label="前へ">↑</button><button type="button" class="mini" data-ord="down" data-i="'+i+'"'+(i<list.length-1?'':' disabled')+' aria-label="後ろへ">↓</button><button type="button" class="mini" data-ord="rm" data-i="'+i+'">外す</button></div>').join(''):'<p class="note">並べている項目はありません。</p>';
    if(off.length)h+='<p class="note" style="margin:8px 0 4px">追加できるもの</p>'+off.map(k=>'<div class="tberow"><span class="nm">'+esc(label(k))+'</span><button type="button" class="mini" data-ord="add" data-k="'+esc(k)+'">追加</button></div>').join('');
    $('#ordList').innerHTML=h;return;
  }
  $('#ordNote').textContent='左下の路線一覧の並びです。会社（見出し）と、会社の中の路線を並べ替えられます。会社はレイヤーのグループで、並びはレイヤーと共通です。「外す」と一覧に出さないだけで、路線は消えません。';
  const coH=state.s.coHidden||[],lgH=state.s.lgHidden||[],S=state.s,gs=lgGroups(),named=gs.filter(g=>g.c);
  let h='',off='';
  for(const g of gs){
    if(!g.c&&!g.ls.length)continue;
    const hidG=g.c&&coH.includes(g.c),gi=named.indexOf(g);
    if(g.c){
      const r='<div class="tberow ordco"><span class="nm"><b>'+esc(g.c)+'</b></span>'+(hidG?'<button type="button" class="mini" data-ord="coadd" data-k="'+esc(g.c)+'">追加</button>':'<button type="button" class="mini" data-ord="coup" data-k="'+esc(g.c)+'"'+(gi>0?'':' disabled')+' aria-label="前へ">↑</button><button type="button" class="mini" data-ord="codown" data-k="'+esc(g.c)+'"'+(gi<named.length-1?'':' disabled')+' aria-label="後ろへ">↓</button><button type="button" class="mini" data-ord="corm" data-k="'+esc(g.c)+'">外す</button>')+'</div>';
      if(hidG){off+=r;continue;}
      h+=r;
    }else h+='<div class="tberow ordco"><span class="nm note">会社なし（見出しなしで先頭）</span></div>';
    const vis=g.ls.filter(L=>!lgH.includes(L.id));
    if(!g.ls.length)h+='<p class="note" style="margin:0 0 4px 18px">（路線なし。レイヤーで路線をこの会社へドラッグ）</p>';
    for(const L of g.ls){
      const hid=lgH.includes(L.id),vi=vis.indexOf(L),lab='<i class="chip" style="background:'+esc(L.color||S.lineColor)+'"></i>'+esc(lineLabel(L))+(L.hidden?' <small class="note">（レイヤーで非表示）</small>':'');
      if(hid){off+='<div class="tberow"><span class="nm">'+lab+(g.c?' <small class="note">'+esc(g.c)+'</small>':'')+'</span><button type="button" class="mini" data-ord="ladd" data-id="'+L.id+'">追加</button></div>';continue;}
      h+='<div class="tberow ordln"><span class="nm">'+lab+'</span><button type="button" class="mini" data-ord="lup" data-id="'+L.id+'"'+(vi>0?'':' disabled')+' aria-label="前へ">↑</button><button type="button" class="mini" data-ord="ldown" data-id="'+L.id+'"'+(vi<vis.length-1?'':' disabled')+' aria-label="後ろへ">↓</button><button type="button" class="mini" data-ord="lrm" data-id="'+L.id+'">外す</button></div>';
    }
  }
  if(!h)h='<p class="note">路線はまだありません。</p>';
  if(off)h+='<p class="note" style="margin:8px 0 4px">追加できるもの（一覧から外したもの）</p>'+off;
  $('#ordList').innerHTML=h;
}
$('#ordList').addEventListener('click',e=>{
  const b=e.target.closest('[data-ord]');if(!b)return;
  const a=b.dataset.ord;
  if(ordKind!=='co'){
    const list=optOrder().slice(),i=+b.dataset.i;
    if(a==='up'||a==='down'){const j=a==='up'?i-1:i+1;if(j<0||j>=list.length)return;[list[i],list[j]]=[list[j],list[i]];}
    else if(a==='rm')list.splice(i,1);
    else if(a==='add'){if(!list.includes(b.dataset.k))list.push(b.dataset.k);}
    prefs.optOrder=list;savePrefs();renderInspector();renderOrder();return;
  }
  const S=state.s,k=b.dataset.k,id=+b.dataset.id;
  if(a==='coup'||a==='codown'){const o=coList(),i=o.indexOf(k),j=a==='coup'?i-1:i+1;if(j<0||j>=o.length)return;[o[i],o[j]]=[o[j],o[i]];S.coOrder=o;}
  else if(a==='corm'){S.coHidden=(S.coHidden||[]).concat(k);}
  else if(a==='coadd'){S.coHidden=(S.coHidden||[]).filter(x=>x!==k);if(!S.coHidden.length)S.coHidden=null;}
  else if(a==='lrm'){S.lgHidden=(S.lgHidden||[]).concat(id);}
  else if(a==='ladd'){S.lgHidden=(S.lgHidden||[]).filter(x=>x!==id);if(!S.lgHidden.length)S.lgHidden=null;}
  else if(a==='lup'||a==='ldown'){
    const L=getL(id);if(!L)return;
    const lgH=S.lgHidden||[],same=lyrSorted(state.lines).filter(x=>(x.company||'').trim()===(L.company||'').trim()&&!lgH.includes(x.id)),i=same.indexOf(L),j=a==='lup'?i-1:i+1;
    if(j<0||j>=same.length)return;
    lyrPlace('line:'+L.id,'line:'+same[j].id,a==='ldown');
  }
  commit('lgorder');requestRender();renderLayers();renderOrder();   // 即時反映（取り消しはUndo）
});
$('#ordReset').addEventListener('click',()=>{if(ordKind==='co'){state.s.coHidden=null;state.s.lgHidden=null;commit('lgorder');requestRender();}else{prefs.optOrder=null;savePrefs();renderInspector();}renderOrder();toast(ordKind==='co'?'路線一覧から外したものを、すべて戻しました':'デフォルトに戻しました');});
$('#ordClose').addEventListener('click',()=>hideDlg($('#dlgOrder')));

/* ================= init ================= */
(function init(){
  try{const p=JSON.parse(lsGet(LS_PREF)||'null');if(p){prefs.scale=[1,2,3,4].includes(p.scale)?p.scale:2;prefs.fmt=p.fmt==='svg'?'svg':'png';prefs.lanes=(Number.isInteger(p.lanes)&&p.lanes>=1&&p.lanes<=MAXL)?p.lanes:1;prefs.manualLanes=!!p.manualLanes;prefs.hubX=(Number.isInteger(p.hubX)&&p.hubX>=1&&p.hubX<=MAXL)?p.hubX:1;prefs.hubY=(Number.isInteger(p.hubY)&&p.hubY>=1&&p.hubY<=MAXL)?p.hubY:1;prefs.align=['center','start','end'].includes(p.align)?p.align:'center';snapOn=p.snap!==false;prefs.saveHistory=p.saveHistory!==false;prefs.uiScale=['auto','s','m','l'].includes(p.uiScale)?p.uiScale:'auto';prefs.sideH=(Number.isFinite(p.sideH)&&p.sideH>=24&&p.sideH<=88)?p.sideH:54;prefs.expRange=p.expRange==='all'?'all':'board';prefs.optH=(Number.isFinite(p.optH)&&p.optH>=0.12&&p.optH<=0.88)?p.optH:0.4;prefs.member=p.member==='near'?'near':'none';prefs.showGrid=p.showGrid!==false;prefs.showGuides=p.showGuides!==false;prefs.theme=['auto','light','dark'].includes(p.theme)?p.theme:'auto';if(p.view&&typeof p.view==='object')prefs.view=Object.assign({left:true,right:true,toolbox:true,status:true,layers:true,tbar:true},p.view);prefs.tutSeen=!!p.tutSeen;prefs.optOrder=Array.isArray(p.optOrder)?p.optOrder.filter(x=>typeof x==='string'):null;}}catch(_){}
  const saved=lsGet(LS_KEY);
  let st=null;
  if(saved){try{st=normalize(JSON.parse(saved));if(!st.lines.length&&!st.stations.length&&!st.texts.length)st=st;}catch(_){st=null;}}
  const needStart=!st;
  state=st||fresh();
  hist.s=[snapshot()];hist.i=0;
  // 以前の版の自動保存が残っていたら、1回だけ開いて「未保存」として扱い、保存先からは消す（以後は自動保存しない）
  if(st){savedSnap=null;try{localStorage.removeItem(LS_KEY);}catch(_){}}else savedSnap=snapshot();
  setTimeout(updateSaveState,0);
  readCss();calcCap();
  try{
    const mq=window.matchMedia('(prefers-color-scheme: dark)');
    const re=()=>{readCss();requestRender();};
    if(mq.addEventListener)mq.addEventListener('change',re);
    new MutationObserver(re).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  }catch(_){}
  if(window.ResizeObserver)new ResizeObserver(()=>{resize();}).observe(stage);
  window.addEventListener('resize',resize);
  $('#verApp').textContent=APP_VERSION;$('#verData').textContent=String(DATA_VERSION);
  applyUiScale();applySideH();applyOptH(prefs.optH);buildMenubar();applyView();applyTheme();updateProjName();renderTB();renderLayers();applyTBX();
  if(!prefs.tutSeen&&!window.__RZ_TEST)setTimeout(openTutorial,400);   // §26 初回起動時に表示
  resize();fit();
  setTool('select');renderInspector();updateUndo();requestRender();
  const fontsReady=()=>{if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{mcache.clear();calcCap();requestRender();}).catch(()=>{});};
  fontsReady();
  // フォントのCSSは後から届く（index.html）。届いたら、文字の読み込み確認をやり直して描き直す
  if(!window.__RZ_FONTCSS)window.addEventListener('rz-fontcss',()=>{fontChars.clear();textSig='';fontsReady();requestRender();},{once:true});
  if(window.__RZ_TEST)window.__rz={get tool(){return tool;},get state(){return state;},get sel(){return sel;},get view(){return view;},render,build,bounds,exportCanvas,toSVG,snapStation,setTool,hitTest,fit,commit,undo,redo,measure,get capC(){return capC;},effectivePos,lineTags,lineNameSpots,numberBadges,stationLineColor,stationLanePoints,geom,snapLinePoint,changeLanes,changeHubLanes,anchorOffset,computeCrossings,stationLines,numEntries,numMode,latticeT,polyInfo,polyProject,polyAt,laneGuides,laneSnapPoint,hubLanes,applyScale,generateFromTable,startGenerate,tableDupNames,hitAll,onSelChange,revealSel,get selCx(){return selCx;},crossingAt,listCrossings,segCrossings,pruneCx,get altCands(){return altCands;},exportBounds,exportSVGText,ensureFonts,get clipboard(){return clipboard;},get prefs(){return prefs;},listSampleFiles,get qrTx(){return qrTx;},get curFile(){return curFile;},placeAbove,reorderLine,lineOrder,avoidOverlap,lineGap,lineW,curVals,modeStd,MODES,MODE_KEYS,SS,get hist(){return hist;},normalize,startFromFolder,loadManifest,normManifest,openSamples,demoState,loadJSON,runCmd,qrBuild,qrDraw,qrFeed,qrRx,b45enc,b45dec,crc32,openQR,labelBBox,get prefs(){return prefs;},openBoard,newBlank,setGuides,get guides(){return guides;},setField,renderInspector,isDirty,renameCompany};
  if(needStart)startFromFolder();
})();
/* ================= 詳細ヘルプ（HTML/help.html を読み込む。h3 の id から目次を作る） ================= */
let helpXLoaded=false;
function openHelpX(){
  const body=$('#hxBody'),toc=$('#hxToc');
  showDlg($('#dlgHelpX'));
  if(helpXLoaded)return;
  fetch('HTML/help.html').then(r=>{if(!r.ok)throw new Error(r.status);return r.text();}).then(t=>{
    body.innerHTML=t;helpXLoaded=true;
    toc.innerHTML=[...body.querySelectorAll('h3[id]')].map(h=>'<a href="#" data-hx="'+h.id+'">'+esc(h.textContent)+'</a>').join('');
  }).catch(()=>{body.innerHTML='<p class="note">詳細ヘルプを読み込めませんでした（HTML/help.html）。</p>';});
}
$('#hxToc').addEventListener('click',e=>{const a=e.target.closest('[data-hx]');if(!a)return;e.preventDefault();const h=document.getElementById(a.dataset.hx),b=$('#hxBody');if(h)b.scrollTo({top:h.getBoundingClientRect().top-b.getBoundingClientRect().top+b.scrollTop,behavior:'smooth'});});   // 本文だけを縦に動かす（ダイアログごと横にずれないように）
/* ================= パッチノート（PatchNotes/index.json の一覧から、各MDファイルを読み込んで表示する） ================= */
const PATCH_DIR='PatchNotes/';
let pnList=null;
function mdInline(s){   // 1行の中の記法（エスケープしてから、コード・太字・リンクだけ置き換える）
  const codes=[];
  s=esc(s).replace(/`([^`]+)`/g,(_,c)=>{codes.push(c);return '\u0000'+(codes.length-1)+'\u0000';});
  s=s.replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>')
     .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>');
  return s.replace(/\u0000(\d+)\u0000/g,(_,i)=>'<code>'+codes[+i]+'</code>');
}
function mdToHTML(md){   // パッチノート用の簡易Markdown（見出し・箇条書き・番号付き・段落・コードブロック・区切り線）
  const out=[],lines=String(md).replace(/\r\n?/g,'\n').split('\n');
  let list=null,para=[],code=null;
  const flushP=()=>{if(para.length){out.push('<p>'+para.map(mdInline).join('<br>')+'</p>');para=[];}};
  const flushL=()=>{if(list){out.push('<'+list.t+'>'+list.items.map(x=>'<li>'+mdInline(x)+'</li>').join('')+'</'+list.t+'>');list=null;}};
  for(const ln of lines){
    if(code){if(/^```/.test(ln)){out.push('<pre><code>'+esc(code.join('\n'))+'</code></pre>');code=null;}else code.push(ln);continue;}
    if(/^```/.test(ln)){flushP();flushL();code=[];continue;}
    let m;
    if((m=ln.match(/^(#{1,4})\s+(.*)$/))){flushP();flushL();const lv=Math.min(m[1].length+2,6);out.push('<h'+lv+'>'+mdInline(m[2])+'</h'+lv+'>');continue;}
    if(/^\s*(-{3,}|\*{3,})\s*$/.test(ln)){flushP();flushL();out.push('<hr>');continue;}
    if((m=ln.match(/^\s*[-*+]\s+(.*)$/))){flushP();if(!list||list.t!=='ul'){flushL();list={t:'ul',items:[]};}list.items.push(m[1]);continue;}
    if((m=ln.match(/^\s*\d+[.)]\s+(.*)$/))){flushP();if(!list||list.t!=='ol'){flushL();list={t:'ol',items:[]};}list.items.push(m[1]);continue;}
    if(!ln.trim()){flushP();flushL();continue;}
    flushL();para.push(ln.trim());
  }
  if(code)out.push('<pre><code>'+esc(code.join('\n'))+'</code></pre>');
  flushP();flushL();return out.join('\n');
}
async function showPatchNote(i){
  const body=$('#pnBody'),n=pnList&&pnList[i];if(!n)return;
  for(const a of $('#pnToc').querySelectorAll('[data-pn]'))a.classList.toggle('on',+a.dataset.pn===i);
  body.innerHTML='<p class="note">読み込み中…</p>';
  try{body.innerHTML=mdToHTML(await fetchText(PATCH_DIR+encodeURIComponent(n.file),6000));body.scrollTop=0;}
  catch(_){body.innerHTML='<p class="note">パッチノートを読み込めませんでした（'+esc(PATCH_DIR+n.file)+'）。</p>';}
}
async function openPatchNotes(){
  const body=$('#pnBody'),toc=$('#pnToc');
  showDlg($('#dlgPatch'));
  if(pnList)return;
  try{
    const o=JSON.parse(await fetchText(PATCH_DIR+'index.json',3500));
    pnList=(Array.isArray(o)?o:(o&&o.notes)||[]).map(x=>typeof x==='string'?{file:x,title:x.replace(/\.md$/i,'')}:x).filter(x=>x&&okRelFile(x.file));
  }catch(_){pnList=null;body.innerHTML='<p class="note">パッチノートの一覧を読み込めませんでした（'+PATCH_DIR+'index.json）。</p>';return;}
  if(!pnList.length){body.innerHTML='<p class="note">パッチノートはまだありません。</p>';return;}
  toc.innerHTML=pnList.map((n,i)=>'<a href="#" data-pn="'+i+'">'+esc(n.title||n.file)+'</a>').join('');
  showPatchNote(0);   // 一覧の先頭（最新）を開く
}
$('#pnToc').addEventListener('click',e=>{const a=e.target.closest('[data-pn]');if(!a)return;e.preventDefault();showPatchNote(+a.dataset.pn);});
