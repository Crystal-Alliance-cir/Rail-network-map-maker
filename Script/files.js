'use strict';
/* ================= keyboard ================= */
// 文字を入力する欄だけがショートカットを止める。スライダー・チェック・ボタンにフォーカスがあっても、元に戻すなどは使える
function isTyping(t){return t&&((t.tagName==='INPUT'&&!['range','checkbox','radio','button','color','submit','reset','file'].includes(t.type))||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable);}
function dialogOpen(){return $$('dialog').some(d=>d.open);}
document.addEventListener('keydown',e=>{
  const t=e.target;
  if(isTyping(t)){
    if(e.key==='Escape'){t.blur();if(detail&&detailEl.contains(t))closeDetail();}   // 詳細ウィンドウの入力欄では、Esc 1回で閉じる
    else if(e.key==='Enter'&&t.tagName==='INPUT'&&t.type==='text'){t.blur();}
    return;
  }
  if(dialogOpen())return;
  if(t&&t.tagName==='INPUT'&&t.type==='range'&&e.key.startsWith('Arrow'))return;   // スライダーの矢印キーは、そのまま値を動かす
  const mod=e.ctrlKey||e.metaKey,key=e.key,lk=key.length===1?key.toLowerCase():key;
  if(mod&&lk==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
  if(mod&&lk==='y'){e.preventDefault();redo();return;}
  if(mod&&lk==='d'){e.preventDefault();duplicateSel();return;}
  if(mod&&lk==='c'){e.preventDefault();copySel();return;}
  if(mod&&lk==='v'){e.preventDefault();pasteClip();return;}
  if(mod&&lk==='a'){e.preventDefault();selectAll();return;}
  if(mod&&lk==='s'){e.preventDefault();saveProject();return;}
  if(mod)return;
  const onBtn=t&&t.tagName==='BUTTON';
  if(key==='Delete'||key==='Backspace'){
    e.preventDefault();
    if(drawing){if(drawing.pts.length>1){drawing.pts.pop();requestRender();}else{drawing=null;hoverPt=null;updateHint();requestRender();}}
    else deleteSel();
    return;
  }
  if(key==='Enter'){if(drawing){e.preventDefault();finishLine();}return;}
  if(key==='Escape'){
    if(linkA!=null){linkA=null;linkHover=null;updateHint();requestRender();return;}
    if(detail){closeDetail();return;}
    if(qeOpen){closeQE();return;}
    if(altCands){clearAlts();return;}
    if(selCx){selCx=null;onSelChange();requestRender();return;}
    if(drag&&(drag.started||drag.moved)){cancelDrag();toast('操作を取り消しました');return;}
    if(drawing){drawing=null;hoverPt=null;updateHint();requestRender();toast('作成中の線を取り消しました');}   // §21.3 確定前の操作はキャンセル（確定済みは消さない）
    else if(tool!=='select')setTool('select');
    else{sel=new Set();selVi=-1;onSelChange();}
    return;
  }
  if(key===' '&&!onBtn){e.preventDefault();if(!space){space=true;cv.style.cursor='grab';}return;}
  if(key.startsWith('Arrow')){
    e.preventDefault();
    const st=e.shiftKey?gridV():1;
    nudge(key==='ArrowLeft'?-st:key==='ArrowRight'?st:0,key==='ArrowUp'?-st:key==='ArrowDown'?st:0);
    return;
  }
  const map={v:'select',m:'marquee',e:'erase',l:'line',r:'curve',b:'branch',d:'dt',s:'station',h:'hub',j:'link',t:'text'};
  if(map[lk]){setTool(map[lk]);return;}
  const {W,H}=sizeOf();
  if(key==='+'||key==='='){zoomAt(W/2,H/2,1.25);return;}
  if(key==='-'||key==='_'){zoomAt(W/2,H/2,0.8);return;}
  if(key==='0'){fit();requestRender();return;}
});
document.addEventListener('keyup',e=>{if(e.key===' '&&space){space=false;cv.style.cursor=tool==='pan'?'grab':tool==='select'?'default':'crosshair';}});

/* ================= toast ================= */
let toastT=0;
function toast(msg,action){
  const t=$('#toast');
  t.textContent=msg;t.classList.add('show');t.classList.toggle('act',!!action);
  if(action){
    const b=document.createElement('button');b.type='button';b.textContent=action.label;
    b.addEventListener('click',()=>{t.classList.remove('show');t.classList.remove('act');action.fn();});
    t.appendChild(b);
  }
  clearTimeout(toastT);toastT=setTimeout(()=>{t.classList.remove('show');t.classList.remove('act');},action?6000:2800);
}

/* ================= downloads / dialogs ================= */
let dl=null;
const dlReady=(async()=>{
  try{if(window.claude&&typeof window.claude.use==='function')dl=await window.claude.use('downloads');}catch(_){dl=null;}
  return dl;
})();
dlReady.then(()=>{if(state)updateExportInfo();});
function toBlob(canvas){return new Promise((res,rej)=>{try{canvas.toBlob(b=>b?res(b):rej(new Error('blob')),'image/png');}catch(err){rej(err);}});}
async function saveBlob(name,blob){
  const d=await dlReady;
  if(d){
    try{await d.save({filename:name,data:blob});toast('保存しました');}
    catch(err){if(err&&err.code==='declined')return;toast('保存できませんでした。'+(err&&err.message?err.message:''));}
    return;
  }
  try{
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }catch(_){toast('保存できませんでした');}
}
function showDlg(d){if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');}
function hideDlg(d){if(typeof d.close==='function')d.close();else d.removeAttribute('open');}

const dlgE=$('#dlgExport');
function updateExportInfo(){
  if(!state)return;
  const B=exportBounds(build());
  if(!B){$('#expInfo').textContent='';return;}
  const svg=prefs.fmt==='svg';
  const sc=prefs.scale;
  let t='範囲: '+(prefs.expRange==='all'?'全要素を含む範囲':'台紙内のみ')+'。編集データの大きさ '+B.w+' × '+B.h+' px → '+(svg?'SVGの表示サイズ ':'PNG ')+Math.round(B.w*sc)+' × '+Math.round(B.h*sc)+' px（'+sc+'倍）。倍率を変えても、編集データの駅間隔や大きさは変わりません。';
  if(prefs.expRange!=='all'&&state.s.canvasFixed){const cb=bounds(build(),Object.assign({},state.s,{canvasFixed:false,margin:0}));if(cb&&(cb.x<-0.5||cb.y<-0.5||cb.x+cb.w>B.w+0.5||cb.y+cb.h>B.h+0.5))t+=' 台紙の外にはみ出している要素があり、台紙内のみでは切れます。';}
  if(svg)t+='。SVGにフォントは埋め込まれません。表示するにはSenとSawarabi Gothicが必要です。';
  if(!dl)t+=' この画面では保存ボタンを使えない場合があります。その時はプレビューを長押し（右クリック）で保存してください。';
  $('#expInfo').textContent=t;
}
function refreshExport(){
  $$('#segFmt button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.fmt===prefs.fmt)));
  $$('#segScale button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.scale===prefs.scale)));
  $('#fldScale').hidden=false;
  const fixed=!!state.s.canvasFixed;
  $$('#segRange button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.range===(prefs.expRange==='all'?'all':'board')));if(b.dataset.range==='board'){b.disabled=!fixed;b.title=fixed?'':'台紙の大きさが固定されていないので、全要素の範囲になります';}});
  $('#btnCopyImg').hidden=prefs.fmt==='svg';
  $('#btnCopySvg').hidden=prefs.fmt!=='svg';
  $('#expMargin').value=state.s.margin;
  $('#expBg').textContent=/^#[0-9a-f]{6}$/i.test(state.s.bg)?state.s.bg.toUpperCase():'#FFFFFF';
  $('#expTransp').checked=!!state.s.transparent;
  $('#expBg').disabled=!!state.s.transparent;
  $('#expBgSw').innerHTML=swatchRows(state.s.bg,c=>'data-bgsw="'+c+'"');
  const img=$('#expImg');
  const r=exportCanvas(Math.min(prefs.scale,2));
  if(r){try{img.src=r.canvas.toDataURL('image/png');}catch(_){}}
  updateExportInfo();
  requestRender();
}
function openExport(){
  if(!exportBounds(build())){toast('先に路線や駅を置いてください');return;}
  refreshExport();showDlg(dlgE);
}
$('#segFmt').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;prefs.fmt=b.dataset.fmt;savePrefs();refreshExport();});
$('#segScale').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;prefs.scale=+b.dataset.scale;savePrefs();refreshExport();});
$('#expMargin').addEventListener('input',e=>{const v=parseFloat(e.target.value);if(Number.isFinite(v)){state.s.margin=clamp(v,0,400);commit('margin');refreshExport();}});
$('#expTransp').addEventListener('change',e=>{state.s.transparent=e.target.checked;commit('transp');refreshExport();});
$('#expBgSw').addEventListener('click',e=>{const b=e.target.closest('button[data-bgsw]');if(!b)return;state.s.bg=b.dataset.bgsw;state.s.transparent=false;commit('bg');refreshExport();});
$('#expClose').addEventListener('click',()=>hideDlg(dlgE));
$('#btnSave').addEventListener('click',async()=>{
  if(prefs.fmt==='svg'){
    const P=build(),B=exportBounds(P);if(!B)return;
    await saveBlob('rosenzu.svg',new Blob([exportSVGText()],{type:'image/svg+xml'}));return;
  }
  await ensureFonts();
  const r=exportCanvas(prefs.scale);if(!r)return;
  try{await saveBlob('rosenzu.png',await toBlob(r.canvas));}catch(_){toast('画像を作れませんでした。倍率を下げてお試しください');}
});
$('#btnCopyImg').addEventListener('click',async()=>{
  await ensureFonts();
  const r=exportCanvas(prefs.scale);if(!r)return;
  try{
    const blob=await toBlob(r.canvas);
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);toast('画像をコピーしました');
  }catch(_){toast('コピーできませんでした。「保存」を使ってください');}
});
$('#segRange').addEventListener('click',e=>{const b=e.target.closest('button[data-range]');if(!b||b.disabled)return;prefs.expRange=b.dataset.range;savePrefs();refreshExport();});
$('#btnCopySvg').addEventListener('click',async()=>{
  const P=build(),B=exportBounds(P);if(!B)return;
  try{await navigator.clipboard.writeText(exportSVGText());toast('SVGをコピーしました');}
  catch(_){toast('コピーできませんでした。「保存」を使ってください');}
});

