'use strict';
/* ---- commands (menus, toolbox and keyboard share these) ---- */
function runCmd(c){
  const [k,a]=String(c).split(':');
  switch(k){
    case 'save':saveProject();break;
    case 'savehist':prefs.saveHistory=!prefs.saveHistory;savePrefs();toast(prefs.saveHistory?'保存するとき、履歴（直近30件）も入れます':'保存するとき、履歴は入れません');break;
    case 'open':guarded(()=>$('#openPick').click());break;
    case 'new':guarded(()=>newBlank(a));break;
    case 'sample':guarded(loadSample);break;
    case 'samples':openSamples();break;
    case 'table':openTable();break;
    case 'data':openData();break;
    case 'qr':openQR();break;
    case 'export':openExport();break;
    case 'undo':undo();break;
    case 'redo':redo();break;
    case 'tool':setTool(a);break;
    case 'dup':duplicateSel();break;
    case 'copy':copySel();break;
    case 'paste':pasteClip();break;
    case 'selall':selectAll();break;
    case 'lock':toggleLock();break;
    case 'props':showProps();break;
    case 'belong':showBelong();break;
    case 'z':zOrderSel(a);break;
    case 'selkind':setSelKind(a);break;
    case 'layers':toggleLayers();break;
    case 'image':$('#imgPick').click();break;
    case 'design':applyDesign(a);break;
    case 'tbedit':openTBEdit();break;
    case 'ctxedit':openCtxEdit();break;
    case 'qedit':openQE(qeLast.x,qeLast.y,true);break;
    case 'detailwin':openDetail('obj');break;
    case 'resetdlg':openDetail('reset');break;
    case 'qopt':openQE(0,0,true,'opt');break;
    case 'tbxedit':openTBX();break;
    case 'order':openOrder(a);break;
    case 'tutorial':openTutorial();break;
    case 'del':{
      if(!sel.size&&!(selVi>=0))break;
      if(lastPointerType==='touch'){
        const n=sel.size||1;
        askConfirm(n+'個の項目を削除します。よろしいですか？（元に戻すで戻せます）','削除する',()=>{deleteSel();toast('削除しました',{label:'元に戻す',fn:undo});});
      }else deleteSel();
      break;
    }
    case 'fit':fit();requestRender();break;
    case 'zsel':zoomSel();break;
    case 'legend':state.s.legend=state.s.legend===false;commit('legend');requestRender();toast(state.s.legend?'路線一覧を表示しました':'路線一覧を隠しました');break;
    case 'zin':zoomBy(1.25);break;
    case 'zout':zoomBy(0.8);break;
    case 'z100':zoomBy(1/view.k);break;
    case 'vis':if(a==='all'){prefs.view={left:true,right:true,toolbox:true,status:true,layers:true,tbar:true};}else prefs.view[a]=prefs.view[a]===false;savePrefs();applyView();break;
    case 'theme':prefs.theme=a;savePrefs();applyTheme();break;
    case 'ui':prefs.uiScale=a;savePrefs();applyUiScale();break;
    case 'board':openBoard();break;
    case 'help':showDlg($('#dlgHelp'));break;
    case 'keys':showDlg($('#dlgKeys'));break;
    case 'helpx':openHelpX();break;
    case 'patch':openPatchNotes();break;
    case 'desel':sel=new Set();selVi=-1;selSeg=null;selWhole=false;onSelChange();requestRender();break;
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-cmd]');
  if(b&&!b.disabled){runCmd(b.dataset.cmd);return;}
  const sz=e.target.closest('button[data-sz]');
  if(sz){prefs.sideH=clamp(prefs.sideH+(sz.dataset.sz==='up'?10:-10),24,88);savePrefs();applySideH();return;}
  const h=e.target.closest('button[data-hide]');
  if(h){prefs.view[h.dataset.hide]=false;savePrefs();applyView();toast('「表示」メニューから、もう一度表示できます');}
});

