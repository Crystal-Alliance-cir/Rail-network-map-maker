'use strict';
function setTool(t){
  const want=t;
  if(t==='curve'||t==='branch'){t='line';}
  if(drawing&&(t!=='line'||(want==='curve')!==lineCurve||(want==='branch')!==lineBranch))finishLine();
  lineCurve=want==='curve'&&t==='line';lineBranch=want==='branch'&&t==='line';
  if(t!=='link'){linkA=null;linkHover=null;}
  if(typeof qeOpen!=='undefined'&&qeOpen&&qeMode!=='opt')closeQE();
  tool=t;hoverPt=null;ghost=null;guides=[];
  if(typeof TB_ITEMS!=='undefined'){for(const it of TB_ITEMS)if(it.tools&&it.tools.includes(want))tbCur[it.id]=want;setTimeout(renderTB,0);}
  $$('.tool[data-tool],[data-tbtool]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.tool||b.dataset.tbtool)===want)));
  cv.style.cursor=t==='pan'?'grab':t==='select'?'default':'crosshair';
  updateToolOpts();updateHint();requestRender();
}
function updateToolOpts(){
  const el=$('#toolopts');
  if(tool==='station'||tool==='dt'){
    const forced=prefs.lanes>LANE_SLIDER_MAX,manual=prefs.manualLanes||forced;
    el.innerHTML='<span class="lbl">レーン数</span>'+laneSliderHTML('tool','lanes','レーン数',prefs.lanes)
      +'<label class="chk"><input type="checkbox" id="optManual"'+(manual?' checked':'')+(forced?' disabled':'')+'> 手動</label>'
      +(manual?'<input type="number" id="optLanes" min="1" max="'+MAXL+'" value="'+prefs.lanes+'" style="width:64px;height:28px">':'')
      +'<span class="lbl">所属</span><span class="note" style="margin:0">置いた路線に自動で所属</span>';
  }else if(tool==='hub'){
    const forced=prefs.hubX>LANE_SLIDER_MAX||prefs.hubY>LANE_SLIDER_MAX,manual=prefs.manualLanes||forced;
    el.innerHTML='<span class="lbl">横</span>'+laneSliderHTML('tool','hubX','横のレーン数',prefs.hubX)+'<span class="lbl">縦</span>'+laneSliderHTML('tool','hubY','縦のレーン数',prefs.hubY)
      +'<label class="chk"><input type="checkbox" id="optManual"'+(manual?' checked':'')+(forced?' disabled':'')+'> 手動</label>'
      +(manual?'<input type="number" id="optHX" min="1" max="'+MAXL+'" value="'+prefs.hubX+'" style="width:56px;height:28px"><span class="lbl">×</span><input type="number" id="optHY" min="1" max="'+MAXL+'" value="'+prefs.hubY+'" style="width:56px;height:28px">':'')
      +'<span class="lbl">所属</span><span class="note" style="margin:0">置いた路線に自動で所属</span>';
  }else el.innerHTML='';
}
const MODE_NAME={select:'選択・移動',marquee:'範囲選択',erase:'削除（タップで消す）',pan:'表示の移動',line:'路線を引く',curve:'カーブ',branch:'支線',dt:'複線化',station:'駅を置く',hub:'ハブ駅を置く',link:'乗換をつなぐ',text:'文字を置く'};
function updateHint(){
  const S=state.s;
  $('#modeChip').textContent=(MODE_NAME[tool==='line'?(lineCurve?'curve':lineBranch?'branch':'line'):tool]||'')+'モード';
  const h={
    select:'クリックで選択、ドラッグで移動（Altを押しながらで複製）。線は「点と点の間の区間」、折れ点は「点」として選べます。何もない所のドラッグは範囲選択（Shiftで追加）、線のダブルクリックで折れ点を追加できます。',
    marquee:'ドラッグで囲んだ範囲を選択します。Shiftで追加選択。',
    erase:'駅・路線・文字をクリックすると削除します。',
    line:drawing?'クリックで点を追加、ダブルクリックかEnterで確定。Backspaceで1点戻る。Shiftで自由な角度。':'クリックで始点を置きます。45°刻みに揃い、既存の線・駅・レーン位置に吸い付きます。既存路線の端から始めると延伸か新規かを選べます。',
    station:'線の近くをクリックすると線上に置かれ、隣の駅とは'+S.stGap+'pxあけて揃います。Altで吸着を一時的に外せます。',
    hub:'線が交わる所の近くをクリックすると、交点に置かれます。縦横のレーン数は下のバーで選べます。',
    link:linkA!=null?'つなぐ相手の駅をクリックします（同じ駅をもう一度押すか Esc で取り消し）。':'乗換でつなぐ1つ目の駅をクリックします。',
    text:'クリックした位置に文字を置きます。',
    pan:'ドラッグで表示を動かします。'
  };
  $('#hint').textContent=h[tool]||'';$('#hint').title=h[tool]||'';
}

/* ================= inspector ================= */
const fld=(l,i)=>'<label class="fld"><span>'+l+'</span>'+i+'</label>';
const inNum=(a,v,o)=>{o=o||{};return '<input type="number" data-a="'+a+'" value="'+(v==null?'':r2(v))+'" step="'+(o.step||1)+'"'+(o.min!=null?' min="'+o.min+'"':'')+(o.max!=null?' max="'+o.max+'"':'')+(o.ph?' placeholder="'+esc(o.ph)+'"':'')+' inputmode="decimal">';};
const inTxt=(a,v,o)=>{o=o||{};return '<input type="text" data-a="'+a+'" value="'+esc(v)+'"'+(o.ph?' placeholder="'+esc(o.ph)+'"':'')+' autocomplete="off" spellcheck="false">';};
const inCol=(a,v)=>'<span class="hexcur">'+esc(/^#[0-9a-f]{6}$/i.test(v)?String(v).toUpperCase():'')+'</span>';   // 色は42色のプリセットだけ。いまの色の表示のみ
// 4方向（上・左・右・下）の選択。実際の方向と同じ配置（十字）にする。o.center=[値,表示] で中央のボタンを足せる
const inDir=(a,cur,o)=>{
  o=o||{};
  const b=(v,l,area)=>'<button type="button" data-a="'+a+'" data-v="'+v+'" aria-pressed="'+(String(cur)===String(v))+'" style="grid-area:'+area+'" title="'+(o.names&&o.names[v]||l)+'">'+l+'</button>';
  return '<div class="dirpad" role="group">'+b('top','上','1 / 2')+b('left','左','2 / 1')+(o.center?b(o.center[0],o.center[1],'2 / 2'):'')+b('right','右','2 / 3')+b('bottom','下','3 / 2')+'</div>';
};
// 横書き・縦書き: 状態が分かる2つのボタン（文字の向きの見本つき）
const inWriting=(a,vert)=>'<div class="wr" role="group" aria-label="文字の向き">'
  +'<button type="button" data-a="'+a+'" data-v="0" aria-pressed="'+(!vert)+'" title="横書き"><span class="wsamp">あい</span><span>横書き</span></button>'
  +'<button type="button" data-a="'+a+'" data-v="1" aria-pressed="'+(!!vert)+'" title="縦書き"><span class="wsamp v">あい</span><span>縦書き</span></button></div>';
// 揃え（左・中央・右／上・中央・下）: 実際の配置結果を模した見本をボタンにする。
//   opts: [[値,ラベル,位置0〜2],…]  vertical=true なら縦に並べる（上・中央・下）
function alignIcon(vertical,idx,square){
  const lane=[9,15,21][idx],ln=[0,1,2].map(i=>[9,15,21][i]);
  if(vertical){   // レーンが縦に並ぶ（横線が3本）: 縦長の駅マーカー
    return '<svg viewBox="0 0 40 30" class="aic" aria-hidden="true"><rect x="'+(square?9:14)+'" y="'+(square?3:3)+'" width="'+(square?22:12)+'" height="24" rx="'+(square?7:6)+'" fill="none" stroke="currentColor" stroke-width="1.5"/>'
      +ln.map(y=>'<line x1="3" y1="'+y+'" x2="37" y2="'+y+'" stroke="currentColor" stroke-width="1" opacity=".35"/>').join('')
      +'<line x1="3" y1="'+lane+'" x2="37" y2="'+lane+'" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>';
  }
  const x=[12,20,28][idx],lx=[12,20,28];   // レーンが横に並ぶ（縦線が3本）: 横長の駅マーカー
  return '<svg viewBox="0 0 40 30" class="aic" aria-hidden="true"><rect x="4" y="'+(square?4:9)+'" width="32" height="'+(square?22:12)+'" rx="'+(square?7:6)+'" fill="none" stroke="currentColor" stroke-width="1.5"/>'
    +lx.map(v=>'<line x1="'+v+'" y1="2" x2="'+v+'" y2="28" stroke="currentColor" stroke-width="1" opacity=".35"/>').join('')
    +'<line x1="'+x+'" y1="2" x2="'+x+'" y2="28" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>';
}
const inAlign=(a,opts,cur,vertical,square)=>'<div class="al'+(vertical?' v':'')+'" role="group">'+opts.map(([v,l,i])=>'<button type="button" data-a="'+a+'" data-v="'+v+'" aria-pressed="'+(String(v)===String(cur))+'" title="'+l+'">'+alignIcon(vertical,i,square)+'<span>'+l+'</span></button>').join('')+'</div>';
const inVSeg=(a,opts,cur)=>'<div class="vseg" role="group">'+opts.map(([v,l])=>'<button type="button" data-a="'+a+'" data-v="'+v+'" aria-pressed="'+(String(v)===String(cur))+'">'+l+'</button>').join('')+'</div>';
const NUMPOS_LABEL={between:'駅と駅名の間',inside:'駅の中（通常駅のみ・枠なし）',left:'駅の左',right:'駅の右',top:'駅の上',bottom:'駅の下'};
const inSeg=(a,opts,cur,numeric)=>'<div class="seg" role="group">'+opts.map(([v,l])=>'<button type="button" data-a="'+a+'" data-v="'+v+'"'+(numeric?' data-t="n"':'')+' aria-pressed="'+(String(v)===String(cur))+'">'+l+'</button>').join('')+'</div>';
const inChk=(a,v,l)=>'<label class="chk"><input type="checkbox" data-a="'+a+'"'+(v?' checked':'')+'> '+l+'</label>';
const swatchRows=(cur,attr)=>{
  const c=(/^#[0-9a-f]{6}$/i.test(cur||'')?cur.toLowerCase():'');
  return '<div class="swrow" role="group" aria-label="色のテンプレート">'+[0,1,2,3,4,5].map(i=>PRESET_COLORS.slice(i*7,i*7+7)).map((r,ri)=>'<div class="swl">'+r.map((p,ci)=>'<button type="button" class="sw" '+attr(p)+' title="'+PRESET_HUES[ci]+' 段階'+(ri+1)+' '+p+'" aria-label="'+PRESET_HUES[ci]+' 段階'+(ri+1)+' '+p+'" style="background:'+p+'"'+(p.toLowerCase()===c?' data-cur="1"':'')+' aria-label="'+p+'"></button>').join('')+'</div>').join('')+'</div>';
};
const swatchRow=(a,cur)=>swatchRows(cur,p=>'data-a="'+a+'" data-v="'+p+'"');
const selActions=()=>'<div class="btns"><button type="button" class="mini" data-act="copy">コピー</button><button type="button" class="mini" data-act="dup">複製</button><button type="button" class="mini danger" data-act="del">削除</button></div>';

// レーン数: UIは1〜4のまま。「手動入力」で99まで数値入力できる
const LANE_SLIDER_MAX=8;
// レーン数: Rangeスライダー（1〜8）。現在の値を右に表示する。9以上は、手動入力（最大99）でそのまま使える
function laneSliderHTML(kind,key,label,n){
  const v=Math.min(Math.max(1,n),LANE_SLIDER_MAX);
  let ticks='';for(let i=1;i<=LANE_SLIDER_MAX;i++)ticks+='<span>'+i+'</span>';
  return '<div class="lsl"><input type="range" class="lanerange" data-lk="'+kind+':'+key+'" min="1" max="'+LANE_SLIDER_MAX+'" step="1" value="'+v+'" aria-label="'+esc(label)+'" aria-valuetext="'+n+'本"><output class="lanevalue">'+n+'</output></div>'
    +(kind==='insp'?'<div class="laneticks" aria-hidden="true">'+ticks+'</div>':'');
}
function lanesControl(path,lanes,withNum){
  const forced=lanes>LANE_SLIDER_MAX,manual=prefs.manualLanes||forced;
  let h='<div class="row"><label>レーン数</label><div>'+laneSliderHTML('insp',path,'レーン数',lanes)+'</div></div>';
  h+='<div class="row"><label></label><label class="chk"><input type="checkbox" data-pref="manualLanes"'+(manual?' checked':'')+(forced?' disabled':'')+'> 手動入力（最大'+MAXL+'）</label></div>';
  if(manual&&withNum)h+='<div class="row"><label></label>'+inNum(path,lanes,{min:1,max:MAXL})+'</div>';
  return h;
}
function hubLanesControl(path,label,n){
  const forced=n>LANE_SLIDER_MAX,manual=prefs.manualLanes||forced;
  let h='<div class="row"><label>'+label+'</label><div>'+laneSliderHTML('insp',path,label,n)+'</div></div>';
  if(manual)h+='<div class="row"><label></label>'+inNum(path,n,{min:1,max:MAXL})+'</div>';
  return h;
}
function stSection(s){
  const S=state.s,hub=s.kind==='hub';
  // 並び: 基本（種類・名前）→ ラベル → 駅番号 → 所属
  let h='<section class="sec"><h2>'+(hub?'ハブ駅':'駅')+'</h2>';
  h+='<div class="row"><label>種類</label>'+inSeg('st.kind',[['st','通常'],['hub','ハブ']],s.kind)+'</div>';
  h+='<div class="row"><label>名前</label>'+inTxt('st.text',s.text,{ph:'駅名'})+'</div>';
  h+='<div class="row"><label>透過</label>'+inChk('st.trans',!!s.trans,'背景を薄くする').replace('<label class="chk"','<label class="chk" title="駅の背景を30%にして、中を通る路線を見せる"')+'</div>';
  h+='<h3 class="sub">レーン</h3>'+stLanesHTML([s]);   // 2026-12-03: レーン数・レーン揃えは「詳細」から出して、ここに置く
  // 種類（通常／ハブ）を切り替えても、並びは組み替えない（ハブ駅では、使わない項目を薄く表示する）
  const eff=effectivePos(state).get(s.id)||s.pos;
  const pad=inDir('st.pos',eff,{center:['none','なし'],names:{none:'ラベルを表示しない'}});
  h+='<h3 class="sub">ラベル</h3>';
  h+='<div class="row"><label>位置</label>'+(hub?'<fieldset class="dimfs" disabled>'+pad+'</fieldset>':pad)+'</div>';
  h+=hub?'<p class="note">ハブ駅は駅名を枠の中に出します。</p>'
    :(s.autoLabel===false?'<p class="note">手で選んだ位置です。自動に戻すときは「デフォルトに戻す」。</p>':'<p class="note">重なるときは自動で反対側へ。</p>');
  h+='<div class="row"><label>文字の向き</label>'+inWriting('st.vert',s.vert)+'</div>';
  h+='<div class="row"><label>折り返し</label>'+(hub?'<fieldset class="dimfs" disabled>'+inChk('st.wrap',!!s.wrap,'自動で折り返す')+'</fieldset>':inChk('st.wrap',!!s.wrap,'自動で折り返す').replace('<label class="chk"','<label class="chk" title="表示領域に収まらないとき次の行へ。縦書きは右から左へ列を折り返す"'))+'</div>';
  {   // 2026-12-03: 所属路線と駅番号を1つの一覧に（☑ 駅番号 路線名）
    const nm=s.nums||{};
    h+='<h3 class="sub">所属路線・駅番号</h3>';
    if(state.lines.length)h+='<div class="membnum">'+state.lines.map(L=>{const on=(s.lineIds||[]).includes(L.id);
      return '<div class="mnrow'+(on?' on':'')+'"><input type="checkbox" data-a="stline.'+L.id+'"'+(on?' checked':'')+' aria-label="'+esc(lineLabel(L))+'に所属"><input type="text" class="mnnum" data-a="stnum.'+L.id+'" value="'+esc(nm[L.id]||'')+'" placeholder="番号" aria-label="'+esc(lineLabel(L))+'の駅番号" spellcheck="false" autocomplete="off"><span class="mnname"><i class="chip" style="background:'+esc(L.color||S.lineColor)+'"></i>'+esc(lineLabel(L))+'</span></div>';}).join('')+'</div>';
    else h+='<div class="row"><label>番号</label>'+inTxt('stnum.0',nm['0']||'',{ph:'例: A01'})+'</div><p class="note keep">路線がありません。</p>';
  }
  h+=''
    +'<div class="btns"><button type="button" class="mini" data-act="nearmemb">近くの路線を所属にする</button></div>'
    +'<p class="note">線に重ねただけでは所属しません。</p>';
  h+='<div class="btns"><button type="button" class="mini" data-act="detail">詳細…（番号の位置・線の向き）</button></div>';
  return h+'</section>';
}
// プロパティのタブ: 駅は「個別」と「路線の共通」。路線を選んだときは共通だけ（タブなし）
let propTab='own',propLineId=null;
function stLinesOf(s){return (s.lineIds||[]).map(getL).filter(Boolean);}
function propTabLine(){   // 駅の「路線の共通」タブを開いているとき、編集する路線
  if(propTab!=='line')return null;const o=singleSel();if(!o||o.k!=='st')return null;
  const ls=stLinesOf(o.obj);return ls.find(L=>L.id===propLineId)||ls[0]||null;
}
function withLineTarget(fn){
  const L=propTabLine();if(!L)return fn();
  const k=sel,a=selSeg,b=selVi,w=selWhole;sel=new Set(['line:'+L.id]);selSeg=null;selVi=-1;selWhole=true;
  try{return fn();}finally{sel=k;selSeg=a;selVi=b;selWhole=w;}
}
function stTabs(s){
  const t=(v,l)=>'<button type="button" role="tab" data-act="ptab" data-v="'+v+'" aria-selected="'+(propTab===v)+'">'+l+'</button>';
  let h='<div class="ptabs" role="tablist">'+t('own','個別')+t('line','路線の共通')+'</div>';
  if(propTab!=='line'){
    h+=stSection(s);
    if(s.ov&&s.ov.length&&stLinesOf(s).some(L=>L.sd))h+='<section class="sec"><div class="btns"><button type="button" class="mini" data-act="sdreset">路線の共通に合わせる</button></div><p class="note">個別に変えた項目を、路線の共通の値に戻します。</p></section>';
    return h;
  }
  const ls=stLinesOf(s),L=propTabLine();
  if(!L)return h+'<section class="sec"><p class="note keep">所属路線がありません。「個別」の所属路線から選んでください。</p></section>';
  if(ls.length>1)h+='<section class="sec"><div class="seg ptline" role="group">'+ls.map(x=>'<button type="button" data-act="ptline" data-v="'+x.id+'" aria-pressed="'+(x===L)+'"><i class="chip" style="background:'+esc(x.color||state.s.lineColor)+'"></i>'+esc(lineLabel(x))+'</button>').join('')+'</div></section>';
  return h+withLineTarget(()=>lineSection(L,true)+modeBoxHTML()+sdSection(L));
}
// 路線単位の共通: この路線の駅に効く値。駅ごとに変えた項目（ov）はそちらが優先
function sdSection(L){
  const sd=L.sd||{},np=sd.numPos==null?'':sd.numPos;
  return '<section class="sec"><h2>この路線の駅</h2>'
    +'<div class="row"><label>ラベル</label>'+inDir('lsd.pos',sd.pos||'',{center:['none','なし'],names:{none:'ラベルを表示しない'}})+'</div>'
    +'<div class="row"><label>文字の向き</label>'+inWriting('lsd.vert',!!sd.vert)+'</div>'
    +'<div class="row"><label>折り返し</label>'+inChk('lsd.wrap',!!sd.wrap,'自動で折り返す')+'</div>'
    +'<div class="row"><label>透過</label>'+inChk('lsd.trans',!!sd.trans,'背景を薄くする')+'</div>'
    +'<div class="row"><label>番号の位置</label><div class="numctl">'+inDir('lsd.numPos',np,{center:['between','間'],names:{between:'駅と駅名の間'}})+'<div class="seg" role="group"><button type="button" data-a="lsd.numPos" data-v="inside" aria-pressed="'+(np==='inside')+'">駅の中</button><button type="button" data-a="lsd.numPos" data-v="" aria-pressed="'+(np==='')+'" title="全体の既定（オプションの駅番号）に従う">既定</button></div></div></div>'
    +'<p class="note">この路線の駅すべてに効きます。駅ごとに変えた項目は、その駅の値が優先です。</p></section>';
}
function markOv(s,k){if(SD_KEYS.includes(k)){s.ov=s.ov||[];if(!s.ov.includes(k))s.ov.push(k);}}
function sdVal(k,v){return k==='vert'||k==='wrap'||k==='trans'?(v===true||v==='1'||v===1):String(v==null?'':v);}
function setSDOn(s,k,v){
  if(s.kind==='hub'&&(k==='pos'||k==='vert'||k==='wrap'))return;   // ハブ駅は駅名を枠の中に出すので使わない
  s[k]=v;if(k==='pos')s.autoLabel=true;   // 共通の位置は、重なるとき自動で反対側へ逃がす
}
function applyLineSD(L,k,val){
  if(!SD_KEYS.includes(k))return;const v=sdVal(k,val);
  L.sd=Object.assign({},L.sd||{});L.sd[k]=v;L.sd=normSD(L.sd);
  let n=0;for(const s of state.stations){if(!(s.lineIds||[]).includes(L.id)||(s.ov||[]).includes(k))continue;setSDOn(s,k,v);n++;}
  toast('この路線の駅（'+n+'駅）に当てました');
}
function applyStationSD(s){
  for(const L of stLinesOf(s)){if(!L.sd)continue;for(const k of SD_KEYS){if(L.sd[k]===undefined||(s.ov||[]).includes(k))continue;setSDOn(s,k,L.sd[k]);}}
}
// 説明文は「？」ボタンで開く（開いた説明は作り直しても開いたまま）
const helpOpen=new Set();
function helpify(root){
  for(const p of root.querySelectorAll('p.note:not(.lockedmsg):not(.keep)')){
    const t=p.textContent.trim();if(!t||p.dataset.help!=null)continue;
    p.dataset.help=t;p.classList.add('hnote');p.hidden=!helpOpen.has(t);
    const b=document.createElement('button');b.type='button';b.className='qhelp';b.textContent='？';b.title=t;b.dataset.help=t;b.setAttribute('aria-label','説明を表示');b.setAttribute('aria-expanded',String(!p.hidden));
    const host=p.previousElementSibling;
    if(host&&host.matches('h2,h3,.btns'))host.appendChild(b);
    else if(host&&host.matches('.row'))(host.querySelector(':scope>label')||host).appendChild(b);   // 行は項目名の横に
    else{   // 付ける先がすぐ前にないときは、同じ区切りの見出しの横に（単独の行にしない）
      let hd=host;while(hd&&!hd.matches('h2,h3'))hd=hd.previousElementSibling;
      if(hd)hd.appendChild(b);else p.parentNode.insertBefore(b,p);
    }
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('.qhelp');if(!b)return;
  e.stopPropagation();const t=b.dataset.help,on=!helpOpen.has(t);if(on)helpOpen.add(t);else helpOpen.delete(t);
  const root=b.closest('.pane,.qbody')||document;
  for(const p of root.querySelectorAll('p.hnote'))if(p.dataset.help===t)p.hidden=!on;
  b.setAttribute('aria-expanded',String(on));
},true);
// PCでクリックしたときの簡易版（編集できない。名前と主な値だけ。押すと右のプロパティへ）
function peekHTML(){
  const items=selObjs();
  if(!items.length)return '<p class="pk">'+(selCx?'交差':'')+'</p>';
  if(items.length>1)return '<p class="pk"><b>'+items.length+'個を選択中</b></p>';
  const o=items[0],x=o.obj,S=state.s,chip=L=>'<i class="chip" style="background:'+esc(L.color||S.lineColor)+'"></i>'+esc(lineLabel(L));
  const r=(k,v)=>'<div class="pkr"><span>'+k+'</span><span>'+v+'</span></div>';
  let h='';
  if(o.k==='st'){
    const ls=stLinesOf(x);
    h+=r('名前','<b>'+esc(x.text||'（名前なし）')+'</b>')+r('種類',x.kind==='hub'?'ハブ':'通常')
      +r('所属',ls.length?ls.map(chip).join('、'):'なし');
    const nums=ls.map(L=>(x.nums||{})[L.id]).filter(Boolean);if(nums.length)h+=r('駅番号',esc(nums.join('・')));
  }else if(o.k==='line'){
    const nSt=state.stations.filter(s=>(s.lineIds||[]).includes(x.id)).length;
    h+=r('路線',chip(x))+(x.company?r('会社',esc(x.company)):'')+r('線',(x.dash&&x.dash.some(Boolean))?'点線あり':'実線')+r('駅',nSt+'駅');
  }else if(o.k==='text')h+=r('文字','<b>'+esc(String(x.text||'').slice(0,30))+'</b>');
  else if(o.k==='img')h+=r('画像',esc(x.name||''))+r('大きさ',Math.round(x.w)+'×'+Math.round(x.h));
  else if(o.k==='dt')h+=r('レーン',(x.lanes||1)+'本');
  else if(o.k==='link'){const a=getS(x.a),b=getS(x.b);h+=r('乗換',esc((a&&a.text)||'?')+' ⇔ '+esc((b&&b.text)||'?'));}
  return h+'<p class="pkhint">クリックでプロパティを開く</p>';
}
// 駅の詳細設定ウィンドウ（番号の位置・レーン一式・線の向き）。複数選択では共通の項目を変える
// 駅1つのレーン（プロパティ本体に出す。2026-12-03）
// 乗換のプロパティ: つないだ駅の表示／線の種類（太い棒・二重線・点線）／線の横に出す文字（乗り換え方法など）
function linkSectionTmp(k){
  const a=getS(k.a),b=getS(k.b),nm=s=>s?esc(s.text||'（名前なし）'):'?';
  return '<section class="sec"><h2>乗換</h2><p class="note keep">'+nm(a)+' ⇔ '+nm(b)+'</p>'
    +'<div class="row"><label>線の種類</label>'+inSeg('link.style',[['bar','太い棒'],['double','二重線'],['dash','点線']],LINK_STYLES.includes(k.style)?k.style:'bar')+'</div>'
    +'<div class="row"><label>文字</label>'+inTxt('link.text',k.text||'',{ph:'例：徒歩3分'})+'</div>'
    +'</section>';
}
function stLanesHTML(arr){
  const s=arr[0];let h='';
  if(s.kind==='hub'){
    const l=hubLanes(s);
    h+=hubLanesControl('st.lanesX','レーン数 横',l.x)+hubLanesControl('st.lanesY','レーン数 縦',l.y);
    h+='<div class="row"><label></label><label class="chk"><input type="checkbox" data-pref="manualLanes"'+((prefs.manualLanes||l.x>LANE_SLIDER_MAX||l.y>LANE_SLIDER_MAX)?' checked':'')+((l.x>LANE_SLIDER_MAX||l.y>LANE_SLIDER_MAX)?' disabled':'')+'> 手動入力（最大'+MAXL+'）</label></div>';
    if(l.x>1)h+='<div class="row"><label>横の揃え</label>'+inAlign('st.alignX',[['start','左',0],['center','中央',1],['end','右',2]],s.alignX||'center',false,true)+'</div>';
    if(l.y>1)h+='<div class="row"><label>縦の揃え</label>'+inAlign('st.alignY',[['start','上',0],['center','中央',1],['end','下',2]],s.alignY||'center',true,true)+'</div>';
    return h+laneDiagram(s);
  }
  h+=lanesControl('st.lanes',s.lanes||1,true);
  if((s.lanes||1)>1){
    const vertAxis=(s.ang||0)%180===0;
    h+='<div class="row"><label>レーン揃え</label>'+(vertAxis?inAlign('st.align',[['start','上',0],['center','中央',1],['end','下',2]],s.align||'center',true):inAlign('st.align',[['end','左',0],['center','中央',1],['start','右',2]],s.align||'center',false))+'</div>';
    h+='<p class="note">路線にスナップするレーンを選びます。</p>'+laneDiagram(s);   // 説明はレーン揃えのすぐ後ろ（「？」がレーン揃えの横に付く）
  }
  return h;
}
// 駅の今の向きを小さな図で見せる（「線の向き」ボタンの上）。路線の線は横で固定し、駅の形だけを向きに合わせて回す。図は表示だけで、向きはボタンで変える（2026-12-04）
// 斜めのボタン（／・＼）は駅の形の向きで表記する（Ver 4.5.1。横・縦は従来どおり）
function stAngFig(s){
  const S=state.s,g=geom(s,S),gap=SS(s,S).laneGap,W=150,H=110,cx=W/2,cy=H/2;
  const k=Math.min(1.2,64/Math.max(g.h,1)),pw=g.w*k,ph=g.h*k,lw=Math.max(3,(S.lineWidth||10)*k),reach=52;
  let lanes=[];
  try{const inf=stationLaneInfo(s)[0];lanes=inf?inf.lanes.map(l=>({line:l.line,sy:inf.sy,m:l.m,n:inf.sy.count})):[];}catch(e){lanes=[];}
  let gl='';
  lanes.forEach(l=>{
    const off=(l.m-(l.n-1)/2)*gap*k,oy=cy+off,occ=!!l.line,col=occ?(l.line.color||S.lineColor):'#9aa3a8';   // 路線は向きを固定（横）。回るのは駅だけ
    gl+='<line x1="'+(cx-reach-10)+'" y1="'+oy+'" x2="'+(cx+reach+10)+'" y2="'+oy+'" stroke="'+esc(col)+'" stroke-width="'+(occ?lw:2.5)+'" stroke-linecap="round"'+(occ?'':' stroke-dasharray="4 4"')+'/>';
  });
  const pill='<rect x="'+(cx-pw/2)+'" y="'+(cy-ph/2)+'" width="'+pw+'" height="'+ph+'" rx="'+Math.min(pw,ph)/2+'" fill="'+esc(S.stFill||'#ffffff')+'" stroke="'+esc(S.stInk||'#333333')+'" stroke-width="'+Math.max(1.5,(S.stStroke||3)*k)+'" transform="rotate('+(g.rot||0)+' '+cx+' '+cy+')"/>';
  const name={0:'横',90:'縦',45:'／',135:'＼'}[((s.ang||0)%180+180)%180]||((s.ang||0)+'°');
  return '<div class="row stack"><label>今の駅の向き</label><div class="lanefig"><svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" role="img" aria-label="今の駅の向き：'+esc(name)+'">'+gl+pill+'</svg></div></div>';
}
function detailStHTML(arr){
  const S=state.s,s=arr[0],allHub=arr.every(x=>x.kind==='hub'),allSt=arr.every(x=>x.kind!=='hub'),one=arr.length===1;
  let h='<section class="sec">';
  const cur=s.numPos||'',ex=[['','既定']];
  if(allSt)ex.push(['inside','駅の中']);
  h+='<div class="row"><label>番号の位置</label><div class="numctl">'+inDir('st.numPos',cur,{center:['between','間'],names:{between:'駅と駅名の間'}})
    +'<div class="seg" role="group">'+ex.map(([v,l])=>'<button type="button" data-a="st.numPos" data-v="'+v+'" aria-pressed="'+(String(cur)===String(v))+'" title="'+(v===''?'全体の既定（'+NUMPOS_LABEL[S.numPos||'between']+'）に合わせる':'駅そのものに番号を入れる（囲みなし）')+'">'+l+'</button>').join('')+'</div></div></div>';
  h+='<p class="note" style="margin:0 0 10px">上・左・右・下は駅から見た向きです。中央の「間」は駅と駅名の間です。「駅の中」は駅そのものに番号を入れます（囲みなし）。</p>';
  if(one&&(allHub||allSt)){   // 1駅のときのレーンはプロパティ本体にある（2026-12-03）
    if(allSt)h+=stAngFig(s)+'<div class="row"><label>線の向き</label>'+inSeg('st.ang',[[0,'横'],[90,'縦'],[45,'／'],[135,'＼']],s.ang,true)+'</div>';
    else h+='<p class="note keep">レーン数と揃えは、プロパティの「レーン」にあります。</p>';
    return h+'</section>';
  }
  if(allHub){
    const l=hubLanes(s);
    h+=hubLanesControl('st.lanesX','レーン数 横',l.x)+hubLanesControl('st.lanesY','レーン数 縦',l.y);
    h+='<div class="row"><label></label><label class="chk"><input type="checkbox" data-pref="manualLanes"'+((prefs.manualLanes||l.x>LANE_SLIDER_MAX||l.y>LANE_SLIDER_MAX)?' checked':'')+((l.x>LANE_SLIDER_MAX||l.y>LANE_SLIDER_MAX)?' disabled':'')+'> 手動入力（最大'+MAXL+'）</label></div>';
    if(l.x>1||!one)h+='<div class="row"><label>横の揃え</label>'+inAlign('st.alignX',[['start','左',0],['center','中央',1],['end','右',2]],s.alignX||'center',false,true)+'</div>';
    if(l.y>1||!one)h+='<div class="row"><label>縦の揃え</label>'+inAlign('st.alignY',[['start','上',0],['center','中央',1],['end','下',2]],s.alignY||'center',true,true)+'</div>';
    if(one)h+=laneDiagram(s);
  }else if(allSt){
    h+=lanesControl('st.lanes',s.lanes||1,true);
    if(arr.some(x=>(x.lanes||1)>1)){
      const vertAxis=(s.ang||0)%180===0;
      h+='<div class="row"><label>レーン揃え</label>'+(vertAxis?inAlign('st.align',[['start','上',0],['center','中央',1],['end','下',2]],s.align||'center',true):inAlign('st.align',[['end','左',0],['center','中央',1],['start','右',2]],s.align||'center',false))+'</div>';
      if(one)h+=laneDiagram(s);
      h+='<p class="note" style="margin:0 0 8px">路線にスナップするレーンを選びます。</p>';
    }
    if(arr.every(x=>((x.ang||0)%180+180)%180===((s.ang||0)%180+180)%180))h+=stAngFig(s);   // 向きが揃っているときだけ図を出す
    h+='<div class="row"><label>線の向き</label>'+inSeg('st.ang',[[0,'横'],[90,'縦'],[45,'／'],[135,'＼']],s.ang,true)+'</div>';
  }else h+='<p class="note">通常の駅とハブ駅が混ざっているため、レーンと向きは変えられません。</p>';
  return h+'</section>';
}
// 駅の個別設定（駅マーカーの幅・高さ、駅名の文字）
function segCrossings(L,i){
  return listCrossings(state).filter(k=>(k.segO.id===L.id&&k.segO.i===i)||(k.segU.id===L.id&&k.segU.i===i))
    .map(k=>{const mine=(k.segO.id===L.id&&k.segO.i===i)?k.segO:k.segU,A=L.pts[i],B=L.pts[i+1],len=Math.hypot(B[0]-A[0],B[1]-A[1])||1;return Object.assign({},k,{along:((k.x-A[0])*(B[0]-A[0])+(k.y-A[1])*(B[1]-A[1]))/len,otherId:k.a===L.id?k.b:k.a});})
    .sort((p,q)=>p.along-q.along);
}
function drawCxMarks(){
  if(selWhole||!selSeg||sel.size!==1)return;
  const L=getL(selSeg.id);if(!L||selSeg.i>=L.pts.length-1)return;
  const list=segCrossings(L,selSeg.i);if(!list.length)return;
  ctx.save();
  list.forEach((k,n)=>{
    ctx.strokeStyle=css.guide;ctx.lineWidth=2.5/view.k;ctx.globalAlpha=0.95;ctx.beginPath();ctx.arc(k.x,k.y,15/view.k,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle=css.guide;ctx.beginPath();ctx.arc(k.x+15/view.k,k.y-15/view.k,8/view.k,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fff';ctx.font=(10/view.k)+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(n+1),k.x+15/view.k,k.y-15/view.k+0.5/view.k);
  });
  ctx.restore();
}
// §11 区間ごとの太さ（5段階）。隣の路線に触れる太さは選べない
function segMaxWidth(L,i){
  const S=state.s,k=S.scale||1,a=L.pts[i],b=L.pts[i+1];let lim=Infinity;
  for(const o of lineSegs(state)){
    if(o.L===L)continue;
    for(let q=0;q<=8;q++){
      const px=a[0]+(b[0]-a[0])*q/8,py=a[1]+(b[1]-a[1])*q/8,t=clamp((px-o.ax)*o.ux+(py-o.ay)*o.uy,0,o.len);
      const d=Math.hypot(px-(o.ax+o.ux*t),py-(o.ay+o.uy*t));
      if(d<1)continue;   // 交差・乗換の点は対象外
      lim=Math.min(lim,(d-lineW(o.L,S)/2)*2/k);
    }
  }
  return lim;
}
// 区間の太さ: レンジ（0＝路線と同じ、5・10・20・30・40）。隣の路線に触れる太さより先へは動かせない（2026-12-03）
const swSteps=()=>[0,...LW_STEPS];   // LW_STEPS はこのファイルの後ろで定義されるので、使うときに作る
function segWidthSeg(L,i){
  const cur=(L.sw&&L.sw[i])||0,lim=segMaxWidth(L,i);
  let mx=0;swSteps().forEach((v,k)=>{if(v===0||v<lim||v===cur)mx=k;});
  const idx=Math.max(0,swSteps().indexOf(cur));
  const lab=v=>v===0?'路線と同じ':String(v);
  return '<div class="lanectl"><input type="range" class="swrange" min="0" max="'+mx+'" step="1" value="'+Math.min(idx,mx)+'" aria-label="区間の太さ" aria-valuetext="'+lab(cur)+'"'+(mx<swSteps().length-1?' title="これより太いと隣の路線に触れます"':'')+'><output>'+lab(cur)+'</output></div>';
}
onPanels('input',e=>{const el=e.target;if(!(el.classList&&el.classList.contains('swrange')))return;
  const v=swSteps()[+el.value]||0;setField('seg.sw',v);commit('seg.sw');const o=el.nextElementSibling;if(o)o.textContent=v===0?'路線と同じ':String(v);});
onPanels('change',e=>{const el=e.target;if(el.classList&&el.classList.contains('swrange'))renderInspector();});
function lineSection(L,embed){
  const S=state.s,n=L.pts.length;
  const segN=Math.max(0,n-1),dashArr=Array.from({length:segN},(_,i)=>(L.dash&&L.dash[i])?'1':'0'),crossArr=Array.from({length:segN},(_,i)=>(L.cross&&L.cross[i])||'none');
  const allDash=segN&&dashArr.every(v=>v===dashArr[0])?dashArr[0]:'',allCross=segN&&crossArr.every(v=>v===crossArr[0])?crossArr[0]:'';
  const seg=(!selWhole&&selSeg&&selSeg.id===L.id&&selSeg.i<n-1)?selSeg.i:-1;
  const vi=(!selWhole&&seg<0&&selVi>=0&&selVi<n)?selVi:-1;
  let h='';
  if(embed!=='sel'){   // 路線（全体）。選択中の区間・点は lineSelSection で、この下に別に出す
    h+=lineMainHTML(L,embed,seg>=0||vi>=0,allDash,allCross);
    return h;
  }
  if(seg>=0){
    const dashed=!!(L.dash&&L.dash[seg]),cr=(L.cross&&L.cross[seg])||'none';
    h+='<section class="sec"><h2>選択中の区間</h2><p class="note" style="margin:0 0 8px">'+(seg+1)+'番目の点と'+(seg+2)+'番目の点の間の線</p>'
      +'<div class="row"><label>線の種類</label>'+inSeg('seg.dash',[['0','実線'],['1','点線']],dashed?'1':'0')+'</div>'
      +'<div class="row"><label>太さ</label>'+segWidthSeg(L,seg)+'</div>'
      +'<div class="row stack"><label>交差</label>'+inSeg('seg.cross',BRIDGE_OPTS,cr).replace('class="seg"','class="seg s4"').replace(/（/g,'<wbr>（')+'</div>'
      +'<p class="note" style="margin:0 0 8px">他の路線と交わる所で、この区間が上を通ります。駅のある所は乗換なので対象外です。</p>';
    const cxs=segCrossings(L,seg);   // 交差ごとの上下（画面の①②と対応）
    if(cxs.length){
      h+='<div class="row"><label>交差ごと</label><span class="note" style="margin:0">地点ごとに、どちらを上にするか（図の①②…）</span></div>';
      cxs.forEach((k,i)=>{
        const U=getL(k.otherId),mineOver=k.over===L.id,v=k.a+':'+k.b+':'+Math.round(k.x*100)/100+':'+Math.round(k.y*100)/100+':';
        h+='<div class="cxrow"><span class="cxno">'+(i+1)+'</span><span class="cxname"><i class="chip" style="background:'+esc((U&&U.color)||S.lineColor)+'"></i>'+esc(U?lineLabel(U):'路線')+'</span><div class="seg" role="group">'
          +'<button type="button" data-a="cx.set" data-v="'+v+L.id+'" aria-pressed="'+(k.manual&&mineOver)+'">この線が上</button>'
          +'<button type="button" data-a="cx.set" data-v="'+v+k.otherId+'" aria-pressed="'+(k.manual&&!mineOver)+'">相手が上</button>'
          +'<button type="button" data-a="cx.set" data-v="'+v+'0" aria-pressed="'+(!k.manual)+'" title="路線ごとの上下（重なり順）に従う">路線の順</button></div></div>';
      });
    }
    if(crossingLines(L,seg).length)h+='<div class="btns"><button type="button" class="mini" data-act="detail">詳細…（交差の上下）</button></div>';
    h+='</section>';
  }else if(vi>=0){
    h+='<section class="sec"><h2>選択中の点</h2><p class="note" style="margin:0 0 8px">'+(vi+1)+'番目の点です。ドラッグで移動、Deleteで削除できます。</p>';
    if(vi>0&&vi<n-1){   // 折れ曲がり角だけ: §9.2 カーブのR と §12 ラウンド（別々に持つ）
      const ra=(L.rad&&L.rad[vi])||0,rn=(L.rnd&&L.rnd[vi])||0;
      h+='<div class="row"><label>カーブ R</label><div class="lanectl"><input type="range" class="vrange" data-vk="rad" min="0" max="200" step="10" value="'+ra+'" aria-label="カーブの半径R" aria-valuetext="'+(ra?'R'+ra:'角のまま')+'"><output>'+(ra?ra:'0（角）')+'</output></div></div>'
        +'<p class="note" style="margin:0 0 8px">0〜200（10刻み）。0は円弧にせず角のまま。Rがあるときはラウンドより優先します。</p>'
        +'<div class="row"><label>ラウンド</label>'+inChk('pt.rndOn',rn>0,'有効')+'</div>'
        +(rn>0?'<div class="row"><label></label><div class="lanectl"><input type="range" class="vrange" data-vk="rnd" min="1" max="5" step="1" value="'+rn+'" aria-label="ラウンドの段階" aria-valuetext="'+rn+'"><output>'+rn+'</output></div></div>':'');
    }else h+='<p class="note" style="margin:0">端の点には、カーブとラウンドはありません（折れ曲がり角だけ）。</p>';
    h+='</section>';
  }
  return h;
}
function lineSelSection(L){return lineSection(L,'sel');}
function lineMainHTML(L,embed,part,allDash,allCross){
  const S=state.s;let h='';
  h+='<section class="sec"><h2>路線'+(part?'（全体）':'')+'</h2>'
    +'<div class="row"><label>路線名</label>'+inTxt('line.name',L.name||'',{ph:'（任意）例: A線'})+'</div>'
    +'<div class="row"><label>鉄道会社</label>'+inTxt('line.company',L.company||'',{ph:'（任意）路線一覧の見出し'})+'</div>'
    +'<div class="row"><label>線の種類'+(allDash===''?'<small class="mixed">（混在）</small>':'')+'</label>'+inSeg('lineall.dash',[['0','実線'],['1','点線']],allDash)+'</div>'
    +'<div class="row"><label>色</label>'+colPrev('line.color',L.color||S.lineColor)+'</div>'
    +'<div class="row stack"><label>全区間の交差'+(allCross===''?'<small class="mixed">（混在）</small>':'')+'</label>'+inSeg('lineall.cross',BRIDGE_OPTS,allCross).replace('class="seg"','class="seg s4"').replace(/（/g,'<wbr>（')+'</div>'
    +(embed?'<div class="btns"><button type="button" class="mini" data-act="selline" data-v="'+L.id+'">この路線を選ぶ（整列・詳細）</button></div>':stAlignRow(L)
    +'<div class="btns"><button type="button" class="mini" data-act="detail">詳細…（駅番号の枠・重なり順）</button></div>')
    +(part?'<div class="btns"><button type="button" class="mini" data-act="segall">路線全体を選択</button></div>':'')   // 路線の項目のいちばん下（2026-12-03）
    +'</section>';
  return h;
}
// この路線の駅: 専用ボタンからダイアログで開く（2026-12-03）
function sdButton(L){return '<section class="sec"><h2>この路線の駅</h2><div class="btns"><button type="button" class="mini" data-act="sdwin" title="ラベルの位置・文字の向き・折り返し・透過・番号の位置">この路線の駅…</button></div><p class="note">この路線の駅すべてに効きます。駅ごとに変えた項目は、その駅の値が優先です。</p></section>';}
// §13.3 駅整列（左寄せ・中央寄せ・右寄せ）: 先にプレビューを出し、「適用」で確定・「キャンセル」で取りやめ
let alignPrev=null;   // {lineId,align,moves:[{id,x,y}]}
function stAlignRow(L){
  const has=state.stations.some(s=>s.kind!=='hub'&&(s.lineIds||[]).includes(L.id));
  if(!has)return '';
  const pv=alignPrev&&alignPrev.lineId===L.id?alignPrev:null;
  let h='<div class="row"><label>駅整列</label><div class="seg" role="group">'+[['start','左寄せ'],['center','中央寄せ'],['end','右寄せ']].map(([v,l])=>'<button type="button" data-act="stalign" data-v="'+v+'" aria-pressed="'+(pv?pv.align===v:false)+'">'+l+'</button>').join('')+'</div></div>';
  if(pv)h+='<p class="note" style="margin:0 0 6px">点線がプレビューです（'+pv.moves.length+'駅）。</p><div class="btns"><button type="button" class="mini" data-act="stalignok">適用</button><button type="button" class="mini" data-act="stalignno">キャンセル</button></div>';
  return h;
}
function footOn(L,x,y){
  let best=null,bd=Infinity;
  for(let i=0;i<L.pts.length-1;i++){
    const a=L.pts[i],b=L.pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy||1,t=clamp(((x-a[0])*dx+(y-a[1])*dy)/l2,0,1);
    const px=a[0]+dx*t,py=a[1]+dy*t,d=Math.hypot(x-px,y-py);if(d<bd){bd=d;best=[px,py];}
  }
  return best;
}
function alignPreview(L,align){
  const S=state.s,moves=[];
  for(const s of state.stations){
    if(s.kind==='hub'||!(s.lineIds||[]).includes(L.id)||isLockedO({k:'st',id:s.id}))continue;
    const [nx,ny]=normalOf(s),f=footOn(L,s.x,s.y);if(!f)continue;
    // 揃え（左・中央・右）のレーンが線に乗る位置へ
    const off=anchorOffset(Object.assign({},s,{align}),S),tx=f[0]-nx*off,ty=f[1]-ny*off;
    moves.push({id:s.id,x:Math.round(tx*2)/2,y:Math.round(ty*2)/2});
  }
  return moves;
}
function drawAlignPrev(){
  if(!alignPrev)return;
  ctx.save();ctx.strokeStyle=css.guide;ctx.lineWidth=2/view.k;ctx.setLineDash([6/view.k,4/view.k]);
  for(const m of alignPrev.moves){const s=getS(m.id);if(!s)continue;const g=geom(s,state.s);ctx.save();ctx.translate(m.x,m.y);if(g.rot)ctx.rotate(rad(g.rot));rrPath(ctx,-g.w/2,-g.h/2,g.w,g.h,Math.min(g.w,g.h)/2);ctx.stroke();ctx.restore();}
  ctx.restore();
}
// 路線の詳細設定ウィンドウ（交差の上下・駅番号の枠・重なり順）
function detailLineHTML(arr){
  const S=state.s,L=arr[0],one=arr.length===1;
  let h='<section class="sec">';
  if(one&&!selWhole&&selSeg&&selSeg.id===L.id){
    const cls=crossingLines(L,selSeg.i);
    if(cls.length){
      h+='<h2>交差の上下（この区間）</h2>';
      for(const U of cls){
        const up=isAbove(L,U);
        h+='<div class="row"><label class="lnlab"><i class="chip" style="background:'+esc(U.color||S.lineColor)+'"></i><span>'+esc(lineLabel(U))+'</span></label><div class="seg" role="group">'
          +'<button type="button" data-a="above.set" data-v="'+L.id+':'+U.id+'" aria-pressed="'+up+'">この線が上</button>'
          +'<button type="button" data-a="above.set" data-v="'+U.id+':'+L.id+'" aria-pressed="'+(!up)+'">'+esc(lineLabel(U))+'が上</button></div></div>';
      }
      h+='<p class="note" style="margin:0 0 12px">交わる路線どうしの上下です。地点ごとの設定は、プロパティの「交差ごと」で変えられます。</p>';
    }
  }
  h+='<div class="row"><label>駅番号の枠</label>'+inSeg('line.numShape',[['','既定'],['circle','円'],['square','四角']],L.numShape||'')+'</div>';
  if(one){
    const order=lineOrder(state).slice().reverse();
    h+='<h2 style="margin-top:12px">重なり順（路線）</h2><p class="note" style="margin:0 0 4px">上ほど手前に描きます。</p><div class="zlist">'
      +order.map((x,i)=>'<div class="zrow'+(x.id===L.id?' cur':'')+'"><span><i class="chip" style="background:'+esc(x.color||S.lineColor)+'"></i>'+esc(lineLabel(x))+'</span>'
        +'<button type="button" class="mini" data-act="zrow" data-id="'+x.id+'" data-dir="up"'+(i===0?' disabled':'')+' aria-label="'+esc(lineLabel(x))+'を前面へ">↑</button>'
        +'<button type="button" class="mini" data-act="zrow" data-id="'+x.id+'" data-dir="down"'+(i===order.length-1?' disabled':'')+' aria-label="'+esc(lineLabel(x))+'を背面へ">↓</button></div>').join('')+'</div>'
      +'<div class="btns"><button type="button" class="mini" data-act="z:front">この路線を最前面</button><button type="button" class="mini" data-act="z:back">最背面</button></div>';
  }else h+='<p class="note">重なり順は、路線を1本だけ選んだときに変えられます。</p>';
  return h+'</section>';
}
// 画像のプロパティ（名前・大きさ）。大きさは元の画像に対する倍率を段階で選ぶ（PXの直接入力はしない）
// 複線化のプロパティ: 駅と同じレーンの仕様（レーン数・揃え・向き）だけ。駅名・駅番号・駅の表示設定はない
function dtSection(d){
  return '<section class="sec"><h2>複線化</h2>'
    +lanesControl('dt.lanes',d.lanes||1,true)
    +'<div class="row"><label>揃え</label>'+inSeg('dt.align',[['start','左'],['center','中央'],['end','右']],d.align||'center')+'</div>'
    +'<div class="row"><label>線の向き</label>'+inSeg('dt.ang',[[0,'横'],[90,'縦'],[45,'右下がり'],[135,'右上がり']],((d.ang||0)%180+180)%180,true)+'</div>'
    +'<p class="note" style="margin:0">◯ がレーンの位置です。路線を引く・動かすと ◯ へ吸着します。画面だけの補助で、PNG・SVGには入りません。</p></section>';
}
function imgSection(m){
  const pc=Math.round((m.w/(m.nw||m.w))*100);
  return '<section class="sec"><h2>画像</h2>'
    +'<div class="row"><label>名前</label>'+inTxt('img.name',m.name||'',{ph:'画像の名前'})+'</div>'
    +'<div class="row"><label>大きさ</label><div class="lanectl"><input type="range" class="vrange" data-vk="imgscale" min="10" max="400" step="10" value="'+clamp(Math.round(pc/10)*10,10,400)+'" aria-label="画像の大きさ（元の画像に対する%）"><output>'+pc+'%</output></div></div>'
    +'<p class="note" style="margin:0 0 8px">元の画像に対する倍率（10〜400%）。縦横の比率は変わりません。</p>'
    +'<div class="btns"><button type="button" class="mini" data-act="imgswap">画像を差し替え…</button></div></section>';
}
let imgSwapId=null;
$('#imgPick').addEventListener('change',async e=>{
  const f=e.target.files&&e.target.files[0];e.target.value='';
  if(!f)return;
  if(f.size>8*1024*1024){toast('画像が大きすぎます（8MBまで）');return;}
  const src=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f);}).catch(()=>null);
  if(!src){toast('画像を読み込めませんでした');imgSwapId=null;return;}
  const im=await new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src;});
  if(!im||!im.naturalWidth){toast('画像を読み込めませんでした');imgSwapId=null;return;}
  let nw=im.naturalWidth,nh=im.naturalHeight,out=src;
  const MAXP=1600;
  if(Math.max(nw,nh)>MAXP&&!/svg/.test(f.type)){const k=MAXP/Math.max(nw,nh);const c=document.createElement('canvas');c.width=Math.round(nw*k);c.height=Math.round(nh*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);out=c.toDataURL('image/png');nw=c.width;nh=c.height;}
  if(imgSwapId!=null){const m=getImg(imgSwapId);imgSwapId=null;if(m){const k=m.w/(m.nw||m.w);m.src=out;m.nw=nw;m.nh=nh;m.w=nw*k;m.h=nh*k;commit();onSelChange();toast('画像を差し替えました');}return;}
  const {W,H}=sizeOf(),cx=(W/2-view.x)/view.k,cy=(H/2-view.y)/view.k,S=state.s;
  const fit=Math.min(1,((S.canvasFixed?S.canvasW:W/view.k)*0.5)/nw);
  const m={id:nid(),x:Math.round(cx),y:Math.round(cy),w:Math.round(nw*fit),h:Math.round(nh*fit),nw,nh,src:out,name:(f.name||'画像').replace(/\.[^.]+$/,'').slice(0,80),z:nextImgZ(),lock:false,hidden:false};
  state.images.push(m);sel=new Set(['img:'+m.id]);selVi=-1;selSeg=null;selWhole=true;commit();onSelChange();requestRender();
  toast('画像を置きました（路線より下に描きます）');
});
function textSection(t){
  const S=state.s;
  return '<section class="sec"><h2>文字</h2>'
    +'<div class="row"><label>内容</label>'+inTxt('text.text',t.text)+'</div>'
    +'<div class="row"><label>色</label>'+colPrev('text.color',t.color||S.labelColor)+'</div>'
    +'<p class="note" style="margin:0">文字の大きさは、標準の大きさに従います。</p></section>';
}
function grp(id,title,body){return '<details class="grp" data-g="'+id+'"'+(openG[id]?' open':'')+'><summary>'+title+'</summary><div class="grpb">'+body+'</div></details>';}
function colorField(path,label,val){
  return '<div class="row"><label>'+label+'</label>'+colPrev(path,val)+'</div>';
}
// 色のプレビュー（いまの色の四角・#RRGGBB・不透明度）。クリックで色のダイアログを開く
function colPrev(path,val){
  const v=/^#[0-9a-f]{6}$/i.test(val||'')?String(val).toUpperCase():String(val||'');
  return '<button type="button" class="cprev" data-color="'+path+'" title="クリックで色を選ぶ"><i style="background:'+esc(v)+'"></i><span class="hex">'+esc(v)+'</span><span class="op">100%</span></button>';
}
// 描画モード: 区切りのあるスライダー（近距離〜超遠距離）。これから置く駅・路線に使う。すでにあるものは変えない
// 描画モード（距離モード）: 切り替えはレンジ。詳細（駅サイズ・駅間隔・路線の太さ）は専用ウィンドウ
const ST_SIZES=[[14,22],[20,32],[25,40],[32,52]],GAP_STEPS=[20,40,80,120],LW_STEPS=[5,10,20,30,40];
const nearestIdx=(arr,v)=>{let b=0,d=1e9;arr.forEach((x,i)=>{const e=Math.abs(x-v);if(e<d){d=e;b=i;}});return b;};
function modePreviewSVG(c,W,H){
  const pitch=c.mw+c.gap,total=pitch*2+c.mw,sc=Math.min(1,(W-24)/total,(H-16)/Math.max(c.mh,c.lw)),cx=W/2,cy=H/2;
  const lw=Math.max(1,c.lw*sc),w=c.mw*sc,h=c.mh*sc,r=Math.min(w,h)/2;
  let g='<line x1="8" y1="'+cy+'" x2="'+(W-8)+'" y2="'+cy+'" stroke="#828282" stroke-width="'+lw.toFixed(1)+'" stroke-linecap="round"/>';
  for(const k of [-1,0,1]){const x=cx+k*pitch*sc;g+='<rect x="'+(x-w/2).toFixed(1)+'" y="'+(cy-h/2).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+h.toFixed(1)+'" rx="'+r.toFixed(1)+'" fill="#fff" stroke="#333" stroke-width="1.6"/>';}
  return '<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" aria-hidden="true">'+g+'</svg>';
}
const modeSummary=c=>modePreviewSVG(c,96,36)+'<span>駅 '+r2(c.mw)+'×'+r2(c.mh)+'・間隔 '+r2(c.gap)+'・太さ '+r2(c.lw)+'</span>';
function modeBoxHTML(){
  const S=state.s,c=curVals(S),m=modeStd(S.mode),idx=Math.max(0,MODE_KEYS.indexOf(MODES[S.mode]?S.mode:'mid'));
  return '<section class="sec" id="modeBox"><h2>描画モード</h2>'
    +'<input type="range" id="modeRange" min="0" max="'+(MODE_KEYS.length-1)+'" step="1" value="'+idx+'" aria-label="描画モード" aria-valuetext="'+esc(m.name)+'">'
    +'<div class="modeticks" aria-hidden="true">'+MODE_KEYS.map((q,i)=>'<span'+(i===idx?' class="on"':'')+'>'+esc(MODES[q].name)+'</span>').join('')+'</div>'
    +'<div class="modename" id="modeName"><b>'+esc(m.name)+'</b>　'+esc(m.note)+'</div>'
    +'<p class="note" style="margin:4px 0 6px">これから置く駅・路線に使います。路線を選んでいるときは、その路線の太さと所属駅の大きさも、このモードに変えます。</p>'
    +'<div class="mbsum" id="modeSum">'+modeSummary(c)+'</div>'
    +'<div class="btns"><button type="button" class="mini" data-act="modedlg">詳細…（駅サイズ・駅間隔・路線の太さ）</button></div></section>';
}
function refreshModeBox(){
  const S=state.s,c=curVals(S),m=modeStd(S.mode),idx=Math.max(0,MODE_KEYS.indexOf(MODES[S.mode]?S.mode:'mid'));
  // 右側パネルと簡易編集の窓の両方にあるので、同じ印の部品をすべて更新する
  $$('[id="modeName"]').forEach(nm=>nm.innerHTML='<b>'+esc(m.name)+'</b>　'+esc(m.note));
  $$('[id="modeRange"]').forEach(r=>{if(document.activeElement!==r)r.value=String(idx);r.setAttribute('aria-valuetext',m.name);});
  $$('[id="modeBox"] .modeticks span').forEach(e=>{const sp=[...e.parentNode.children];e.classList.toggle('on',sp.indexOf(e)===idx);});
  $$('[id="modeSum"]').forEach(sm=>sm.innerHTML=modeSummary(c));
}
// 距離モードを、選択中の路線にも当てはめる（テンプレートとしての一括変更）: 路線の太さと、所属駅の大きさ・駅名の文字。座標は動かさない
function convertLineMode(L,key){
  const m=modeStd(key);
  L.mode=key;L.width=m.lw;
  let n=0;
  for(const q of state.stations)if((q.lineIds||[]).includes(L.id)){q.mw=m.mw;q.mh=m.mh;q.fs=m.fs;n++;}
  ssStamp++;return n;
}
onPanels('input',e=>{
  const el=e.target;if(!el||el.id!=='modeRange')return;
  const key=MODE_KEYS[clamp(Math.round(+el.value),0,MODE_KEYS.length-1)];
  const pl=propTabLine(),o=pl?{k:'line',obj:pl}:singleSel(),L=(o&&o.k==='line')?o.obj:null;   // 駅の「路線の共通」タブからはその路線に当てる
  let changed=false;
  if(state.s.mode!==key){state.s.mode=key;state.s.cur=null;changed=true;}   // これから置くものは、そのモードの標準に戻す
  if(L&&L.mode!==key){const n=convertLineMode(L,key);changed=true;toast('「'+lineLabel(L)+'」の太さと所属駅'+n+'つを、'+modeStd(key).name+'の標準にしました');}
  if(changed){commit('mode');requestRender();}
  refreshModeBox();
  if(detail&&detail.kind==='mode')renderDetail();
});
// ---- 詳細設定のウィンドウ（駅・路線・描画モード・色・デフォルトに戻す） ----
// 即時反映（OK／キャンセルなし。取り消しは元に戻す）。開いたまま選択を変えると中身が追従。開くときは駅や路線に被りにくい位置へ置き、PCでは「:::」で動かせる（Ver 4.3.0）。×・Escで閉じる
let detail=null,cdMode='hex';
function openDetail(kind,path){
  const was=!!detail;
  detail={kind,path:path||null};
  detailEl.hidden=false;requestAnimationFrame(()=>detailEl.classList.add('show'));
  renderDetail();
  if(!was)placeDetail();   // 開いたときだけ、駅や路線に被りにくい位置へ（開いたまま中身が替わるときは動かさない）
}
function closeDetail(){if(!detail)return;detail=null;detailEl.classList.remove('show');detailEl.hidden=true;delete detailEl.dataset.moved;}
$('#detailClose').addEventListener('click',closeDetail);
function renderDetail(){
  if(!detail)return;
  const a=document.activeElement;
  if(a&&detailEl.contains(a)&&a.tagName==='INPUT'&&['text','color','number'].includes(a.type))return;   // 入力中は作り直さない
  let title='',body='';
  if(detail.kind==='mode'){title='描画モードの詳細設定';body=detailModeHTML();}
  else if(detail.kind==='color'){title='色'+(COLOR_LABEL[detail.path]?'（'+COLOR_LABEL[detail.path]+'）':'');body=detailColorHTML(detail.path);}
  else if(detail.kind==='reset'){title='デフォルトに戻す';body=detailResetHTML();}
  else if(detail.kind==='sd'){const o=singleSel();if(!o||o.k!=='line'){closeDetail();return;}title='この路線の駅（'+lineLabel(o.obj)+'）';body=sdSection(o.obj);}
  else{const r=detailObjHTML();title=r.title;body=r.body;}
  $('#detailTitle').textContent=title;
  const st=detailBody.scrollTop;detailBody.innerHTML=body;detailBody.scrollTop=st;
  if(detail.kind==='obj')markMixed();
}
function selObjs(){return [...sel].map(getObj).filter(Boolean);}
function detailObjHTML(){
  const objs=selObjs();
  if(!objs.length)return {title:'詳細設定',body:'<section class="sec"><p class="note" style="margin:0">対象が選ばれていません。キャンバスで駅や路線を選ぶと、ここに詳細設定が出ます。</p></section>'};
  const kinds=new Set(objs.map(o=>o.k));
  if(kinds.size>1)return {title:'詳細設定',body:'<section class="sec"><p class="note" style="margin:0">種類の違うものが選ばれています。同じ種類だけを選ぶと、共通の項目を変えられます。</p></section>'};
  const k=objs[0].k,n=objs.length>1?'（'+objs.length+'個）':'';
  if(k==='st')return {title:(objs.every(o=>o.obj.kind==='hub')?'ハブ駅':'駅')+'の詳細設定'+n,body:detailStHTML(objs.map(o=>o.obj))};
  if(k==='line')return {title:'路線の詳細設定'+n,body:detailLineHTML(objs.map(o=>o.obj))};
  return {title:'詳細設定',body:'<section class="sec"><p class="note" style="margin:0">文字には詳細設定がありません。</p></section>'};
}
// 複数選択: 値が違う項目は「混在」と表示し、どのボタンも押された状態にしない
function markMixed(){
  const objs=selObjs();if(objs.length<2)return;
  const get=(o,key)=>{const x=o.obj;switch(key){case 'lanes':return x.lanes||1;case 'lanesX':return x.lanesX||1;case 'lanesY':return x.lanesY||1;case 'align':return x.align||'center';case 'alignX':return x.alignX||'center';case 'alignY':return x.alignY||'center';case 'numPos':return x.numPos||'';case 'numShape':return x.numShape||'';default:return x[key];}};
  const paths=new Set();
  detailBody.querySelectorAll('[data-a]').forEach(e=>paths.add(e.dataset.a));
  detailBody.querySelectorAll('.lanerange[data-lk^="insp:"]').forEach(e=>paths.add(e.dataset.lk.slice(5)));
  for(const path of paths){
    const [sc,key]=path.split('.');if(sc!=='st'&&sc!=='line')continue;
    const vals=new Set(objs.map(o=>String(get(o,key))));
    if(vals.size<2)continue;
    detailBody.querySelectorAll('[data-a="'+path+'"]').forEach(e=>{if(e.hasAttribute('aria-pressed'))e.setAttribute('aria-pressed','false');});
    const rg=detailBody.querySelector('.lanerange[data-lk="insp:'+path+'"]');if(rg&&rg.nextElementSibling)rg.nextElementSibling.textContent='混在';
    const any=detailBody.querySelector('[data-a="'+path+'"]')||rg,row=any&&any.closest('.row'),lab=row&&row.querySelector(':scope>label');
    if(lab&&!lab.querySelector('.mixtag'))lab.insertAdjacentHTML('beforeend','<span class="mixtag">（混在）</span>');
  }
}
// 描画モードの詳細設定（これから置くものの大きさ。モードとは別に組み合わせられる）
function detailModeHTML(){
  const c=curVals(state.s);
  const si=nearestIdx(ST_SIZES.map(a=>a[0]),c.mw),gi=nearestIdx(GAP_STEPS,c.gap),wi=nearestIdx(LW_STEPS,c.lw);
  const row=(key,label,labels,idx)=>'<div class="mkrow"><div class="mkhead"><span>'+label+'</span><b id="mkv-'+key+'">'+labels[idx]+'</b></div>'
    +'<input type="range" class="mkrange" data-mk="'+key+'" min="0" max="'+(labels.length-1)+'" step="1" value="'+idx+'" aria-label="'+label+'" aria-valuetext="'+labels[idx]+'">'
    +'<div class="modeticks" aria-hidden="true">'+labels.map((l,i)=>'<span'+(i===idx?' class="on"':'')+'>'+l+'</span>').join('')+'</div></div>';
  return '<section class="sec"><div class="mkprev" id="mkPrev">'+modePreviewSVG(c,300,92)+'</div>'
    +row('size','駅のサイズ（px）',ST_SIZES.map(a=>a[0]+'×'+a[1]),si)
    +row('gap','駅間隔（px）',GAP_STEPS.map(String),gi)
    +row('lw','路線の太さ（px）',LW_STEPS.map(String),wi)
    +'<p class="note" style="margin:0">これから置く駅・路線に使います（描画モードとは別に組み合わせられます）。描画モードを切り替えると、そのモードの標準に戻ります。駅名の文字の大きさは、描画モードの標準に従います。</p></section>';
}
function refreshModeDlg(){
  const c=curVals(state.s),pv=$('#mkPrev');if(pv)pv.innerHTML=modePreviewSVG(c,300,92);
  const idx={size:nearestIdx(ST_SIZES.map(a=>a[0]),c.mw),gap:nearestIdx(GAP_STEPS,c.gap),lw:nearestIdx(LW_STEPS,c.lw)};
  const lab={size:ST_SIZES.map(a=>a[0]+'×'+a[1]),gap:GAP_STEPS.map(String),lw:LW_STEPS.map(String)};
  for(const k of ['size','gap','lw']){const b=$('#mkv-'+k);if(b)b.textContent=lab[k][idx[k]];const r=detailBody.querySelector('.mkrange[data-mk="'+k+'"]');if(r){r.setAttribute('aria-valuetext',lab[k][idx[k]]);const t=r.nextElementSibling;if(t)[...t.children].forEach((e,i)=>e.classList.toggle('on',i===idx[k]));}}
}
// 色のダイアログ: 42色のテンプレート＋カラーピッカー＋文字入力（Hex／RGB）
const COLOR_LABEL={'line.color':'路線','text.color':'文字','S.lineColor':'路線の色（既定）','S.stInk':'駅の線色','S.stFill':'駅の塗り','S.labelColor':'ラベル文字色','S.hubColor':'ハブ駅の色','S.hubText':'ハブ駅の文字色'};
function colorOf(path){
  const [sc,key]=path.split('.');
  if(sc==='S')return state.s[key];
  const objs=selObjs().filter(o=>o.k===(sc==='line'?'line':'text'));
  if(!objs.length)return undefined;
  const o=objs[0].obj;return o.color||(sc==='line'?state.s.lineColor:state.s.labelColor);
}
const hexRGB=h=>{const v=parseInt(h.slice(1),16);return [(v>>16)&255,(v>>8)&255,v&255];};
function parseColorText(t,mode){
  t=String(t||'').trim();
  if(mode==='hex'){let m=/^#?([0-9a-f]{6})$/i.exec(t);if(m)return '#'+m[1].toUpperCase();m=/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(t);if(m)return ('#'+m[1]+m[1]+m[2]+m[2]+m[3]+m[3]).toUpperCase();return null;}
  const m=/^(?:rgb\s*\()?\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*\)?$/i.exec(t);
  if(!m)return null;const v=[+m[1],+m[2],+m[3]];if(v.some(x=>x>255))return null;
  return '#'+v.map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
}
function detailColorHTML(path){
  const v=colorOf(path);
  if(v===undefined)return '<section class="sec"><p class="note" style="margin:0">'+(path.startsWith('line')?'路線':'文字')+'を選ぶと、その色を変えられます。</p></section>';
  const hex=/^#[0-9a-f]{6}$/i.test(v)?String(v).toUpperCase():'#000000',rgb=hexRGB(hex),txt=cdMode==='hex'?hex:rgb.join(', ');
  return '<section class="sec"><div class="cdcur"><i id="cdSw" style="background:'+hex+'"></i><b id="cdHex">'+hex+'</b><span>不透明度 100%</span></div>'
    +'<div class="cdlbl">テンプレート（42色）</div>'+swatchRows(hex,p=>'data-cpick="'+p+'"')
    +'<div class="row" style="margin-top:10px"><label>ピッカー</label><input type="color" id="cdPicker" value="'+hex.toLowerCase()+'" aria-label="カラーピッカー"></div>'
    +'<div class="row"><label>文字入力</label><div class="seg" role="group"><button type="button" data-cdmode="hex" aria-pressed="'+(cdMode==='hex')+'">Hex</button><button type="button" data-cdmode="rgb" aria-pressed="'+(cdMode==='rgb')+'">RGB</button></div></div>'
    +'<div class="row"><label></label><input type="text" id="cdText" value="'+esc(txt)+'" placeholder="'+(cdMode==='hex'?'#RRGGBB':'R, G, B（0〜255）')+'" spellcheck="false" autocomplete="off" aria-label="色の文字入力"></div>'
    +'<p class="note" style="margin:0">選ぶとすぐに反映されます。取り消しは「元に戻す」で行えます。</p></section>';
}
function applyColor(hex,fromInput){
  if(!detail||detail.kind!=='color')return;
  const path=detail.path;if(colorOf(path)===undefined)return;
  setField(path,hex);commit(path);requestRender();renderInspector();
  if(fromInput){   // 入力中はダイアログを作り直さず、見本だけ更新する
    const sw=$('#cdSw');if(sw)sw.style.background=hex;const hx=$('#cdHex');if(hx)hx.textContent=hex;
    const pk=$('#cdPicker');if(pk&&document.activeElement!==pk)pk.value=hex.toLowerCase();
    const tx=$('#cdText');if(tx&&document.activeElement!==tx)tx.value=cdMode==='hex'?hex:hexRGB(hex).join(', ');
    detailBody.querySelectorAll('.sw[data-cpick]').forEach(b=>{if(b.dataset.cpick.toUpperCase()===hex)b.setAttribute('data-cur','1');else b.removeAttribute('data-cur');});
  }
}
detailEl.addEventListener('input',e=>{
  const el=e.target;
  if(el.classList&&el.classList.contains('mkrange')){
    const i=+el.value,k=state.s.scale||1,key=el.dataset.mk;
    if(key==='size'){setField('cur.mw',ST_SIZES[i][0]*k);setField('cur.mh',ST_SIZES[i][1]*k);}
    else if(key==='gap')setField('cur.gap',GAP_STEPS[i]*k);
    else setField('cur.lw',LW_STEPS[i]*k);
    commit('cur.'+key);refreshModeDlg();refreshModeBox();return;
  }
  if(el.id==='cdPicker'){applyColor(el.value.toUpperCase(),true);return;}
  if(el.id==='cdText'){const hx=parseColorText(el.value,cdMode);el.classList.toggle('bad',!hx);if(hx)applyColor(hx,true);}
});
// デフォルトに戻す: 選択中のものと全体の項目から、チェックしたものだけを戻す
function resetCandidates(){
  const objs=selObjs(),kinds=new Set(objs.map(o=>o.k)),out=[];
  if(kinds.has('st'))out.push(['st.label','ラベル（位置・自動配置・文字の向き）'],['st.num','駅番号の位置'],['st.lane','レーン（数・揃え）']);
  if(kinds.has('line')){
    out.push(['ln.color','路線の色'],['ln.numShape','駅番号の枠'],['ln.dash','線の種類（全区間を実線に）'],['ln.cross','全区間の交差（なしに）']);
    if(objs.length===1&&!selWhole&&selSeg)out.push(['seg.style','この区間の線の種類・交差']);
  }
  if(kinds.has('text'))out.push(['tx.color','文字の色'],['tx.size','文字の大きさ']);
  return out;
}
function detailResetHTML(){
  const own=resetCandidates(),glob=[['g.cur','描画モードの個別設定（駅サイズ・駅間隔・路線の太さ）'],['g.colors','全体の色（スタイル）'],['g.num','駅番号の既定（枠・位置）']];
  const list=a=>'<div class="rstlist">'+a.map(([v,l])=>'<label class="chk"><input type="checkbox" class="rstchk" value="'+v+'"> '+esc(l)+'</label>').join('')+'</div>';
  const n=selObjs().length;
  return '<section class="sec">'
    +'<h2>選択中のもの'+(n>1?'（'+n+'個）':'')+'</h2>'+(own.length?list(own):'<p class="note">何も選ばれていません。</p>')
    +'<h2 style="margin-top:8px">全体</h2>'+list(glob)
    +'<div class="btns"><button type="button" class="hubbtn" data-act="rstgo">チェックした項目をデフォルトに戻す</button></div>'
    +'<p class="note" style="margin:0">戻した後は「元に戻す」で取り消せます。駅や路線の位置は変わりません。</p></section>';
}
function resetItems(ids){
  const S=state.s,objs=selObjs();
  for(const id of ids){
    if(id==='g.cur')S.cur=null;
    else if(id==='g.colors'){for(const k of ['lineColor','stInk','stFill','labelColor','hubColor','hubText'])S[k]=FORMAT[k];}
    else if(id==='g.num'){S.numShape=FORMAT.numShape;S.numPos=FORMAT.numPos;}
    else for(const o of objs){
      const x=o.obj;
      if(o.k==='st'){
        if(id==='st.label'){x.autoLabel=true;defaultsForAng(x);}
        else if(id==='st.num')x.numPos='';
        else if(id==='st.lane'){if(x.kind==='hub'){x.lanesX=1;x.lanesY=1;x.alignX='center';x.alignY='center';}else{x.lanes=1;x.align='center';}}
      }else if(o.k==='line'){
        if(id==='ln.color')x.color=null;
        else if(id==='ln.numShape')x.numShape='';
        else if(id==='ln.dash')x.dash=null;
        else if(id==='ln.cross')x.cross=null;
        else if(id==='seg.style'&&selSeg&&selSeg.id===x.id){const i=selSeg.i;if(x.dash){x.dash[i]=0;if(x.dash.every(v=>!v))x.dash=null;}if(x.cross){x.cross[i]='';if(x.cross.every(v=>!v))x.cross=null;}}
      }else if(o.k==='text'){
        if(id==='tx.color')x.color=null;
        else if(id==='tx.size')x.size=null;
      }
    }
  }
  ssStamp++;commit('rst');renderInspector();requestRender();
  toast(ids.length+'項目をデフォルトに戻しました（元に戻すで取り消せます）');
}
/* ================= §5 デザイン（Design 1: Diagram／Design 2: Geographic） =================
   テンプレートとして、駅の大きさ・線の太さ・角の形をまとめて変える。駅や点の座標・接続位置は変えない。適用後も個別に変えられる */
const DESIGNS={
  diagram:{label:'Design 1：Diagram',note:'大きく目立つ駅・直線が主体。路線どうしの関係を優先',mw:32,mh:52,lw:10,rad:0},
  geographic:{label:'Design 2：Geographic',note:'小さな駅・カーブを使う。地理的な配置と見やすさを両立',mw:14,mh:22,lw:5,rad:40}
};
function designPreviewSVG(k){
  const d=DESIGNS[k],big=k==='diagram';
  const path=big?'M10 34H46V12H82':'M10 34H34A12 12 0 0046 22V24A12 12 0 0158 12H82';
  const st=(x,y)=>'<rect x="'+(x-(big?4.5:2.5))+'" y="'+(y-(big?7:4))+'" width="'+(big?9:5)+'" height="'+(big?14:8)+'" rx="'+(big?4.5:2.5)+'" fill="#fff" stroke="#333" stroke-width="1.5"/>';
  return '<svg viewBox="0 0 92 46" width="92" height="46" aria-hidden="true"><path d="'+path+'" fill="none" stroke="#2D9CDB" stroke-width="'+(big?4:2.5)+'" stroke-linejoin="round" stroke-linecap="round"/>'+st(10,34)+st(46,big?34:23)+st(82,12)+'</svg>';
}
function designHTML(){
  const cur=state.s.design||'';
  return '<section class="bsec"><h3>デザイン</h3><div class="dsgn">'+Object.keys(DESIGNS).map(k=>'<button type="button" class="dsgnbtn" data-act="design" data-v="'+k+'" aria-pressed="'+(cur===k)+'">'+designPreviewSVG(k)+'<b>'+esc(DESIGNS[k].label)+'</b><small>'+esc(DESIGNS[k].note)+'</small></button>').join('')+'</div>'
    +'<p class="note" style="margin:6px 0 0">押すと全体にまとめて当てます（座標は動かしません）。当てたあとも個別に変えられます。元に戻すで戻せます。</p></section>';
}
function applyDesign(k){
  const d=DESIGNS[k];if(!d)return;
  const S=state.s,sc=S.scale||1;
  S.design=k;
  for(const L of state.lines){
    L.width=d.lw;L.sw=null;
    const n=L.pts.length;L.rad=d.rad&&n>=3?L.pts.map((_,i)=>i>0&&i<n-1?d.rad:0):null;
  }
  for(const s of state.stations){if(s.kind!=='hub'){s.mw=d.mw;s.mh=d.mh;}}
  S.cur=Object.assign({},S.cur||{},{mw:d.mw,mh:d.mh,lw:d.lw});   // これから置くものも同じに
  ssStamp++;commit('design');renderInspector();requestRender();
  toast(d.label+'を当てました（元に戻すで戻せます）');
}
// オプション欄の項目（並び順は「設定 → オプションの並び替え」で変えられる。表示の好みなので、このブラウザに保存）
const OPT_PARTS=[['mode','描画モード'],['colors','スタイル：色'],['num','スタイル：駅番号（既定）']];
function optOrder(){if(Array.isArray(prefs.optOrder))return prefs.optOrder.filter((k,i,a)=>OPT_PARTS.some(p=>p[0]===k)&&a.indexOf(k)===i);return OPT_PARTS.map(p=>p[0]);}   // 並べた項目だけを表示（外した項目は出さない）
function settingsHTML(){
  const S=state.s,part={};
  part.mode=modeBoxHTML();
  part.colors='<section class="sec" style="border-bottom:0;padding-bottom:6px"><h2>スタイル</h2><p class="note" style="margin:0">全体の色などです。台紙サイズ・吸着・ガイドは「設定 → ボード設定」にあります。</p></section>'
    +grp('colors','色',
    colorField('S.lineColor','路線の色',S.lineColor)
    +colorField('S.stInk','駅の線色',S.stInk)
    +colorField('S.stFill','駅の塗り',S.stFill)
    +colorField('S.labelColor','ラベル文字色',S.labelColor)
    +colorField('S.hubColor','ハブ駅の色',S.hubColor)
    +colorField('S.hubText','ハブの文字色',S.hubText));
  part.num=grp('num','駅番号（既定）','<div class="row"><label>枠の形</label>'+inSeg('S.numShape',[['circle','円'],['square','四角']],S.numShape)+'</div><div class="row"><label>位置</label><div class="numctl">'+inDir('S.numPos',S.numPos||'between',{center:['between','間'],names:{between:'駅と駅名の間'}})+'<div class="seg" role="group"><button type="button" data-a="S.numPos" data-v="inside" aria-pressed="'+((S.numPos||'between')==='inside')+'" title="駅そのものに番号を入れる（囲みなし）">駅の中</button></div></div></div><p class="note" style="margin-top:8px">駅番号は駅ごと・路線ごとに入力します。枠は路線の色で、路線ごとに形を変えることもできます。位置は駅ごとにも変えられます。</p>');
  return optOrder().map(k=>part[k]).join('');
}
function renderInspector(){
  const items=[...sel].map(getObj).filter(Boolean);
  let h='';
  if(!items.length){
    h=selCx?crossingSection():'';
    if(!h)h='<section class="sec"><p class="note keep" style="margin:0">路線・駅・文字を選ぶと、ここにプロパティが出ます。使い方は「ヘルプ」から開けます。</p></section>';
  }else if(items.length>1){
    const kinds=new Set(items.map(o=>o.k)),one=kinds.size===1&&(kinds.has('st')||kinds.has('line'));
    h='<section class="sec"><h2>'+items.length+'個を選択中</h2><p class="note" style="margin-top:0">ドラッグでまとめて移動できます。'+(one?'「詳細…」で、共通の項目をまとめて変えられます。':'')+'</p>'
      +(one?'<div class="btns"><button type="button" class="mini" data-act="detail">詳細…</button></div>':'')+'</section>';
  }else{
    const o=items[0];
    h=o.k==='link'?linkSectionTmp(o.obj):o.k==='line'?lineSection(o.obj)+modeBoxHTML()+lineSelSection(o.obj)+sdButton(o.obj):o.k==='st'?stTabs(o.obj):o.k==='img'?imgSection(o.obj):o.k==='dt'?dtSection(o.obj):textSection(o.obj);
    if(isLockedO(o))h='<p class="note lockedmsg">🔒 ロック中です。キャンバスでは選べず、動かせません（右クリック・レイヤーから解除）。</p>'+h;
  }
  h+=commonBlock(items);
  const t0=optArea.scrollTop,t1=propArea.scrollTop,fa=document.activeElement,typing=fa&&propArea.contains(fa)&&(fa.tagName==='TEXTAREA'||(fa.tagName==='INPUT'&&['text','number','search'].includes(fa.type)));
  const has=!!(items.length||selCx);$('#side').classList.toggle('hasSel',has);
  const phs=$('#pheadOpt span');if(phs)phs.textContent=has?'プロパティ':'オプション';   // 選んでいる間はプロパティだけ、何も選んでいなければオプションだけ
  optArea.innerHTML='<div class="cols">'+settingsHTML()+'</div>';helpify(optArea);
  if(!typing){propArea.innerHTML='<div class="cols">'+h+'</div>';helpify(propArea);}   // 入力中の欄は作り直さない（簡易編集の窓と同じ）
  optArea.scrollTop=t0;propArea.scrollTop=t1;
  renderQE(h);
  renderDetail();
}
// プロパティの末尾: 共通の操作と「デフォルトに戻す」（リセットはここ1か所）
function commonBlock(items){
  let b='';
  if(items.length===1&&items[0].k==='line'){
    const L=items[0].obj,n=L.pts.length,seg=(!selWhole&&selSeg&&selSeg.id===L.id&&selSeg.i<n-1),vi=(!selWhole&&!seg&&selVi>=0&&selVi<n);
    if(vi)b+='<button type="button" class="mini danger" data-act="ptdel">この点を削除</button>';
  }
  if(isPhoneUI()){   // PCでは操作ボタンを出さない（右クリック・ツールバー・メニューから）
    if(items.length)b+='<button type="button" class="mini" data-act="copy">コピー</button><button type="button" class="mini" data-act="dup">複製</button><button type="button" class="mini danger" data-act="del">削除</button>';
    b+='<button type="button" class="mini" data-act="resetdlg">デフォルトに戻す…</button>';
  }
  if(!b)return '';
  return '<section class="sec common"><div class="btns">'+b+'</div></section>';
}
function syncFields(){
  const one=singleSel();
  if(!one)return;
  if(one.k==='line'&&selVi>=0&&selVi<one.obj.pts.length){
    for(const el of $$('input[data-a^="pt."]',insp)){if(el===document.activeElement)continue;el.value=r2(one.obj.pts[selVi][el.dataset.a==='pt.x'?0:1]);}
  }
  for(const el of $$('input[data-a]',insp)){
    if(el===document.activeElement||el.type==='checkbox')continue;
    const [sc,key]=el.dataset.a.split('.');
    if(sc!==one.k||!(key in one.obj))continue;
    if(el.type==='number')el.value=one.obj[key]==null?'':r2(one.obj[key]);
  }
}
function onSelChange(){if(alignPrev&&!sel.has('line:'+alignPrev.lineId))alignPrev=null;renderInspector();requestRender();if(typeof renderLayers==='function')renderLayers();}

function setField(path,val){
  {const sc0=path.split('.')[0];if(!setField._lt&&['line','lineall','lsd'].includes(sc0)&&propTabLine()){setField._lt=true;try{return withLineTarget(()=>setField(path,val));}finally{setField._lt=false;}}}
  if(path.startsWith('lsd.')){const o=singleSel();if(o&&o.k==='line')applyLineSD(o.obj,path.slice(4),val);ssStamp++;requestRender();return;}
  if(sel.size>1&&!setField._multi&&/^(st|line|text)\./.test(path)){
    const want=path.startsWith('st.')?'st:':path.startsWith('line.')?'line:':'text:',keep=sel;setField._multi=true;
    try{for(const k of [...keep]){if(!k.startsWith(want))continue;sel=new Set([k]);setField(path,val);}}finally{sel=keep;setField._multi=false;}
    return;
  }
  const [sc,key]=path.split('.');
  ssStamp++;
  if(sc==='proj'){state.name=String(val==null?'':val);updateProjName();requestRender();return;}
  if(sc==='cx'&&key==='style'){   // 交差の種類: 「上の線のID:区間:種類」
    const [id,i,style]=String(val).split(':'),L1=getL(+id);
    if(L1){
      L1.cross=L1.cross&&L1.cross.length===L1.pts.length-1?L1.cross:new Array(L1.pts.length-1).fill('');
      L1.cross[+i]=BRIDGE_TYPES[style]?style:'';
      if(L1.cross.every(v=>!v))L1.cross=null;
      toast(BRIDGE_TYPES[style]?BRIDGE_TYPES[style].label+'にしました':'交差の種類をなしにしました');
    }
    requestRender();renderInspector();return;
  }
  if(sc==='cx'){   // 交差ごとの上下: 「2路線のID:位置:上にする路線（0＝路線ごとの順に戻す）」
    const [lo,hi,x,y,over]=String(val).split(':').map(Number);
    state.cx=(state.cx||[]).filter(c=>!(c.a===lo&&c.b===hi&&Math.hypot(c.x-x,c.y-y)<=CX_TOL));
    if(over)state.cx.push({a:lo,b:hi,x,y,over});
    const L1=getL(over);
    toast(over?((L1?lineLabel(L1):'路線')+'を、この交差で上にしました'):'この交差を、路線ごとの順に戻しました');
    requestRender();renderInspector();return;
  }
  if(sc==='above'){
    const [u,d]=String(val).split(':').map(Number);
    if(placeAbove(u,d)){const U=getL(u);toast((U?lineLabel(U):'路線')+'を上にしました');}
    requestRender();renderInspector();return;
  }
  if(sc==='stline'){
    const o=singleSel();
    if(o&&o.k==='st'){
      const id=+key,ob=o.obj;ob.lineIds=ob.lineIds||[];
      const has=ob.lineIds.includes(id);
      if(val&&!has){ob.lineIds.push(id);applyStationSD(ob);}else if(!val&&has)ob.lineIds=ob.lineIds.filter(x=>x!==id);
    }
    requestRender();return;
  }
  if(sc==='cur'){   // いまの個別設定（これから置くものに使う）。盤の倍率をかける前の値で持つ
    const S=state.s,k=S.scale||1;
    if(['gap','mw','mh','lw','fs'].includes(key)&&Number.isFinite(val)&&val>0){
      const c=Object.assign({},S.cur||{}),u=val/k;
      if(Math.abs(u-modeStd(S.mode)[key])<1e-6)delete c[key];else c[key]=u;
      S.cur=Object.keys(c).length?c:null;
    }
    return;
  }
  if(sc==='line'&&(key==='gap'||key==='width')){
    const o=singleSel();
    if(o&&o.k==='line'&&Number.isFinite(val)&&val>0)o.obj[key]=val/(state.s.scale||1);
    requestRender();return;
  }
  if(sc==='st'&&(key==='mw'||key==='mh'||key==='fs')){
    const o=singleSel();
    if(o&&o.k==='st'&&Number.isFinite(val)&&val>0){o.obj[key]=val/(state.s.scale||1);ssStamp++;}
    requestRender();return;
  }
  if(sc==='seg'){
    const o=singleSel();
    if(o&&o.k==='line'&&selSeg&&selSeg.id===o.id&&selSeg.i<o.obj.pts.length-1){
      const L=o.obj,n=L.pts.length-1;
      if(key==='dash'){
        if(!L.dash)L.dash=new Array(n).fill(0);
        L.dash[selSeg.i]=(val===true||val==='1'||val===1)?1:0;
        if(!L.dash.some(Boolean))L.dash=null;
      }else if(key==='sw'){
        const v=+val;
        if(!L.sw)L.sw=new Array(n).fill(0);
        L.sw[selSeg.i]=LW_STEPS.includes(v)?v:0;
        if(!L.sw.some(Boolean))L.sw=null;
      }else if(key==='cross'){
        if(!L.cross)L.cross=new Array(n).fill('');
        L.cross[selSeg.i]=BRIDGE_TYPES[val]?val:'';
        if(!L.cross.some(Boolean))L.cross=null;
        if(L.cross&&L.cross[selSeg.i]&&raiseAboveCrossings(L,[selSeg.i]))toast('交わる路線より手前に出しました（上下は「上下」で変えられます）');
      }
    }
    requestRender();return;
  }
  if(sc==='lineall'){
    const o=singleSel();
    if(o&&o.k==='line'){
      const L=o.obj,n=L.pts.length-1;
      if(key==='dash'){L.dash=(val==='1')?new Array(n).fill(1):null;toast(val==='1'?'全区間を点線にしました':'全区間を実線にしました');}
      else if(key==='cross'){
        L.cross=BRIDGE_TYPES[val]?new Array(n).fill(val):null;
        if(L.cross&&raiseAboveCrossings(L,[...Array(n).keys()]))toast('交わる路線より手前に出しました');
        else toast('全区間の交差を「'+(BRIDGE_TYPES[val]?BRIDGE_TYPES[val].label:'なし')+'」にしました');
      }
    }
    requestRender();return;
  }
  if(sc==='stnum'){
    const o=singleSel();
    if(o&&o.k==='st'){
      const ob=o.obj;if(!ob.nums)ob.nums={};
      const t=String(val==null?'':val);
      if(t.trim())ob.nums[key]=t;else delete ob.nums[key];
    }
    requestRender();return;
  }
  if(sc==='pt'&&key==='imgscale'){const o=singleSel();if(o&&o.k==='img'){const m=o.obj,k=clamp(+val||100,10,400)/100;m.w=Math.round((m.nw||m.w)*k);m.h=Math.round((m.nh||m.h)*k);}requestRender();return;}
  if(sc==='pt'&&(key==='rad'||key==='rnd'||key==='rndOn')){
    const o=singleSel();
    if(o&&o.k==='line'&&selVi>0&&selVi<o.obj.pts.length-1){
      const L=o.obj,n=L.pts.length,arrKey=key==='rad'?'rad':'rnd';
      let v=key==='rndOn'?((val===true||val==='1')?(numOr(L.rnd&&L.rnd[selVi],0)||3):0):(+val||0);
      v=key==='rad'?clamp(Math.round(v/10)*10,0,200):clamp(Math.round(v),0,5);
      if(!L[arrKey]||L[arrKey].length!==n)L[arrKey]=new Array(n).fill(0);
      L[arrKey][selVi]=v;
      if(!L[arrKey].some(Boolean))L[arrKey]=null;
    }
    requestRender();return;
  }
  if(sc==='pt'){
    const o=singleSel();
    if(o&&o.k==='line'&&selVi>=0&&selVi<o.obj.pts.length&&Number.isFinite(val))o.obj.pts[selVi][key==='x'?0:1]=val;
    requestRender();return;
  }
  if(sc==='S'){
    if(key==='format'){
      const f=FORMATS[val]?val:'standard';
      state.s.format=f;state.s.grid=FORMATS[f].grid;applyScale(state.s);
      requestRender();return;
    }
    if(key==='scale'){
      if(!Number.isFinite(val))return;
      state.s.scale=val/100;applyScale(state.s);requestRender();return;
    }
    if(typeof FORMAT[key]==='number'&&!Number.isFinite(val))return;
    state.s[key]=val;
  }else{
    const o=singleSel();
    if(!o||o.k!==sc)return;
    const ob=o.obj;
    if(sc==='st'&&key==='lanes'){
      if(!Number.isFinite(val))return;
      changeLanes(ob,val);
    }else if(sc==='st'&&(key==='lanesX'||key==='lanesY')){
      if(!Number.isFinite(val))return;
      changeHubLanes(ob,key,val);
    }else if(sc==='st'&&key==='vert'){
      ob.vert=(val===true||val==='1'||val===1);markOv(ob,key);
    }else if(sc==='st'&&key==='kind'){
      ob.kind=val==='hub'?'hub':'st';
      if(ob.kind==='hub'){
        if(!ob.lanesX){ob.lanesX=1;ob.lanesY=1;}
        if(!ob.alignX)ob.alignX='center';if(!ob.alignY)ob.alignY='center';
        ob.vert=false;
      }else if(ob.pos==='none')ob.pos='right';
    }else if(sc==='st'&&SD_KEYS.includes(key)){
      ob[key]=(key==='wrap'||key==='trans')?!!val:val;markOv(ob,key);
    }else if((key==='size'||key==='width')){
      ob[key]=(val===''||val==null||!Number.isFinite(val))?null:val;
    }else if(typeof val==='number'){
      if(!Number.isFinite(val))return;
      ob[key]=key==='lanes'?clamp(Math.round(val),1,MAXL):val;
    }else ob[key]=val;
  }
  requestRender();
}
// 選んだ駅・ハブ駅のレーン数スライダー: ドラッグ中は値の表示と図面だけ更新し、手を離したとき（change）にパネルを作り直す
onPanels('input',e=>{
  const el=e.target;
  if(!(el.classList&&el.classList.contains('lanerange')&&el.dataset.lk&&el.dataset.lk.startsWith('insp:')))return;
  const path=el.dataset.lk.slice(5),v=clamp(parseInt(el.value,10)||1,1,LANE_SLIDER_MAX);
  setField(path,v);commit('lanes');
  const o=el.nextElementSibling;if(o)o.textContent=String(v);el.setAttribute('aria-valuetext',v+'本');
  requestRender();
});
onPanels('change',e=>{const el=e.target;if(el.classList&&el.classList.contains('lanerange')&&el.dataset.lk&&el.dataset.lk.startsWith('insp:'))renderInspector();});
// 点のカーブR・ラウンド: ドラッグ中は図だけ更新し、手を離したらパネルを作り直す
onPanels('input',e=>{
  const el=e.target;if(!(el.classList&&el.classList.contains('vrange')))return;
  setField('pt.'+el.dataset.vk,+el.value);commit('pt.'+el.dataset.vk);
  const o=el.nextElementSibling;if(o)o.textContent=el.dataset.vk==='rad'&&+el.value===0?'0（角）':el.value+(el.dataset.vk==='imgscale'?'%':'');
});
onPanels('change',e=>{const el=e.target;if(el.classList&&el.classList.contains('vrange'))renderInspector();});
// 右側パネルと簡易編集の窓の、もう片方にも文字の変更を映す
onPanels('change',e=>{const el=e.target;if(el&&el.tagName==='INPUT'&&['text','number','search'].includes(el.type))setTimeout(renderInspector,0);});
onPanels('input',e=>{
  const el=e.target;
  if(el.dataset&&el.dataset.pref){prefs[el.dataset.pref]=el.checked;savePrefs();renderInspector();updateToolOpts();return;}
  if(!el.dataset||!el.dataset.a)return;
  const path=el.dataset.a;
  if(el.type==='checkbox'){setField(path,el.checked);commit(path);renderInspector();return;}
  if(el.tagName==='SELECT'){setField(path,el.dataset.t==='n'?parseFloat(el.value):el.value);commit(path);return;}
  if(el.type==='number'){
    if(el.value===''&&(path.endsWith('.size')||path.endsWith('.width'))){setField(path,null);commit(path);return;}
    const v=parseFloat(el.value);if(!Number.isFinite(v))return;setField(path,v);commit(path);return;
  }
  setField(path,el.value);commit(path);
});
onPanels('click',e=>{
  const b=e.target.closest('button');
  if(!b||!(insp.contains(b)||detailEl.contains(b)||document.getElementById('qedit').contains(b)))return;
  if(b.dataset.cpick){applyColor(b.dataset.cpick.toUpperCase(),false);return;}
  if(b.dataset.color){openDetail('color',b.dataset.color);return;}
  if(b.dataset.cdmode){cdMode=b.dataset.cdmode;renderDetail();return;}
  if(b.dataset.act){
    const a=b.dataset.act;
    if(a==='del')runCmd('del');
    else if(a==='dup')duplicateSel();
    else if(a==='copy')copySel();
    else if(a==='detail')openDetail('obj');
    else if(a==='modedlg')openDetail('mode');
    else if(a==='resetdlg')openDetail('reset');
    else if(a==='sdwin')openDetail('sd');
    else if(a==='ptab'){propTab=b.dataset.v==='line'?'line':'own';renderInspector();}
    else if(a==='ptline'){propLineId=+b.dataset.v;renderInspector();}
    else if(a==='selline'){const L=getL(+b.dataset.v);if(L){sel=new Set(['line:'+L.id]);selSeg=null;selVi=-1;selWhole=true;onSelChange();requestRender();}}
    else if(a==='sdreset'){const o=singleSel();if(o&&o.k==='st'){o.obj.ov=[];applyStationSD(o.obj);ssStamp++;commit();renderInspector();requestRender();toast('路線の共通に合わせました');}}
    else if(a==='rstgo'){const ids=[...detailBody.querySelectorAll('input.rstchk:checked')].map(x=>x.value);if(ids.length)resetItems(ids);else toast('デフォルトに戻す項目にチェックを入れてください');}
    else if(a==='zrow'){if(reorderLine(+b.dataset.id,b.dataset.dir)){commit();renderInspector();requestRender();}}
    else if(a==='selline'){const id=+b.dataset.id;if(getL(id)){selCx=null;sel=new Set(['line:'+id]);selVi=-1;selSeg=null;selWhole=false;onSelChange();requestRender();revealSel();}}
    else if(a==='resetfmt'){const cw=state.s.canvasFixed,fw=state.s.canvasW,fh=state.s.canvasH;const fm=state.s.format;state.s=Object.assign({},FORMAT,{format:fm,canvasFixed:cw,canvasW:fw,canvasH:fh});state.s.grid=FORMATS[fm].grid;applyScale(state.s);commit();renderInspector();requestRender();toast('ボード設定を初期値に戻しました');}
    else if(a==='stalign'){const o=singleSel();if(o&&o.k==='line'){alignPrev={lineId:o.id,align:b.dataset.v,moves:alignPreview(o.obj,b.dataset.v)};renderInspector();requestRender();}}
    else if(a==='stalignok'){if(alignPrev){for(const m of alignPrev.moves){const s=getS(m.id);if(s){s.x=m.x;s.y=m.y;s.align=alignPrev.align;}}const n=alignPrev.moves.length;alignPrev=null;ssStamp++;commit();renderInspector();requestRender();toast(n+'駅を揃えました（元に戻すで戻せます）');}}
    else if(a==='stalignno'){alignPrev=null;renderInspector();requestRender();}
    else if(a==='imgswap'){const o=singleSel();if(o&&o.k==='img'){imgSwapId=o.id;$('#imgPick').click();}}
    else if(a==='design'){applyDesign(b.dataset.v);}
    else if(a==='nearmemb'){const o=singleSel();if(o&&o.k==='st'){o.obj.lineIds=stationLines(o.obj,state).map(l=>l.id);ssStamp++;commit();renderInspector();requestRender();toast(o.obj.lineIds.length?'近くの路線（'+o.obj.lineIds.length+'本）を所属にしました':'近くに路線がありません');}}
    else if(a.startsWith('z:')){const o=singleSel();if(o&&o.k==='line'&&reorderLine(o.obj.id,a.slice(2))){commit();renderInspector();requestRender();toast({back:'最背面にしました',down:'ひとつ背面へ動かしました',up:'ひとつ前面へ動かしました',front:'最前面にしました'}[a.slice(2)]||'重なり順を変えました');}}
    else if(a==='segall'){selSeg=null;selVi=-1;selWhole=true;onSelChange();}
    else if(a==='ptdel'){const o=singleSel();if(o&&o.k==='line'&&selVi>=0&&o.obj.pts.length>2){removeVertex(o.obj,selVi);selVi=-1;selSeg=null;commit();onSelChange();requestRender();}}
    return;
  }
  if(b.dataset.a){
    const v=b.dataset.t==='n'?parseFloat(b.dataset.v):b.dataset.v;
    const o0=singleSel(),st0=(o0&&o0.k==='st')?o0.obj:null;
    setField(b.dataset.a,v);
    if(b.dataset.a==='st.pos'&&st0)st0.autoLabel=false;
    if(b.dataset.a==='st.align'&&st0){prefs.align=st0.align;savePrefs();}
    commit(b.dataset.a);renderInspector();
  }
});
onPanels('toggle',e=>{const d=e.target;if(d&&d.dataset&&d.dataset.g)openG[d.dataset.g]=d.open;},true);