const dlgD=$('#dlgData'),dataText=$('#dataText');
function openData(){dataText.value=JSON.stringify(state,null,1);showDlg(dlgD);}
$('#dataClose').addEventListener('click',()=>hideDlg(dlgD));
$('#dataCopy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(dataText.value);toast('コピーしました');}
  catch(_){dataText.focus();dataText.select();toast('選択しました。Ctrl+Cでコピーしてください');}
});
$('#dataSave').addEventListener('click',()=>saveBlob(projFile(),new Blob([dataText.value],{type:'application/json'})));
function importText(txt){
  let ok=false;
  try{const o=JSON.parse(txt);ok=!!o&&typeof o==='object'&&(Array.isArray(o.lines)||Array.isArray(o.stations)||Array.isArray(o.texts));}catch(_){ok=false;}
  if(!ok){toast('読み込めませんでした。JSONの内容を確認してください');return false;}
  loadJSON(txt,false);
  const w=state._warn||{};
  // 履歴つきで保存されたファイルは、履歴も復元する（Undo/Redoが続きから使える）
  let o2=null;try{o2=JSON.parse(txt);}catch(_){}
  const restored=restoreHistory(o2);
  if(!restored)commit();
  fit();requestRender();
  const msgs=[];
  if(w.older)msgs.push('旧形式（v'+(numOr(o2&&o2.v,1))+'）のデータを新しい形式（v'+DATA_VERSION+'）に変換して読み込みました');
  if(w.newer)msgs.push('新しい形式のデータのため、一部が正しく読めない可能性があります');
  if(w.bad)msgs.push('存在しない路線への参照が'+w.bad+'件あり、外しました');
  if(w.dupIds)msgs.push('路線のIDが重複していたため、'+w.dupIds.groups+'本に新しいIDを付けました。駅の所属・駅番号は、位置から1本に決まる'+w.dupIds.remapped+'件を付け替え、決まらない'+w.dupIds.dropped+'件を外しました（駅は残しています）');
  markSaved();
  if(w.older){const lone=state.stations.filter(s=>!(s.lineIds||[]).length);if(lone.length&&state.lines.length)setTimeout(()=>openConvert(numOr(o2&&o2.v,1),lone.map(s=>s.id)),0);}
  toast(msgs.length?'読み込みました（'+msgs.join('。')+'）':(restored?'読み込みました（履歴も復元しました）':'読み込みました'));
  return true;
}
$('#dataLoad').addEventListener('click',()=>guarded(()=>{if(importText(dataText.value))hideDlg(dlgD);}));
$('#dataFile').addEventListener('click',()=>$('#dataPick').click());
$('#dataPick').addEventListener('change',e=>{
  const f=e.target.files&&e.target.files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{dataText.value=String(rd.result||'');if(importText(dataText.value))hideDlg(dlgD);};
  rd.readAsText(f);e.target.value='';
});