/* ---- menu bar ---- */
const MENUS=[
  {label:'ファイル',items:[
    {t:'保存',c:'save',k:'Ctrl+S'},{t:'履歴を含めて保存（直近30件）',c:'savehist',chk:()=>prefs.saveHistory},{t:'開く…',c:'open'},'-',
    {t:'新規作成（白紙）',c:'new:standard'},{t:'サンプルを選ぶ…',c:'samples'},'-',
    {t:'表から生成…',c:'table'},{t:'QRコードで転送…',c:'qr'},{t:'テキストで読込・コピー…',c:'data'},'-',
    {t:'出力…（PNG / SVG）',c:'export'}]},
  {label:'編集',items:[
    {t:'元に戻す',c:'undo',k:'Ctrl+Z',dis:()=>hist.i<=0},{t:'やり直し',c:'redo',k:'Ctrl+Shift+Z',dis:()=>hist.i>=hist.s.length-1},'-',
    {t:'選択',c:'tool:select',k:'V',chk:()=>tool==='select'},{t:'範囲選択',c:'tool:marquee',k:'M',chk:()=>tool==='marquee'},{t:'削除（クリックで消す）',c:'tool:erase',k:'E',chk:()=>tool==='erase'},{t:'移動（表示）',c:'tool:pan',chk:()=>tool==='pan'},'-',
    {t:'コピー',c:'copy',k:'Ctrl+C'},{t:'貼り付け',c:'paste',k:'Ctrl+V'},{t:'複製',c:'dup',k:'Ctrl+D'},{t:'全選択',c:'selall',k:'Ctrl+A'},{t:'選択解除',c:'desel',k:'Esc'},{t:'選択を削除',c:'del',k:'Delete'}]},
  {label:'表示',items:[
    {t:'全体を表示',c:'fit',k:'0'},{t:'拡大',c:'zin',k:'+'},{t:'縮小',c:'zout',k:'-'},{t:'100%',c:'z100'},'-',
    {t:'レイヤー（左）',c:'layers',chk:()=>prefs.view.layers!==false},
    {t:'ツールバー（下）',c:'vis:tbar',chk:()=>prefs.view.tbar!==false},
    {t:'作成ツール（スマートフォン）',c:'vis:left',chk:()=>prefs.view.left!==false},
    {t:'オプション（右メニュー）',c:'vis:right',chk:()=>prefs.view.right!==false},
    {t:'操作ツールボックス（スマートフォン）',c:'vis:toolbox',chk:()=>prefs.view.toolbox!==false},
    {t:'ステータスバー（下）',c:'vis:status',chk:()=>prefs.view.status!==false},{t:'すべて表示',c:'vis:all'},'-',
    {t:'路線一覧（キャンバスの左下・書き出しにも入る）',c:'legend',chk:()=>state.s.legend!==false},'-',
    {t:'UIの大きさ: 画面に合わせる',c:'ui:auto',chk:()=>prefs.uiScale==='auto'},{t:'UIの大きさ: 小さめ',c:'ui:s',chk:()=>prefs.uiScale==='s'},{t:'UIの大きさ: 標準',c:'ui:m',chk:()=>prefs.uiScale==='m'},{t:'UIの大きさ: 大きめ',c:'ui:l',chk:()=>prefs.uiScale==='l'},'-',
    {t:'テーマ: 自動',c:'theme:auto',chk:()=>prefs.theme==='auto'},{t:'テーマ: ライト',c:'theme:light',chk:()=>prefs.theme==='light'},{t:'テーマ: ダーク',c:'theme:dark',chk:()=>prefs.theme==='dark'}]},
  {label:'設定',items:[{t:'ボード設定…',c:'board'},{t:'オプションの並び替え…',c:'order:opt'},{t:'キャンバス内路線一覧の並び替え…',c:'order:co'},{t:'ツールバーの配置…',c:'tbedit'},{t:'ツールボックスの並び替え…',c:'tbxedit'},{t:'右クリックメニューの設定…',c:'ctxedit'},'-',{t:'オプション（スマートフォン）…',c:'qopt'}]},
  {label:'ヘルプ',items:[{t:'操作チュートリアル',c:'tutorial'},{t:'使い方',c:'help'},{t:'詳細ヘルプ',c:'helpx'},{t:'ショートカットキー',c:'keys'},'-',{t:'パッチノート',c:'patch'}]}
];
const menubar=$('#menubar');
let popEl=null,popIdx=-1;
function buildMenubar(){menubar.innerHTML=MENUS.map((m,i)=>'<button type="button" data-menu="'+i+'" aria-haspopup="true" aria-expanded="false">'+m.label+'</button>').join('');}
function closeMenu(){
  if(popEl){popEl.remove();popEl=null;}
  popIdx=-1;
  $$('#menubar button').forEach(b=>b.setAttribute('aria-expanded','false'));
}
function openMenu(i,btn){
  closeMenu();
  popIdx=i;
  const pop=document.createElement('div');pop.className='menupop';pop.setAttribute('role','menu');
  pop.innerHTML=MENUS[i].items.map(it=>{
    if(it==='-')return '<hr>';
    return '<button type="button" role="menuitem" data-c="'+it.c+'"'+((it.dis&&it.dis())?' disabled':'')+'><span class="mk">'+((it.chk&&it.chk())?'✓':'')+'</span><span class="mt">'+it.t+'</span><span class="mk2">'+(it.k||'')+'</span></button>';
  }).join('');
  document.body.appendChild(pop);popEl=pop;
  const r=btn.getBoundingClientRect(),u=uiScale();
  pop.style.transformOrigin='top left';pop.style.transform='scale('+u+')';
  pop.style.top=(r.bottom+4)+'px';
  pop.style.left=Math.max(6,Math.min(r.left,innerWidth-pop.getBoundingClientRect().width-6))+'px';
  btn.setAttribute('aria-expanded','true');
}
menubar.addEventListener('click',e=>{const b=e.target.closest('button[data-menu]');if(!b)return;const i=+b.dataset.menu;if(popIdx===i)closeMenu();else openMenu(i,b);});
menubar.addEventListener('pointerover',e=>{const b=e.target.closest('button[data-menu]');if(!b||popIdx<0||+b.dataset.menu===popIdx)return;openMenu(+b.dataset.menu,b);});
document.addEventListener('click',e=>{
  const it=e.target.closest('.menupop button[data-c]');
  if(it){const c=it.dataset.c;closeMenu();runCmd(c);return;}
  if(popEl&&!e.target.closest('#menubar'))closeMenu();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&popEl){closeMenu();e.stopPropagation();}},true);

/* ================= QRコードで転送（複数のQRを順に表示して、読み取る） ================= */
// 形式: RZ1:<ID4桁>:<番号>:<総数>:<CRC32>:<データ>  ※すべて英大文字・数字・記号（QRの英数字モード）に収める
const B45='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
function b45enc(u8){
  let o='';
  for(let i=0;i<u8.length;i+=2){
    if(i+1<u8.length){const n=u8[i]*256+u8[i+1];o+=B45[n%45]+B45[Math.floor(n/45)%45]+B45[Math.floor(n/2025)];}
    else{const n=u8[i];o+=B45[n%45]+B45[Math.floor(n/45)];}
  }
  return o;
}
function b45dec(str){
  const v=[];
  for(const ch of str){const k=B45.indexOf(ch);if(k<0)return null;v.push(k);}
  const out=[];
  for(let i=0;i<v.length;i+=3){
    if(i+2<v.length){const n=v[i]+v[i+1]*45+v[i+2]*2025;if(n>65535)return null;out.push(n>>8,n&255);}
    else if(i+1<v.length){const n=v[i]+v[i+1]*45;if(n>255)return null;out.push(n);}
    else return null;
  }
  return new Uint8Array(out);
}
let crcTab=null;
function crc32(u8){
  if(!crcTab){crcTab=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);crcTab[n]=c>>>0;}}
  let c=0xFFFFFFFF;
  for(let i=0;i<u8.length;i++)c=crcTab[(c^u8[i])&255]^(c>>>8);
  return (c^0xFFFFFFFF)>>>0;
}
const crcHex=u8=>crc32(u8).toString(16).toUpperCase().padStart(8,'0');
async function zRun(kind,u8){
  const st=kind==='deflate'?new CompressionStream('deflate'):new DecompressionStream('deflate');
  const w=st.writable.getWriter();w.write(u8);w.close();
  return new Uint8Array(await new Response(st.readable).arrayBuffer());
}
// QRコード用のライブラリは、QR機能を使うときだけ読み込む（起動を軽くするため）
const qrLibs={};
function qrLib(file){
  if(!qrLibs[file])qrLibs[file]=new Promise((ok,ng)=>{const s=document.createElement('script');s.src='Script/lib/'+file;s.onload=ok;s.onerror=()=>{delete qrLibs[file];ng(new Error('Script/lib/'+file));};document.head.appendChild(s);});
  return qrLibs[file];
}
const qrLibFail=()=>'QRコードの部品を読み込めませんでした。通信状態を確認して、もう一度お試しください。';
async function qrBuild(sizeChars){
  const raw=new TextEncoder().encode(JSON.stringify(state));
  let flag=0,body=raw;
  if(typeof CompressionStream!=='undefined'){try{const z=await zRun('deflate',raw);if(z.length<raw.length){flag=1;body=z;}}catch(_){}}
  const payload=new Uint8Array(body.length+1);payload[0]=flag;payload.set(body,1);
  const crc=crcHex(payload),data=b45enc(payload),n=Math.max(1,Math.ceil(data.length/sizeChars));
  const A='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sid='';for(let i=0;i<4;i++)sid+=A[Math.floor(Math.random()*36)];
  const chunks=[];
  for(let i=0;i<n;i++)chunks.push('RZ1:'+sid+':'+i.toString(36).toUpperCase()+':'+n.toString(36).toUpperCase()+':'+crc+':'+data.slice(i*sizeChars,(i+1)*sizeChars));
  return {chunks,bytes:payload.length,raw:raw.length};
}
function qrDraw(canvas,text){
  const qr=qrcode(0,'M');qr.addData(text,'Alphanumeric');qr.make();
  const n=qr.getModuleCount(),quiet=4,cell=Math.max(3,Math.floor(640/(n+quiet*2))),px=(n+quiet*2)*cell;
  canvas.width=canvas.height=px;
  const g=canvas.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,px,px);g.fillStyle='#000';
  for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr.isDark(r,c))g.fillRect((c+quiet)*cell,(r+quiet)*cell,cell,cell);
}
const dlgQ=$('#dlgQR'),qrScanCv=document.createElement('canvas');
const qrTx={chunks:[],i:0,timer:0,play:true,build:null};
async function qrStartSend(){
  clearTimeout(qrTx.timer);
  $('#qrStat').textContent='準備中…';
  try{await qrLib('qrcode.min.js');}catch(_){$('#qrStat').textContent=qrLibFail();return;}
  const b=await qrBuild(qrSegVal('qrSize'));
  qrTx.build=b;qrTx.chunks=b.chunks;qrTx.i=0;qrTx.play=true;
  $('#qrPlay').textContent='⏸ 停止';
  qrShow();qrSchedule();
}
function qrShow(){
  const n=qrTx.chunks.length;if(!n)return;
  qrDraw($('#qrCanvas'),qrTx.chunks[qrTx.i]);
  $('#qrStat').textContent=(qrTx.i+1)+' / '+n+' 枚目（データ '+(Math.round(qrTx.build.bytes/102.4)/10)+' KB）'+(qrTx.play?'　自動で切り替わります':'　停止中');
}
function qrSchedule(){
  clearTimeout(qrTx.timer);
  if(!qrTx.play||!dlgQ.open||!qrTx.chunks.length)return;
  qrTx.timer=setTimeout(()=>{qrTx.i=(qrTx.i+1)%qrTx.chunks.length;qrShow();qrSchedule();},qrSegVal('qrSpeed'));
}
const qrSegVal=id=>{const b=document.querySelector('#'+id+' button[aria-pressed="true"]');return b?+b.dataset.v:0;};
function qrSegBind(id,fn){const g=$('#'+id);g.addEventListener('click',e=>{const b=e.target.closest('button[data-v]');if(!b)return;g.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));fn();});}
const qrRx={sid:'',n:0,crc:'',parts:new Map(),done:false,text:''};
const QRRE=/^RZ1:([0-9A-Z]{4}):([0-9A-Z]+):([0-9A-Z]+):([0-9A-F]{8}):([\s\S]*)$/;
const qrMsg=t=>{$('#qrRxMsg').textContent=t;};
function qrRenderProg(){
  const n=qrRx.n,h=[];
  for(let i=0;i<n;i++)h.push('<i'+(qrRx.parts.has(i)?' class="on"':'')+'></i>');
  $('#qrProg').innerHTML=h.join('');
  if(!qrRx.done)qrMsg(qrRx.parts.size+' / '+n+' 枚を受け取りました');
}
function qrRxReset(){
  qrRx.sid='';qrRx.n=0;qrRx.crc='';qrRx.parts=new Map();qrRx.done=false;qrRx.text='';
  $('#qrProg').innerHTML='';$('#qrOpenBtn').hidden=true;qrMsg('送る側のQRコードを読み取ってください。');
}
function qrFeed(text){
  const m=QRRE.exec(String(text));
  if(!m){qrMsg('このアプリのQRコードではありません');return;}
  const sid=m[1],i=parseInt(m[2],36),n=parseInt(m[3],36);
  if(!(n>=1&&i>=0&&i<n))return;
  if(qrRx.sid!==sid){qrRx.sid=sid;qrRx.n=n;qrRx.crc=m[4];qrRx.parts=new Map();qrRx.done=false;qrRx.text='';$('#qrOpenBtn').hidden=true;}
  if(qrRx.done)return;
  if(!qrRx.parts.has(i)){qrRx.parts.set(i,m[5]);qrRenderProg();}
  if(qrRx.parts.size===qrRx.n)qrFinish();
}
async function qrFinish(){
  qrRx.done=true;qrCamStop();
  let all='';for(let i=0;i<qrRx.n;i++)all+=qrRx.parts.get(i);
  const u8=b45dec(all);
  if(!u8||u8.length<2||crcHex(u8)!==qrRx.crc){qrMsg('受信データが壊れています。もう一度読み取ってください。');qrRx.done=false;qrRx.sid='';return;}
  try{
    let body=u8.subarray(1);
    if(u8[0]===1){if(typeof DecompressionStream==='undefined')throw new Error('nodec');body=await zRun('inflate',body);}
    const text=new TextDecoder().decode(body);
    JSON.parse(text);
    qrRx.text=text;
  }catch(e){qrMsg(e&&e.message==='nodec'?'このブラウザは圧縮データを読めません。送る側と受け取る側を新しいブラウザにしてください。':'データを開けませんでした。');qrRx.done=false;qrRx.sid='';return;}
  qrMsg('すべて受け取りました（'+qrRx.n+'枚）。');
  $('#qrOpenBtn').hidden=false;
}
const qrCam={stream:null,on:false,timer:0};
async function qrCamStart(){
  if(qrCam.on){qrCamStop();return;}
  try{await qrLib('jsqr.min.js');}catch(_){qrMsg(qrLibFail());return;}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){qrMsg('このページではカメラを使えません。「写真を撮って読み取る」か「画像を選んで読み取る」をお使いください。');return;}
  try{
    qrCam.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
  }catch(e){qrMsg('カメラを開けませんでした（'+((e&&e.name)||'エラー')+'）。許可されていないか、このページでは使えない可能性があります。「写真を撮って読み取る」か「画像を選んで読み取る」をお使いください。');return;}
  const v=$('#qrVideo');v.srcObject=qrCam.stream;v.hidden=false;
  try{await v.play();}catch(_){}
  qrCam.on=true;$('#qrCamBtn').textContent='カメラを止める';
  qrMsg('QRコードにカメラを向けてください');
  qrScanLoop();
}
function qrCamStop(){
  qrCam.on=false;clearTimeout(qrCam.timer);
  if(qrCam.stream){for(const t of qrCam.stream.getTracks())t.stop();qrCam.stream=null;}
  const v=$('#qrVideo');v.srcObject=null;v.hidden=true;
  $('#qrCamBtn').textContent='カメラで読み取る';
}
function qrScanLoop(){
  if(!qrCam.on)return;
  const v=$('#qrVideo');
  if(v.readyState>=2&&v.videoWidth){
    const sc=Math.min(1,960/Math.max(v.videoWidth,v.videoHeight)),w=Math.round(v.videoWidth*sc),h=Math.round(v.videoHeight*sc);
    qrScanCv.width=w;qrScanCv.height=h;
    const g=qrScanCv.getContext('2d',{willReadFrequently:true});
    g.drawImage(v,0,0,w,h);
    const r=jsQR(g.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'});
    if(r&&r.data)qrFeed(r.data);
  }
  qrCam.timer=setTimeout(qrScanLoop,70);
}
async function qrDecodeFile(f){
  let bmp=null;
  try{bmp=await createImageBitmap(f);}catch(_){}
  if(!bmp){bmp=await new Promise(res=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src=URL.createObjectURL(f);});}
  if(!bmp)return null;
  const W=bmp.width||bmp.naturalWidth,H=bmp.height||bmp.naturalHeight;
  for(const maxD of [1600,2600,1000]){
    const sc=Math.min(1,maxD/Math.max(W,H)),w=Math.max(1,Math.round(W*sc)),h=Math.max(1,Math.round(H*sc));
    qrScanCv.width=w;qrScanCv.height=h;
    const g=qrScanCv.getContext('2d',{willReadFrequently:true});
    g.drawImage(bmp,0,0,w,h);
    const r=jsQR(g.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'attemptBoth'});
    if(r&&r.data)return r.data;
  }
  return null;
}
async function qrReadFiles(files){
  try{await qrLib('jsqr.min.js');}catch(_){qrMsg(qrLibFail());return;}
  let ok=0,ng=0;
  for(const f of files){const t=await qrDecodeFile(f);if(t){qrFeed(t);ok++;}else ng++;}
  if(!qrRx.done)qrMsg((qrRx.parts.size?qrRx.parts.size+' / '+qrRx.n+' 枚を受け取りました。':'')+ok+'枚から読み取りました'+(ng?'（'+ng+'枚は読み取れませんでした）':''));
}
function qrTab(t){
  const send=t==='send';
  $$('#dlgQR [data-qtab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.qtab===t)));
  $('#qrSend').hidden=!send;$('#qrRecv').hidden=send;
  if(send){qrCamStop();qrStartSend();}
  else{clearTimeout(qrTx.timer);}
}
function openQR(){showDlg(dlgQ);qrRxReset();qrTab('send');}
dlgQ.addEventListener('close',()=>{clearTimeout(qrTx.timer);qrCamStop();});
$$('#dlgQR [data-qtab]').forEach(b=>b.addEventListener('click',()=>qrTab(b.dataset.qtab)));
$('#qrClose').addEventListener('click',()=>hideDlg(dlgQ));
$('#qrPrev').addEventListener('click',()=>{if(!qrTx.chunks.length)return;qrTx.i=(qrTx.i-1+qrTx.chunks.length)%qrTx.chunks.length;qrShow();qrSchedule();});
$('#qrNext').addEventListener('click',()=>{if(!qrTx.chunks.length)return;qrTx.i=(qrTx.i+1)%qrTx.chunks.length;qrShow();qrSchedule();});
$('#qrPlay').addEventListener('click',()=>{qrTx.play=!qrTx.play;$('#qrPlay').textContent=qrTx.play?'⏸ 停止':'▶ 再生';qrShow();qrSchedule();});
qrSegBind('qrSpeed',qrSchedule);
qrSegBind('qrSize',qrStartSend);
$('#qrCamBtn').addEventListener('click',qrCamStart);
$('#qrShotBtn').addEventListener('click',()=>$('#qrFileShot').click());
$('#qrPickBtn').addEventListener('click',()=>$('#qrFilePick').click());
$('#qrFileShot').addEventListener('change',e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)qrReadFiles(fs);});
$('#qrFilePick').addEventListener('change',e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)qrReadFiles(fs);});
$('#qrResetBtn').addEventListener('click',()=>{qrCamStop();qrRxReset();});
$('#qrOpenBtn').addEventListener('click',()=>{
  if(!qrRx.text)return;
  guarded(()=>{if(importText(qrRx.text)){curFile=null;updateProjName();hideDlg(dlgQ);toast('QRコードで受け取った内容を開きました（元に戻すで戻せます）');}});
});
document.addEventListener('paste',e=>{
  if(!dlgQ.open||$('#qrRecv').hidden)return;
  const fs=[...((e.clipboardData&&e.clipboardData.files)||[])].filter(f=>/^image\//.test(f.type));
  if(fs.length){e.preventDefault();qrReadFiles(fs);}
});