/* ================= table-driven generation ================= */
const dlgT=$('#dlgTable'),tblRows=$('#tblRows');
function renderTableRows(){
  const rows=state.table;
  tblRows.innerHTML=rows.length?rows.map(r=>(
    '<div class="trow" data-id="'+r.id+'">'
    +'<input type="text" class="tf-no" data-f="routeNo" placeholder="1" value="'+esc(r.routeNo)+'" inputmode="numeric">'
    +'<input type="text" data-f="routeName" placeholder="路線名/種別" value="'+esc(r.routeName)+'">'
    +'<input type="text" data-f="station" placeholder="駅名" value="'+esc(r.station)+'">'
    +'<input type="text" class="tf-num" data-f="num" placeholder="駅番号 (A01)" value="'+esc(r.num||'')+'" aria-label="駅番号" maxlength="12">'
    +'<div class="tf-modeseg" role="group" aria-label="距離モード" title="距離モード（その路線の最初に指定した行が使われます。もう一度押すと未指定に戻ります。未指定は、新しい路線は中距離、上書きするときは今のモードのまま）">'+MODE_KEYS.map(k=>'<button type="button" data-fm="'+k+'" aria-pressed="'+(r.mode===k)+'">'+MODES[k].name.replace('距離','')+'</button>').join('')+'</div>'
    +'<label class="chk"><input type="checkbox" data-f="hub"'+(r.hub?' checked':'')+'> ハブ</label>'
    +'<button type="button" class="trow-del" data-del="'+r.id+'" aria-label="この行を削除">✕</button>'
    +'</div>'
  )).join(''):'<p class="note" style="margin:0">まだ行がありません。「行を追加」から入力してください。</p>';
}
function openTable(){renderTableRows();showDlg(dlgT);}
$('#tblClose').addEventListener('click',()=>hideDlg(dlgT));
$('#tblAddRow').addEventListener('click',()=>{
  const last=state.table[state.table.length-1];
  state.table.push({id:nid(),routeNo:last?last.routeNo:'1',routeName:last?last.routeName:'',station:'',num:'',hub:false,mode:last?(last.mode||''):''});
  renderTableRows();scheduleSave();
  const rows=$$('.trow',tblRows),lastRow=rows[rows.length-1],inp=lastRow&&lastRow.querySelector('[data-f="station"]');
  if(inp)inp.focus();
  tblRows.scrollTop=tblRows.scrollHeight;
});
tblRows.addEventListener('input',e=>{
  const el=e.target,row=el.closest('.trow');if(!row||!el.dataset.f)return;
  const id=+row.dataset.id,r=state.table.find(x=>x.id===id);if(!r)return;
  if(el.dataset.f==='hub')r.hub=el.checked;else r[el.dataset.f]=el.value;
  scheduleSave();
});
tblRows.addEventListener('click',e=>{
  const fm=e.target.closest('button[data-fm]');
  if(fm){
    const row=fm.closest('.trow'),r=row&&state.table.find(x=>x.id===+row.dataset.id);
    if(r){r.mode=(r.mode===fm.dataset.fm)?'':fm.dataset.fm;row.querySelectorAll('button[data-fm]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.fm===r.mode)));scheduleSave();}
    return;
  }
  const b=e.target.closest('[data-del]');if(!b)return;
  state.table=state.table.filter(x=>x.id!==(+b.dataset.del));
  renderTableRows();scheduleSave();
});
function generateFromTable(dir,dupMode){
  dir=dir==='v'?'v':'h';
  const overwritten=new Set();
  const rows=state.table.filter(r=>r.station&&r.station.trim());
  if(!rows.length){toast('駅名を1つ以上入力してください');return;}
  const order=[],groups=new Map();
  for(const r of rows){
    const key=(r.routeNo||'').trim()||'1';
    if(!groups.has(key)){groups.set(key,[]);order.push(key);}
    groups.get(key).push(r);
  }
  const S=state.s,hubHalf=S.stH/2;
  const existingByName=new Map();
  for(const s of state.stations)if(s.text&&s.text.trim()&&!existingByName.has(s.text.trim()))existingByName.set(s.text.trim(),s);
  const curB=bounds(build(),Object.assign({},S,{canvasFixed:false})); // 台紙ではなく、いまある内容の範囲
  const toXY=(along,cross)=>dir==='h'?[along,cross]:[cross,along];
  let laneCross=curB?Math.ceil((dir==='h'?(curB.y+curB.h+70):(curB.x+curB.w+70))/10)*10:100;
  const startAlong=curB?Math.round((dir==='h'?curB.x:curB.y)/10)*10:60;
  const touched=new Set(),dupNums=[];   // dupNums: 同じ路線の中で番号が重なったもの（警告して、そのまま反映する）
  for(const key of order){
    const list=groups.get(key);
    const routeName=((list.find(r=>r.routeName&&r.routeName.trim())||{}).routeName||'').trim();
    const rowMode=(list.find(r=>MODE_KEYS.includes(r.mode))||{}).mode||'';   // 路線表の「モード」（その路線の最初に指定した行）。空欄は、いまのモード
    const mkey=rowMode||(MODES[S.mode]?S.mode:'mid');
    const vals=mkey===S.mode?curVals(S):modeStd(mkey);                        // 新しく作る路線・駅の大きさ（個別設定または、そのモードの標準値）
    const kS=S.scale||1,mf=vals.mh/(S.stH/kS),gapR=vals.gap*kS;
    let routeLineId=null;
    let [cx,cy]=toXY(startAlong,laneCross),first=true,prevHalf=0;
    const pts=[],placed=[];
    for(const row of list){
      const name=row.station.trim();
      const ex=existingByName.get(name);
      const curHalf=ex?supportAlong(ex,S,dir==='h'?1:0,dir==='h'?0:1):(row.hub?hubHalf*mf:vals.mw*kS/2);
      let tx,ty;
      if(ex){tx=ex.x;ty=ex.y;}
      else if(first){[tx,ty]=toXY(startAlong+curHalf,laneCross);}
      else if(dir==='h'){tx=cx+prevHalf+gapR+curHalf;ty=cy;}
      else{tx=cx;ty=cy+prevHalf+gapR+curHalf;}
      prevHalf=curHalf;
      if(first){
        pts.push([tx,ty]);
      }else if(Math.abs(tx-cx)>0.5||Math.abs(ty-cy)>0.5){
        if(Math.abs(ty-cy)>0.5&&Math.abs(tx-cx)>0.5)pts.push(dir==='h'?[tx,cy]:[cx,ty]);
        pts.push([tx,ty]);
      }
      placed.push({name,x:tx,y:ty,hub:!!row.hub||!!ex,existing:!!ex,num:(row.num||'').trim()});
      cx=tx;cy=ty;first=false;
    }
    const uniq=pts.filter((p,i)=>i===0||p[0]!==pts[i-1][0]||p[1]!==pts[i-1][1]);
    if(uniq.length>=2){
      // 同じ名前の既存路線: 上書き（形だけ作り直す。色などの設定とIDは残す）か、新しい路線として作る
      const target=(dupMode==='overwrite'&&routeName)?state.lines.find(L=>(L.name||'').trim()===routeName&&!overwritten.has(L.id)):null;
      if(target){
        target.pts=uniq;target.name=routeName;target.dash=null;target.cross=null;
        if(rowMode){target.mode=rowMode;target.k=null;target.gap=vals.gap;target.width=vals.lw;}
        routeLineId=target.id;overwritten.add(target.id);touched.add('line:'+target.id);
      }else{
        const lineId=nid();
        routeLineId=lineId;
        state.lines.push({id:lineId,mode:mkey,k:null,gap:vals.gap,width:vals.lw,z:nextZ(),pts:uniq,color:NEW_LINE_COLOR,r:8,name:routeName,dash:null,cross:null,numShape:''});
        touched.add('line:'+lineId);
      }
    }
    for(const p of placed){
      if(p.existing){
        const ex=existingByName.get(p.name);
        if(p.hub&&ex.kind!=='hub'){ex.kind='hub';ex.lanesX=1;ex.lanesY=1;ex.alignX='center';ex.alignY='center';}
        if(routeLineId!==null){ex.lineIds=ex.lineIds||[];if(!ex.lineIds.includes(routeLineId))ex.lineIds.push(routeLineId);if(p.num){ex.nums=ex.nums||{};ex.nums[routeLineId]=p.num;}}
        touched.add('st:'+ex.id);
        continue;
      }
      const ang=dir==='h'?0:90;
      const stObj={id:nid(),kind:p.hub?'hub':'st',x:p.x,y:p.y,ang,lanes:1,text:p.name,pos:'right',vert:false,autoLabel:true,align:'center',nums:(routeLineId!==null&&p.num)?{[routeLineId]:p.num}:{},lineIds:routeLineId!==null?[routeLineId]:[],mw:vals.mw,mh:vals.mh,fs:vals.fs};
      if(p.hub){stObj.lanesX=1;stObj.lanesY=1;stObj.alignX='center';stObj.alignY='center';}
      defaultsForAng(stObj);
      state.stations.push(stObj);
      existingByName.set(p.name,stObj);
      touched.add('st:'+stObj.id);
    }
    {const seen=new Map();for(const q of placed){if(q.num)seen.set(q.num,(seen.get(q.num)||0)+1);}
     for(const [n,c] of seen)if(c>1)dupNums.push((routeName||('路線'+key))+'の「'+n+'」');}
    laneCross+=LANE_Y*(S.stH/BASE_STD.stH)*(mf<1?0.6:1);
  }
  sel=touched;selVi=-1;selSeg=null;selWhole=true;
  commit();(state.s.canvasFixed?fitContent:fit)();onSelChange();
  toast((overwritten.size?'生成しました（'+overwritten.size+'本の路線を上書き。元に戻すにはCtrl+Z）':'生成しました（元に戻すにはCtrl+Z）')+(dupNums.length?'　駅番号が重複しています: '+dupNums.join('、')+'（そのまま反映しました）':''));
}
// 路線表の路線名が、すでにある路線と同じかどうか
function tableDupNames(){
  const groups=new Map();
  for(const r of state.table.filter(r=>r.station&&r.station.trim())){
    const key=(r.routeNo||'').trim()||'1';
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(r);
  }
  const out=[];
  for(const list of groups.values()){
    const nm=((list.find(r=>r.routeName&&r.routeName.trim())||{}).routeName||'').trim();
    if(nm&&state.lines.some(L=>(L.name||'').trim()===nm)&&!out.includes(nm))out.push(nm);
  }
  return out;
}
let pendingGenDir='h';
function startGenerate(dir){
  const dup=tableDupNames();
  if(!dup.length){generateFromTable(dir,'new');return;}
  pendingGenDir=dir;
  $('#dupMsg').textContent='「'+dup.join('」「')+'」と同じ名前の路線が、すでにあります。どうしますか？';
  showDlg($('#dlgDup'));
}
$('#dupBtns').addEventListener('click',e=>{
  const b=e.target.closest('button[data-dup]');if(!b)return;
  hideDlg($('#dlgDup'));
  if(b.dataset.dup==='cancel'){showDlg(dlgT);return;}
  generateFromTable(pendingGenDir,b.dataset.dup);
});
const dlgDir=$('#dlgDir');
$('#tblGenerate').addEventListener('click',()=>{
  if(!state.table.some(r=>r.station&&r.station.trim())){toast('駅名を1つ以上入力してください');return;}
  hideDlg(dlgT);showDlg(dlgDir);
});
$('#dirH').addEventListener('click',()=>{hideDlg(dlgDir);startGenerate('h');});
$('#dirV').addEventListener('click',()=>{hideDlg(dlgDir);startGenerate('v');});
$('#dirCancel').addEventListener('click',()=>{hideDlg(dlgDir);showDlg(dlgT);});
$('#extBtns').addEventListener('click',e=>{const b=e.target.closest('button[data-ext]');if(b)resolveExtend(b.dataset.ext);});
$('#extCancel').addEventListener('click',()=>resolveExtend('cancel'));
$('#dlgExt').addEventListener('close',()=>{if(pendingStart&&!pendingStart.done)resolveExtend('cancel');});

/* ================= wiring ================= */
$$('.tool[data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
function newBlank(fmt){
  curFile=null;
  const S=Object.assign({},state.s);
  S.format='standard';S.grid=FORMATS.standard.grid;S.mode='mid';S.cur=null;applyScale(S);   // 新規作成の初期モードは中距離
  for(const k of ['lineColor','stInk','stFill','labelColor','hubColor','hubText','bg'])S[k]=FORMAT[k];   // 白紙の色は、42色の標準に戻す（前の図の色を引き継がない）
  state=fresh();state.s=S;
  state.s.canvasFixed=true;state.s.canvasW=1920;state.s.canvasH=1080;
  sel=new Set();selVi=-1;selSeg=null;selWhole=false;drawing=null;
  commit();fit();onSelChange();updateProjName();markSaved();
  toast('白紙を作成しました（中距離モード・台紙 1920×1080）');
}
function loadSample(){curFile=null;state=demoState();sel=new Set();selVi=-1;selSeg=null;selWhole=false;drawing=null;commit();fit();onSelChange();updateProjName();markSaved();toast('サンプルを開きました');}

/* ---- project file name / save / open ---- */
let curFile=null; // いま開いている（最後に保存した）ファイル名。JSONの中のプロジェクト名（state.name）とは別
const cleanName=n=>String(n||'').replace(/\.json$/i,'').replace(/[\\/:*?"<>|]/g,'').trim().slice(0,60);
function projFile(){return curFile||((cleanName(state.name)||'rosenzu-project')+'.json');}
function updateProjName(){
  const n=(state.name||'').trim(),el=$('#projName');
  el.textContent=n||curFile||'';
  el.title=(n?'プロジェクト名: '+n:'')+(curFile?(n?'　':'')+'ファイル: '+curFile:'');
}
// 保存するファイル。「履歴を含めて保存」がオンなら、直近30件までの履歴（Undo/Redoの元）も入れる
const HIST_SAVE_MAX=30;
function projectJSON(){
  const main=JSON.stringify(state,null,1);
  if(!prefs.saveHistory||hist.i<1)return main;
  const from=Math.max(0,hist.i-(HIST_SAVE_MAX-1)),entries=hist.s.slice(from,hist.i+1).map(x=>{try{return JSON.parse(x);}catch(_){return null;}}).filter(Boolean);
  const h={v:1,limit:HIST_SAVE_MAX,index:entries.length-1,entries};
  return main.replace(/\n\}\s*$/,',\n "history": '+JSON.stringify(h)+'\n}');
}
function restoreHistory(o){
  const h=o&&o.history;
  if(!h||!Array.isArray(h.entries)||!h.entries.length)return false;
  const list=h.entries.slice(-HIST_SAVE_MAX).filter(e=>e&&typeof e==='object'&&Array.isArray(e.lines));
  if(!list.length)return false;
  const cur=snapshot(),strs=list.map(e=>{try{return JSON.stringify(normalize(e));}catch(_){return null;}}).filter(Boolean);
  if(!strs.length)return false;
  if(strs[strs.length-1]!==cur)strs.push(cur);
  hist.s=strs;hist.i=strs.length-1;lastKey=null;
  updateUndo();
  return true;
}
async function saveProject(){const fn=projFile();await saveBlob(fn,new Blob([projectJSON()],{type:'application/json'}));curFile=fn;updateProjName();markSaved();}
$('#openPick').addEventListener('change',e=>{
  const f=e.target.files&&e.target.files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{if(importText(String(rd.result||''))){curFile=f.name;updateProjName();}};
  rd.readAsText(f);e.target.value='';
});
$$('[data-close]').forEach(b=>b.addEventListener('click',()=>hideDlg($('#'+b.dataset.close))));

/* ---- view / theme ---- */
function applyView(){
  const c=document.body.classList;
  for(const k of ['left','right','toolbox','status','layers','tbar'])c.toggle('hide-'+k,prefs.view[k]===false);
  requestAnimationFrame(()=>{resize();requestRender();});
}
function applyTheme(){
  const r=document.documentElement;
  if(prefs.theme==='light'||prefs.theme==='dark')r.setAttribute('data-theme',prefs.theme);else r.removeAttribute('data-theme');
  readCss();requestRender();
}
// 画面の大きさに合わせてUIの大きさを変える。マウスの大きな画面では少しコンパクトに、タッチの端末では指で押しやすい大きさに。表示メニューで手動にもできる
function uiScale(){
  const fixed={s:0.82,m:1,l:1.2}[prefs.uiScale];
  if(fixed)return fixed;
  const W=innerWidth,H=innerHeight,coarse=matchMedia('(pointer:coarse)').matches;
  return coarse?(W>=760?1.08:1):clamp(Math.min(W/1500,H/820),0.78,0.92);
}
// オプションとプロパティの高さの配分（境界をドラッグ／矢印キーで変える。片方を広げると、もう片方が狭くなる）
function applyOptH(f){prefs.optH=clamp(Number.isFinite(f)?f:0.4,0.12,0.88);insp.style.setProperty('--opth',(prefs.optH*100).toFixed(1)+'%');}
(function(){
  const sp=$('#optSplit');let on=false;
  sp.addEventListener('pointerdown',e=>{on=true;try{sp.setPointerCapture(e.pointerId);}catch(_){}e.preventDefault();});
  sp.addEventListener('pointermove',e=>{if(!on)return;const r=insp.getBoundingClientRect();if(r.height>0)applyOptH((e.clientY-r.top)/r.height);});
  const end=()=>{if(on){on=false;savePrefs();}};
  sp.addEventListener('pointerup',end);sp.addEventListener('pointercancel',end);
  sp.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();applyOptH(prefs.optH+(e.key==='ArrowUp'?-0.05:0.05));savePrefs();}});
})();
function applySideH(){document.documentElement.style.setProperty('--sideh',prefs.sideH+'%');}
function applyUiScale(){document.documentElement.style.setProperty('--u',uiScale().toFixed(3));}
window.addEventListener('resize',()=>{applyUiScale();});
const zoomBy=f=>{const {W,H}=sizeOf();zoomAt(W/2,H/2,f);};

/* ---- confirm dialog (touch: avoid deleting with one accidental tap) ---- */
let cfFn=null;
function askConfirm(msg,yes,fn){cfFn=fn;$('#cfMsg').textContent=msg;$('#cfYes').textContent=yes||'実行する';showDlg($('#dlgConfirm'));}
$('#cfYes').addEventListener('click',()=>{const f=cfFn;cfFn=null;hideDlg($('#dlgConfirm'));if(f)f();});
$('#cfNo').addEventListener('click',()=>{cfFn=null;hideDlg($('#dlgConfirm'));});
$('#dlgConfirm').addEventListener('close',()=>{cfFn=null;});

